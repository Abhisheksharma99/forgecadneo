/**
 * CAM client: a shop's tool library, and milling G-code generated against it.
 *
 * All dimensional values crossing this boundary are millimetres, matching the
 * backend. A library's `units` is a display preference; convert with
 * toDisplay/fromDisplay at the edge of the UI rather than storing inches.
 */
import { authFetch, API_BASE, extractErrorMessage } from './client';

export const MM_PER_INCH = 25.4;

export type Units = 'mm' | 'inch';
export type PostProcessor = 'linuxcnc' | 'mach3' | 'haas' | 'fanuc' | 'grbl';
export type Coolant = 'flood' | 'mist' | 'off';

export interface ToolLibrary {
  id: string;
  name: string;
  description: string | null;
  units: Units;
  is_default: boolean;
  tool_count: number;
}

export interface CamTool {
  id: string;
  library_id: string;
  tool_number: number;
  name: string;
  tool_type: string;
  diameter_mm: number;
  flutes: number;
  corner_radius_mm: number;
  flute_length_mm: number | null;
  stickout_mm: number | null;
  point_angle_deg: number | null;
  thread_pitch_mm: number | null;
  material: string;
  coating: string | null;
  surface_speed_m_min: number | null;
  feed_per_tooth_mm: number | null;
  rated_for_material: string;
  max_doc_mm: number | null;
  max_woc_mm: number | null;
  fixed_rpm: number | null;
  fixed_feed_mm_min: number | null;
  coolant: Coolant;
  notes: string | null;
  diameter_display: number;
  display_units: Units;
}

export type CamToolInput = Omit<
  CamTool,
  'id' | 'library_id' | 'diameter_display' | 'display_units'
>;

export interface HoleSpec {
  x: number;
  y: number;
  diameter_mm: number;
  depth_mm: number;
  threaded?: boolean;
  thread_pitch_mm?: number | null;
}

export interface ProfileSpec {
  points: [number, number][];
  depth_mm: number;
  label?: string;
}

export interface ContourSpec extends ProfileSpec {
  side?: 'outside' | 'inside';
}

export interface CamJobRequest {
  name: string;
  library_id: string;
  material?: string;
  post_processor?: PostProcessor;
  output_units?: Units;
  session_id?: string | null;
  stock_length_mm?: number | null;
  stock_width_mm?: number | null;
  stock_height_mm?: number | null;
  safe_z_mm?: number;
  clearance_z_mm?: number;
  max_rpm?: number;
  stepover_frac?: number;
  stepdown_frac?: number;
  finish_allowance_mm?: number;
  spot_drill?: boolean;
  holes?: HoleSpec[];
  pockets?: ProfileSpec[];
  contours?: ContourSpec[];
}

export interface CamOperationSummary {
  name: string;
  tool_number: number;
  tool_name: string;
  tool_diameter_mm: number;
  rpm: number;
  move_count: number;
}

export interface CamJob {
  id: string;
  name: string;
  status: string;
  post_processor: string;
  output_units: string;
  operations: CamOperationSummary[];
  warnings: string[];
  gcode_lines: number;
  download_url: string | null;
}

export interface ExtractedHole {
  x: number;
  y: number;
  diameter_mm: number;
  /** Every concentric circle on this centre — a tapped hole plots two. */
  diameters_mm: number[];
}

export interface ExtractedProfile {
  label: string;
  points: [number, number][];
  width_mm: number;
  height_mm: number;
  min_corner_radius_mm: number | null;
}

export interface ExtractedSheet {
  index: number;
  n_sheets: number;
  units: string | null;
  scale_pts_per_unit: number | null;
  resolved: boolean;
  outline_width_mm: number | null;
  outline_height_mm: number | null;
  holes: ExtractedHole[];
  profiles: ExtractedProfile[];
}

export interface ExtractFeaturesResponse {
  sheets: ExtractedSheet[];
  warnings: string[];
}

export interface CamCapabilities {
  toolpaths_available: boolean;
  posts: string[];
  tool_types: string[];
  tool_materials: string[];
  materials: string[];
  reason: string | null;
}

async function camFetch(path: string, options?: RequestInit) {
  const response = await authFetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(extractErrorMessage(error, 'CAM request failed'));
  }
  // DELETE endpoints return a message body; callers may ignore it.
  return response.json();
}

/** Convert a stored millimetre value into a library's display units. */
export function toDisplay(mm: number, units: Units): number {
  return units === 'inch' ? mm / MM_PER_INCH : mm;
}

/** Convert a value typed in a library's display units back to millimetres. */
export function fromDisplay(value: number, units: Units): number {
  return units === 'inch' ? value * MM_PER_INCH : value;
}

export const camAPI = {
  capabilities(): Promise<CamCapabilities> {
    return camFetch('/api/cam/capabilities');
  },

  listLibraries(): Promise<ToolLibrary[]> {
    return camFetch('/api/cam/libraries');
  },

  createLibrary(body: {
    name: string;
    description?: string;
    units?: Units;
    is_default?: boolean;
  }): Promise<ToolLibrary> {
    return camFetch('/api/cam/libraries', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateLibrary(id: string, body: Partial<ToolLibrary>): Promise<ToolLibrary> {
    return camFetch(`/api/cam/libraries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  deleteLibrary(id: string): Promise<{ message: string }> {
    return camFetch(`/api/cam/libraries/${id}`, { method: 'DELETE' });
  },

  /** Populate a new library with a conventional starter set to edit. */
  seedLibrary(id: string, units: Units = 'mm'): Promise<CamTool[]> {
    return camFetch(`/api/cam/libraries/${id}/seed?units=${units}`, { method: 'POST' });
  },

  listTools(libraryId: string): Promise<CamTool[]> {
    return camFetch(`/api/cam/libraries/${libraryId}/tools`);
  },

  createTool(libraryId: string, tool: Partial<CamToolInput>): Promise<CamTool> {
    return camFetch(`/api/cam/libraries/${libraryId}/tools`, {
      method: 'POST',
      body: JSON.stringify(tool),
    });
  },

  updateTool(
    libraryId: string,
    toolId: string,
    changes: Partial<CamToolInput>
  ): Promise<CamTool> {
    return camFetch(`/api/cam/libraries/${libraryId}/tools/${toolId}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
  },

  deleteTool(libraryId: string, toolId: string): Promise<{ message: string }> {
    return camFetch(`/api/cam/libraries/${libraryId}/tools/${toolId}`, {
      method: 'DELETE',
    });
  },

  /**
   * Recover machinable features from a drawing PDF, per sheet. Depths are not
   * in the plan geometry, so the caller supplies them before submitting a job.
   */
  async extractFeatures(file: File): Promise<ExtractFeaturesResponse> {
    const form = new FormData();
    form.append('file', file);
    // No Content-Type header: the browser sets the multipart boundary.
    const response = await authFetch(`${API_BASE}/api/cam/extract-features`, {
      method: 'POST',
      body: form,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(error, 'Could not read that drawing'));
    }
    return response.json();
  },

  createJob(body: CamJobRequest): Promise<CamJob> {
    return camFetch('/api/cam/jobs', { method: 'POST', body: JSON.stringify(body) });
  },

  listJobs(limit = 20): Promise<unknown[]> {
    return camFetch(`/api/cam/jobs?limit=${limit}`);
  },

  /**
   * Fetch a job's G-code as text. The download endpoint needs the auth header,
   * so it cannot be reached with a plain anchor.
   */
  async fetchGcode(jobId: string): Promise<string> {
    const response = await authFetch(`${API_BASE}/api/cam/jobs/${jobId}/gcode`);
    if (!response.ok) throw new Error('Could not download G-code');
    return response.text();
  },

  gcodeUrl(jobId: string): string {
    return `${API_BASE}/api/cam/jobs/${jobId}/gcode`;
  },
};
