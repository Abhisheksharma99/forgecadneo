#!/usr/bin/env python3
"""
check_drawing_env.py — Validate that all drawing/export dependencies are available
and that the OCC HLR (Hidden Line Removal) pipeline works end-to-end.

Exit 0  — every import passed and HLR sanity check produced edges.
Exit 1  — one or more imports failed or HLR check returned zero edges.
"""

import sys

failures = []

# ---------------------------------------------------------------------------
# 1. Import checks
# ---------------------------------------------------------------------------

def check_import(label, fn):
    """Run fn(); record label on failure. Returns True on success."""
    try:
        fn()
        print(f"  OK    {label}")
        return True
    except Exception as exc:
        print(f"  FAIL  {label}  ({exc})")
        failures.append(label)
        return False


print("=== Import checks ===")

check_import(
    "OCC.Core.HLRBRep (HLRBRep_Algo, HLRBRep_HLRToShape)",
    lambda: __import__("OCC.Core.HLRBRep", fromlist=["HLRBRep_Algo", "HLRBRep_HLRToShape"]),
)
check_import(
    "OCC.Core.HLRAlgo (HLRAlgo_Projector)",
    lambda: __import__("OCC.Core.HLRAlgo", fromlist=["HLRAlgo_Projector"]),
)
check_import(
    "OCC.Core.ShapeUpgrade (ShapeUpgrade_UnifySameDomain)",
    lambda: __import__("OCC.Core.ShapeUpgrade", fromlist=["ShapeUpgrade_UnifySameDomain"]),
)
check_import(
    "OCC.Core.STEPControl (STEPControl_Reader)",
    lambda: __import__("OCC.Core.STEPControl", fromlist=["STEPControl_Reader"]),
)
check_import(
    "OCC.Core.BRepPrimAPI (BRepPrimAPI_MakeBox)",
    lambda: __import__("OCC.Core.BRepPrimAPI", fromlist=["BRepPrimAPI_MakeBox"]),
)
check_import("svgwrite", lambda: __import__("svgwrite"))
check_import("ezdxf", lambda: __import__("ezdxf"))
check_import("trimesh", lambda: __import__("trimesh"))
check_import("fitz (pymupdf)", lambda: __import__("fitz"))

# ---------------------------------------------------------------------------
# 2. OCC version
# ---------------------------------------------------------------------------

print()
print("=== OCC version ===")
try:
    import OCC
    occ_version = OCC.VERSION
    print(f"  OCC version: {occ_version}")
except Exception as exc:
    print(f"  FAIL  could not read OCC.VERSION: {exc}")
    failures.append("OCC.VERSION")
    occ_version = "unknown"

# ---------------------------------------------------------------------------
# 3. HLR sanity check
# ---------------------------------------------------------------------------

print()
print("=== HLR sanity check ===")

hlr_ok = False
try:
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox
    from OCC.Core.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
    from OCC.Core.HLRAlgo import HLRAlgo_Projector
    from OCC.Core.gp import gp_Ax2, gp_Pnt, gp_Dir
    from OCC.Core.TopExp import TopExp_Explorer
    from OCC.Core.TopAbs import TopAbs_EDGE

    # Build a 100×50×20 box
    box = BRepPrimAPI_MakeBox(100.0, 50.0, 20.0).Shape()
    print("  Built box: 100 × 50 × 20")

    # Set up HLR with a default front-view projector (gp_Ax2 default = XOY plane, Z toward viewer)
    hlr = HLRBRep_Algo()
    hlr.Add(box)
    projector = HLRAlgo_Projector(gp_Ax2())
    hlr.Projector(projector)
    hlr.Update()
    hlr.Hide()

    # Extract visible edges
    hlr_shape = HLRBRep_HLRToShape(hlr)
    visible_compound = hlr_shape.VCompound()

    # Count edges in the compound
    explorer = TopExp_Explorer(visible_compound, TopAbs_EDGE)
    edge_count = 0
    while explorer.More():
        edge_count += 1
        explorer.Next()

    print(f"  Visible-edge count (VCompound): {edge_count}")

    if edge_count > 0:
        print("  HLR check PASSED")
        hlr_ok = True
    else:
        print("  HLR check FAILED — zero edges returned from VCompound")
        failures.append("HLR sanity check (zero edges)")

except Exception as exc:
    print(f"  HLR check FAILED — {exc}")
    failures.append(f"HLR sanity check ({exc})")

# ---------------------------------------------------------------------------
# 4. Summary and exit code
# ---------------------------------------------------------------------------

print()
print("=== Summary ===")
if failures:
    print(f"  FAILED ({len(failures)} item(s)):")
    for f in failures:
        print(f"    - {f}")
    sys.exit(1)
else:
    print(f"  All checks PASSED  (OCC {occ_version}, {edge_count} visible edges)")
    sys.exit(0)
