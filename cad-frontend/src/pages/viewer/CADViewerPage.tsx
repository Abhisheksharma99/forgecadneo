/**
 * CADViewerPage -- Free public STL/STEP viewer & editor.
 * Marketing funnel for ForgeCad Neo.
 * Mobile responsive: sidebar becomes a bottom sheet on small screens.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { FileBox, Upload, Sparkles, Loader2, Wrench, X } from 'lucide-react';
import toast from 'react-hot-toast';

import { STLViewer } from '../../components/viewer/STLViewer';
import { FileUploadZone } from '../../components/cad-viewer/FileUploadZone';
import { EditorSidebar } from '../../components/cad-viewer/EditorSidebar';
import { LeadCaptureModal } from '../../components/cad-viewer/LeadCaptureModal';
import { useEditorStore } from '../../components/cad-viewer/useEditorStore';
import { useIsMobile } from '../../hooks/useIsMobile';
import { uploadFile, getStlUrl } from '../../api/viewerAPI';
import { SEO } from '../../components/SEO';

export default function CADViewerPage() {
  const session = useEditorStore((s) => s.session);
  const setSession = useEditorStore((s) => s.setSession);
  const stlUrl = useEditorStore((s) => s.stlUrl);
  const setStlUrl = useEditorStore((s) => s.setStlUrl);
  const loading = useEditorStore((s) => s.loading);
  const setLoading = useEditorStore((s) => s.setLoading);
  const reset = useEditorStore((s) => s.reset);
  const leadCaptured = useEditorStore((s) => s.leadCaptured);
  const setShowLeadModal = useEditorStore((s) => s.setShowLeadModal);
  const restoredFromStorage = useEditorStore((s) => s.restoredFromStorage);
  const clearRestoredFlag = useEditorStore((s) => s.clearRestoredFlag);

  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const leadTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);

  // Validate restored session — check that the backend session is still alive
  useEffect(() => {
    if (!restoredFromStorage || !session || !stlUrl) return;
    clearRestoredFlag();
    fetch(stlUrl, { method: 'HEAD' })
      .then((res) => {
        if (!res.ok) {
          toast.error('Previous session expired. Please re-upload your file.');
          reset();
        }
      })
      .catch(() => {
        toast.error('Could not restore previous session. Please re-upload.');
        reset();
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Warn before leaving when there's an active session
  useEffect(() => {
    if (!session) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [session]);

  const handleFileSelected = useCallback(async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['stl', 'step', 'stp'].includes(ext)) {
      toast.error('Please upload an STL or STEP file.');
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      toast.error('File too large (max 100MB).');
      return;
    }

    setLoading(true);
    try {
      const result = await uploadFile(file);
      setSession(result);
      setStlUrl(getStlUrl(result.session_id));
      toast.success(`Loaded ${result.filename}`);

      // Show lead capture after 15 seconds if not captured
      if (!leadCaptured) {
        leadTimerRef.current = setTimeout(() => {
          setShowLeadModal(true);
        }, 15000);
      }
    } catch (e: any) {
      toast.error(e.message || 'Failed to upload file');
    } finally {
      setLoading(false);
    }
  }, [setSession, setStlUrl, setLoading, leadCaptured, setShowLeadModal]);

  useEffect(() => {
    return () => {
      if (leadTimerRef.current) clearTimeout(leadTimerRef.current);
    };
  }, []);

  // No file loaded -- show upload zone
  if (!session) {
    return (
      <>
        <FileUploadZone onFileSelected={handleFileSelected} loading={loading} />
        <LeadCaptureModal />
      </>
    );
  }

  // File loaded -- show viewer + editor
  return (
    <div className="h-screen flex flex-col bg-[var(--bg-root)]">
      <SEO
        title="Free Online 3D CAD Viewer - STL & STEP Files"
        description="Free online 3D CAD file viewer. Upload and view STL, STEP, and IGES files directly in your browser. No software installation required."
        keywords="3D viewer, STL viewer, STEP viewer, CAD viewer online, free 3D viewer, IGES viewer, 3D file viewer"
        url="/viewer"
      />
      {/* Top bar — responsive */}
      <header className="flex items-center justify-between px-3 md:px-4 py-2 md:py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0 z-20">
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <div
            className="flex items-center gap-2 cursor-pointer shrink-0"
            onClick={() => navigate('/')}
          >
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#e8a23e] to-[#d4911a] flex items-center justify-center">
              <FileBox className="w-3.5 h-3.5 text-black" />
            </div>
            <span
              className="text-sm font-bold text-[var(--text-primary)] hidden md:block"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              ForgeCad Neo
            </span>
          </div>

          <div className="w-px h-5 bg-[var(--border-subtle)] hidden md:block" />

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-[var(--text-secondary)] truncate max-w-[120px] md:max-w-[200px]" title={session.filename}>
              {session.filename}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                session.is_step ? 'bg-emerald-500/10 text-emerald-400' : 'bg-blue-500/10 text-blue-400'
              }`}
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {session.is_step ? 'STEP' : 'STL'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".stl,.step,.stp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                reset();
                setTimeout(() => handleFileSelected(f), 50);
              }
            }}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] transition-all border border-[var(--border-subtle)]"
          >
            <Upload className="w-3 h-3" />
            <span className="hidden md:inline">Upload New</span>
          </button>
          <button
            onClick={() => navigate('/signup')}
            className="flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#e8a23e] to-[#d4911a] text-xs font-semibold text-black hover:brightness-110 transition-all"
          >
            <Sparkles className="w-3 h-3" />
            <span className="hidden sm:inline">AI Generate</span>
          </button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar — hidden on mobile */}
        {!isMobile && <EditorSidebar />}

        {/* Viewer */}
        <div className="flex-1 relative">
          {loading && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--bg-root)]/80 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 text-[#e8a23e] animate-spin" />
                <span className="text-sm text-[var(--text-muted)]">Processing...</span>
              </div>
            </div>
          )}
          {stlUrl && (
            <STLViewer
              stlUrl={stlUrl}
              showGrid={true}
              showAxes={true}
            />
          )}
        </div>
      </div>

      {/* Mobile: FAB + Editor Bottom Sheet */}
      {isMobile && createPortal(
        <>
          {/* FAB — bottom left */}
          {!mobileEditorOpen && (
            <button
              onClick={() => setMobileEditorOpen(true)}
              className="md:hidden flex w-12 h-12 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xl items-center justify-center active:scale-90 transition-transform"
              style={{ position: 'fixed', bottom: 20, left: 16, zIndex: 99998 }}
              title="Edit Tools"
            >
              <Wrench className="w-5 h-5 text-[#e8a23e]" />
            </button>
          )}

          {/* Bottom sheet */}
          {mobileEditorOpen && (
            <div
              className="md:hidden flex flex-col rounded-t-2xl border border-[var(--border-subtle)] bg-[var(--bg-root)] shadow-2xl overflow-hidden"
              style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 99998, height: '60vh', maxHeight: 'calc(100vh - 60px)' }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#e8a23e]/10 flex items-center justify-center">
                    <Wrench className="w-4 h-4 text-[#e8a23e]" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                      Edit Tools
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      {session.is_step ? 'STEP — Full editing' : 'STL — Limited'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setMobileEditorOpen(false)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable editor content */}
              <div className="flex-1 overflow-y-auto">
                <EditorSidebar />
              </div>
            </div>
          )}
        </>,
        document.body
      )}

      <LeadCaptureModal />
    </div>
  );
}
