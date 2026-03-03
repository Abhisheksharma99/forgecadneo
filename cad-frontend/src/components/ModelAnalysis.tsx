/**
 * ModelAnalysis — Side panel showing STL geometry analysis metrics.
 * Volume, surface area, bounding box, triangle count, manifold check, weight.
 */
import { useState } from 'react';
import type * as THREE from 'three';
import { useSTLAnalysis, MATERIAL_DENSITIES } from '../hooks/useSTLAnalysis';
import {
  Box,
  Ruler,
  Triangle,
  Shield,
  Scale,
  Scan,
} from 'lucide-react';

interface ModelAnalysisProps {
  geometry: THREE.BufferGeometry | null;
}

function formatNumber(n: number, decimals: number = 0): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return n.toLocaleString('en-US', { maximumFractionDigits: decimals });
  return n.toFixed(decimals);
}

export function ModelAnalysis({ geometry }: ModelAnalysisProps) {
  const [selectedMaterial, setSelectedMaterial] = useState('PLA');
  const { analysis, isAnalyzing } = useSTLAnalysis(geometry, selectedMaterial);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <Scan className="w-4 h-4 text-[var(--accent)]" />
          <span
            className="text-sm font-medium text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Model Analysis
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Material selector */}
        <div>
          <label className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider mb-2 block" style={{ fontFamily: 'var(--font-mono)' }}>
            Print Material
          </label>
          <select
            value={selectedMaterial}
            onChange={(e) => setSelectedMaterial(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-secondary)] focus:outline-none focus:border-[var(--border-focus)] cursor-pointer"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {Object.entries(MATERIAL_DENSITIES).map(([key, { label, density }]) => (
              <option key={key} value={key}>
                {label} ({density} g/cm³)
              </option>
            ))}
          </select>
        </div>

        {!geometry ? (
          <div className="text-center py-14">
            <Box className="w-8 h-8 mx-auto mb-3 text-[var(--text-subtle)]" />
            <p className="text-sm text-[var(--text-muted)]">No model loaded</p>
            <p className="text-xs text-[var(--text-subtle)] mt-1">
              Analysis will appear when a model is generated.
            </p>
          </div>
        ) : isAnalyzing ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <div className="h-3 w-16 bg-[var(--bg-card)] rounded animate-shimmer mb-2" />
                <div className="h-5 w-24 bg-[var(--bg-card)] rounded animate-shimmer" />
              </div>
            ))}
          </div>
        ) : analysis ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Volume */}
            <MetricCard
              icon={<Box className="w-3.5 h-3.5" />}
              label="Volume"
              value={`${formatNumber(analysis.volume)} mm³`}
            />

            {/* Surface Area */}
            <MetricCard
              icon={<Scan className="w-3.5 h-3.5" />}
              label="Surface Area"
              value={`${formatNumber(analysis.surfaceArea)} mm²`}
            />

            {/* Bounding Box */}
            <MetricCard
              icon={<Ruler className="w-3.5 h-3.5" />}
              label="Bounding Box"
              value={`${analysis.boundingBox.x.toFixed(1)}×${analysis.boundingBox.y.toFixed(1)}×${analysis.boundingBox.z.toFixed(1)}`}
              unit="mm"
            />

            {/* Triangle Count */}
            <MetricCard
              icon={<Triangle className="w-3.5 h-3.5" />}
              label="Triangles"
              value={formatNumber(analysis.triangleCount)}
            />

            {/* Manifold */}
            <MetricCard
              icon={<Shield className="w-3.5 h-3.5" />}
              label="Manifold"
              value={analysis.isManifold ? 'Watertight' : 'Not watertight'}
              valueColor={analysis.isManifold ? 'var(--success)' : 'var(--error)'}
            />

            {/* Weight */}
            <MetricCard
              icon={<Scale className="w-3.5 h-3.5" />}
              label="Est. Weight"
              value={`${analysis.weight.toFixed(1)}g`}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  unit,
  valueColor,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit?: string;
  valueColor?: string;
}) {
  return (
    <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className="text-[var(--text-muted)]">{icon}</span>
        <span className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
          {label}
        </span>
      </div>
      <div className="flex items-baseline gap-1">
        <span
          className="text-sm font-semibold"
          style={{ fontFamily: 'var(--font-mono)', color: valueColor || 'var(--text-primary)' }}
        >
          {value}
        </span>
        {unit && (
          <span className="text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}
