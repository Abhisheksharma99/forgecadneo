/**
 * CAM workspace — the shop's tool library, and G-code generated against it.
 *
 * Two halves, deliberately in this order: a library has to exist before any
 * toolpath can be produced, so the tab defaults there until one does.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Wrench, Cpu } from 'lucide-react';
import toast from 'react-hot-toast';
import { camAPI, type CamCapabilities, type ToolLibrary } from '../../api/cam';
import ToolLibraryPanel from './ToolLibraryPanel';
import GcodePanel from './GcodePanel';
import { headingStyle, monoStyle } from './ui';

type Tab = 'library' | 'gcode';

const LAST_LIBRARY_KEY = 'forgecad.cam.lastLibrary';

export default function CamPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('library');
  const [libraries, setLibraries] = useState<ToolLibrary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<CamCapabilities | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLibraries = useCallback(async () => {
    try {
      const libs = await camAPI.listLibraries();
      setLibraries(libs);
      setActiveId((current) => {
        if (current && libs.some((l) => l.id === current)) return current;
        const remembered = safeGet(LAST_LIBRARY_KEY);
        if (remembered && libs.some((l) => l.id === remembered)) return remembered;
        return libs.find((l) => l.is_default)?.id ?? libs[0]?.id ?? null;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load tool libraries');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [caps] = await Promise.allSettled([camAPI.capabilities(), loadLibraries()]);
      if (cancelled) return;
      if (caps.status === 'fulfilled') setCapabilities(caps.value);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [loadLibraries]);

  // Once a library exists there is something to cut with, so open on G-code.
  useEffect(() => {
    if (!loading && libraries.length > 0 && libraries.some((l) => l.tool_count > 0)) {
      setTab('gcode');
    }
  }, [loading, libraries]);

  const selectLibrary = useCallback((id: string) => {
    setActiveId(id);
    safeSet(LAST_LIBRARY_KEY, id);
  }, []);

  const activeLibrary = useMemo(
    () => libraries.find((l) => l.id === activeId) ?? null,
    [libraries, activeId]
  );

  return (
    <div className="min-h-screen bg-[var(--bg-root)] relative grain-overlay">
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      <header className="sticky top-0 z-50 glass">
        <div className="max-w-4xl mx-auto px-6">
          <div className="flex items-center h-16 gap-4">
            <button
              onClick={() => navigate('/dashboard')}
              className="flex items-center gap-1.5 text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Dashboard
            </button>
            <h1
              className="text-[15px] font-semibold text-[var(--text-primary)]"
              style={headingStyle}
            >
              CAM
            </h1>
            {activeLibrary && (
              <span
                className="hidden sm:inline text-[11px] text-[var(--text-subtle)]"
                style={monoStyle}
              >
                {activeLibrary.name} · {activeLibrary.tool_count} tools
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="relative max-w-4xl mx-auto px-6 py-8">
        <div className="flex gap-2 mb-6">
          <TabButton
            active={tab === 'library'}
            onClick={() => setTab('library')}
            icon={Wrench}
            label="Tool library"
          />
          <TabButton
            active={tab === 'gcode'}
            onClick={() => setTab('gcode')}
            icon={Cpu}
            label="Drawing → G-code"
          />
        </div>

        {loading ? (
          <p className="py-16 text-center text-sm text-[var(--text-muted)]">Loading…</p>
        ) : tab === 'library' ? (
          <ToolLibraryPanel
            libraries={libraries}
            activeLibrary={activeLibrary}
            onSelectLibrary={selectLibrary}
            onLibrariesChanged={loadLibraries}
            toolTypes={capabilities?.tool_types ?? []}
            toolMaterials={capabilities?.tool_materials ?? []}
            materials={capabilities?.materials ?? []}
          />
        ) : (
          <GcodePanel library={activeLibrary} capabilities={capabilities} />
        )}
      </main>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm transition-colors ${
        active
          ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]'
          : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
      }`}
      style={headingStyle}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}

/** localStorage is unavailable in private windows and blocked-cookie setups. */
function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* a remembered selection is a convenience, never load-bearing */
  }
}
