/**
 * Hybrid generation API — cad-backend/app/api/hybrid_api.py
 *
 * Note: the backend only generates OpenSCAD code; the web app compiles it to
 * STL in the browser via WASM. On mobile we ask the server to compile via
 * POST /api/hybrid/execute (requires OpenSCAD installed on the server).
 */
import { apiClient } from './client';
import type {
  ChatResult,
  ExecuteResult,
  GenerationResult,
  ModelsResponse,
  RecentSessionsResponse,
  SessionDetail,
} from '../types/api';

const HYBRID = '/api/hybrid';
/** AI generation can take minutes; matches the web client's 5 minute budget. */
const GENERATION_TIMEOUT_MS = 300_000;
const COMPILE_TIMEOUT_MS = 120_000;

/** A local file reference as accepted by React Native's FormData. */
export interface LocalFile {
  uri: string;
  name: string;
  type: string;
}

export type ExportFormat = '3mf' | 'dxf' | 'gcode' | 'step';

function appendFile(form: FormData, field: string, file: LocalFile): void {
  // React Native's FormData serializes { uri, name, type } objects as file parts.
  form.append(field, file as unknown as Blob);
}

/** POST /create-from-prompt — JSON body, or multipart when a reference file is attached. */
export async function createFromPrompt(prompt: string, model?: string, file?: LocalFile): Promise<GenerationResult> {
  const params = model ? { model } : undefined;

  if (file) {
    const form = new FormData();
    form.append('prompt', prompt);
    appendFile(form, 'file', file);
    const { data } = await apiClient.post<GenerationResult>(`${HYBRID}/create-from-prompt`, form, {
      params,
      timeout: GENERATION_TIMEOUT_MS,
    });
    return data;
  }

  const { data } = await apiClient.post<GenerationResult>(
    `${HYBRID}/create-from-prompt`,
    { prompt },
    { params, timeout: GENERATION_TIMEOUT_MS },
  );
  return data;
}

/** POST /generate-from-drawing — multipart `file`, model as query param. */
export async function generateFromDrawing(file: LocalFile, model?: string): Promise<GenerationResult> {
  const form = new FormData();
  appendFile(form, 'file', file);
  const { data } = await apiClient.post<GenerationResult>(`${HYBRID}/generate-from-drawing`, form, {
    params: model ? { model } : undefined,
    timeout: GENERATION_TIMEOUT_MS,
  });
  return data;
}

/** POST /refine/{session_id} — natural-language refinement. */
export async function refineModel(sessionId: string, message: string, model?: string): Promise<ChatResult> {
  const { data } = await apiClient.post<ChatResult>(
    `${HYBRID}/refine/${sessionId}`,
    { message, model },
    { timeout: GENERATION_TIMEOUT_MS },
  );
  return data;
}

/** POST /execute — compile OpenSCAD on the server; returns a download path for the STL. */
export async function executeCode(code: string): Promise<ExecuteResult> {
  const { data } = await apiClient.post<ExecuteResult>(`${HYBRID}/execute`, { code }, { timeout: COMPILE_TIMEOUT_MS });
  return data;
}

export async function getSession(sessionId: string): Promise<SessionDetail> {
  const { data } = await apiClient.get<SessionDetail>(`${HYBRID}/session/${sessionId}`);
  return data;
}

/** GET /sessions/recent?limit= — the backend only supports a limit (no offset). */
export async function getRecentSessions(limit = 20): Promise<RecentSessionsResponse> {
  const { data } = await apiClient.get<RecentSessionsResponse>(`${HYBRID}/sessions/recent`, { params: { limit } });
  return data;
}

export async function updateSessionDescription(
  sessionId: string,
  description: string,
): Promise<{ success: boolean; description: string }> {
  const { data } = await apiClient.patch<{ success: boolean; description: string }>(`${HYBRID}/session/${sessionId}`, {
    description,
  });
  return data;
}

export async function deleteSession(sessionId: string): Promise<{ success: boolean; message: string }> {
  const { data } = await apiClient.delete<{ success: boolean; message: string }>(`${HYBRID}/session/${sessionId}`);
  return data;
}

/** Download a binary from a backend-relative path (e.g. the `stl_url` returned by /execute). */
export async function downloadBinary(path: string): Promise<ArrayBuffer> {
  const { data } = await apiClient.get<ArrayBuffer>(path, { responseType: 'arraybuffer', timeout: COMPILE_TIMEOUT_MS });
  return data;
}

export function downloadStl(sessionId: string): Promise<ArrayBuffer> {
  return downloadBinary(`${HYBRID}/download/${sessionId}/stl`);
}

export async function downloadScad(sessionId: string): Promise<string> {
  const { data } = await apiClient.get<string>(`${HYBRID}/download/${sessionId}/scad`, { responseType: 'text' });
  return data;
}

/** POST /export-{format}-from-stl/{session_id} — uploads an STL as `stl_file`, returns the converted file. */
export async function exportFromStl(sessionId: string, format: ExportFormat, stlFile: LocalFile): Promise<ArrayBuffer> {
  const form = new FormData();
  appendFile(form, 'stl_file', stlFile);
  const { data } = await apiClient.post<ArrayBuffer>(`${HYBRID}/export-${format}-from-stl/${sessionId}`, form, {
    responseType: 'arraybuffer',
    timeout: COMPILE_TIMEOUT_MS,
  });
  return data;
}

export async function getModels(): Promise<ModelsResponse> {
  const { data } = await apiClient.get<ModelsResponse>(`${HYBRID}/models`);
  return data;
}
