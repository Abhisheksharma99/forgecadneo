import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import Slider from '@react-native-community/slider';
import type { File } from 'expo-file-system';
import * as THREE from 'three';
import { ThreeCanvas, type ThreeCanvasHandle } from '@/src/components/viewer/ThreeCanvas';
import { getApiErrorMessage } from '@/src/api/client';
import { deleteSession, downloadBinary, downloadScad, downloadStl, executeCode, getSession, type ExportFormat } from '@/src/api/generation';
import { exportModel, writeCacheFile } from '@/src/utils/exportModel';
import { parseSTL } from '@/src/utils/stlParser';
import { processSTLGeometry } from '@/src/utils/geometryUtils';
import {
  MATERIAL_PRESETS,
  useViewerStore,
  type CameraPreset,
  type MaterialPreset,
  type SectionPlane,
  type ViewMode,
} from '@/src/stores/useViewerStore';
import type { SessionDetail } from '@/src/types/api';

type Status = 'loading' | 'compiling' | 'ready' | 'error';

interface ModelStats {
  triangles: number;
  size: [number, number, number];
}

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'xray', label: 'X-Ray' },
  { id: 'wireframe', label: 'Wire' },
  { id: 'ghosted', label: 'Ghost' },
];

const SECTION_PLANES: { id: SectionPlane; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'xy', label: 'XY' },
  { id: 'yz', label: 'YZ' },
  { id: 'zx', label: 'ZX' },
];

const CAMERA_PRESETS: CameraPreset[] = ['iso', 'top', 'front', 'right', 'left', 'back', 'bottom'];
const EXPORT_FORMATS: (ExportFormat | 'stl' | 'scad')[] = ['stl', 'step', '3mf', 'dxf', 'gcode', 'scad'];

export default function ViewerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const canvasRef = useRef<ThreeCanvasHandle>(null);

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [stlFile, setStlFile] = useState<File | null>(null);
  const [stats, setStats] = useState<ModelStats | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [showSheet, setShowSheet] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const viewMode = useViewerStore((s) => s.viewMode);
  const setViewMode = useViewerStore((s) => s.setViewMode);
  const materialPreset = useViewerStore((s) => s.materialPreset);
  const setMaterialPreset = useViewerStore((s) => s.setMaterialPreset);
  const sectionPlane = useViewerStore((s) => s.sectionPlane);
  const setSectionPlane = useViewerStore((s) => s.setSectionPlane);
  const sectionOffset = useViewerStore((s) => s.sectionOffset);
  const setSectionOffset = useViewerStore((s) => s.setSectionOffset);
  const measureMode = useViewerStore((s) => s.measureMode);
  const setMeasureMode = useViewerStore((s) => s.setMeasureMode);
  const measurePoints = useViewerStore((s) => s.measurePoints);
  const clearMeasurement = useViewerStore((s) => s.clearMeasurement);
  const showGrid = useViewerStore((s) => s.showGrid);
  const toggleGrid = useViewerStore((s) => s.toggleGrid);
  const showAxes = useViewerStore((s) => s.showAxes);
  const toggleAxes = useViewerStore((s) => s.toggleAxes);
  const autoRotate = useViewerStore((s) => s.autoRotate);
  const setAutoRotate = useViewerStore((s) => s.setAutoRotate);

  // Session loading is async and the screen can unmount mid-way; this ref
  // lets in-flight work bail out instead of updating an unmounted screen.
  const loadIdRef = useRef(0);

  const loadModel = useCallback(async () => {
    if (!sessionId) return;
    const loadId = ++loadIdRef.current;
    const isCurrent = () => loadId === loadIdRef.current;

    setStatus('loading');
    setError('');
    try {
      const detail = await getSession(sessionId);
      if (!isCurrent()) return;
      setSession(detail);

      let buffer: ArrayBuffer;
      if (detail.has_stl) {
        buffer = await downloadStl(sessionId);
      } else {
        // The backend only stores OpenSCAD code (the web app compiles it in
        // the browser), so ask the server to compile it for us.
        if (!detail.scad_code) throw new Error('This session has no model code to display.');
        setStatus('compiling');
        const compiled = await executeCode(detail.scad_code);
        if (!isCurrent()) return;
        buffer = await downloadBinary(compiled.stl_url);
      }
      if (!isCurrent()) return;

      const parsed = parseSTL(buffer);
      const processed = processSTLGeometry(parsed.positions, parsed.normals);
      const size = processed.boundingBox?.getSize(new THREE.Vector3());

      setStlFile(writeCacheFile(`model_${sessionId}.stl`, new Uint8Array(buffer)));
      setStats({ triangles: parsed.triangleCount, size: size ? [size.x, size.y, size.z] : [0, 0, 0] });
      setGeometry(processed);
      setStatus('ready');
    } catch (err) {
      if (!isCurrent()) return;
      setError(getApiErrorMessage(err, 'Failed to load model'));
      setStatus('error');
    }
  }, [sessionId]);

  useEffect(() => {
    loadModel();
    return () => {
      loadIdRef.current += 1;
    };
  }, [loadModel]);

  // Measurement and section tools are per-session; don't leak them into the next model.
  useEffect(() => {
    return () => {
      setMeasureMode(false);
      setSectionPlane('none');
    };
  }, [setMeasureMode, setSectionPlane]);

  const handleExport = async (format: ExportFormat | 'stl' | 'scad') => {
    if (!sessionId) return;
    setShowSheet(false);
    setExporting(format);
    try {
      if (format === 'scad') {
        await Clipboard.setStringAsync(await downloadScad(sessionId));
        Alert.alert('Copied', 'OpenSCAD source copied to clipboard');
      } else {
        if (!stlFile) throw new Error('Model is not loaded yet');
        await exportModel(sessionId, format, stlFile);
      }
    } catch (err) {
      Alert.alert('Export Failed', getApiErrorMessage(err, `Failed to export ${format.toUpperCase()}`));
    } finally {
      setExporting(null);
    }
  };

  const handleDelete = () => {
    if (!sessionId) return;
    setShowSheet(false);
    Alert.alert('Delete Session', 'Are you sure? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteSession(sessionId);
            router.back();
          } catch (err) {
            Alert.alert('Error', getApiErrorMessage(err, 'Failed to delete session'));
          }
        },
      },
    ]);
  };

  const measuredDistance = (() => {
    if (measurePoints.length !== 2) return null;
    const [a, b] = measurePoints;
    return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  })();

  const title = session?.description || 'Untitled session';
  const statusLabel = status === 'compiling' ? 'Compiling on server...' : status === 'loading' ? 'Loading...' : status === 'ready' ? 'Ready' : 'Error';

  const renderToolbar = () => (
    <View style={[styles.toolbar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolbarContent}>
        <View style={styles.segmented}>
          {VIEW_MODES.map((mode) => (
            <TouchableOpacity
              key={mode.id}
              style={[styles.segment, viewMode === mode.id && styles.segmentActive]}
              onPress={() => setViewMode(mode.id)}
            >
              <Text style={[styles.segmentText, viewMode === mode.id && styles.segmentTextActive]}>{mode.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.segmented}>
          <Ionicons name="cut-outline" size={16} color="#6b7280" style={styles.segmentIcon} />
          {SECTION_PLANES.map((plane) => (
            <TouchableOpacity
              key={plane.id}
              style={[styles.segment, sectionPlane === plane.id && styles.segmentActive]}
              onPress={() => setSectionPlane(plane.id)}
            >
              <Text style={[styles.segmentText, sectionPlane === plane.id && styles.segmentTextActive]}>{plane.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={[styles.toolButton, measureMode && styles.toolButtonActive]} onPress={() => setMeasureMode(!measureMode)}>
          <Ionicons name="resize-outline" size={18} color={measureMode ? '#3b82f6' : '#d1d5db'} />
          <Text style={[styles.toolButtonText, measureMode && styles.toolButtonTextActive]}>Measure</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.toolButton, showGrid && styles.toolButtonActive]} onPress={toggleGrid}>
          <Ionicons name="grid-outline" size={18} color={showGrid ? '#3b82f6' : '#d1d5db'} />
          <Text style={[styles.toolButtonText, showGrid && styles.toolButtonTextActive]}>Grid</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.toolButton, showAxes && styles.toolButtonActive]} onPress={toggleAxes}>
          <Ionicons name="git-branch-outline" size={18} color={showAxes ? '#3b82f6' : '#d1d5db'} />
          <Text style={[styles.toolButtonText, showAxes && styles.toolButtonTextActive]}>Axes</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.toolButton, autoRotate && styles.toolButtonActive]} onPress={() => setAutoRotate(!autoRotate)}>
          <Ionicons name="sync-outline" size={18} color={autoRotate ? '#3b82f6' : '#d1d5db'} />
          <Text style={[styles.toolButtonText, autoRotate && styles.toolButtonTextActive]}>Rotate</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toolButton} onPress={() => canvasRef.current?.fitToModel()}>
          <Ionicons name="scan-outline" size={18} color="#d1d5db" />
          <Text style={styles.toolButtonText}>Fit</Text>
        </TouchableOpacity>
      </ScrollView>

      {sectionPlane !== 'none' && (
        <View style={styles.sliderRow}>
          <Text style={styles.sliderLabel}>Cut {(sectionOffset * 100).toFixed(0)}%</Text>
          <Slider
            style={styles.slider}
            value={sectionOffset}
            onValueChange={setSectionOffset}
            minimumValue={-1}
            maximumValue={1}
            step={0.01}
            minimumTrackTintColor="#3b82f6"
            maximumTrackTintColor="#374151"
            thumbTintColor="#3b82f6"
          />
        </View>
      )}
    </View>
  );

  const renderSheet = () => (
    <Modal visible={showSheet} animationType="slide" transparent onRequestClose={() => setShowSheet(false)}>
      <TouchableOpacity style={styles.modalBackdrop} onPress={() => setShowSheet(false)} activeOpacity={1}>
        <TouchableOpacity style={styles.bottomSheet} activeOpacity={1}>
          <View style={styles.bottomSheetHandle}>
            <View style={styles.handleBar} />
          </View>
          <ScrollView contentContainerStyle={[styles.bottomSheetContent, { paddingBottom: Math.max(insets.bottom, 24) }]}>
            <View style={styles.infoSection}>
              <Text style={styles.infoTitle}>Model Info</Text>
              <View style={styles.infoGrid}>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Source</Text>
                  <Text style={styles.infoValue}>{session?.has_stl ? 'Stored STL' : 'Compiled from OpenSCAD'}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Triangles</Text>
                  <Text style={styles.infoValue}>{stats ? stats.triangles.toLocaleString() : '–'}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Size (mm)</Text>
                  <Text style={styles.infoValue}>{stats ? stats.size.map((v) => v.toFixed(1)).join(' × ') : '–'}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Created</Text>
                  <Text style={styles.infoValue}>{session?.created_at ? new Date(session.created_at).toLocaleDateString() : '–'}</Text>
                </View>
              </View>
            </View>

            <View style={styles.infoSection}>
              <Text style={styles.infoTitle}>Material</Text>
              <View style={styles.optionGrid}>
                {(Object.keys(MATERIAL_PRESETS) as MaterialPreset[]).map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={[styles.materialOption, materialPreset === preset && styles.optionActive]}
                    onPress={() => setMaterialPreset(preset)}
                  >
                    <View style={[styles.materialSwatch, { backgroundColor: `#${MATERIAL_PRESETS[preset].color.toString(16).padStart(6, '0')}` }]} />
                    <Text style={[styles.optionText, materialPreset === preset && styles.optionTextActive]}>{MATERIAL_PRESETS[preset].name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.infoSection}>
              <Text style={styles.infoTitle}>Camera</Text>
              <View style={styles.optionGrid}>
                {CAMERA_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={styles.optionButton}
                    onPress={() => {
                      canvasRef.current?.setCameraPreset(preset);
                      setShowSheet(false);
                    }}
                  >
                    <Text style={styles.optionText}>{preset.charAt(0).toUpperCase() + preset.slice(1)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.infoSection}>
              <Text style={styles.infoTitle}>Export</Text>
              <View style={styles.optionGrid}>
                {EXPORT_FORMATS.map((format) => (
                  <TouchableOpacity
                    key={format}
                    style={[styles.optionButton, styles.exportButton]}
                    onPress={() => handleExport(format)}
                    disabled={status !== 'ready'}
                  >
                    <Text style={styles.optionText}>{format === 'scad' ? 'Copy SCAD' : format.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.exportHint}>STEP, 3MF, DXF and G-code are converted by the server from the mesh.</Text>
            </View>

            <View style={styles.infoSection}>
              <TouchableOpacity style={styles.dangerButton} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={20} color="#ef4444" />
                <Text style={styles.dangerButtonText}>Delete Session</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.canvas}>
        <ThreeCanvas ref={canvasRef} geometry={geometry} />
      </View>

      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconButton} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TouchableOpacity>
        <View style={styles.sessionInfo}>
          <Text style={styles.sessionName} numberOfLines={1}>{title}</Text>
          <Text style={styles.sessionStatus}>{statusLabel}</Text>
        </View>
        <TouchableOpacity onPress={() => setShowSheet(true)} style={styles.iconButton} hitSlop={8} disabled={status === 'loading'}>
          <Ionicons name="ellipsis-horizontal" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {measureMode && (
        <View style={styles.measurementOverlay}>
          <View style={styles.measurementCard}>
            <View style={styles.measurementText}>
              <Text style={styles.measurementLabel}>{measuredDistance === null ? `Tap ${2 - measurePoints.length} point${measurePoints.length === 1 ? '' : 's'} on the model` : 'Distance'}</Text>
              {measuredDistance !== null && <Text style={styles.measurementValue}>{measuredDistance.toFixed(2)} mm</Text>}
            </View>
            <TouchableOpacity onPress={clearMeasurement} hitSlop={8}>
              <Ionicons name="refresh-outline" size={20} color="#9ca3af" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {status === 'ready' && renderToolbar()}

      {(status === 'loading' || status === 'compiling') && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#3b82f6" />
          <Text style={styles.loadingText}>{status === 'compiling' ? 'Compiling OpenSCAD on the server...' : 'Loading model...'}</Text>
        </View>
      )}

      {status === 'error' && (
        <View style={styles.loadingOverlay}>
          <Ionicons name="alert-circle-outline" size={40} color="#ef4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadModel}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {exporting !== null && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#3b82f6" />
          <Text style={styles.loadingText}>Exporting {exporting.toUpperCase()}...</Text>
        </View>
      )}

      {renderSheet()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  canvas: {
    ...StyleSheet.absoluteFill,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(10, 10, 15, 0.85)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  sessionInfo: {
    flex: 1,
    minWidth: 0,
  },
  sessionName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
  },
  sessionStatus: {
    fontSize: 11,
    color: '#9ca3af',
    marginTop: 2,
  },
  measurementOverlay: {
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  measurementCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(10, 10, 15, 0.92)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
  },
  measurementText: {
    flex: 1,
  },
  measurementLabel: {
    fontSize: 12,
    color: '#9ca3af',
  },
  measurementValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
  },
  toolbar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(10, 10, 15, 0.9)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    paddingTop: 10,
  },
  toolbarContent: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  segmented: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: '#1f2937',
  },
  segmentIcon: {
    marginHorizontal: 6,
  },
  segment: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 7,
  },
  segmentActive: {
    backgroundColor: '#3b82f6',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#9ca3af',
  },
  segmentTextActive: {
    color: '#fff',
  },
  toolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#111827',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1f2937',
  },
  toolButtonActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderColor: '#3b82f6',
  },
  toolButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#d1d5db',
  },
  toolButtonTextActive: {
    color: '#3b82f6',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sliderLabel: {
    fontSize: 12,
    color: '#9ca3af',
    width: 72,
  },
  slider: {
    flex: 1,
    height: 32,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    padding: 24,
    backgroundColor: 'rgba(10, 10, 15, 0.85)',
  },
  loadingText: {
    color: '#9ca3af',
    fontSize: 15,
    textAlign: 'center',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 15,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: '#1f2937',
    maxHeight: '85%',
  },
  bottomSheetHandle: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#374151',
  },
  bottomSheetContent: {
    paddingHorizontal: 20,
  },
  infoSection: {
    marginBottom: 24,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  infoItem: {
    flexBasis: '45%',
    flexGrow: 1,
  },
  infoLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1f2937',
  },
  exportButton: {
    minWidth: '30%',
    alignItems: 'center',
  },
  materialOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1f2937',
  },
  optionActive: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  materialSwatch: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#374151',
  },
  optionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#d1d5db',
  },
  optionTextActive: {
    color: '#3b82f6',
  },
  exportHint: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 10,
  },
  dangerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  dangerButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ef4444',
  },
});
