/**
 * FileUploadZone -- Drag-and-drop upload for STL/STEP files.
 * Shown when no file is loaded in the CAD viewer.
 */
import { useState, useCallback, useRef } from 'react';
import { Upload, FileBox, ArrowRight, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface FileUploadZoneProps {
  onFileSelected: (file: File) => void;
  loading: boolean;
}

export function FileUploadZone({ onFileSelected, loading }: FileUploadZoneProps) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      const file = e.dataTransfer.files?.[0];
      if (file) onFileSelected(file);
    },
    [onFileSelected],
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-4 md:px-6 py-3 md:py-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 md:gap-3 cursor-pointer" onClick={() => navigate('/')}>
          <div className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-gradient-to-br from-[var(--accent)] to-[var(--accent-deep)] flex items-center justify-center">
            <FileBox className="w-3.5 h-3.5 md:w-4 md:h-4 text-black" />
          </div>
          <div>
            <h1
              className="text-sm font-bold text-[var(--text-primary)]"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              ForgeCad Neo
            </h1>
            <span className="text-[10px] text-[var(--text-muted)] hidden sm:block" style={{ fontFamily: 'var(--font-mono)' }}>
              Free CAD Viewer
            </span>
          </div>
        </div>
        <button
          onClick={() => navigate('/signup')}
          className="flex items-center gap-1.5 md:gap-2 px-3 md:px-4 py-1.5 md:py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-deep)] text-xs md:text-sm font-semibold text-black hover:brightness-110 transition-all"
        >
          <Sparkles className="w-3 h-3 md:w-3.5 md:h-3.5" />
          <span className="hidden sm:inline">Try AI Generation</span>
          <span className="sm:hidden">AI Gen</span>
        </button>
      </header>

      {/* Upload area */}
      <div className="flex-1 flex items-center justify-center p-4 md:p-6">
        <div className="w-full max-w-2xl">
          {/* Hero text */}
          <div className="text-center mb-6 md:mb-8">
            <h2
              className="text-2xl md:text-4xl font-bold text-[var(--text-primary)] mb-2 md:mb-3"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              View & Edit CAD Files
              <span className="text-[var(--accent)]"> Online</span>
            </h2>
            <p className="text-[var(--text-secondary)] text-sm md:text-base max-w-md mx-auto">
              Open STL and STEP files directly in your browser. No software installation needed.
            </p>
          </div>

          {/* Drop zone */}
          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            className={`relative group cursor-pointer rounded-2xl border-2 border-dashed transition-all duration-300 p-8 md:p-12 text-center ${
              dragActive
                ? 'border-[var(--accent)] bg-[var(--accent)]/5 scale-[1.02]'
                : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-white/[0.02]'
            } ${loading ? 'pointer-events-none opacity-60' : ''}`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".stl,.step,.stp"
              onChange={handleInputChange}
              className="hidden"
            />

            {loading ? (
              <div className="flex flex-col items-center gap-4">
                <div className="w-12 h-12 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-[var(--text-secondary)]">Processing your file...</p>
              </div>
            ) : (
              <>
                <div
                  className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-5 transition-all ${
                    dragActive
                      ? 'bg-[var(--accent)]/20 text-[var(--accent)]'
                      : 'bg-white/[0.05] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] group-hover:bg-white/[0.08]'
                  }`}
                >
                  <Upload className="w-7 h-7" />
                </div>
                <p className="text-base font-medium text-[var(--text-primary)] mb-1">
                  Drop your CAD file here
                </p>
                <p className="text-sm text-[var(--text-muted)] mb-4">
                  or <span className="text-[var(--accent)] underline underline-offset-2">browse files</span>
                </p>
                <div className="flex items-center justify-center gap-3">
                  {['STL', 'STEP', 'STP'].map((ext) => (
                    <span
                      key={ext}
                      className="px-3 py-1 rounded-lg bg-white/[0.05] text-[10px] font-semibold text-[var(--text-muted)] border border-[var(--border-subtle)]"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      .{ext.toLowerCase()}
                    </span>
                  ))}
                  <span className="text-[10px] text-[var(--text-muted)]">up to 100MB</span>
                </div>
              </>
            )}
          </div>

          {/* Bottom CTA */}
          <div className="mt-6 md:mt-8 p-4 md:p-5 rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] flex flex-col sm:flex-row items-start sm:items-center gap-3 md:gap-4">
            <div className="p-2 md:p-2.5 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20 shrink-0">
              <Sparkles className="w-4 h-4 md:w-5 md:h-5 text-[var(--accent)]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--text-primary)]">Don't have a CAD file?</p>
              <p className="text-xs text-[var(--text-muted)]">
                Generate 3D models from text or sketches with AI.
              </p>
            </div>
            <button
              onClick={() => navigate('/signup')}
              className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.05] text-sm font-medium text-[var(--text-secondary)] hover:bg-white/[0.08] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-all w-full sm:w-auto justify-center"
            >
              Try Free <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
