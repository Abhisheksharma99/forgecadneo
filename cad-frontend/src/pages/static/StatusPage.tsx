/**
 * System status page — pings the backend health + export-capabilities
 * endpoints and renders live operational status for each service.
 */
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';
import { API_BASE } from '../../api/client';

type ServiceState = 'operational' | 'degraded' | 'down' | 'unknown';

interface Service {
  name: string;
  description: string;
  state: ServiceState;
}

const STATE_META: Record<ServiceState, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
  operational: { label: 'Operational', color: 'var(--status-success, #34d399)', Icon: CheckCircle2 },
  degraded: { label: 'Degraded', color: 'var(--status-warning, #fbbf24)', Icon: AlertTriangle },
  down: { label: 'Unavailable', color: 'var(--status-error, #f87171)', Icon: XCircle },
  unknown: { label: 'Unknown', color: 'var(--text-muted)', Icon: AlertTriangle },
};

export default function StatusPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [overall, setOverall] = useState<ServiceState>('unknown');
  const [loading, setLoading] = useState(true);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [healthRes, capsRes] = await Promise.allSettled([
        fetch(`${API_BASE}/api/hybrid/health`),
        fetch(`${API_BASE}/api/hybrid/export-capabilities`),
      ]);

      const health =
        healthRes.status === 'fulfilled' && healthRes.value.ok
          ? await healthRes.value.json()
          : null;
      const caps =
        capsRes.status === 'fulfilled' && capsRes.value.ok
          ? await capsRes.value.json()
          : null;

      const cap = health?.capabilities ?? {};
      const bool = (v: unknown): ServiceState => (v ? 'operational' : 'down');

      const list: Service[] = [
        {
          name: 'API',
          description: 'Core backend service',
          state: health?.status === 'operational' ? 'operational' : health ? 'degraded' : 'down',
        },
        {
          name: 'AI Model Generation',
          description: 'Natural-language → CAD via OpenRouter',
          state: bool(cap.ai_code_generation),
        },
        {
          name: 'Geometry Engine',
          description: 'OpenSCAD compilation',
          state: bool(cap.openscad_execution),
        },
        {
          name: 'STEP Export',
          description: 'B-Rep solid export (pythonOCC)',
          state: bool(cap.step_export ?? caps?.step),
        },
        {
          name: '3MF / DXF Export',
          description: 'Mesh container & 2D cut layouts',
          state: bool((caps?.['3mf'] ?? true) && (caps?.dxf ?? true)),
        },
        {
          name: 'G-code Slicing',
          description: 'Printer-ready slicing (optional)',
          state: caps ? (caps.gcode ? 'operational' : 'degraded') : 'unknown',
        },
        {
          name: '2D Drawing Generation (HLR)',
          description: 'STEP/STL → dimensioned engineering views (OpenCASCADE)',
          state: caps ? (caps.drawing ? 'operational' : 'degraded') : 'unknown',
        },
      ];

      setServices(list);
      const states = list.map((s) => s.state);
      setOverall(
        states.includes('down')
          ? 'down'
          : states.includes('degraded') || states.includes('unknown')
          ? 'degraded'
          : 'operational'
      );
    } catch {
      setServices([]);
      setOverall('down');
    } finally {
      setCheckedAt(new Date());
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);

  const overallMeta = STATE_META[overall];

  return (
    <StaticPageLayout title="System Status" subtitle="Live status of ForgeCadNeo services.">
      {/* Overall banner */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center justify-between gap-4 p-5 rounded-2xl glass border border-[var(--border-subtle)] mb-8"
        style={{ boxShadow: `0 0 60px -30px ${overallMeta.color}` }}
      >
        <div className="flex items-center gap-3">
          <overallMeta.Icon className="w-6 h-6" style={{ color: overallMeta.color }} />
          <div>
            <div className="text-lg font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>
              {overall === 'operational'
                ? 'All systems operational'
                : overall === 'down'
                ? 'Service disruption'
                : 'Partial degradation'}
            </div>
            {checkedAt && (
              <div className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Checked {checkedAt.toLocaleTimeString()}
              </div>
            )}
          </div>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </motion.div>

      {/* Service list */}
      <div className="space-y-3">
        {services.map((s, i) => {
          const meta = STATE_META[s.state];
          return (
            <motion.div
              key={s.name}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)]"
            >
              <div>
                <div className="text-sm font-medium text-[var(--text-primary)]">{s.name}</div>
                <div className="text-xs text-[var(--text-muted)]">{s.description}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.color }} />
                <span className="text-xs font-medium" style={{ color: meta.color }}>
                  {meta.label}
                </span>
              </div>
            </motion.div>
          );
        })}
        {!loading && services.length === 0 && (
          <div className="p-6 text-center text-sm text-[var(--text-muted)]">
            Unable to reach the status service.
          </div>
        )}
      </div>
    </StaticPageLayout>
  );
}
