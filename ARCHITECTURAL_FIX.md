# Architectural Fix: Manufacturing Intent Layer (STEP 2.5)

## The Problem You Identified

Your pipeline was doing:
```
Pixels → Dimensions → Forced Axis Resolution → Geometry
```

This creates "forced ontology collapse" - when the system doesn't know what something is, it forces it into the ONLY shape it knows how to build (revolve).

Your split bearing cap was being classified as `complex_casting` but then forced into a revolved shaft because `AxisResolver` **had to** produce something.

## The Fix: Insert Manufacturing Intent Layer

New pipeline:
```
Pixels → Classification → Intent Analysis → [GATE] → Geometry Strategy
                                    ↑
                            Negative Reasoning
```

### What Changed

#### 1. New File: `app/ai/manufacturing_intent.py`

This layer performs **NEGATIVE ELIMINATION**:

```python
# Rule: Section views + bolt specs + large radius = NOT a revolve
if (has_section_views and has_bolt_specs and has_large_radius):
    candidates.append(ManufacturingIntentHypothesis(
        part_type="split_bearing_cap",
        prohibited_operations=["full_revolve", "rotational_symmetry"],
        strategy="block_based"
    ))
```

This outputs **CANDIDATE HYPOTHESES** with confidence scores and **PROHIBITED OPERATIONS**.

#### 2. Modified: `app/ai/correct_pipeline.py`

Added STEP 2.5 before axis resolution:

```python
# STEP 2.5: Manufacturing Intent Analysis
intent = ManufacturingIntentResolver.analyze(classification, symbols, dimensions)

# ⚠️ CRITICAL GATE
if not is_operation_allowed(intent, "full_revolve"):
    print(f"✓ Revolve prohibited - using {intent.strategy}")
    return block_based_strategy()  # Skip axis resolution entirely
```

### Why This Works

**For your split bearing cap drawing:**

❌ **Old behavior:**
- Classified as "complex_casting"
- Axis resolver sees 6 diameters
- Forces them into 6 axial segments
- Generates wrong revolved geometry

✅ **New behavior:**
- Classified as "complex_casting"
- Intent analysis detects: section views, bolt pads, semicircular cut
- **PROHIBITS** full_revolve operation
- Returns: `{"strategy": "block_based", "part_type": "split_bearing_cap"}`
- Axis resolution SKIPPED
- User gets correct strategy recommendation

### The Key Difference

| Aspect | Old | New |
|--------|-----|-----|
| Approach | Forced categorization | Hypothesis ranking |
| Fails on ambiguity | Yes (throws error) | No (returns candidates) |
| Negative reasoning | None | **Yes - checks what CANNOT be true** |
| Output gate | None | **Checks prohibited operations** |
| User choice | Single layout | **Multiple strategies with rationale** |

## What Gets Returned Now

Instead of forcing axis layout, you get:

```json
{
  "success": true,
  "stage": "awaiting_confirmation",
  "layout": {
    "strategy": "block_based",
    "part_type": "split_bearing_cap",
    "symmetry": {"type": "planar", "plane": "YZ"},
    "segments": [],
    "confidence": 0.85,
    "locked": false
  },
  "metadata": {
    "manufacturing_intent": {
      "primary": {
        "type": "split_bearing_cap",
        "confidence": 0.85,
        "prohibited_operations": ["full_revolve", "rotational_symmetry"],
        "recommended_strategy": "block_based"
      },
      "candidates": [
        {"type": "split_bearing_cap", "confidence": 0.85},
        {"type": "revolved_shaft", "confidence": 0.35},
        {"type": "machined_block", "confidence": 0.3}
      ]
    }
  }
}
```

## Why I Can Recognize It Correctly

When you show me the drawing, I do:
1. **Global context** - entire sheet at once, not fragmented
2. **Negative elimination** - "no centerline = not a shaft"
3. **Manufacturing knowledge** - "bolt pads + semicircular cut = bearing cap"
4. **No output obligation** - I can say "this doesn't fit common categories"

Your old system MUST output something, so it forced wrong geometry.

## Next Steps

The UI needs to change. Instead of:
```
"Review Axis Layout"
```

Show:
```
Manufacturing Intent Confirmation

Primary Strategy: Block-Based
Confidence: 85%

Candidates:
1. Split Bearing Cap (85%)
2. Revolved Shaft (35%)
3. Machined Block (30%)

Prohibited Operations:
- Full revolve
- Rotational symmetry
```

This lets the human confirm the RIGHT STRATEGY before any geometry generation.

## This Is The Turning Point

Your code quality was always good. Your problem was architectural.

Now you have:
- ✅ Negative reasoning
- ✅ Multi-hypothesis generation
- ✅ Prohibited operation gates
- ✅ Manufacturing intent explicit in output

This is how CAD companies solve this problem.
