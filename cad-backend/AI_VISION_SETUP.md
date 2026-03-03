# 🚀 AI Vision Multi-Agent System - Setup Guide

## Overview

The ForgeCadNeo AI Vision system uses **5 specialized AI agents** powered by GPT-4 Vision to extract comprehensive 3D models from complex engineering drawings.

### Multi-Agent Pipeline:

```
┌─────────────────────────────────────────────┐
│  📤 Upload Drawing (JPG/PNG/PDF)            │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  🔍 Agent 1: Drawing Classifier             │
│     • Identify part type (shaft/plate/cast) │
│     • Assess complexity level               │
│     • Determine manufacturing process       │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  📏 Agent 2: Dimension Extractor            │
│     • Extract ALL dimensions (Ø, R, mm)     │
│     • Capture spatial context               │
│     • Handle rotated text                   │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  🔧 Agent 3: Feature Detector               │
│     • Detect holes, fillets, chamfers       │
│     • Identify threads, slots, pockets      │
│     • Extract feature parameters            │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  🏗️  Agent 4: Geometry Synthesizer          │
│     • Reconstruct 3D geometry from 2D views │
│     • Generate revolve/extrude profiles     │
│     • Determine feature application order   │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  📄 Agent 5: JSON Generator                 │
│     • Convert to PartDefinition schema      │
│     • Validate against OCCT requirements    │
│     • Add metadata and confidence scores    │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  ⚙️  OCCT Geometry Generation               │
│     • Build 3D solid model                  │
│     • Export STEP/IGES/STL                  │
└─────────────────────────────────────────────┘
```

## Prerequisites

1. **OpenAI API Key** (required)
   - Sign up at: https://platform.openai.com/
   - Billing must be enabled
   - Recommended: GPT-4o or GPT-4 Vision Preview

2. **Python Packages**
   ```bash
   pip install openai  # Version 1.x required
   ```

## Setup Instructions

### Step 1: Get OpenAI API Key

1. Go to https://platform.openai.com/api-keys
2. Create a new secret key
3. Copy the key (starts with `sk-`)

### Step 2: Configure Environment

Create `.env` file in `cad-backend/`:

```bash
# Required: OpenAI API Configuration
OPENAI_API_KEY=sk-your-actual-api-key-here

# AI Model Configuration
AI_VISION_MODEL=gpt-4o  # Recommended: gpt-4o (faster, cheaper than gpt-4-vision-preview)
AI_VISION_DETAIL=high    # Image detail level: low, high, auto
AI_TEMPERATURE=0.1       # Low for precise extraction
AI_MAX_TOKENS=4096       # Max response length

# Feature Flags
ENABLE_AI_VISION=true            # Set to true to enable AI vision
FALLBACK_TO_TESSERACT=true      # Fallback to Tesseract if AI fails
```

### Step 3: Install Dependencies

```bash
cd cad-backend
pip install openai
```

### Step 4: Verify Configuration

Check AI Vision status:

```bash
curl http://localhost:8000/api/ocr/health
```

Expected response:
```json
{
  "status": "healthy",
  "ai_vision_available": true,
  "ai_vision_model": "gpt-4o",
  "tesseract_available": true
}
```

## Usage

### API Endpoint

**POST** `/api/ocr/extract-ai-vision`

Upload an engineering drawing and get comprehensive PartDefinition JSON.

#### Example (cURL):

```bash
curl -X POST http://localhost:8000/api/ocr/extract-ai-vision \
  -F "file=@/path/to/drawing.jpg" \
  | python -m json.tool
```

#### Example (Python):

```python
import requests

with open('railway_component.jpg', 'rb') as f:
    response = requests.post(
        'http://localhost:8000/api/ocr/extract-ai-vision',
        files={'file': f}
    )

result = response.json()
print(f"Success: {result['success']}")
print(f"Confidence: {result['confidence']*100:.1f}%")
print(f"Part Type: {result['agent_pipeline']['agent1_classification']['part_type']}")
print(f"Dimensions Found: {result['agent_pipeline']['agent2_dimensions']['dimensions_found']}")
print(f"Features Found: {result['agent_pipeline']['agent3_features']['features_found']}")

# Get PartDefinition
part_def = result['part_definition']
print(f"Features: {len(part_def['features'])}")
```

### Frontend Usage

The frontend automatically tries AI Vision first, then falls back to Tesseract:

1. Upload drawing image
2. System automatically attempts AI Vision extraction
3. If AI Vision not configured → Falls back to Tesseract OCR
4. PartDefinition displayed in JSON editor (editable!)
5. Click "Generate Geometry" → Creates 3D model
6. Download STEP/IGES files

### Response Format

```json
{
  "success": true,
  "method": "ai_vision_multi_agent",
  "part_definition": {
    "name": "railway_component",
    "units": "mm",
    "material": {"name": "EN-19", "density": 7.85},
    "features": [
      {
        "type": "revolve",
        "profile": {
          "points": [
            {"x": 0, "y": 0, "z": 0},
            {"x": 105, "y": 0, "z": 0},  // Ø210 (radius 105)
            {"x": 105, "y": 0, "z": 50},
            {"x": 95, "y": 0, "z": 50},   // Step to Ø190
            {"x": 95, "y": 0, "z": 150},
            {"x": 0, "y": 0, "z": 150}
          ],
          "closed": true
        },
        "angle": 360
      },
      {
        "type": "hole",
        "center": {"x": 0, "y": 69, "z": 100},  // Ø138H11
        "diameter": 138,
        "hole_type": "through"
      },
      {
        "type": "fillet",
        "radius": 8.0,
        "edge_indices": null
      }
    ]
  },
  "confidence": 0.82,
  "warnings": [
    "🟡 MEDIUM CONFIDENCE - Verify critical dimensions",
    "⚠️ AI-generated - REVIEW ALL DIMENSIONS before manufacturing"
  ],
  "processing_time": 15.3,
  "agent_pipeline": {
    "agent1_classification": {
      "success": true,
      "confidence": 0.92,
      "part_type": "revolved_shaft",
      "complexity": "complex"
    },
    "agent2_dimensions": {
      "success": true,
      "dimensions_found": 28
    },
    "agent3_features": {
      "success": true,
      "features_found": 12
    },
    "agent4_geometry": {
      "success": true,
      "confidence": 0.78
    },
    "agent5_json": {
      "success": true
    }
  }
}
```

## Confidence Levels

- **>= 0.85**: 🟢 HIGH - Safe for review and generation
- **0.70 - 0.84**: 🟡 MEDIUM - Review critical dimensions carefully
- **< 0.70**: 🔴 LOW - Manual review REQUIRED, significant corrections expected

## Cost Estimates (OpenAI)

**GPT-4o** (Recommended):
- Input: $5 / 1M tokens
- Output: $15 / 1M tokens
- **Cost per drawing**: ~$0.10 - $0.30 (depending on complexity)

**GPT-4 Vision Preview** (Alternative):
- Input: $10 / 1M tokens
- Output: $30 / 1M tokens
- **Cost per drawing**: ~$0.20 - $0.60

### Sample Processing:
- **Simple drawing** (Bolster Plate): ~15k tokens → $0.10
- **Complex drawing** (Railway Component): ~50k tokens → $0.30
- **Very complex** (Cast Part with details): ~80k tokens → $0.50

## Limitations & Warnings

⚠️ **CRITICAL SAFETY NOTES**:

1. **AI is NOT perfect** - Always review dimensions before manufacturing
2. **Confidence < 0.85** - Extra verification required
3. **GD&T tolerances** - May not be fully captured
4. **Ambiguous views** - May require clarification
5. **Handwritten notes** - Less reliable than printed text

### What AI Vision Handles Well:

✅ Multi-view orthographic drawings
✅ Rotated dimension text
✅ Poor scan quality / shadows / creases
✅ Section views and details
✅ Multiple diameters and step changes
✅ Complex profiles (casting, forging)
✅ Thread specifications (M8x1.25)
✅ Fillets, chamfers, holes

### What May Need Manual Correction:

⚠️ Very small dimensions (<1mm)
⚠️ Overlapping annotations
⚠️ Non-standard symbols
⚠️ Assembly drawings (multiple parts)
⚠️ Weld symbols
⚠️ Surface finish specifications (Ra values)

## Troubleshooting

### 1. "AI Vision not configured"

**Solution**: Set `OPENAI_API_KEY` and `ENABLE_AI_VISION=true` in `.env`

### 2. "401 Unauthorized"

**Solution**: Check API key is correct and billing is enabled

### 3. "Rate limit exceeded"

**Solution**: Wait a few seconds or upgrade OpenAI plan

### 4. Low confidence scores

**Solution**:
- Try higher resolution scan
- Ensure drawing is straight (use edge detection)
- Enhance contrast
- Remove shadows/creases

### 5. Missing dimensions

**Solution**:
- Manually edit JSON in the UI
- Click dimension values to modify
- Add missing features using JSON editor

## Alternative: Manual JSON Editing

Even with AI extraction, you can always:

1. **Edit PartDefinition JSON** in the UI editor
2. **Click dimension values** to modify
3. **Add/remove features** manually
4. **Copy from example** and adapt

The AI is a **starting point**, not the final answer!

## Support

- **GitHub Issues**: https://github.com/your-repo/issues
- **Documentation**: https://docs.forgecadneo.com
- **Email**: support@forgecadneo.com

## License

MIT License - See LICENSE file
