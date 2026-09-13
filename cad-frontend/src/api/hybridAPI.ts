/**
 * Hybrid API - NeoCad-Style Approach
 *
 * This API uses the proven NeoCad approach:
 * 1. AI generates OpenSCAD code directly from images/text
 * 2. OpenSCAD executes to produce STL
 * 3. For STEP export, intent is replayed in pythonOCC
 *
 * This is the RECOMMENDED approach for 2D-to-3D conversion.
 */

import { authFetch, API_BASE, extractErrorMessage, safeResponseJson } from './client';

export interface HybridParameter {
  name: string;
  displayName: string;
  value: number | boolean;
  defaultValue: number | boolean;
  type: 'number' | 'boolean';
  description?: string;
  range?: {
    min: number;
    max: number;
    step: number;
  };
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResult {
  success: boolean;
  message: string;
  scad_code: string;
  parameters: HybridParameter[];
  chat_history: ChatMessage[];
  can_undo: boolean;
}

export interface ReferenceCrop {
  id: string;
  name: string;
  url: string;
  created_at?: string;
}

export interface HybridGenerationResult {
  success: boolean;
  session_id: string;
  scad_code: string;
  parameters: HybridParameter[];
  stl_url: string | null;
  message?: string;
  error?: string;
  openscad_available?: boolean;
}

export interface HybridSession {
  session_id: string;
  scad_code: string;
  parameters: HybridParameter[];
  has_stl: boolean;
  has_step: boolean;
  created_at: string;
  updated_at?: string;
}

export interface AIModel {
  id: string;
  name: string;
  provider: string;
  available: boolean;
  supports_vision: boolean;
  supports_thinking?: boolean;
  cost_tier?: 'free' | 'cheap' | 'premium';
  best_for?: ('text_to_3d' | 'image_to_3d')[];
  locked?: boolean;
}

/**
 * Build a human-readable label for a model option in dropdowns.
 * Shared by all model selects so labels stay consistent.
 */
export function modelOptionLabel(m: AIModel, opts?: { attachedFile?: boolean }): string {
  const parts = [m.name];
  parts.push(m.supports_vision ? 'Text+Image → 3D' : 'Text → 3D');
  if (m.cost_tier === 'free') parts.push('Free');
  if (m.locked) parts.push('Pro — upgrade to unlock');
  if (m.best_for?.includes('image_to_3d')) parts.push('★ best for images');
  else if (m.best_for?.includes('text_to_3d')) parts.push('★ best for text');
  if (opts?.attachedFile && !m.supports_vision) parts.push('text-only');
  return parts.join(' · ');
}

/**
 * Get available AI models for generation
 */
export async function getAvailableModels(): Promise<{
  success: boolean;
  models: AIModel[];
  /** Best default for a text-only prompt. */
  default: string;
  /** Best default when an image or PDF is attached (most free models are text-only). */
  default_vision?: string;
  can_use_paid?: boolean;
}> {
  const response = await authFetch(`${API_BASE}/api/hybrid/models`);
  return response.json();
}

/**
 * Generate 3D model from engineering drawing image
 *
 * This is the primary workflow:
 * Image → AI → OpenSCAD Code → STL
 *
 * @param file - Engineering drawing image file
 * @param model - Optional model ID (e.g., 'claude-sonnet-4.6', 'gpt-5.5')
 */
export async function generateFromDrawing(
  file: File,
  model?: string
): Promise<HybridGenerationResult> {
  const formData = new FormData();
  formData.append('file', file);

  // Build URL with model query param if provided
  const url = new URL(`${API_BASE}/api/hybrid/generate-from-drawing`, window.location.origin);
  if (model) {
    url.searchParams.set('model', model);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 minutes

  try {
    const response = await authFetch(url.toString(), {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Generation failed'));
    }

    return response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Generate 3D model from text description
 *
 * Like NeoCad's chat interface - describe what you want
 */
export async function generateFromText(
  description: string,
  dimensions?: Record<string, number>
): Promise<HybridGenerationResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 minutes

  try {
    const response = await authFetch(`${API_BASE}/api/hybrid/generate-from-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description, dimensions }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Generation failed'));
    }

    return response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Generate 3D model from structured intent
 *
 * Deterministic path - no AI involved
 */
export async function generateFromIntent(intent: {
  base_sketch: {
    type: 'rectangle' | 'circle' | 'polygon';
    width?: number;
    height?: number;
    diameter?: number;
    points?: { x: number; y: number }[];
  };
  operations: Array<{
    op: string;
    depth?: number;
    diameter?: number;
    position?: { x: number; y: number };
    through?: boolean;
  }>;
}): Promise<HybridGenerationResult> {
  const response = await authFetch(`${API_BASE}/api/hybrid/generate-from-intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(intent),
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Generation failed'));
  }

  return response.json();
}

/**
 * Update/refine an existing model
 *
 * Like NeoCad's conversation - iteratively refine
 */
export async function updateModel(
  sessionId: string,
  feedback: string,
  errorMessage?: string
): Promise<HybridGenerationResult> {
  const response = await authFetch(`${API_BASE}/api/hybrid/update/${sessionId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feedback, error_message: errorMessage }),
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Update failed'));
  }

  return response.json();
}

/**
 * Execute OpenSCAD code directly
 *
 * Useful for manual code editing or parameter updates
 */
export async function executeScadCode(
  code: string,
  parameters?: Record<string, number | string>
): Promise<{ success: boolean; session_id: string; stl_url: string }> {
  const response = await authFetch(`${API_BASE}/api/hybrid/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, parameters }),
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Execution failed'));
  }

  return response.json();
}

/**
 * Export model to STEP format
 *
 * Uses intent replay in pythonOCC for proper B-Rep geometry
 */
export async function exportStep(sessionId: string): Promise<{ success: boolean; step_url: string }> {
  const response = await authFetch(`${API_BASE}/api/hybrid/export-step/${sessionId}`, {
    method: 'POST',
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'STEP export failed'));
  }

  return response.json();
}

/**
 * Get session details - used for recovering session on page refresh
 */
export async function getSession(sessionId: string): Promise<{
  session_id: string;
  scad_code: string;
  parameters: HybridParameter[];
  chat_history: ChatMessage[];
  drawing_path: string | null;
  has_drawing: boolean;
  description: string | null;
  reference_crops: ReferenceCrop[];
  has_stl: boolean;
  has_step: boolean;
  created_at: string;
  updated_at: string | null;
}> {
  const response = await authFetch(`${API_BASE}/api/hybrid/session/${sessionId}`);

  if (!response.ok) {
    throw new Error('Session not found');
  }

  return response.json();
}

/**
 * Get list of recent sessions for recovery
 */
export async function getRecentSessions(limit: number = 10): Promise<{
  success: boolean;
  sessions: Array<{
    session_id: string;
    description: string;
    created_at: string;
    updated_at: string | null;
  }>;
}> {
  const response = await authFetch(`${API_BASE}/api/hybrid/sessions/recent?limit=${limit}`);
  return response.json();
}

/**
 * Download STL file
 */
export function getStlUrl(sessionId: string): string {
  return `${API_BASE}/api/hybrid/download/${sessionId}/stl`;
}

/**
 * Download STEP file
 */
export function getStepUrl(sessionId: string): string {
  return `${API_BASE}/api/hybrid/download/${sessionId}/step`;
}

/**
 * Download SCAD source code
 */
export function getScadUrl(sessionId: string): string {
  return `${API_BASE}/api/hybrid/download/${sessionId}/scad`;
}

/**
 * Chat-based model refinement - NeoCad's killer feature
 *
 * Send messages to iteratively refine the model.
 * Now supports image attachments and reference crops for visual context.
 */
export async function chatRefine(
  sessionId: string,
  message: string,
  options?: {
    errorMessage?: string;
    imageData?: string;  // Base64 encoded image
    referenceCropIds?: string[];  // Crop IDs to reference from session
    targetRegion?: {
      description: string;
      dimensions: { x: number; y: number; z: number };
      centroid: { x: number; y: number; z: number };
      faceCount: number;
      surfaceArea: number;
    } | null;
  }
): Promise<ChatResult> {
  console.log('[chatRefine API] Calling with sessionId:', sessionId);
  console.log('[chatRefine API] Full URL:', `${API_BASE}/api/hybrid/chat/${sessionId}`);
  if (options?.referenceCropIds) {
    console.log('[chatRefine API] Reference crop IDs:', options.referenceCropIds);
  }
  if (options?.targetRegion) {
    console.log('[chatRefine API] Targeted refinement:', options.targetRegion.description);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 minutes

  try {
    const response = await authFetch(`${API_BASE}/api/hybrid/chat/${sessionId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        error_message: options?.errorMessage,
        image_data: options?.imageData,
        reference_crop_ids: options?.referenceCropIds,
        target_region: options?.targetRegion || undefined,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      console.error('[chatRefine API] Error response:', error);
      console.error('[chatRefine API] Session ID that failed:', sessionId);
      throw new Error(extractErrorMessage(error, 'Chat refinement failed'));
    }

    return response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Undo last code change
 */
export async function undoChange(sessionId: string): Promise<{
  success: boolean;
  scad_code: string;
  parameters: HybridParameter[];
  can_undo: boolean;
}> {
  const response = await authFetch(`${API_BASE}/api/hybrid/undo/${sessionId}`, {
    method: 'POST',
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Undo failed'));
  }

  return response.json();
}

/**
 * Apply parameter changes without AI
 *
 * Used when user adjusts sliders in the UI
 */
export async function applyParameters(
  sessionId: string,
  parameters: Record<string, number | boolean>
): Promise<{
  success: boolean;
  scad_code: string;
  parameters: HybridParameter[];
}> {
  console.log('[applyParameters] Sending to session:', sessionId);
  console.log('[applyParameters] Full URL:', `${API_BASE}/api/hybrid/apply-parameters/${sessionId}`);
  console.log('[applyParameters] Parameters:', parameters);

  const response = await authFetch(`${API_BASE}/api/hybrid/apply-parameters/${sessionId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parameters),
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    console.error('[applyParameters] Error response:', error);
    console.error('[applyParameters] Session ID that failed:', sessionId);
    throw new Error(extractErrorMessage(error, 'Parameter update failed'));
  }

  const result = await response.json();
  console.log('[applyParameters] Success, new code length:', result.scad_code?.length);
  return result;
}

/**
 * Export model to STEP format directly from code (fallback when session lost)
 */
export async function exportStepDirect(scadCode: string): Promise<{ success: boolean; session_id: string; step_url: string }> {
  const response = await authFetch(`${API_BASE}/api/hybrid/export-step-direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scad_code: scadCode }),
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Direct STEP export failed'));
  }

  return response.json();
}

/**
 * Export STEP from an STL blob (most reliable method)
 *
 * Sends the compiled STL mesh to the backend for conversion via pythonOCC.
 * This bypasses the fragile SCAD regex parser entirely.
 */
export async function exportStepFromStl(
  sessionId: string,
  stlBlob: Blob
): Promise<{ success: boolean; step_url: string }> {
  const formData = new FormData();
  formData.append('stl_file', stlBlob, 'model.stl');

  const response = await authFetch(
    `${API_BASE}/api/hybrid/export-step-from-stl/${sessionId}`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'STEP export from STL failed'));
  }

  return response.json();
}

/**
 * Export to STEP with fallback chain:
 * 1. STL-based export (most reliable — uses compiled mesh from WASM)
 * 2. Session-based intent replay (if no STL blob available)
 * 3. Direct SCAD code export (last resort)
 */
export async function exportStepWithFallback(
  sessionId: string | null,
  scadCode: string,
  stlBlob?: Blob | null
): Promise<{ success: boolean; step_url: string }> {
  // Preferred: Send the compiled STL for conversion
  if (sessionId && stlBlob && stlBlob.size > 84) {
    try {
      return await exportStepFromStl(sessionId, stlBlob);
    } catch (error: any) {
      console.warn('STL-based STEP export failed, trying fallbacks...', error.message);
    }
  }

  // Fallback 1: Session-based intent/SCAD replay
  if (sessionId) {
    try {
      return await exportStep(sessionId);
    } catch (error: any) {
      if (error.message?.includes('Session not found') || error.message?.includes('session')) {
        console.log('Session lost, using direct export fallback...');
      } else {
        throw error;
      }
    }
  }

  // Fallback 2: Direct export from code
  if (!scadCode) {
    throw new Error('No OpenSCAD code available for export');
  }

  const result = await exportStepDirect(scadCode);
  return {
    success: result.success,
    step_url: result.step_url,
  };
}

/**
 * Export the compiled STL mesh to 3MF or DXF.
 *
 * The backend converts the uploaded mesh (3MF container via trimesh, or a
 * top-view 2D outline as DXF) and streams the file back directly, so we
 * receive a Blob and trigger a browser download.
 */
export async function exportMeshFromStl(
  sessionId: string,
  stlBlob: Blob,
  format: '3mf' | 'dxf' | 'gcode'
): Promise<Blob> {
  const formData = new FormData();
  formData.append('stl_file', stlBlob, 'model.stl');

  const response = await authFetch(
    `${API_BASE}/api/hybrid/export-${format}-from-stl/${sessionId}`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, `${format.toUpperCase()} export failed`));
  }

  return response.blob();
}

/**
 * Report which optional export formats are available on this server
 * (e.g. G-code requires a slicer binary to be installed).
 */
export async function getExportCapabilities(): Promise<Record<string, boolean>> {
  try {
    const response = await authFetch(`${API_BASE}/api/hybrid/export-capabilities`);
    if (!response.ok) return {};
    return response.json();
  } catch {
    return {};
  }
}

/**
 * Check API health and capabilities
 */
export async function checkHealth(): Promise<{
  status: string;
  capabilities: {
    ai_code_generation: boolean;
    openscad_execution: boolean;
    step_export: boolean;
  };
}> {
  const response = await authFetch(`${API_BASE}/api/hybrid/health`);
  return response.json();
}

/**
 * Create 3D model directly from a text prompt
 *
 * Returns a session with generated code that can be refined via chat.
 */
export async function createFromPrompt(
  prompt: string,
  model?: string,
  file?: File
): Promise<HybridGenerationResult & { chat_history: ChatMessage[] }> {
  const url = new URL(`${API_BASE}/api/hybrid/create-from-prompt`, window.location.origin);
  if (model) {
    url.searchParams.set('model', model);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 minutes

  try {
    let response: Response;

    if (file) {
      const formData = new FormData();
      formData.append('prompt', prompt);
      formData.append('file', file);

      response = await authFetch(url.toString(), {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
    } else {
      response = await authFetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal: controller.signal,
      });
    }

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Creation failed'));
    }

    return response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Refine an existing model via natural language chat
 *
 * Streamlined endpoint for iterating on prompt-created models
 */
export async function refineModel(
  sessionId: string,
  message: string,
  model?: string,
  targetRegion?: {
    description: string;
    dimensions: { x: number; y: number; z: number };
    centroid: { x: number; y: number; z: number };
    faceCount: number;
    surfaceArea: number;
  } | null
): Promise<ChatResult & { tool_used: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 minutes

  try {
    const body: Record<string, unknown> = { message, model };
    if (targetRegion) {
      body.target_region = targetRegion;
    }
    const response = await authFetch(`${API_BASE}/api/hybrid/refine/${sessionId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = await safeResponseJson(response);
      throw new Error(extractErrorMessage(error, 'Refinement failed'));
    }

    return response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Update session description/title
 */
export async function updateSessionDescription(
  sessionId: string,
  description: string
): Promise<{ success: boolean; description: string }> {
  const response = await authFetch(`${API_BASE}/api/hybrid/session/${sessionId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description }),
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Update failed'));
  }

  return response.json();
}

/**
 * Delete a session
 */
export async function deleteSession(sessionId: string): Promise<{ success: boolean; message: string }> {
  const response = await authFetch(`${API_BASE}/api/hybrid/session/${sessionId}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Delete failed'));
  }

  return response.json();
}

/**
 * Upload reference crops to a session
 */
export async function uploadCrops(
  sessionId: string,
  files: File[]
): Promise<{ success: boolean; crops: ReferenceCrop[] }> {
  const formData = new FormData();
  files.forEach((file) => {
    formData.append('files', file);
  });

  const response = await authFetch(`${API_BASE}/api/hybrid/session/${sessionId}/crops`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Upload failed'));
  }

  return response.json();
}

/**
 * Record that the user accepted the current AI-generated model (analytics).
 */
export async function acceptModel(sessionId: string, model: string): Promise<void> {
  await authFetch(`${API_BASE}/api/hybrid/sessions/${encodeURIComponent(sessionId)}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  });
}

/**
 * Get crop image URL
 */
export function getCropUrl(sessionId: string, cropId: string): string {
  return `${API_BASE}/api/hybrid/session/${sessionId}/crop/${cropId}`;
}

/**
 * Get the URL serving a session's uploaded drawing (PDFs served as PNG)
 */
export function getDrawingUrl(sessionId: string): string {
  return `${API_BASE}/api/hybrid/session/${sessionId}/drawing`;
}

/**
 * Delete a crop from a session
 */
export async function deleteCrop(
  sessionId: string,
  cropId: string
): Promise<{ success: boolean; message: string }> {
  const response = await authFetch(`${API_BASE}/api/hybrid/session/${sessionId}/crop/${cropId}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    const error = await safeResponseJson(response);
    throw new Error(extractErrorMessage(error, 'Delete failed'));
  }

  return response.json();
}
