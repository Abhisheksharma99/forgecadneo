/**
 * Client for the deterministic 3D→2D drawing API (POST /api/drawings/generate).
 *
 * The endpoint is STATELESS: every call posts the source geometry (STEP or
 * STL) as multipart form data. DXF download therefore re-posts the same
 * source with format=dxf — callers must retain the source File/Blob.
 *
 * Drawing generation is free (no credits) — do NOT wire useCreditGuard
 * around these calls.
 */
import { authFetch, API_BASE } from './client';

export interface DrawingOptions {
  views?: string[]; // subset of ['front', 'top', 'right', 'bottom', 'left', 'back', 'iso']
  sheet?: 'A4' | 'A3';
  include_hidden?: boolean;
  include_dimensions?: boolean;
  part_name?: string;
  session_id?: string; // logging/title only
}

export interface DrawingData {
  svg: string;
  scale_label: string;
  sheet: string;
  views: string[];
  source_kind: string; // 'step' | 'stl'
  warnings: string[];
}

const DRAWINGS_BASE = `${API_BASE}/api/drawings`;

function buildFormData(
  source: File | Blob,
  filename: string,
  format: 'svg' | 'dxf',
  options: DrawingOptions = {},
): { form: FormData; query: string } {
  const form = new FormData();
  form.append('file', source, filename);
  form.append('views', (options.views ?? ['front', 'top', 'right', 'iso']).join(','));
  form.append('sheet', options.sheet ?? 'A4');
  form.append('format', format);
  form.append('include_hidden', String(options.include_hidden ?? true));
  form.append('include_dimensions', String(options.include_dimensions ?? true));
  if (options.part_name) form.append('part_name', options.part_name);
  const query = options.session_id
    ? `?session_id=${encodeURIComponent(options.session_id)}`
    : '';
  return { form, query };
}

/** Generate a drawing sheet; resolves to the SVG payload + metadata. */
export async function generateDrawing(
  source: File | Blob,
  filename: string,
  options: DrawingOptions = {},
): Promise<DrawingData> {
  const { form, query } = buildFormData(source, filename, 'svg', options);
  const response = await authFetch(`${DRAWINGS_BASE}/generate${query}`, {
    method: 'POST',
    body: form,
  });
  if (!response.ok) {
    const detail = await response
      .json()
      .then((d) => d?.detail)
      .catch(() => null);
    throw new Error(detail || `Drawing generation failed (${response.status})`);
  }
  const data = await response.json();
  return data.drawing as DrawingData;
}

/** Re-post the source with format=dxf and resolve to the DXF file blob. */
export async function downloadDrawingDxf(
  source: File | Blob,
  filename: string,
  options: DrawingOptions = {},
): Promise<Blob> {
  const { form, query } = buildFormData(source, filename, 'dxf', options);
  const response = await authFetch(`${DRAWINGS_BASE}/generate${query}`, {
    method: 'POST',
    body: form,
  });
  if (!response.ok) {
    const detail = await response
      .json()
      .then((d) => d?.detail)
      .catch(() => null);
    throw new Error(detail || `DXF export failed (${response.status})`);
  }
  return response.blob();
}
