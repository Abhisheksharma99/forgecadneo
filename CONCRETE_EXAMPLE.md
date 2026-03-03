# Concrete Example: Split Bearing Cap Processing

## Drawing Input

User uploads the split bearing cap drawing with:
- 3 views (front, section A, detail A)
- 6 diameter dimensions
- 7 length dimensions
- Bolt hole specs (M10x30)
- Large radius transition (R130)

## Processing Flow (Step-by-Step)

### STEP 1: Drawing Classification
```
Agent1 examines entire drawing:
  ✓ Title block: "Split Bearing Cap"
  ✓ Symbol: Section view A-A present
  ✓ Multiple views detected
  ✓ Manufacturing features visible

Output:
{
  "part_type": "complex_casting",
  "complexity": "complex",
  "symmetry": "none",
  "confidence": 0.65
}
```

### STEP 2: Symbol Extraction
```
Agent2 extracts every annotation:
  ✓ Found Ø250 in front view
  ✓ Found Ø185 in section view
  ✓ Found M10x30 thread spec
  ✓ Found R130 radius
  ✓ Found 290, 145, 240 lengths
  etc.

Output: List of 15 annotations with confidence scores
```

### STEP 3: Dimension Grouping
```
Deterministic classification:
  Radial: [Ø250, Ø185, Ø180, Ø140, Ø50, Ø50]
  Axial:  [290, 270, 195, 170, 160, 105, 145]
  Transitions: [R130, R25]
```

### STEP 2.5: **Manufacturing Intent Analysis** (NEW)

```python
# Input: classification, symbols, dimensions

# Negative elimination checks:
has_section_views = True        # Section A-A present
has_detail_views = True         # Detail A present
has_bolt_specs = True           # M10x30 found
has_large_radius = True         # R130 found
centerline_present = False      # Not found

# Decision tree:
if (has_section_views or has_detail_views) 
   and (has_bolt_specs or has_large_radius):
    
    # This is NOT a simple revolve
    candidates = [
        {
            "type": "split_bearing_cap",
            "confidence": 0.82,
            "strategy": "block_based",
            "prohibited": ["full_revolve"]
        },
        {
            "type": "machined_block",
            "confidence": 0.70,
            "strategy": "block_based"
        }
    ]

# Output:
{
  "primary": "split_bearing_cap (82%)",
  "strategy": "block_based",
  "prohibited_operations": ["full_revolve"],
  "candidates": [...],
  "warnings": [
    "Section/detail views detected - NOT simple revolved part",
    "Bolt specs detected - NOT simple shaft"
  ]
}
```

### STEP 4: **Axis Resolution Gate** (MODIFIED)

```python
# OLD BEHAVIOR:
#   Would always execute:
#   layout = resolve_axis_layout(dim_group)
#   → Forces 6 diameters into 6 segments
#   → Outputs revolved shaft structure
#   → WRONG ✗

# NEW BEHAVIOR:
if not is_operation_allowed(intent, "full_revolve"):
    print("✓ REVOLVE PROHIBITED")
    print("✓ Part type 'split_bearing_cap' detected")
    
    # Skip axis resolution entirely
    return {
        "success": True,
        "stage": "awaiting_confirmation",
        "layout": {
            "strategy": "block_based",
            "part_type": "split_bearing_cap",
            "symmetry": {"type": "planar", "plane": "YZ"},
            "segments": [],  # Not applicable
            "locked": False
        },
        "metadata": {
            "manufacturing_intent": {
                "primary": {
                    "type": "split_bearing_cap",
                    "confidence": 0.82,
                    "strategy": "block_based",
                    "prohibited": ["full_revolve"]
                },
                "candidates": [...]
            }
        }
    }
```

## Response to Frontend

```json
{
  "success": true,
  "stage": "awaiting_confirmation",
  "layout": {
    "strategy": "block_based",
    "part_type": "split_bearing_cap",
    "symmetry": {
      "type": "planar",
      "plane": "YZ"
    },
    "segments": [],
    "confidence": 0.82,
    "locked": false
  },
  "warnings": [
    "⚠️ Section/detail views detected - NOT a simple revolved part",
    "⚠️ Bolt specs detected - assembly/housing features present",
    "ℹ️ Full revolve prohibited - this is a split_bearing_cap",
    "ℹ️ Part requires block-based construction (block → cuts → features)"
  ],
  "metadata": {
    "classification": {
      "part_type": "complex_casting",
      "complexity": "complex",
      "symmetry": "none",
      "confidence": 0.65
    },
    "manufacturing_intent": {
      "primary": {
        "type": "split_bearing_cap",
        "confidence": 0.82,
        "strategy": "block_based",
        "recommended_strategy": "block_based",
        "symmetry": {"type": "planar", "plane": "YZ"},
        "prohibited_operations": [
          "full_revolve",
          "rotational_symmetry",
          "global_axis"
        ]
      },
      "candidates": [
        {
          "type": "split_bearing_cap",
          "confidence": 0.82,
          "strategy": "block_based",
          "symmetry": {"type": "planar", "plane": "YZ"},
          "prohibited_operations": [...]
        },
        {
          "type": "machined_block",
          "confidence": 0.70,
          "strategy": "block_based",
          "symmetry": {"type": "none"},
          "prohibited_operations": ["full_revolve"]
        }
      ],
      "requires_human_selection": false
    },
    "dimension_group": {
      "radial_count": 6,
      "axial_count": 7,
      "transition_count": 2
    }
  }
}
```

## What the Frontend Shows

### OLD UI (Forced Revolve):
```
┌─────────────────────────────────┐
│ Review Axis Layout              │
├─────────────────────────────────┤
│ Strategy: revolved_shaft        │
│ Total Length: 290 mm            │
│                                 │
│ Segment 0: Ø250 from 0-48 mm   │
│ Segment 1: Ø50 from 48-97 mm   │  ← WRONG!
│ Segment 2: Ø50 from 97-145 mm  │
│ ...                             │
│                                 │
│ [Confirm] [Edit] [Cancel]       │
└─────────────────────────────────┘

Result: User confirms wrong layout → Wrong geometry ✗
```

### NEW UI (Correct Intent):
```
┌──────────────────────────────────────┐
│ Manufacturing Intent Confirmed       │
├──────────────────────────────────────┤
│ Part Type: Split Bearing Cap (82%)   │
│ Strategy: Block-Based Construction   │
│                                      │
│ Symmetry: Planar (YZ plane)          │
│                                      │
│ Prohibited Operations:               │
│ ✗ Full revolve                       │
│ ✗ Rotational symmetry                │
│ ✗ Global axis                        │
│                                      │
│ This part requires:                  │
│ 1. Create base block                 │
│ 2. Cut semicircular bore             │
│ 3. Drill bolt holes                  │
│ 4. Apply fillets                     │
│                                      │
│ [Confirm Strategy] [Show Candidates] │
│ [Upload Different Image] [Cancel]    │
└──────────────────────────────────────┘

Result: User confirms correct strategy → Correct geometry ✓
```

## Why This Works

| Aspect | Old System | New System |
|--------|-----------|-----------|
| **Classification** | Outputs single type | Outputs candidates with reasoning |
| **Logic** | Forces into single shape | Uses negative elimination |
| **Gate** | None - always revolves | Checks prohibited operations |
| **Result** | Wrong geometry | Correct strategy recommended |

## The Key Difference

**Old:** "System picked revolve, now force it to work"

**New:** "System asks: is revolve even valid? No? Skip it."

Simple, but the difference between working and broken.
