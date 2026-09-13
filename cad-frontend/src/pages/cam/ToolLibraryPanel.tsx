/**
 * Tool library management — the shop's own cutters and the cutting data it
 * trusts. Toolpaths are only useful if they come from these, so this is the
 * first thing a new user has to fill in.
 *
 * Values are stored in millimetres. A library flagged `inch` shows and accepts
 * inches; conversion happens here and nowhere deeper.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Pencil, Wrench, Sparkles, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  camAPI, fromDisplay, toDisplay,
  type CamTool, type CamToolInput, type ToolLibrary, type Units,
} from '../../api/cam';
import {
  Field, Modal, ModalActions, headingStyle, inputCls, labelCls, monoStyle,
  numOrNull, round,
} from './ui';

/** Cutters that remove material sideways; the rest are hole-making. */
const MILLING_TYPES = new Set(['endmill', 'ballmill', 'bullnose', 'facemill', 'chamfer']);

const DEFAULT_TOOL: Partial<CamToolInput> = {
  tool_number: 1,
  name: '',
  tool_type: 'endmill',
  diameter_mm: 6,
  flutes: 3,
  corner_radius_mm: 0,
  material: 'carbide',
  rated_for_material: 'aluminium',
  coolant: 'flood',
};

interface Props {
  libraries: ToolLibrary[];
  activeLibrary: ToolLibrary | null;
  onSelectLibrary: (id: string) => void;
  onLibrariesChanged: () => void;
  toolTypes: string[];
  toolMaterials: string[];
  materials: string[];
}

export default function ToolLibraryPanel({
  libraries,
  activeLibrary,
  onSelectLibrary,
  onLibrariesChanged,
  toolTypes,
  toolMaterials,
  materials,
}: Props) {
  const [tools, setTools] = useState<CamTool[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<CamTool | 'new' | null>(null);
  const [creatingLibrary, setCreatingLibrary] = useState(false);

  const units: Units = (activeLibrary?.units as Units) ?? 'mm';

  const loadTools = useCallback(async () => {
    if (!activeLibrary) {
      setTools([]);
      return;
    }
    setLoading(true);
    try {
      setTools(await camAPI.listTools(activeLibrary.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load tools');
    } finally {
      setLoading(false);
    }
  }, [activeLibrary]);

  useEffect(() => { loadTools(); }, [loadTools]);

  const handleSeed = async () => {
    if (!activeLibrary) return;
    try {
      await camAPI.seedLibrary(activeLibrary.id, units);
      toast.success('Starter tools added — edit them to match your crib');
      loadTools();
      onLibrariesChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add starter tools');
    }
  };

  const handleDeleteTool = async (tool: CamTool) => {
    if (!activeLibrary) return;
    try {
      await camAPI.deleteTool(activeLibrary.id, tool.id);
      toast.success(`T${tool.tool_number} removed`);
      loadTools();
      onLibrariesChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove the tool');
    }
  };

  const handleDeleteLibrary = async () => {
    if (!activeLibrary) return;
    try {
      await camAPI.deleteLibrary(activeLibrary.id);
      toast.success('Library deleted');
      onLibrariesChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the library');
    }
  };

  const nextToolNumber = useMemo(
    () => (tools.length ? Math.max(...tools.map((t) => t.tool_number)) + 1 : 1),
    [tools]
  );

  return (
    <div className="space-y-5">
      {/* Library selector */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
            <Wrench className="w-4 h-4 inline mr-1.5 text-[var(--accent)]" />
            Tool libraries
          </h2>
          <button
            onClick={() => setCreatingLibrary(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-colors"
            style={headingStyle}
          >
            <Plus className="w-3.5 h-3.5" />
            New library
          </button>
        </div>

        {libraries.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            No tool libraries yet. Create one, then add the cutters you actually run —
            G-code is generated against these and nothing else.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {libraries.map((lib) => {
              const active = lib.id === activeLibrary?.id;
              return (
                <button
                  key={lib.id}
                  onClick={() => onSelectLibrary(lib.id)}
                  className={`px-3 py-2 rounded-xl border text-xs transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="font-medium">{lib.name}</span>
                  <span className="ml-2 opacity-60" style={monoStyle}>
                    {lib.tool_count} · {lib.units}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Tools */}
      {activeLibrary && (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 border-b border-[var(--border-subtle)]">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
                {activeLibrary.name}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5" style={monoStyle}>
                {tools.length} tool{tools.length === 1 ? '' : 's'} · entered in{' '}
                {units === 'inch' ? 'inches' : 'millimetres'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {tools.length === 0 && (
                <button
                  onClick={handleSeed}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] rounded-xl transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Add starter set
                </button>
              )}
              <button
                onClick={() => setEditing('new')}
                className="flex items-center gap-1.5 px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-colors"
                style={headingStyle}
              >
                <Plus className="w-3.5 h-3.5" />
                Add tool
              </button>
              <button
                onClick={handleDeleteLibrary}
                title="Delete this library"
                className="p-2 text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {loading ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading…</p>
          ) : tools.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">
              No tools yet. Add the cutters you run, or start from a conventional set.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {tools.map((tool) => (
                <ToolRow
                  key={tool.id}
                  tool={tool}
                  units={units}
                  onEdit={() => setEditing(tool)}
                  onDelete={() => handleDeleteTool(tool)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {creatingLibrary && (
        <LibraryModal
          onClose={() => setCreatingLibrary(false)}
          onCreated={(id) => {
            setCreatingLibrary(false);
            onLibrariesChanged();
            onSelectLibrary(id);
          }}
        />
      )}

      {editing && activeLibrary && (
        <ToolModal
          libraryId={activeLibrary.id}
          units={units}
          tool={editing === 'new' ? null : editing}
          nextToolNumber={nextToolNumber}
          toolTypes={toolTypes}
          toolMaterials={toolMaterials}
          materials={materials}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            loadTools();
            onLibrariesChanged();
          }}
        />
      )}
    </div>
  );
}

/* ─── Tool row ────────────────────────────────────────────────────── */

function ToolRow({
  tool, units, onEdit, onDelete,
}: {
  tool: CamTool;
  units: Units;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const d = toDisplay(tool.diameter_mm, units);
  const suffix = units === 'inch' ? '"' : 'mm';

  // A tool with neither a speed rating nor fixed numbers falls back to generic
  // estimates, which is worth flagging before someone cuts with it.
  const unrated =
    !tool.surface_speed_m_min && !tool.fixed_rpm && !tool.fixed_feed_mm_min;

  return (
    <div className="flex items-center gap-4 p-4 hover:bg-white/[0.02] transition-colors">
      <span
        className="shrink-0 w-11 text-center px-2 py-1 rounded-lg bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--accent)]"
        style={monoStyle}
      >
        T{tool.tool_number}
      </span>

      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-[var(--text-primary)] truncate">
            {tool.name}
          </span>
          <span className="px-1.5 py-0.5 text-[10px] rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            {tool.tool_type}
          </span>
          {unrated && (
            <span
              className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded bg-amber-500/10 text-amber-400"
              title="No speeds or feeds on this tool — generic estimates will be used"
            >
              <AlertTriangle className="w-3 h-3" />
              unrated
            </span>
          )}
        </div>
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-[var(--text-muted)]"
          style={monoStyle}
        >
          <span>Ø{d.toFixed(units === 'inch' ? 4 : 3)}{suffix}</span>
          {MILLING_TYPES.has(tool.tool_type) && <span>{tool.flutes}FL</span>}
          {tool.thread_pitch_mm && (
            <span>pitch {tool.thread_pitch_mm.toFixed(3)}mm</span>
          )}
          {tool.point_angle_deg && <span>{tool.point_angle_deg}°</span>}
          {tool.surface_speed_m_min && <span>{tool.surface_speed_m_min} m/min</span>}
          {tool.feed_per_tooth_mm && <span>{tool.feed_per_tooth_mm} mm/tooth</span>}
          {tool.fixed_rpm && <span>fixed {tool.fixed_rpm} rpm</span>}
          <span>{tool.material}</span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={onEdit}
          className="p-2 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] rounded-lg transition-colors"
          title="Edit tool"
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          onClick={onDelete}
          className="p-2 text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-colors"
          title="Remove tool"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/* ─── New library modal ──────────────────────────────────────────── */

function LibraryModal({
  onClose, onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [units, setUnits] = useState<Units>('mm');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const lib = await camAPI.createLibrary({ name: name.trim(), units });
      toast.success(`Created ${lib.name}`);
      onCreated(lib.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create the library');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="New tool library" onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className={labelCls} style={monoStyle}>Name</label>
          <input
            className={inputCls}
            value={name}
            autoFocus
            placeholder="Haas VF-2 crib"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        </div>
        <div>
          <label className={labelCls} style={monoStyle}>Units</label>
          <div className="flex gap-2">
            {(['mm', 'inch'] as Units[]).map((u) => (
              <button
                key={u}
                onClick={() => setUnits(u)}
                className={`flex-1 px-3 py-2 rounded-lg border text-sm transition-colors ${
                  units === u
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {u === 'mm' ? 'Millimetres' : 'Inches'}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Display only — everything is stored in mm, so this can change later.
          </p>
        </div>
      </div>
      <ModalActions onClose={onClose} onSubmit={submit} saving={saving} disabled={!name.trim()} />
    </Modal>
  );
}

/* ─── Tool add/edit modal ────────────────────────────────────────── */

function ToolModal({
  libraryId, units, tool, nextToolNumber, toolTypes, toolMaterials, materials, onClose, onSaved,
}: {
  libraryId: string;
  units: Units;
  tool: CamTool | null;
  nextToolNumber: number;
  toolTypes: string[];
  toolMaterials: string[];
  materials: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Partial<CamToolInput>>(
    tool ?? { ...DEFAULT_TOOL, tool_number: nextToolNumber }
  );
  const [saving, setSaving] = useState(false);
  const suffix = units === 'inch' ? '"' : 'mm';

  const set = <K extends keyof CamToolInput>(key: K, value: CamToolInput[K] | null) =>
    setForm((f) => ({ ...f, [key]: value }));

  const isTap = form.tool_type === 'tap';
  const isDrillLike = ['drill', 'spotdrill', 'centerdrill'].includes(form.tool_type ?? '');
  const isMilling = MILLING_TYPES.has(form.tool_type ?? '');

  const submit = async () => {
    if (!form.name?.trim()) {
      toast.error('Give the tool a name you will recognise at the machine');
      return;
    }
    if (isTap && !form.thread_pitch_mm) {
      toast.error('A tap needs its thread pitch — tapping feed is derived from it');
      return;
    }
    setSaving(true);
    try {
      if (tool) {
        await camAPI.updateTool(libraryId, tool.id, form);
        toast.success(`T${form.tool_number} updated`);
      } else {
        await camAPI.createTool(libraryId, form);
        toast.success(`T${form.tool_number} added`);
      }
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the tool');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={tool ? `Edit T${tool.tool_number}` : 'Add tool'} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Tool number">
          <input
            type="number"
            className={inputCls}
            value={form.tool_number ?? ''}
            onChange={(e) => set('tool_number', Number(e.target.value))}
          />
        </Field>
        <Field label="Type">
          <select
            className={inputCls}
            value={form.tool_type}
            onChange={(e) => set('tool_type', e.target.value)}
          >
            {toolTypes.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>

        <div className="col-span-2">
          <Field label="Name">
            <input
              className={inputCls}
              value={form.name ?? ''}
              autoFocus
              placeholder={units === 'inch' ? '3/8" 3FL carbide endmill' : '10mm 3FL carbide endmill'}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
        </div>

        <Field label={`Diameter (${suffix})`}>
          <input
            type="number"
            step="any"
            className={inputCls}
            value={form.diameter_mm != null ? round(toDisplay(form.diameter_mm, units)) : ''}
            onChange={(e) => set('diameter_mm', fromDisplay(Number(e.target.value), units))}
          />
        </Field>

        {isMilling && (
          <Field label="Flutes">
            <input
              type="number"
              className={inputCls}
              value={form.flutes ?? ''}
              onChange={(e) => set('flutes', Number(e.target.value))}
            />
          </Field>
        )}

        {isDrillLike && (
          <Field label="Point angle (°)" hint="118 or 135 for a twist drill, 90 for a spot drill">
            <input
              type="number"
              step="any"
              className={inputCls}
              value={form.point_angle_deg ?? ''}
              onChange={(e) => set('point_angle_deg', numOrNull(e.target.value))}
            />
          </Field>
        )}

        {isTap && (
          <Field
            label="Thread pitch (mm)"
            hint="10-32 UNF is 0.794; M6x1 is 1.0. Feed is locked to this."
          >
            <input
              type="number"
              step="any"
              className={inputCls}
              value={form.thread_pitch_mm ?? ''}
              onChange={(e) => set('thread_pitch_mm', numOrNull(e.target.value))}
            />
          </Field>
        )}

        <Field label="Cutter material">
          <select
            className={inputCls}
            value={form.material}
            onChange={(e) => set('material', e.target.value)}
          >
            {toolMaterials.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>

        <Field label="Coolant">
          <select
            className={inputCls}
            value={form.coolant}
            onChange={(e) => set('coolant', e.target.value as CamToolInput['coolant'])}
          >
            <option value="flood">flood</option>
            <option value="mist">mist</option>
            <option value="off">off</option>
          </select>
        </Field>
      </div>

      <div className="mt-5 pt-5 border-t border-[var(--border-subtle)]">
        <p className="text-[11px] text-[var(--text-muted)] mb-3">
          Cutting data. Leave blank to fall back to conservative generic estimates —
          your own numbers will always beat them.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Surface speed (m/min)">
            <input
              type="number"
              step="any"
              className={inputCls}
              value={form.surface_speed_m_min ?? ''}
              onChange={(e) => set('surface_speed_m_min', numOrNull(e.target.value))}
            />
          </Field>
          <Field label="Feed per tooth (mm)">
            <input
              type="number"
              step="any"
              className={inputCls}
              value={form.feed_per_tooth_mm ?? ''}
              onChange={(e) => set('feed_per_tooth_mm', numOrNull(e.target.value))}
            />
          </Field>
          <Field label="Rated against">
            <select
              className={inputCls}
              value={form.rated_for_material}
              onChange={(e) => set('rated_for_material', e.target.value)}
            >
              {materials.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label={`Max depth of cut (${suffix})`}>
            <input
              type="number"
              step="any"
              className={inputCls}
              value={form.max_doc_mm != null ? round(toDisplay(form.max_doc_mm, units)) : ''}
              onChange={(e) => {
                const n = numOrNull(e.target.value);
                set('max_doc_mm', n == null ? null : fromDisplay(n, units));
              }}
            />
          </Field>
          <Field label="Fixed RPM" hint="Overrides the calculation entirely">
            <input
              type="number"
              className={inputCls}
              value={form.fixed_rpm ?? ''}
              onChange={(e) => set('fixed_rpm', numOrNull(e.target.value))}
            />
          </Field>
          <Field label="Fixed feed (mm/min)" hint="Overrides the calculation entirely">
            <input
              type="number"
              step="any"
              className={inputCls}
              value={form.fixed_feed_mm_min ?? ''}
              onChange={(e) => set('fixed_feed_mm_min', numOrNull(e.target.value))}
            />
          </Field>
        </div>
      </div>

      <ModalActions onClose={onClose} onSubmit={submit} saving={saving} />
    </Modal>
  );
}

