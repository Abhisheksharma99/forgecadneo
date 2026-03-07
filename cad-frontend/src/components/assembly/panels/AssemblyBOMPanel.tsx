/**
 * AssemblyBOMPanel -- Bill of Materials panel with auto-aggregation, sorting,
 * search, bounding box estimation, and CSV/JSON export.
 *
 * Major differentiator: no browser-based CAD tool auto-generates a BOM
 * from AI-generated assembly code.
 *
 * Features:
 * - Table layout: #, Part Name, Qty, Color (swatch), Step, Dimensions
 * - Auto-aggregate duplicate parts (same base module = same part)
 * - Summary row: total unique parts, total instances
 * - Export CSV / Export JSON buttons
 * - Estimated bounding box per part (computed from BufferGeometry)
 * - Sortable column headers
 * - Search/filter input
 */
import { useMemo, useState, useCallback } from 'react';
import {
  Search,
  Download,
  FileJson,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Package,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import { useAssemblyStore } from '../useAssemblyStore';
import type { AssemblyPart } from '../../../types/assembly';

// ---- Types ----

interface BOMRow {
  /** Index for display (1-based) */
  index: number;
  /** Aggregation key derived from part name (without instance suffix) */
  partKey: string;
  /** Display name for the part */
  name: string;
  /** Number of instances with this key */
  quantity: number;
  /** Representative color hex */
  color: string;
  /** Assembly steps where this part appears */
  steps: number[];
  /** Bounding box dimensions in mm (W x H x D) -- null if geometry not loaded */
  dimensions: { w: number; h: number; d: number } | null;
  /** IDs of all parts aggregated into this row */
  partIds: string[];
}

type SortColumn = 'index' | 'name' | 'quantity' | 'step' | 'dimensions';
type SortDirection = 'asc' | 'desc';

// ---- Helpers ----

/** Strip instance suffix like " #2", " #3" to get the base part name for aggregation. */
function basePartName(name: string): string {
  return name.replace(/\s*#\d+$/, '').trim();
}

/** Compute bounding box dimensions from a BufferGeometry. */
function getBBoxDimensions(
  geometry: THREE.BufferGeometry | undefined,
): { w: number; h: number; d: number } | null {
  if (!geometry) return null;
  if (!geometry.boundingBox) {
    geometry.computeBoundingBox();
  }
  const bb = geometry.boundingBox;
  if (!bb) return null;
  const size = new THREE.Vector3();
  bb.getSize(size);
  return {
    w: parseFloat(size.x.toFixed(2)),
    h: parseFloat(size.y.toFixed(2)),
    d: parseFloat(size.z.toFixed(2)),
  };
}

/** Format dimensions as a readable string. */
function formatDimensions(dims: { w: number; h: number; d: number } | null): string {
  if (!dims) return '--';
  return `${dims.w} x ${dims.h} x ${dims.d}`;
}

// ---- Component ----

interface AssemblyBOMPanelProps {
  onClose?: () => void;
}

export function AssemblyBOMPanel({ onClose }: AssemblyBOMPanelProps) {
  const parts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortColumn, setSortColumn] = useState<SortColumn>('index');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // ---- Aggregate parts into BOM rows ----
  const bomRows = useMemo(() => {
    const groupMap = new Map<
      string,
      { parts: AssemblyPart[]; color: string; steps: Set<number> }
    >();

    for (const part of parts) {
      const key = basePartName(part.name);
      const existing = groupMap.get(key);
      if (existing) {
        existing.parts.push(part);
        existing.steps.add(part.assemblyStep);
      } else {
        groupMap.set(key, {
          parts: [part],
          color: part.color || '#888888',
          steps: new Set([part.assemblyStep]),
        });
      }
    }

    const rows: BOMRow[] = [];
    let idx = 1;
    for (const [key, group] of groupMap) {
      // Use the first part's geometry for bounding box estimation
      const firstPartId = group.parts[0].id;
      const geometry = geometries[firstPartId];
      rows.push({
        index: idx++,
        partKey: key,
        name: key,
        quantity: group.parts.length,
        color: group.color,
        steps: Array.from(group.steps).sort((a, b) => a - b),
        dimensions: getBBoxDimensions(geometry),
        partIds: group.parts.map((p) => p.id),
      });
    }

    return rows;
  }, [parts, geometries]);

  // ---- Filter by search ----
  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return bomRows;
    const q = searchQuery.toLowerCase();
    return bomRows.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.steps.some((s) => `step ${s}`.includes(q)) ||
        `s${row.steps.join(' s')}`.includes(q),
    );
  }, [bomRows, searchQuery]);

  // ---- Sort ----
  const sortedRows = useMemo(() => {
    const rows = [...filteredRows];
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case 'index':
          cmp = a.index - b.index;
          break;
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'quantity':
          cmp = a.quantity - b.quantity;
          break;
        case 'step':
          cmp = (a.steps[0] ?? 0) - (b.steps[0] ?? 0);
          break;
        case 'dimensions': {
          const volA = a.dimensions ? a.dimensions.w * a.dimensions.h * a.dimensions.d : 0;
          const volB = b.dimensions ? b.dimensions.w * b.dimensions.h * b.dimensions.d : 0;
          cmp = volA - volB;
          break;
        }
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [filteredRows, sortColumn, sortDirection]);

  // ---- Sort toggle ----
  const handleSort = useCallback(
    (column: SortColumn) => {
      if (sortColumn === column) {
        setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortColumn(column);
        setSortDirection('asc');
      }
    },
    [sortColumn],
  );

  // ---- Export CSV ----
  const exportCSV = useCallback(() => {
    const header = ['#', 'Part Name', 'Qty', 'Color', 'Steps', 'Dimensions (W x H x D)'];
    const csvRows = [header.join(',')];

    for (const row of bomRows) {
      csvRows.push(
        [
          row.index,
          `"${row.name}"`,
          row.quantity,
          row.color,
          `"${row.steps.map((s) => `S${s}`).join(', ')}"`,
          `"${formatDimensions(row.dimensions)}"`,
        ].join(','),
      );
    }

    csvRows.push('');
    csvRows.push(
      `"Total","${bomRows.length} unique parts, ${parts.length} instances",,,,`,
    );

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `assembly-bom-${Date.now()}.csv`);
  }, [bomRows, parts.length]);

  // ---- Export JSON ----
  const exportJSON = useCallback(() => {
    const data = {
      generatedAt: new Date().toISOString(),
      summary: {
        uniqueParts: bomRows.length,
        totalInstances: parts.length,
      },
      parts: bomRows.map((row) => ({
        name: row.name,
        quantity: row.quantity,
        color: row.color,
        assemblySteps: row.steps,
        dimensions: row.dimensions
          ? { width: row.dimensions.w, height: row.dimensions.h, depth: row.dimensions.d }
          : null,
        partIds: row.partIds,
      })),
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    downloadBlob(blob, `assembly-bom-${Date.now()}.json`);
  }, [bomRows, parts.length]);

  // ---- Row click: select the first part in the group ----
  const handleRowClick = useCallback(
    (row: BOMRow) => {
      if (row.partIds.length > 0) {
        setSelectedPart(row.partIds[0]);
      }
    },
    [setSelectedPart],
  );

  return (
    <div className="absolute top-14 left-[calc(16rem+24px)] w-[420px] max-h-[calc(100vh-180px)] z-10 glass rounded-xl border border-[var(--border-subtle)] flex flex-col">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Package className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span
            className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Bill of Materials
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span
            className="text-[10px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {bomRows.length} unique / {parts.length} total
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] transition-all ml-1"
              title="Close BOM panel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Search + Export row */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-1 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-2 py-1">
          <Search className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter parts..."
            className="bg-transparent text-[11px] text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] outline-none flex-1 min-w-0"
            style={{ fontFamily: 'var(--font-mono)' }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          onClick={exportCSV}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] text-[var(--text-secondary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all shrink-0"
          style={{ fontFamily: 'var(--font-mono)' }}
          title="Export as CSV"
        >
          <Download className="w-3 h-3" />
          CSV
        </button>

        <button
          onClick={exportJSON}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] text-[var(--text-secondary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all shrink-0"
          style={{ fontFamily: 'var(--font-mono)' }}
          title="Export as JSON"
        >
          <FileJson className="w-3 h-3" />
          JSON
        </button>
      </div>

      {/* Table */}
      <div className="overflow-y-auto flex-1 min-h-0">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-[rgba(20,20,22,0.95)]">
            <tr>
              <ColumnHeader column="index" label="#" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSort} width="w-8" />
              <ColumnHeader column="name" label="Part Name" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSort} />
              <ColumnHeader column="quantity" label="Qty" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSort} width="w-10" />
              <th className="px-2 py-1.5 text-[9px] text-[var(--text-subtle)] uppercase tracking-wider font-normal" style={{ fontFamily: 'var(--font-mono)' }}>
                Color
              </th>
              <ColumnHeader column="step" label="Step" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSort} width="w-14" />
              <ColumnHeader column="dimensions" label="Dimensions" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSort} />
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row) => (
              <tr
                key={row.partKey}
                onClick={() => handleRowClick(row)}
                className="border-b border-[var(--border-subtle)]/30 hover:bg-white/[0.03] cursor-pointer transition-colors"
              >
                <td
                  className="px-2 py-1.5 text-[10px] text-[var(--text-muted)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {row.index}
                </td>
                <td className="px-2 py-1.5 text-[11px] text-[var(--text-secondary)] truncate max-w-[140px]" title={row.name}>
                  {row.name}
                </td>
                <td
                  className="px-2 py-1.5 text-[11px] text-[var(--text-primary)] font-medium text-center"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {row.quantity}
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <div
                      className="w-3.5 h-3.5 rounded-sm border border-white/10 shrink-0"
                      style={{ backgroundColor: row.color }}
                      title={row.color}
                    />
                    <span
                      className="text-[9px] text-[var(--text-muted)]"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {row.color}
                    </span>
                  </div>
                </td>
                <td
                  className="px-2 py-1.5 text-[10px] text-[var(--text-muted)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {row.steps.map((s) => `S${s}`).join(', ')}
                </td>
                <td
                  className="px-2 py-1.5 text-[10px] text-[var(--text-muted)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  title={row.dimensions ? `${row.dimensions.w} x ${row.dimensions.h} x ${row.dimensions.d} mm` : 'Geometry not loaded'}
                >
                  {formatDimensions(row.dimensions)}
                </td>
              </tr>
            ))}

            {sortedRows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center">
                  <span className="text-xs text-[var(--text-muted)]">
                    {parts.length === 0
                      ? 'No parts in assembly'
                      : 'No parts match your search'}
                  </span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Summary footer */}
      {bomRows.length > 0 && (
        <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between shrink-0">
          <span
            className="text-[10px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {bomRows.length} unique part{bomRows.length !== 1 ? 's' : ''}
          </span>
          <span
            className="text-[10px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {parts.length} total instance{parts.length !== 1 ? 's' : ''}
          </span>
        </div>
      )}
    </div>
  );
}

// ---- Column header sub-component ----

function ColumnHeader({
  column,
  label,
  sortColumn,
  sortDirection,
  onSort,
  width,
}: {
  column: SortColumn;
  label: string;
  sortColumn: SortColumn;
  sortDirection: SortDirection;
  onSort: (col: SortColumn) => void;
  width?: string;
}) {
  const isActive = sortColumn === column;
  return (
    <th
      className={`px-2 py-1.5 text-[9px] text-[var(--text-subtle)] uppercase tracking-wider font-normal cursor-pointer select-none group/th hover:text-[var(--text-secondary)] transition-colors ${width || ''}`}
      style={{ fontFamily: 'var(--font-mono)' }}
      onClick={() => onSort(column)}
    >
      <div className="flex items-center gap-1">
        <span>{label}</span>
        {isActive ? (
          sortDirection === 'asc' ? (
            <ArrowUp className="w-2.5 h-2.5 text-[var(--accent)]" />
          ) : (
            <ArrowDown className="w-2.5 h-2.5 text-[var(--accent)]" />
          )
        ) : (
          <ArrowUpDown className="w-2.5 h-2.5 text-[var(--text-muted)] opacity-0 group-hover/th:opacity-100 transition-opacity" />
        )}
      </div>
    </th>
  );
}

// ---- Download helper ----

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
