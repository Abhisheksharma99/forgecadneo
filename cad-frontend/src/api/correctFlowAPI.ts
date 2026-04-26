/**
 * API Client for /api/correct-flow
 * 7-Step AI-Assisted CAD Reconstruction Workflow
 *
 * Uses authFetch for automatic cookie-based auth + token refresh.
 */
import { authFetch, API_BASE, extractErrorMessage } from './client';

const CF_BASE = `${API_BASE}/api/correct-flow`;
const VIZ_BASE = `${API_BASE}/api/visualize`;

export interface ViewIdentification {
  id: string;
  type: string;
  bbox: [number, number, number, number]; // [x, y, w, h]
  confidence: number;
}

export interface Step1Response {
  session_id: string;
  views: ViewIdentification[];
  total_views: number;
  next_step: string;
}

export interface Step2ConfirmRequest {
  session_id: string;
  views: Array<{
    id: string; // Backend expects 'id' not 'view_id'
    type: string;
    bbox: [number, number, number, number];
    confirmed: boolean;
    user_notes?: string;
  }>;
}

export interface Step2Response {
  session_id: string;
  confirmed_views: string[];
  next_step: string;
}

export interface DimensionData {
  value: number;
  type: string; // diameter, radius, linear, chamfer
  symbol?: string;
  tolerance?: {
    upper: number;
    lower: number;
  };
  location?: {
    x: number;
    y: number;
  };
}

export interface Step3Response {
  session_id: string;
  dimensions_by_view: Record<string, DimensionData[]>;
  total_dimensions: number;
  next_step: string;
}

export interface Step4Response {
  success: boolean;
  part_type: string;
  parameters: any;
  confidence: number;
  warnings: string[];
  ready_for_skeleton: boolean;
  next_step: string;
}

export interface Step5Response {
  session_id: string;
  skeleton_id: string;
  preview_url: string;
  stl_preview_url?: string;
  next_step: string;
}

export interface Step6EditRequest {
  session_id: string;
  operations: Array<{
    type: string; // fillet, chamfer, hole, etc.
    parameters: any;
  }>;
}

export interface Step7ExportRequest {
  session_id: string;
  formats: ('step' | 'iges' | 'stl')[];
}

export interface Step7Response {
  success: boolean;
  export_id: string;
  downloads: {
    step?: string;
    iges?: string;
    stl?: string;
  };
  message: string;
}

// Visualization API
export interface PreprocessingVisualization {
  original: string;
  enhanced: string;
  edges: string;
  denoised: string;
  binary: string;
  deskewed?: string;
  final?: string;
  comparison?: string;
}

export interface DetectedViewsVisualization {
  annotated_image: string; // Full drawing with bboxes
  legend: string;
  cropped_views: Record<string, string>; // view_id -> cropped image path
  thumbnails: Record<string, string>;
}

export interface DimensionOverlayVisualization {
  session_id: string;
  view_id: string;
  annotated: string; // View with dimensions overlaid (full path)
  legend: string;
  comparison: string; // Side by side
  dimension_list: string; // Text list
  dimensions_count: number;
  dimensions: any[];
}

export const correctFlowAPI = {
  /**
   * Create a manual session (without AI view detection)
   */
  async createManualSession(file: File): Promise<{ session_id: string; success: boolean; message: string }> {
    const formData = new FormData();
    formData.append('file', file);

    const response = await authFetch(`${CF_BASE}/manual/create-session`, {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 1: Identify views using LLM vision
   */
  async step1IdentifyViews(imageFile: File): Promise<Step1Response> {
    const formData = new FormData();
    formData.append('file', imageFile); // Backend expects 'file' not 'drawing_image'

    const response = await authFetch(`${CF_BASE}/step1/identify-views`, {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 2a: Get cropped view for human review
   */
  async getCroppedView(sessionId: string, viewId: string): Promise<Blob> {
    const response = await authFetch(
      `${CF_BASE}/step2/cropped-view/${sessionId}/${viewId}`
    );
    if (!response.ok) {
      throw new Error(`Failed to fetch cropped view (${response.status})`);
    }
    return response.blob();
  },

  /**
   * STEP 2b: Confirm views (CRITICAL HUMAN GATE)
   */
  async step2ConfirmViews(request: Step2ConfirmRequest): Promise<Step2Response> {
    // Backend expects session_id as query param and views array as body
    const response = await authFetch(
      `${CF_BASE}/step2/confirm-views?session_id=${request.session_id}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.views),
      }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 3: Extract dimensions from confirmed views
   */
  async step3ExtractDimensions(sessionId: string): Promise<Step3Response> {
    const response = await authFetch(
      `${CF_BASE}/step3/extract-dimensions?session_id=${sessionId}`,
      { method: 'POST' }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 3.5: Extract sketches (NEW - THE MISSING LAYER)
   */
  async step3_5ExtractSketches(sessionId: string): Promise<any> {
    const response = await authFetch(
      `${CF_BASE}/step3.5/extract-sketches?session_id=${sessionId}`,
      { method: 'POST' }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 3.5b: Confirm sketch intents (CRITICAL)
   */
  async step3_5ConfirmSketches(sessionId: string, confirmations: any[]): Promise<any> {
    const response = await authFetch(
      `${CF_BASE}/step3.5/confirm-sketches?session_id=${sessionId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(confirmations),
      }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 4: Build feature tree from confirmations (NEW)
   */
  async step4BuildFeatureTree(sessionId: string): Promise<any> {
    const response = await authFetch(
      `${CF_BASE}/step4/build-feature-tree?session_id=${sessionId}`,
      { method: 'POST' }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 4 (OLD): Interpret dimensions (deterministic, no AI)
   * Kept for backward compatibility
   */
  async step4InterpretDimensions(sessionId: string): Promise<Step4Response> {
    const response = await authFetch(
      `${CF_BASE}/step4/interpret-dimensions?session_id=${sessionId}`,
      { method: 'POST' }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 5 (RECOMMENDED): Generate OpenSCAD model from confirmed views
   * Uses the same AI approach as the hybrid workflow
   */
  async step5GenerateOpenSCAD(sessionId: string, model: string = 'claude-sonnet-4.6'): Promise<{
    success: boolean;
    session_id: string;
    scad_code: string;
    parameters: any[];
    message: string;
    chat_enabled: boolean;
    crop_paths: string[];
    next_step: string;
  }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300000);

    try {
      const response = await authFetch(
        `${CF_BASE}/step5/generate-openscad?session_id=${sessionId}&model=${encodeURIComponent(model)}`,
        { method: 'POST', signal: controller.signal }
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({ detail: 'Request failed' }));
        throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
      }
      return response.json();
    } finally {
      clearTimeout(timeoutId);
    }
  },

  /**
   * STEP 5 (CHAT): Refine OpenSCAD model via chat with image support
   */
  async step5Chat(
    sessionId: string,
    message: string,
    options?: {
      errorMessage?: string;
      imageData?: string;
      referenceCrops?: string[];
    }
  ): Promise<{
    success: boolean;
    message: string;
    scad_code: string;
    parameters: any[];
    chat_history: Array<{ role: string; content: string }>;
    can_undo: boolean;
    tool_used: string;
  }> {
    const response = await authFetch(
      `${CF_BASE}/step5/chat?session_id=${sessionId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          error_message: options?.errorMessage,
          image_data: options?.imageData,
          reference_crops: options?.referenceCrops,
        }),
      }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 5: Undo last OpenSCAD change
   */
  async step5Undo(sessionId: string): Promise<{
    success: boolean;
    scad_code: string;
    parameters: any[];
    can_undo: boolean;
  }> {
    const response = await authFetch(
      `${CF_BASE}/step5/undo?session_id=${sessionId}`,
      { method: 'POST' }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 5 (VALIDATE): Validate generated model against sketches and dimensions
   */
  async step5Validate(sessionId: string): Promise<{
    success: boolean;
    validation_passed: boolean;
    score: number;
    issues: string[];
    suggestions: string[];
    summary: string;
    auto_fix_prompt?: string;
  }> {
    const response = await authFetch(
      `${CF_BASE}/step5/validate?session_id=${sessionId}`,
      { method: 'POST' }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 5: Apply parameter changes without AI
   */
  async step5ApplyParameters(
    sessionId: string,
    parameters: Record<string, number | string>
  ): Promise<{
    success: boolean;
    scad_code: string;
    parameters: any[];
  }> {
    const response = await authFetch(
      `${CF_BASE}/step5/apply-parameters?session_id=${sessionId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parameters),
      }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 5: Get available crops for reference in chat
   */
  async step5GetCrops(sessionId: string): Promise<{
    success: boolean;
    crops: Array<{
      id: string;
      type: string;
      path: string;
      url: string;
    }>;
    original_drawing: string;
  }> {
    const response = await authFetch(`${CF_BASE}/step5/crops/${sessionId}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 5 (LEGACY): Generate 3D from feature tree
   */
  async step5GenerateFromFeatureTree(sessionId: string): Promise<any> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300000);

    try {
      const response = await authFetch(
        `${CF_BASE}/step5/generate-from-feature-tree?session_id=${sessionId}`,
        { method: 'POST', signal: controller.signal }
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({ detail: 'Request failed' }));
        throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
      }
      return response.json();
    } finally {
      clearTimeout(timeoutId);
    }
  },

  /**
   * STEP 5 (OLD): Generate parametric skeleton
   * Kept for backward compatibility
   */
  async step5GenerateSkeleton(sessionId: string): Promise<Step5Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300000);

    try {
      const response = await authFetch(
        `${CF_BASE}/step5/generate-skeleton?session_id=${sessionId}`,
        { method: 'POST', signal: controller.signal }
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({ detail: 'Request failed' }));
        throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
      }
      return response.json();
    } finally {
      clearTimeout(timeoutId);
    }
  },

  /**
   * STEP 6: Apply parametric edits
   */
  async step6Edit(request: Step6EditRequest): Promise<any> {
    const response = await authFetch(
      `${CF_BASE}/step6/edit?session_id=${request.session_id}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.operations),
      }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * STEP 7: Export final part
   */
  async step7Export(request: Step7ExportRequest): Promise<Step7Response> {
    const response = await authFetch(
      `${CF_BASE}/step7/export?session_id=${request.session_id}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.formats),
      }
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * Get preprocessing visualization (OpenCV steps)
   */
  async getPreprocessingVisualization(
    sessionId: string
  ): Promise<PreprocessingVisualization> {
    const response = await authFetch(`${VIZ_BASE}/preprocessing/${sessionId}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * Get detected views visualization (bboxes on original)
   */
  async getDetectedViewsVisualization(
    sessionId: string
  ): Promise<DetectedViewsVisualization> {
    const response = await authFetch(`${VIZ_BASE}/detected-views/${sessionId}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * Get dimension overlay visualization
   */
  async getDimensionOverlay(
    sessionId: string,
    viewId: string
  ): Promise<DimensionOverlayVisualization> {
    const response = await authFetch(
      `${VIZ_BASE}/dimensions-overlay/${sessionId}/${viewId}`
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Request failed' }));
      throw new Error(extractErrorMessage(err, `Request failed with status ${response.status}`));
    }
    return response.json();
  },

  /**
   * Get image URL for serving
   */
  getImageUrl(sessionId: string, imagePath: string): string {
    return `${VIZ_BASE}/image/${sessionId}/${imagePath}`;
  },

  /**
   * Get download URL for export file
   */
  getDownloadUrl(_sessionId: string, exportId: string, format: 'step' | 'iges' | 'stl'): string {
    return `${CF_BASE}/download/final/${exportId}/${format}`;
  },
};
