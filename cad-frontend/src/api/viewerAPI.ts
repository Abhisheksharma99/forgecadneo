/**
 * Viewer API -- public endpoints for the free CAD viewer tool.
 * No authentication required.
 */

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

async function viewerFetch(url: string, options?: RequestInit) {
  const res = await fetch(`${API_BASE}${url}`, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(body.detail || 'Request failed');
  }
  return res;
}

export interface UploadResult {
  session_id: string;
  filename: string;
  is_step: boolean;
  stl_url: string;
  step_available: boolean;
  file_size: number;
  stl_size: number;
  bounding_box?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  faces?: number;
  edges?: number;
}

export interface OperationResult {
  success: boolean;
  operation: string;
  stl_url: string;
  history_length: number;
  bounding_box?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  faces?: number;
  edges?: number;
}

export async function uploadFile(file: File): Promise<UploadResult> {
  const form = new FormData();
  form.append('file', file);
  const res = await viewerFetch('/api/viewer/upload', { method: 'POST', body: form });
  return res.json();
}

export function getStlUrl(sessionId: string): string {
  return `${API_BASE}/api/viewer/${sessionId}/stl`;
}

export function getStepUrl(sessionId: string): string {
  return `${API_BASE}/api/viewer/${sessionId}/step`;
}

export async function applyBoolean(
  sessionId: string,
  primitive: string,
  opType: string,
  params: Record<string, number | string>,
): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/boolean`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ primitive, op_type: opType, ...params }),
  });
  return res.json();
}

export async function applyHole(
  sessionId: string,
  params: { x: number; y: number; z: number; diameter: number; depth: number; axis: string },
): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/hole`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function applyFillet(sessionId: string, radius: number): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/fillet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ radius }),
  });
  return res.json();
}

export async function applyChamfer(sessionId: string, distance: number): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/chamfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ distance }),
  });
  return res.json();
}

export async function applyShell(sessionId: string, thickness: number): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/shell`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ thickness }),
  });
  return res.json();
}

export async function applyMirror(sessionId: string, plane: string): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/mirror`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plane }),
  });
  return res.json();
}

export async function applyScale(sessionId: string, factor: number): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/scale`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ factor }),
  });
  return res.json();
}

export interface ConvertToStepResult {
  success: boolean;
  session_id: string;
  is_step: boolean;
  already_step: boolean;
  stl_url: string;
  bounding_box?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  faces?: number;
  edges?: number;
}

export async function convertToStep(sessionId: string): Promise<ConvertToStepResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/convert-to-step`, {
    method: 'POST',
  });
  return res.json();
}

export async function applyUndo(sessionId: string): Promise<OperationResult> {
  const res = await viewerFetch(`/api/viewer/${sessionId}/undo`, { method: 'POST' });
  return res.json();
}

export async function captureLead(data: {
  name: string;
  email: string;
  company?: string;
  use_case?: string;
}): Promise<{ success: boolean; message: string }> {
  const res = await viewerFetch('/api/viewer/capture-lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}
