/**
 * AssemblyTreePanel -- Hierarchical part list modeled after Siemens NX Assembly Navigator.
 *
 * Features:
 * - Tree structure from parentId relationships
 * - Click to select (syncs with 3D viewport selection)
 * - Hover to reveal visibility/lock toggles
 * - Assembly step badge per part
 * - Icon heuristics based on part name
 */
import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ChevronRight,
  ChevronDown,
  Box,
  Circle,
  Hexagon,
} from 'lucide-react';
import { useAssemblyStore } from '../useAssemblyStore';
import type { AssemblyPart } from '../../../types/assembly';

// Part type icon based on naming heuristics
function PartIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (
    lower.includes('bolt') ||
    lower.includes('screw') ||
    lower.includes('nut') ||
    lower.includes('fastener') ||
    lower.includes('washer')
  ) {
    return <Circle className="w-3 h-3 text-blue-400 shrink-0" />;
  }
  if (
    lower.includes('plate') ||
    lower.includes('bracket') ||
    lower.includes('frame') ||
    lower.includes('housing')
  ) {
    return <Hexagon className="w-3 h-3 text-emerald-400 shrink-0" />;
  }
  return <Box className="w-3 h-3 text-[var(--text-muted)] shrink-0" />;
}

export function AssemblyTreePanel() {
  const parts = useAssemblyStore((s) => s.parts);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const toggleVisibility = useAssemblyStore((s) => s.togglePartVisibility);
  const toggleLock = useAssemblyStore((s) => s.togglePartLock);

  // Build tree from parentId relationships
  const tree = useMemo(() => {
    const roots: AssemblyPart[] = [];
    const childMap: Record<string, AssemblyPart[]> = {};

    parts.forEach((part) => {
      if (part.parentId) {
        if (!childMap[part.parentId]) childMap[part.parentId] = [];
        childMap[part.parentId].push(part);
      } else {
        roots.push(part);
      }
    });

    // Sort roots and children by assembly step, then name
    const sortParts = (a: AssemblyPart, b: AssemblyPart) =>
      a.assemblyStep - b.assemblyStep || a.name.localeCompare(b.name);

    roots.sort(sortParts);
    Object.values(childMap).forEach((children) => children.sort(sortParts));

    return { roots, childMap };
  }, [parts]);

  return (
    <div className="absolute top-16 left-3 right-3 sm:right-auto sm:w-64 max-h-[calc(100vh-200px)] overflow-y-auto z-10 glass rounded-xl border border-[var(--border-subtle)]">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <span
          className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Assembly Navigator
        </span>
        <span
          className="text-[10px] text-[var(--text-muted)]"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          {parts.length} parts
        </span>
      </div>

      {/* Tree */}
      <div className="p-1">
        {tree.roots.map((part) => (
          <TreeNode
            key={part.id}
            part={part}
            childMap={tree.childMap}
            selectedPartId={selectedPartId}
            onSelect={setSelectedPart}
            onToggleVisibility={toggleVisibility}
            onToggleLock={toggleLock}
            depth={0}
          />
        ))}

        {parts.length === 0 && (
          <div className="px-3 py-4 text-center">
            <span className="text-xs text-[var(--text-muted)]">
              No parts loaded
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Tree node ----

interface TreeNodeProps {
  part: AssemblyPart;
  childMap: Record<string, AssemblyPart[]>;
  selectedPartId: string | null;
  onSelect: (id: string | null) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  depth: number;
}

function TreeNode({
  part,
  childMap,
  selectedPartId,
  onSelect,
  onToggleVisibility,
  onToggleLock,
  depth,
}: TreeNodeProps) {
  const children = childMap[part.id] || [];
  const hasChildren = children.length > 0;
  const isSelected = selectedPartId === part.id;
  const [expanded, setExpanded] = useState(true);

  return (
    <div>
      <div
        className={`flex items-center gap-1 px-2 py-1.5 rounded-lg cursor-pointer transition-all group ${
          isSelected
            ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
            : 'hover:bg-white/[0.05] text-[var(--text-secondary)]'
        }`}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={() => onSelect(isSelected ? null : part.id)}
      >
        {/* Expand/collapse chevron */}
        {hasChildren ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="p-1.5 -my-1 rounded"
            aria-label={expanded ? 'Collapse' : 'Expand'}
            aria-expanded={expanded}
          >
            {expanded ? (
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="w-3 h-3 text-[var(--text-muted)]" />
            )}
          </button>
        ) : (
          <span className="w-4" />
        )}

        <PartIcon name={part.name} />

        <span className="text-xs truncate flex-1" title={part.name}>
          {part.name}
        </span>

        {/* Assembly step badge */}
        <span
          className="text-[9px] text-[var(--text-muted)] px-1 rounded bg-white/[0.05] shrink-0"
          style={{ fontFamily: 'var(--font-mono)' }}
          title={`Assembly step ${part.assemblyStep}`}
        >
          S{part.assemblyStep}
        </span>

        {/* Visibility toggle (hover-revealed; always visible on touch + keyboard focus) */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleVisibility(part.id);
          }}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity p-1.5 -my-1 shrink-0 rounded"
          title={part.visible ? 'Hide' : 'Show'}
          aria-label={part.visible ? 'Hide part' : 'Show part'}
        >
          {part.visible ? (
            <Eye className="w-3 h-3 text-[var(--text-muted)]" />
          ) : (
            <EyeOff className="w-3 h-3 text-[var(--error)]" />
          )}
        </button>

        {/* Lock toggle (hover-revealed; always visible on touch + keyboard focus) */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleLock(part.id);
          }}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity p-1.5 -my-1 shrink-0 rounded"
          title={part.locked ? 'Unlock' : 'Lock'}
          aria-label={part.locked ? 'Unlock part' : 'Lock part'}
        >
          {part.locked ? (
            <Lock className="w-3 h-3 text-[var(--warning)]" />
          ) : (
            <Unlock className="w-3 h-3 text-[var(--text-muted)]" />
          )}
        </button>
      </div>

      {/* Children (collapsible) */}
      {hasChildren &&
        expanded &&
        children.map((child) => (
          <TreeNode
            key={child.id}
            part={child}
            childMap={childMap}
            selectedPartId={selectedPartId}
            onSelect={onSelect}
            onToggleVisibility={onToggleVisibility}
            onToggleLock={onToggleLock}
            depth={depth + 1}
          />
        ))}
    </div>
  );
}
