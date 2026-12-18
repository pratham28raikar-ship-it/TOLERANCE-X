"""
TOLERANCE X — Optional Local Open CASCADE (OCP / PythonOCC) + FastAPI Geometry Service
For Windows 11 local installations requiring full STEP AP203/AP214/AP242 B-Rep tessellation.
Run locally via: uvicorn python_backend.main:app --host 127.0.0.1 --port 8000
"""

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import numpy as np
import tempfile
import os

app = FastAPI(title="TOLERANCE X Geometry & Simulation Worker", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    has_ocp = False
    try:
        import OCP  # noqa: F401
        has_ocp = True
    except ImportError:
        pass
    return {"status": "ok", "opencascade_available": has_ocp}


@app.post("/step/tessellate")
async def tessellate_step(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith((".step", ".stp")):
        raise HTTPException(status_code=400, detail="Only .step or .stp files are supported.")

    try:
        from OCP.STEPControl import STEPControl_Reader
        from OCP.BRepMesh import BRepMesh_IncrementalMesh
        from OCP.TopExp import TopExp_Explorer
        from OCP.TopAbs import TopAbs_FACE
        from OCP.BRep import BRep_Tool
        from OCP.TopLoc import TopLoc_Location
        from OCP.TopoDS import TopoDS
    except ImportError:
        raise HTTPException(
            status_code=501,
            detail="Open CASCADE (cadquery-ocp / OCP) is not installed in this Python environment.",
        )

    content = await file.read()
    with tempfile.NamedTemporaryFile(delete=False, suffix=".step") as tmp:
        tmp.write(content)
        tmp_path = tmp.name

    try:
        reader = STEPControl_Reader()
        status = reader.ReadFile(tmp_path)
        if status != 1:
            raise HTTPException(status_code=422, detail="Failed to read STEP B-Rep geometry.")
        reader.TransferRoots()
        shape = reader.OneShape()

        BRepMesh_IncrementalMesh(shape, 0.1, False, 0.5, True)
        positions = []
        explorer = TopExp_Explorer(shape, TopAbs_FACE)
        while explorer.More():
            face = TopoDS.Face_s(explorer.Current())
            loc = TopLoc_Location()
            triangulation = BRep_Tool.Triangulation_s(face, loc)
            if triangulation is not None:
                trsf = loc.Transformation()
                for i in range(1, triangulation.NbTriangles() + 1):
                    t = triangulation.Triangle(i)
                    n1, n2, n3 = t.Get()
                    for idx in (n1, n2, n3):
                        p = triangulation.Node(idx).Transformed(trsf)
                        positions.extend([p.X(), p.Y(), p.Z()])
            explorer.Next()

        arr = np.array(positions, dtype=np.float32)
        return {
            "filename": file.filename,
            "triangle_count": len(positions) // 9,
            "positions": arr.tolist(),
        }
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
