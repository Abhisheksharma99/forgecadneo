# Implementation Guide: Block-Based Construction Strategy

## What You Need to Build Next

Now that Manufacturing Intent correctly identifies parts that CANNOT be revolved, you need to implement the **block-based construction strategy**.

This is the inverse of the revolve strategy. Instead of:
```
revolve(diameter_segments, total_length, transitions)
```

You'll do:
```
block = create_base_block(length, width, height)
block = cut_semicircular_bore(block, diameter, depth)
block = drill_holes(block, pattern, specs)
block = apply_fillets(block, radii)
```

## Architecture Overview

```
EXTRACT & CONFIRM
  ↓
Manufacturing Intent
  ├─→ Strategy: revolve?    → AxisResolver → Base segments → Apply features
  │
  └─→ Strategy: block_based → BlockResolver → Base block → Apply operations
                                   ↓
                            Return construction plan
                                   ↓
                            User confirms
                                   ↓
                            Execute operations
```

## File Structure to Create

```
app/geometry/
├── block_based_generator.py       (NEW - BlockResolver)
├── operations/
│   ├── cut_operations.py          (NEW)
│   ├── hole_operations.py         (NEW)
│   └── pattern_operations.py      (NEW)
└── construction_plan.py           (NEW - Define operations)
```

## Key Files to Modify

### 1. `app/ai/correct_pipeline.py`

Already has the gate in place. After detecting `strategy: block_based`:

```python
# When block_based is detected:
from app.geometry.block_based_generator import resolve_block_based_layout

layout = resolve_block_based_layout(
    dimensions=dim_group,
    intent=intent,
    symbols=symbols
)
```

### 2. Create `app/geometry/block_based_generator.py`

```python
"""
Block-based geometry construction.

For parts with block topology:
- Base solid
- Subtractive operations (cuts, holes)
- Additive features (pads, bosses)

This replaces revolve-based construction for non-axisymmetric parts.
"""

def resolve_block_based_layout(dimensions, intent, symbols):
    """
    Convert dimensions → construction plan for block-based parts.
    
    Returns a structured plan (NOT geometry yet).
    User confirms plan → then execute.
    """
    
    # 1. Detect base block dimensions
    # 2. Identify cut operations
    # 3. Detect hole patterns
    # 4. Order operations
    # 5. Return plan for human confirmation
```

## What "Block-Based Layout" Returns

Instead of axis segments, it returns an **OPERATIONAL CONSTRUCTION PLAN**:

```json
{
  "strategy": "block_based",
  "construction_plan": [
    {
      "step": 1,
      "operation": "create_block",
      "dimensions": {
        "length": 290,
        "width": 240,
        "height": 145
      },
      "confidence": 0.92
    },
    {
      "step": 2,
      "operation": "cut_semicircular",
      "parameters": {
        "diameter": 185,
        "axis": "X",
        "depth": "through",
        "position": {"x": "center", "y": "center"}
      },
      "confidence": 0.88
    },
    {
      "step": 3,
      "operation": "drill_pattern",
      "parameters": {
        "holes": 4,
        "diameter": 10,
        "pattern": "rectangular",
        "spacing": [50, 50],
        "depth": 30
      },
      "confidence": 0.85
    },
    {
      "step": 4,
      "operation": "fillet",
      "radius": 2,
      "edges": "all_sharp",
      "confidence": 0.90
    }
  ],
  "symmetry": {"type": "planar", "plane": "YZ"},
  "confidence": 0.88,
  "locked": false
}
```

## UI Changes Required

### Current UI (Axis-based):
```
Review Axis Layout
- Segment 0: Ø250 from 0-48mm
- Segment 1: Ø50 from 48-97mm
[Confirm Layout] [Edit] [Cancel]
```

### New UI (Block-based):
```
Manufacturing Intent Confirmed: Split Bearing Cap

Proposed Construction Plan:
1. Create base block 290×240×145 mm
2. Cut semicircular bore Ø185 through
3. Drill 4 holes M10 in pattern
4. Apply R2 fillets to edges

[Confirm Plan] [Edit Operations] [Select Different Strategy] [Cancel]
```

## How to Make It Deterministic

The key insight: **Operations are more deterministic than geometry dimensions**.

```
Why this works:
- "Create block 290×240×145" is unambiguous
- "Cut semicircular bore Ø185" is unambiguous
- "Drill 4 holes M10" is unambiguous
- Humans think in operations, not segments

Why axis layout fails:
- "6 Ø with 7 lengths" is ambiguous
- "Which Ø goes with which length?" ambiguous
- "Is this diameter the bore or the shaft?" ambiguous
```

## Pseudocode for Block-Based Resolver

```python
def resolve_block_based_layout(dimensions, intent, symbols):
    plan = []
    
    # Step 1: Infer base block
    axials = dimensions.axial_dimensions
    # Use largest values for base dimensions
    base = {
        "length": max([a.value for a in axials]),
        "width": second_max([a.value for a in axials]),
        "height": third_max([a.value for a in axials])
    }
    
    plan.append({
        "operation": "create_block",
        "dimensions": base,
        "confidence": 0.90
    })
    
    # Step 2: Identify primary cut
    # Large radius → semicircular bore
    radials = dimensions.radial_dimensions
    if has_large_radius(radials):
        large_r = get_largest_radius(radials)
        plan.append({
            "operation": "cut_semicircular",
            "diameter": large_r * 2,
            "confidence": 0.85
        })
    
    # Step 3: Identify hole patterns
    # Multiple small Ø → hole pattern
    small_diameters = [d for d in radials if d.value < 50]
    if len(small_diameters) >= 4:
        plan.append({
            "operation": "drill_pattern",
            "count": len(small_diameters),
            "diameter": small_diameters[0].value,
            "pattern": "symmetric",
            "confidence": 0.80
        })
    
    return plan
```

## Next Priority

1. **Create `block_based_generator.py`** with the resolver
2. **Modify pipeline** to instantiate it when `strategy: block_based`
3. **Update UI** to show construction plan confirmation
4. **Implement operation execution** using pythonOCC:
   - `create_block(L, W, H)`
   - `cut_semicircular(solid, diameter, axis)`
   - `drill_holes(solid, pattern)`
   - `apply_fillets(solid, radius)`

## Why This Will Work

- ✅ No forced geometry
- ✅ Operations match how humans think
- ✅ Humans can edit operations easily
- ✅ pythonOCC can execute deterministically
- ✅ No dimension ambiguity (operations don't need exact mapping)

## The Breakthrough

The reason I could identify the part correctly is because I think in **operations**, not **geometry**.

You've now built that same capability into the system.

Next step: execute those operations deterministically.
