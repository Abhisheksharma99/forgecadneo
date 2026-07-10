/**
 * Mode-keyed example content for the workspaces (P6.4).
 *
 * forge  — text→3D prompt chips shown in PromptWorkspace's prompt phase.
 * draft  — example cards for DraftingWorkspace's empty state: each pairs a
 *          descriptive label with the drawing options it demonstrates.
 *
 * CONSTRAINT: keep the forge list content identical to the original
 * PromptWorkspace EXAMPLE_PROMPTS unless deliberately editing marketing copy.
 */

export const EXAMPLE_PROMPTS: Record<'forge' | 'draft', string[]> = {
  forge: [
    'A rectangular mounting bracket 100x50x5mm with 4 corner holes of 8mm diameter',
    'A cylindrical enclosure with ventilation slots, 80mm diameter and 120mm tall',
    'A phone stand with adjustable angle, 100mm wide',
    'A gear with 24 teeth, module 2, 15mm thick with a 10mm center bore',
    'An L-shaped bracket with reinforcement ribs and mounting holes',
    'A cable management clip that snaps onto a 25mm desk edge',
    'A box with a hinged lid and latch assembly',
    'A pen assembly with cap, body, grip, and ink cartridge',
  ],
  draft: [
    'Upload a STEP file → dimensioned front/top/right/iso sheet on A4',
    'Machining drawing: hidden lines on, Ø callouts, 1:2 scale auto-selected',
    'Pick a past Forge generation → instant drawing, no re-upload',
    'DXF export for your CAM package — layers: VISIBLE / HIDDEN / DIM / TITLE',
    'A3 sheet for large parts — scale picked automatically (ISO 5455)',
    'Clean outline drawing: hidden lines off, dimensions on',
    'Print to PDF at true sheet scale straight from the browser',
    'STL works too — mesh-exact silhouettes with overall dimensions',
  ],
};

export const REFINEMENT_CHIPS: string[] = [
  'Make it taller',
  'Add more holes',
  'Round the corners',
  'Make walls thicker',
];

/** Draft-workspace example cards: label + the options they demonstrate. */
export interface DraftExample {
  label: string;
  options: {
    views?: string[];
    sheet?: 'A4' | 'A3';
    include_hidden?: boolean;
    include_dimensions?: boolean;
  };
}

export const DRAFT_EXAMPLES: DraftExample[] = [
  { label: 'Standard 4-view sheet (A4)', options: { sheet: 'A4' } },
  { label: 'Front + top only, no hidden lines', options: { views: ['front', 'top'], include_hidden: false } },
  { label: 'Large part on A3', options: { sheet: 'A3' } },
  { label: 'Outline only (no dimensions)', options: { include_dimensions: false } },
];
