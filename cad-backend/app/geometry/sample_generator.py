"""
Sample geometry generator for Connecting Rod Cap.
Based on user-provided pythonOCC code.
"""
import os
from OCC.Core.gp import gp_Pnt, gp_Dir, gp_Ax2, gp_Vec
from OCC.Core.BRepPrimAPI import (
    BRepPrimAPI_MakeBox,
    BRepPrimAPI_MakeCylinder
)
from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCC.Core.STEPControl import STEPControl_Writer, STEPControl_AsIs
from OCC.Core.IFSelect import IFSelect_RetDone

def generate_conn_rod_cap(output_path: str) -> bool:
    """
    Generate Connecting Rod Cap sample geometry.
    
    Args:
        output_path: Path where the STEP file should be saved.
        
    Returns:
        bool: True if successful, False otherwise.
    """
    try:
        # 1. Base block
        block = BRepPrimAPI_MakeBox(290, 250, 145).Shape()

        # 2. Semi-cylindrical cut (big bearing)
        outer_cyl = BRepPrimAPI_MakeCylinder(
            gp_Ax2(gp_Pnt(145, 125, 0), gp_Dir(0, 0, 1)),
            130,
            145
        ).Shape()

        block = BRepAlgoAPI_Cut(block, outer_cyl).Shape()

        # 3. Inner bearing cut
        inner_cyl = BRepPrimAPI_MakeCylinder(
            gp_Ax2(gp_Pnt(145, 125, 0), gp_Dir(0, 0, 1)),
            92.5,
            145
        ).Shape()

        block = BRepAlgoAPI_Cut(block, inner_cyl).Shape()

        # 4. Bolt holes
        for x in [70, 220]:
            for y in [40, 210]:
                hole = BRepPrimAPI_MakeCylinder(
                    gp_Ax2(gp_Pnt(x, y, 0), gp_Dir(0, 0, 1)),
                    5,
                    145
                ).Shape()
                block = BRepAlgoAPI_Cut(block, hole).Shape()

        # 5. Export STEP
        writer = STEPControl_Writer()
        writer.Transfer(block, STEPControl_AsIs)
        status = writer.Write(output_path)

        return status == IFSelect_RetDone

    except Exception as e:
        print(f"Error generating sample model: {str(e)}")
        return False
