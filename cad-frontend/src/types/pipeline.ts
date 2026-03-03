/**
 * Types for the correct pipeline API
 */

export interface AxisSegment {
  index: number;
  z_start: number;
  z_end: number;
  diameter: number;
  tolerance?: string | null;
  fit?: string | null;
  confidence: number;
}

export interface AxisLayout {
  strategy: string;
  axis: string;
  total_length: number;
  segments: AxisSegment[];
  confidence: number;
  warnings: string[];
  locked: boolean;
  requires_confirmation: boolean;
}

export interface DimensionGroupData {
  radial: Array<{
    value: number;
    tolerance?: string | null;
    fit?: string | null;
    confidence: number;
  }>;
  axial: Array<{
    value: number;
    confidence: number;
  }>;
  transitions: Array<{
    type: string;
    radius?: number | null;
    angle?: number | null;
    length?: number | null;
    confidence: number;
  }>;
}

export interface ExtractionResponse {
  success: boolean;
  stage: string;
  layout?: AxisLayout;
  warnings: string[];
  errors: string[];
  metadata: {
    dimension_group_full?: DimensionGroupData;
    processing_time?: number;
    classification?: any;
    symbols?: any;
  };
}

export interface GenerationResponse {
  success: boolean;
  stage: string;
  step_file_id?: string;
  download_url?: string;
  warnings: string[];
  errors: string[];
  files?: {
    step?: string;
    iges?: string;
    stl?: string;
  };
  metadata?: any;
  part_name?: string;
}

export interface LayoutConfirmation {
  layout: AxisLayout;
  dimension_group: DimensionGroupData;
  part_name: string;
  material: string;
  classification?: any;
}
