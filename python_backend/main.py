"""
TOLERANCE X — Open CASCADE (OCP) + FastAPI CAD Geometry Service v2.1
For local Windows 11 / Linux / macOS installations requiring full
STEP AP203/AP214/AP242 B-Rep tessellation, assembly extraction, and mass properties.

Run locally via:
    uvicorn python_backend.main:app --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import logging
import os
import tempfile
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .geometry_utils import (
    MAX_STEP_BYTES,
    MAX_TRIANGLES_LIMIT,
    clamp_deflection_params,
    compute_adaptive_deflection,
    merge_mesh_chunks,
    parse_step_header_metadata,
    process_face_triangles,
    sanitize_filename,
    validate_step_extension,
    validate_step_header,
)

logger = logging.getLogger("tolerance_x.cad")

app = FastAPI(
    title="TOLERANCE X CAD Geometry Engine",
    version="2.1.0",
)

_default_origins = "http://localhost:3000,http://127.0.0.1:3000"
_allowed_origins = [
    o.strip()
    for o in os.environ.get("OPENCASCADE_ALLOWED_ORIGINS", _default_origins).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Accept"],
)


def _check_ocp_available() -> bool:
    try:
        import OCP.STEPControl  # noqa: F401
        return True
    except ImportError:
        return False


async def _read_upload_bounded_async(upload: UploadFile, max_bytes: int) -> bytes:
    chunks: List[bytes] = []
    total = 0
    chunk_size = 1024 * 1024  # 1 MB
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"STEP file exceeds {max_bytes // (1024 * 1024)} MB limit.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _extract_named_shapes_xde(tmp_path: str) -> Tuple[List[Tuple[str, Any]], List[Dict[str, str]]]:
    """
    Attempt to extract assembly hierarchy and named component shapes via STEPCAFControl_Reader.
    Returns (named_shapes, assembly_links). Empty list indicates fallback to STEPControl_Reader.
    """
    from OCP.STEPCAFControl import STEPCAFControl_Reader
    from OCP.IFSelect import IFSelect_RetDone
    from OCP.TDocStd import TDocStd_Document
    from OCP.TCollection import TCollection_ExtendedString
    from OCP.XCAFDoc import XCAFDoc_DocumentTool
    from OCP.TDF import TDF_LabelSequence
    from OCP.TDataStd import TDataStd_Name
    from OCP.TopLoc import TopLoc_Location

    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    caf_reader = STEPCAFControl_Reader()
    caf_reader.SetNameMode(True)
    caf_reader.SetColorMode(False)
    caf_reader.SetLayerMode(False)

    if caf_reader.ReadFile(tmp_path) != IFSelect_RetDone:
        return [], []
    if not caf_reader.Transfer(doc):
        return [], []

    shape_tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())

    def label_name(lbl: Any, fallback: str) -> str:
        name_attr = TDataStd_Name()
        if lbl.FindAttribute(TDataStd_Name.GetID_s(), name_attr):
            raw = name_attr.Get().ToExtString()
            if raw and raw.strip():
                return raw.strip()
        return fallback

    named_shapes: List[Tuple[str, Any]] = []
    assembly_links: List[Dict[str, str]] = []

    free_labels = TDF_LabelSequence()
    shape_tool.GetFreeShapes(free_labels)

    def walk(lbl: Any, parent_loc: TopLoc_Location, parent_name: Optional[str], depth: int) -> None:
        if depth > 12:
            return
        comp_name = label_name(lbl, f"Part_{len(named_shapes) + 1}")
        local_loc = shape_tool.GetLocation_s(lbl)
        world_loc = parent_loc.Multiplied(local_loc)

        ref_lbl = lbl
        if shape_tool.IsReference_s(lbl):
            from OCP.TDF import TDF_Label
            target = TDF_Label()
            if shape_tool.GetReferredShape_s(lbl, target):
                ref_lbl = target
                comp_name = label_name(target, comp_name)

        if parent_name:
            assembly_links.append({"parent": parent_name, "child": comp_name})

        if shape_tool.IsAssembly_s(ref_lbl):
            children = TDF_LabelSequence()
            shape_tool.GetComponents_s(ref_lbl, children)
            for i in range(1, children.Length() + 1):
                walk(children.Value(i), world_loc, comp_name, depth + 1)
        else:
            shape = shape_tool.GetShape_s(ref_lbl)
            if not shape.IsNull():
                located_shape = shape.Located(world_loc)
                named_shapes.append((comp_name, located_shape))

    for i in range(1, free_labels.Length() + 1):
        walk(free_labels.Value(i), TopLoc_Location(), None, 0)

    return named_shapes, assembly_links


def _extract_shapes_fallback(tmp_path: str, fallback_name: str) -> List[Tuple[str, Any]]:
    """Standard STEPControl_Reader fallback grouped by solid when XDE hierarchy is absent."""
    from OCP.STEPControl import STEPControl_Reader
    from OCP.IFSelect import IFSelect_RetDone
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopAbs import TopAbs_SOLID

    reader = STEPControl_Reader()
    if reader.ReadFile(tmp_path) != IFSelect_RetDone:
        raise HTTPException(status_code=422, detail="Open CASCADE could not read this STEP file.")
    if reader.TransferRoots() == 0:
        raise HTTPException(status_code=422, detail="No transferable CAD geometry found in STEP file.")

    root_shape = reader.OneShape()
    if root_shape.IsNull():
        raise HTTPException(status_code=422, detail="STEP file contains no valid B-Rep geometry.")

    solids: List[Tuple[str, Any]] = []
    explorer = TopExp_Explorer(root_shape, TopAbs_SOLID)
    while explorer.More():
        idx = len(solids) + 1
        solids.append((f"{fallback_name}_Solid_{idx}", explorer.Current()))
        explorer.Next()

    if solids:
        if len(solids) == 1:
            return [(fallback_name, solids[0][1])]
        return solids
    return [(fallback_name, root_shape)]


def _tessellate_shape(
    name: str,
    shape: Any,
    linear_deflection: float,
    angular_deflection: float,
    smooth_normals: bool,
    max_remaining_triangles: int,
) -> Tuple[Optional[Dict[str, Any]], int, float, float, bool]:
    """
    Validate, tessellate, and compute B-Rep properties for a single shape.
    Returns (merged_result_or_none, face_count, analytical_area, analytical_volume, is_valid).
    """
    from OCP.BRepCheck import BRepCheck_Analyzer
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
    from OCP.BRep import BRep_Tool
    from OCP.TopLoc import TopLoc_Location
    from OCP.TopoDS import TopoDS
    from OCP.GProp import GProp_GProps
    from OCP.BRepGProp import BRepGProp

    analyzer = BRepCheck_Analyzer(shape)
    is_valid = bool(analyzer.IsValid())

    mesher = BRepMesh_IncrementalMesh(shape, linear_deflection, False, angular_deflection, True)
    mesher.Perform()
    if not mesher.IsDone():
        raise HTTPException(status_code=422, detail=f"Tessellation failed for component '{name}'.")

    # Analytical B-Rep surface area & volume
    analytical_area = 0.0
    analytical_vol = 0.0
    try:
        surf_props = GProp_GProps()
        BRepGProp.SurfaceProperties_s(shape, surf_props)
        analytical_area = float(surf_props.Mass())
        vol_props = GProp_GProps()
        BRepGProp.VolumeProperties_s(shape, vol_props)
        analytical_vol = float(abs(vol_props.Mass()))
    except Exception:
        pass

    pos_chunks: List[np.ndarray] = []
    norm_chunks: List[np.ndarray] = []
    mesh_area = 0.0
    mesh_vol = 0.0
    face_count = 0
    tri_total = 0

    explorer = TopExp_Explorer(shape, TopAbs_FACE)
    while explorer.More():
        face = TopoDS.Face_s(explorer.Current())
        location = TopLoc_Location()
        triangulation = BRep_Tool.Triangulation_s(face, location)

        if triangulation is not None:
            face_count += 1
            nb_nodes = triangulation.NbNodes()
            nb_tris = triangulation.NbTriangles()
            if tri_total + nb_tris > max_remaining_triangles:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Mesh exceeded safety limit of {MAX_TRIANGLES_LIMIT:,} triangles. "
                        "Increase linear_deflection or simplify the assembly."
                    ),
                )

            transform = location.Transformation()
            nodes = np.empty((nb_nodes, 3), dtype=np.float64)
            for i in range(1, nb_nodes + 1):
                p = triangulation.Node(i).Transformed(transform)
                nodes[i - 1, 0] = p.X()
                nodes[i - 1, 1] = p.Y()
                nodes[i - 1, 2] = p.Z()

            tris = np.empty((nb_tris, 3), dtype=np.int64)
            for i in range(1, nb_tris + 1):
                n1, n2, n3 = triangulation.Triangle(i).Get()
                tris[i - 1, 0] = n1 - 1
                tris[i - 1, 1] = n2 - 1
                tris[i - 1, 2] = n3 - 1

            is_reversed = face.Orientation() == TopAbs_REVERSED
            face_data = process_face_triangles(
                nodes,
                tris,
                reversed_orientation=is_reversed,
                smooth_normals=smooth_normals,
            )

            if face_data["triangle_count"] > 0:
                pos_chunks.append(face_data["positions"])
                norm_chunks.append(face_data["normals"])
                mesh_area += face_data["area"]
                mesh_vol += face_data["signed_volume"]
                tri_total += face_data["triangle_count"]

        explorer.Next()

    if not pos_chunks:
        return None, face_count, analytical_area, analytical_vol, is_valid

    final_area = analytical_area if analytical_area > 0 else mesh_area
    final_vol = analytical_vol if analytical_vol > 0 else abs(mesh_vol)
    merged = merge_mesh_chunks(name, pos_chunks, norm_chunks, final_area, final_vol)
    return merged, face_count, final_area, final_vol, is_valid


def _estimate_diagonal(shape: Any) -> float:
    from OCP.Bnd import Bnd_Box
    from OCP.BRepBndLib import BRepBndLib

    box = Bnd_Box()
    BRepBndLib.Add_s(shape, box)
    if box.IsVoid():
        return 0.0
    xmin, ymin, zmin, xmax, ymax, zmax = box.Get()
    return float(np.linalg.norm([xmax - xmin, ymax - ymin, zmax - zmin]))


@app.get("/health")
def health():
    ocp_ready = _check_ocp_available()
    return {
        "status": "ok",
        "engine": "Open CASCADE" if ocp_ready else "Open CASCADE Missing",
        "opencascade_available": ocp_ready,
        "version": "2.1.0",
        "limits": {
            "maxFileSizeMb": MAX_STEP_BYTES // (1024 * 1024),
            "maxTriangles": MAX_TRIANGLES_LIMIT,
        },
    }


@app.post("/step/tessellate")
async def tessellate_step(
    file: UploadFile = File(...),
    linear_deflection: Optional[float] = Query(
        default=None,
        description="Meshing linear deflection in model units (auto-scaled to bounding box when omitted).",
    ),
    angular_deflection: float = Query(
        default=0.5,
        description="Meshing angular deflection in radians (0.05 to 1.0).",
    ),
    smooth_normals: bool = Query(
        default=True,
        description="Compute area-weighted smooth vertex normals per B-Rep face.",
    ),
    strict_validation: bool = Query(
        default=False,
        description="Reject STEP geometry with HTTP 422 if BRepCheck_Analyzer reports any tolerance warnings.",
    ),
    extract_assembly: bool = Query(
        default=True,
        description="Extract XDE named assembly components and links when available.",
    ),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename required.")
    if not validate_step_extension(file.filename):
        raise HTTPException(status_code=400, detail="Only .step and .stp files are supported.")
    if not _check_ocp_available():
        raise HTTPException(
            status_code=501,
            detail="Open CASCADE (cadquery-ocp / OCP) is not installed in this Python environment.",
        )

    content = await _read_upload_bounded_async(file, MAX_STEP_BYTES)
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded STEP file is empty.")
    if not validate_step_header(content):
        raise HTTPException(status_code=422, detail="Invalid STEP file: missing ISO-10303-21 header.")

    safe_name = sanitize_filename(file.filename)
    base_name = os.path.splitext(safe_name)[0]
    header_meta = parse_step_header_metadata(content)

    lin_req = linear_deflection if linear_deflection is not None else 0.05
    _, ang_def, max_tris = clamp_deflection_params(lin_req, angular_deflection)

    tmp_path: Optional[str] = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".step") as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        named_shapes: List[Tuple[str, Any]] = []
        assembly_links: List[Dict[str, str]] = []
        warnings: List[str] = []

        if extract_assembly:
            try:
                named_shapes, assembly_links = _extract_named_shapes_xde(tmp_path)
            except Exception as xde_err:
                logger.warning("XDE assembly extraction fell back to STEPControl_Reader: %s", xde_err)
                warnings.append("XDE assembly tree unavailable; fell back to flat solid extraction.")

        if not named_shapes:
            named_shapes = _extract_shapes_fallback(tmp_path, base_name)

        # Pick adaptive linear deflection from global assembly size if caller didn't override
        global_diag = max((_estimate_diagonal(s) for _, s in named_shapes), default=0.0)
        eff_linear = compute_adaptive_deflection(global_diag, linear_deflection)

        meshes: List[Dict[str, Any]] = []
        components: List[Dict[str, Any]] = []
        total_tris = 0
        total_faces = 0
        total_area = 0.0
        total_volume = 0.0
        invalid_parts: List[str] = []
        global_min = np.array([np.inf, np.inf, np.inf], dtype=np.float64)
        global_max = np.array([-np.inf, -np.inf, -np.inf], dtype=np.float64)

        for comp_name, shape in named_shapes:
            remaining = max_tris - total_tris
            merged, faces, area, vol, is_valid = _tessellate_shape(
                comp_name,
                shape,
                linear_deflection=eff_linear,
                angular_deflection=ang_def,
                smooth_normals=smooth_normals,
                max_remaining_triangles=remaining,
            )
            total_faces += faces
            if not is_valid:
                invalid_parts.append(comp_name)
                if strict_validation:
                    raise HTTPException(
                        status_code=422,
                        detail=f"Component '{comp_name}' failed strict B-Rep validity checks.",
                    )

            if merged is None:
                continue

            meshes.append(merged["mesh"])
            components.append(merged["component"])
            total_tris += merged["triangle_count"]
            total_area += merged["area"]
            total_volume += merged["volume"]
            global_min = np.minimum(global_min, merged["min_bound"])
            global_max = np.maximum(global_max, merged["max_bound"])

        if total_tris == 0:
            raise HTTPException(status_code=422, detail="No valid surface triangles were generated.")

        bbox_size = global_max - global_min

        warnings.insert(
            0,
            f"Geometry tessellated via Open CASCADE B-Rep ({len(components)} component(s), "
            f"{total_faces:,} face(s), deflection={eff_linear:.4f}).",
        )
        if invalid_parts:
            warnings.append(
                f"B-Rep check reported non-strict topology warnings on: {', '.join(invalid_parts[:5])}."
            )
        if header_meta["explicitTolerancesFound"] == 0:
            warnings.append(
                "No AP242 PMI tolerance entities detected; define engineering tolerances manually in Tolerance Analysis."
            )
        else:
            warnings.append(
                f"Detected {header_meta['explicitTolerancesFound']} candidate AP242 dimension/tolerance entity references in STEP header."
            )

        return {
            "summary": {
                "filename": safe_name,
                "format": "STEP",
                "fileSizeBytes": len(content),
                "geometryType": "step_brep",
                "hasParametricPmi": header_meta["explicitTolerancesFound"] > 0,
                "unitDetected": header_meta["unitDetected"],
                "vertexCount": total_tris * 3,
                "triangleCount": total_tris,
                "faceCount": total_faces,
                "brepValid": len(invalid_parts) == 0,
                "linearDeflectionUsed": round(eff_linear, 5),
                "boundingBoxMin": {
                    "x": float(global_min[0]),
                    "y": float(global_min[1]),
                    "z": float(global_min[2]),
                },
                "boundingBoxMax": {
                    "x": float(global_max[0]),
                    "y": float(global_max[1]),
                    "z": float(global_max[2]),
                },
                "boundingSize": {
                    "x": float(bbox_size[0]),
                    "y": float(bbox_size[1]),
                    "z": float(bbox_size[2]),
                },
                "surfaceArea": round(total_area, 4),
                "volume": round(total_volume, 4),
                "components": components,
                "stepMetadata": {
                    "schema": header_meta["schema"],
                    "productNames": header_meta["productNames"] or [c["name"] for c in components],
                    "assemblyLinks": assembly_links,
                    "explicitTolerancesFound": header_meta["explicitTolerancesFound"],
                    "openCascadeRequiredForBrep": False,
                },
                "warnings": warnings,
            },
            "meshes": meshes,
        }

    except HTTPException:
        raise
    except Exception:
        logger.exception("Unhandled error while processing STEP upload '%s'", safe_name)
        raise HTTPException(
            status_code=500,
            detail="CAD processing failed due to an unexpected geometry engine error.",
        )
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                logger.warning("Could not remove temporary STEP file: %s", tmp_path)
