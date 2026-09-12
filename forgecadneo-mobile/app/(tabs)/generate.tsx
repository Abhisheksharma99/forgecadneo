import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiErrorMessage, isApiStatus } from '@/src/api/client';
import { createFromPrompt, generateFromDrawing, getModels, type LocalFile } from '@/src/api/generation';
import { getBalance } from '@/src/api/credits';
import type { AIModel, CreditBalance } from '@/src/types/api';

type GenerationType = 'text' | 'drawing';

export default function GenerateScreen() {
  const router = useRouter();
  const { byok } = useAuth();
  const [prompt, setPrompt] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [models, setModels] = useState<AIModel[]>([]);
  const [creditBalance, setCreditBalance] = useState<CreditBalance | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingModels, setIsLoadingModels] = useState(true);
  const [error, setError] = useState('');
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [referenceFile, setReferenceFile] = useState<LocalFile | null>(null);
  const [generationType, setGenerationType] = useState<GenerationType>('text');

  const byokActive = byok?.active ?? false;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await getModels();
        if (cancelled) return;
        setModels(response.models);
        setSelectedModel((current) => current || response.default);
      } catch (err) {
        if (!cancelled) setError(getApiErrorMessage(err, 'Failed to load models'));
      } finally {
        if (!cancelled) setIsLoadingModels(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Credits change after every generation, so refresh whenever the tab is shown.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getBalance()
        .then((balance) => {
          if (!cancelled) setCreditBalance(balance);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const outOfCredits = creditBalance !== null && creditBalance.remaining <= 0 && !byokActive;

  const handleGenerate = async () => {
    const trimmedPrompt = prompt.trim();
    if (generationType === 'text' && !trimmedPrompt) {
      setError('Please describe what you want to build');
      return;
    }
    if (generationType === 'drawing' && !referenceFile) {
      setError('Please add a reference drawing');
      return;
    }
    if (outOfCredits) {
      setError('Insufficient credits. Please upgrade your plan.');
      router.push('/pricing');
      return;
    }

    setError('');
    setIsGenerating(true);
    try {
      const model = selectedModel || undefined;
      const result =
        generationType === 'drawing' && referenceFile
          ? trimmedPrompt
            ? await createFromPrompt(trimmedPrompt, model, referenceFile)
            : await generateFromDrawing(referenceFile, model)
          : await createFromPrompt(trimmedPrompt, model);

      if (!result.success) {
        setError(result.message || 'Generation failed. Please try again.');
        return;
      }
      router.push({ pathname: '/viewer/[sessionId]', params: { sessionId: result.session_id } });
    } catch (err) {
      if (isApiStatus(err, 402)) {
        setError('Insufficient credits or this model requires a paid plan.');
        router.push('/pricing');
      } else {
        setError(getApiErrorMessage(err, 'Generation failed. Please try again.'));
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const useAsset = (uri: string, name: string | null | undefined, mimeType: string | null | undefined) => {
    const fallbackName = uri.split('/').pop() ?? 'drawing.jpg';
    setReferenceFile({ uri, name: name ?? fallbackName, type: mimeType ?? 'image/jpeg' });
    setGenerationType('drawing');
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) useAsset(asset.uri, asset.fileName, asset.mimeType);
  };

  const pickFromCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Camera permission is required to capture a drawing');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) useAsset(asset.uri, asset.fileName, asset.mimeType);
  };

  const pickDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset) useAsset(asset.uri, asset.name, asset.mimeType);
  };

  const clearReferenceFile = () => setReferenceFile(null);

  const getTierColor = (tier: AIModel['cost_tier']) => {
    switch (tier) {
      case 'free':
        return '#22c55e';
      case 'cheap':
        return '#f59e0b';
      case 'premium':
        return '#ef4444';
    }
  };

  const selectedModelName = models.find((m) => m.id === selectedModel)?.name;
  const isPdf = referenceFile?.type === 'application/pdf';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Generate</Text>
            <TouchableOpacity onPress={() => router.push('/pricing')} style={styles.creditBadge}>
              <Ionicons name="flash" size={16} color="#f59e0b" />
              <Text style={styles.creditText}>
                {byokActive ? 'BYOK' : `${creditBalance?.remaining ?? '–'} / ${creditBalance?.total_credits ?? '–'}`}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.typeSelector}>
            <TouchableOpacity
              style={[styles.typeButton, generationType === 'text' && styles.typeButtonActive]}
              onPress={() => setGenerationType('text')}
            >
              <Text style={[styles.typeButtonText, generationType === 'text' && styles.typeButtonTextActive]}>Text Prompt</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.typeButton, generationType === 'drawing' && styles.typeButtonActive]}
              onPress={() => setGenerationType('drawing')}
            >
              <Text style={[styles.typeButtonText, generationType === 'drawing' && styles.typeButtonTextActive]}>From Drawing</Text>
            </TouchableOpacity>
          </View>

          {generationType === 'drawing' && (
            <View style={styles.referenceImageContainer}>
              {referenceFile ? (
                <View style={styles.referenceImageWrapper}>
                  {isPdf ? (
                    <View style={[styles.referenceImage, styles.pdfPlaceholder]}>
                      <Ionicons name="document-text" size={40} color="#9ca3af" />
                      <Text style={styles.pdfName} numberOfLines={1}>{referenceFile.name}</Text>
                    </View>
                  ) : (
                    <Image source={{ uri: referenceFile.uri }} style={styles.referenceImage} resizeMode="cover" />
                  )}
                  <TouchableOpacity onPress={clearReferenceFile} style={styles.clearImageButton}>
                    <Ionicons name="close" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity onPress={pickImage} style={styles.addImageButton}>
                  <Ionicons name="add" size={32} color="#6b7280" />
                  <Text style={styles.addImageText}>Add Reference Drawing</Text>
                </TouchableOpacity>
              )}
              <View style={styles.imageActions}>
                <TouchableOpacity onPress={pickFromCamera} style={styles.actionButton}>
                  <Ionicons name="camera" size={20} color="#3b82f6" />
                  <Text style={styles.actionText}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={pickImage} style={styles.actionButton}>
                  <Ionicons name="images" size={20} color="#3b82f6" />
                  <Text style={styles.actionText}>Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={pickDocument} style={styles.actionButton}>
                  <Ionicons name="document" size={20} color="#3b82f6" />
                  <Text style={styles.actionText}>Files</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.promptSection}>
            <Text style={styles.sectionLabel}>{generationType === 'drawing' ? 'Additional instructions (optional)' : 'Describe your design'}</Text>
            <TextInput
              style={styles.promptInput}
              value={prompt}
              onChangeText={setPrompt}
              placeholder="e.g., A parametric gear with 24 teeth, 5mm module, 10mm bore..."
              placeholderTextColor="#6b7280"
              multiline
              numberOfLines={5}
              textAlignVertical="top"
            />
            <Text style={styles.promptHint}>Be specific about dimensions, features, and constraints.</Text>
          </View>

          <View style={styles.modelSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>AI Model</Text>
              {isLoadingModels ? (
                <ActivityIndicator size="small" color="#6b7280" />
              ) : (
                <TouchableOpacity onPress={() => setShowModelPicker(true)} style={styles.modelSelector}>
                  <Text style={styles.modelSelectorText} numberOfLines={1}>{selectedModelName ?? 'Select model...'}</Text>
                  <Ionicons name="chevron-down" size={20} color="#6b7280" />
                </TouchableOpacity>
              )}
            </View>

            {byokActive && (
              <View style={styles.byokBadge}>
                <Ionicons name="key" size={14} color="#22c55e" />
                <Text style={styles.byokText}>Using your OpenRouter key (all models unlocked)</Text>
              </View>
            )}
          </View>

          {error ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.generateButton, (isGenerating || outOfCredits) && styles.buttonDisabled]}
            onPress={handleGenerate}
            disabled={isGenerating || outOfCredits}
            activeOpacity={0.8}
          >
            {isGenerating ? (
              <View style={styles.buttonContent}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.generateButtonText}>Generating... this can take a few minutes</Text>
              </View>
            ) : (
              <View style={styles.buttonContent}>
                <Ionicons name="sparkles" size={24} color="#fff" />
                <Text style={styles.generateButtonText}>Generate</Text>
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.tipsContainer}>
            <Text style={styles.tipsTitle}>Tips for better results:</Text>
            {[
              'Include specific dimensions (mm, cm, inches)',
              'Mention features: holes, fillets, threads, chamfers',
              'Specify manufacturing method: 3D print, CNC, injection molding',
              'Reference drawings help with complex geometries',
            ].map((tip) => (
              <View key={tip} style={styles.tipRow}>
                <Ionicons name="checkmark-circle" size={18} color="#22c55e" />
                <Text style={styles.tipText}>{tip}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        <Modal visible={showModelPicker} animationType="slide" transparent onRequestClose={() => setShowModelPicker(false)}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowModelPicker(false)}>
            <TouchableOpacity style={styles.modalContent} activeOpacity={1}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Select AI Model</Text>
                <TouchableOpacity onPress={() => setShowModelPicker(false)}>
                  <Ionicons name="close" size={28} color="#6b7280" />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.modalList}>
                {models.map((model) => {
                  const isSelected = selectedModel === model.id;
                  const disabled = model.locked || !model.available;
                  return (
                    <TouchableOpacity
                      key={model.id}
                      style={[styles.modelOption, isSelected && styles.modelOptionSelected, disabled && styles.modelOptionDisabled]}
                      onPress={() => {
                        setSelectedModel(model.id);
                        setShowModelPicker(false);
                      }}
                      disabled={disabled}
                    >
                      <View style={styles.modelOptionLeft}>
                        <View style={[styles.tierBadge, { backgroundColor: getTierColor(model.cost_tier) }]}>
                          <Text style={styles.tierBadgeText}>{model.cost_tier.toUpperCase()}</Text>
                        </View>
                        <View style={styles.modelInfo}>
                          <Text style={[styles.modelName, isSelected && styles.modelNameSelected]}>{model.name}</Text>
                          {model.best_for.length > 0 && (
                            <Text style={styles.modelDesc}>Best for {model.best_for.map((task) => task.replace(/_/g, ' ')).join(', ')}</Text>
                          )}
                        </View>
                      </View>
                      <View style={styles.modelOptionRight}>
                        {model.supports_vision && (
                          <View style={styles.visionBadge}>
                            <Ionicons name="eye" size={14} color="#3b82f6" />
                            <Text style={styles.visionText}>Vision</Text>
                          </View>
                        )}
                        {isSelected && <Ionicons name="checkmark" size={24} color="#3b82f6" />}
                        {model.locked && <Ionicons name="lock-closed" size={20} color="#6b7280" />}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 16,
    paddingBottom: 100,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
  },
  creditBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  creditText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#f59e0b',
  },
  typeSelector: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 4,
    marginBottom: 24,
  },
  typeButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  typeButtonActive: {
    backgroundColor: '#3b82f6',
  },
  typeButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#9ca3af',
  },
  typeButtonTextActive: {
    color: '#fff',
  },
  referenceImageContainer: {
    marginBottom: 24,
  },
  referenceImageWrapper: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
  },
  referenceImage: {
    width: '100%',
    height: 200,
    borderRadius: 12,
  },
  pdfPlaceholder: {
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  pdfName: {
    color: '#9ca3af',
    fontSize: 13,
  },
  clearImageButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 20,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addImageButton: {
    borderWidth: 2,
    borderColor: '#374151',
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 32,
    alignItems: 'center',
    backgroundColor: '#111827',
  },
  addImageText: {
    marginTop: 12,
    fontSize: 16,
    color: '#6b7280',
  },
  imageActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 12,
    paddingHorizontal: 4,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#111827',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3b82f6',
  },
  promptSection: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d1d5db',
    marginBottom: 10,
  },
  promptInput: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#fff',
    minHeight: 140,
  },
  promptHint: {
    fontSize: 13,
    color: '#6b7280',
    marginTop: 8,
    fontStyle: 'italic',
  },
  modelSection: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modelSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
  },
  modelSelectorText: {
    fontSize: 15,
    color: '#d1d5db',
    maxWidth: 200,
  },
  byokBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.3)',
  },
  byokText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#22c55e',
  },
  errorContainer: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 14,
    textAlign: 'center',
  },
  generateButton: {
    backgroundColor: '#3b82f6',
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  generateButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#fff',
  },
  tipsContainer: {
    marginTop: 32,
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: '#1f2937',
  },
  tipsTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#d1d5db',
    marginBottom: 16,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  tipText: {
    fontSize: 14,
    color: '#9ca3af',
    flex: 1,
    lineHeight: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalContent: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#374151',
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#374151',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  modalList: {
    maxHeight: 400,
  },
  modelOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1f2937',
  },
  modelOptionSelected: {
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  modelOptionDisabled: {
    opacity: 0.5,
  },
  modelOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  tierBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tierBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
  modelInfo: {
    flex: 1,
  },
  modelName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  modelNameSelected: {
    color: '#3b82f6',
  },
  modelDesc: {
    fontSize: 13,
    color: '#9ca3af',
    marginTop: 2,
  },
  modelOptionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  visionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    borderRadius: 10,
  },
  visionText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3b82f6',
  },
});
