"""
Pure Python / NumPy helpers for the TOLERANCE X Open CASCADE STEP service.
Decoupled from OCP so header parsing, validation, and vectorized mesh math
can be unit-tested independently on any platform.
"""

from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Tuple

MAX_STEP_BYTES = 50 * 1024 * 1024  # 50 MB
MIN_LINEAR_DEFLECTION = 0.005
MAX_LINEAR_DEFLECTION = 5.0
MIN_ANGULAR_DEFLECTION = 0.05
MAX_ANGULAR_DEFLECTION = 1.0
MAX_TRIANGLES_LIMIT = 500_000

_SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")
_SCHEMA_RE = re.compile(r"FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'", re.IGNORECASE)
_PRODUCT_RE = re.compile(r"#\d+\s*=\s*PRODUCT\s*\(\s*'([^']*)'", re.IGNORECASE)
_PMI_RE = re.compile(
    r"=\s*(?:PLUS_MINUS_TOLERANCE|DIMENSIONAL_SIZE|GEOMETRIC_TOLERANCE|"
    r"FLATNESS_TOLERANCE|POSITION_TOLERANCE|DATUM_FEATURE|LENGTH_MEASURE_WITH_UNIT)\s*\(",
    re.IGNORECASE,
)


def sanitize_filename(filename: str | None) -> str:
    """Return a clean basename safe for JSON metadata and logging."""
    if not filename:
        return "uploaded.step"
    base = os.path.basename(filename.strip())
    cleaned = _SAFE_NAME_RE.sub("_", base).strip()
    return cleaned or "uploaded.step"


def validate_step_extension(filename: str | None) -> bool:
    """Allow only .step and .stp extensions."""
    if not filename:
        return False
    return os.path.basename(filename).lower().endswith((".step", ".stp"))


def validate_step_header(content: bytes) -> bool:
    """Verify the uploaded payload begins like an ISO-10303-21 STEP file."""
    head = content[:2048].decode("latin-1", errors="ignore")
    return "ISO-10303-21" in head


def clamp_deflection_params(
    linear_deflection: float,
    angular_deflection: float,
    max_triangles: int = MAX_TRIANGLES_LIMIT,
) -> Tuple[float, float, int]:
    """Clamp meshing tolerances to safe engineering bounds."""
    lin = max(MIN_LINEAR_DEFLECTION, min(MAX_LINEAR_DEFLECTION, float(linear_deflection)))
    ang = max(MIN_ANGULAR_DEFLECTION, min(MAX_ANGULAR_DEFLECTION, float(angular_deflection)))
    max_tri = max(1_000, min(MAX_TRIANGLES_LIMIT, int(max_triangles)))
    return lin, ang, max_tri


def compute_adaptive_deflection(
    bbox_diagonal: float,
    requested_linear: float | None = None,
) -> float:
    """
    Pick a sensible meshing linear deflection scaled to part size so both
    tiny precision pins and large chassis frames tessellate cleanly.
    """
    if requested_linear is not None and requested_linear > 0:
        return max(MIN_LINEAR_DEFLECTION, min(MAX_LINEAR_DEFLECTION, float(requested_linear)))
    if not (bbox_diagonal > 0):
        return 0.05
    # ~0.12% of diagonal, clamped to safe bounds
    return max(MIN_LINEAR_DEFLECTION, min(MAX_LINEAR_DEFLECTION, bbox_diagonal * 0.0012))


def parse_step_header_metadata(content: bytes) -> Dict[str, Any]:
    """Extract STEP schema, unit hint, product count, and AP242 PMI entity count."""
    text = content.decode("latin-1", errors="ignore")

    schema_match = _SCHEMA_RE.search(text[:16384])
    schema = schema_match.group(1) if schema_match else "UNKNOWN_STEP_SCHEMA"

    if re.search(r"CONVERSION_BASED_UNIT\s*\(\s*'INCH'", text, re.IGNORECASE):
        unit_detected = "Inch (CONVERSION_BASED_UNIT)"
        unit_code = "in"
    elif re.search(r"SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.", text, re.IGNORECASE):
        unit_detected = "Millimetre (SI_UNIT .MILLI. .METRE.)"
        unit_code = "mm"
    elif re.search(r"SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\.", text, re.IGNORECASE):
        unit_detected = "Metre (SI_UNIT .METRE.)"
        unit_code = "m"
    elif re.search(r"SI_UNIT\s*\(\s*\.CENTI\.\s*,\s*\.METRE\.", text, re.IGNORECASE):
        unit_detected = "Centimetre (SI_UNIT .CENTI. .METRE.)"
        unit_code = "cm"
    else:
        unit_detected = "STEP model units; verify before analysis"
        unit_code = "unknown"

    product_names = list(dict.fromkeys(m.strip() for m in _PRODUCT_RE.findall(text) if m.strip()))
    explicit_pmi_count = len(_PMI_RE.findall(text))

    return {
        "schema": schema,
        "unitDetected": unit_detected,
        "unitCode": unit_code,
        "productNames": product_names,
        "explicitTolerancesFound": explicit_pmi_count,
    }


def process_face_triangles(
    nodes_xyz: Any,
    triangles_idx: Any,
    reversed_orientation: bool = False,
    smooth_normals: bool = True,
) -> Dict[str, Any]:
    """
    Vectorized NumPy processing for a single B-Rep face triangulation.

    - Respects TopAbs_REVERSED face orientation by swapping winding (n2, n3)
      so normals always point outward in Three.js.
    - Filters degenerate zero-area triangles.
    - Optionally computes area-weighted smooth vertex normals per face
      while keeping sharp creases between distinct faces.
    - Computes exact mesh surface area and signed volume contribution.
    """
    import numpy as np

    nodes = np.asarray(nodes_xyz, dtype=np.float64)
    tris = np.asarray(triangles_idx, dtype=np.int64)

    if nodes.size == 0 or tris.size == 0:
        return {
            "positions": np.empty((0, 3), dtype=np.float32),
            "normals": np.empty((0, 3), dtype=np.float32),
            "triangle_count": 0,
            "area": 0.0,
            "signed_volume": 0.0,
        }

    if reversed_orientation:
        tris = tris[:, [0, 2, 1]]

    v0 = nodes[tris[:, 0]]
    v1 = nodes[tris[:, 1]]
    v2 = nodes[tris[:, 2]]

    cross = np.cross(v1 - v0, v2 - v0)
    magnitudes = np.linalg.norm(cross, axis=1)
    valid = magnitudes > 1e-12

    if not np.any(valid):
        return {
            "positions": np.empty((0, 3), dtype=np.float32),
            "normals": np.empty((0, 3), dtype=np.float32),
            "triangle_count": 0,
            "area": 0.0,
            "signed_volume": 0.0,
        }

    tris = tris[valid]
    v0 = v0[valid]
    v1 = v1[valid]
    v2 = v2[valid]
    cross = cross[valid]
    magnitudes = magnitudes[valid]

    area = float(0.5 * np.sum(magnitudes))
    signed_volume = float(np.sum(np.einsum("ij,ij->i", v0, np.cross(v1, v2))) / 6.0)

    if smooth_normals:
        # Accumulate area-weighted normals (cross vector already has length 2 * area)
        node_normals = np.zeros_like(nodes, dtype=np.float64)
        np.add.at(node_normals, tris[:, 0], cross)
        np.add.at(node_normals, tris[:, 1], cross)
        np.add.at(node_normals, tris[:, 2], cross)
        node_norms = np.linalg.norm(node_normals, axis=1, keepdims=True)
        safe_norms = np.where(node_norms > 1e-12, node_norms, 1.0)
        node_normals = node_normals / safe_norms

        n0 = node_normals[tris[:, 0]]
        n1 = node_normals[tris[:, 1]]
        n2 = node_normals[tris[:, 2]]
        # Stack as (T, 3, 3) -> reshape (T*3, 3)
        normals_arr = np.stack([n0, n1, n2], axis=1).reshape(-1, 3)
    else:
        face_normals = cross / magnitudes[:, np.newaxis]
        normals_arr = np.repeat(face_normals, 3, axis=0)

    positions_arr = np.stack([v0, v1, v2], axis=1).reshape(-1, 3)

    return {
        "positions": positions_arr.astype(np.float32),
        "normals": normals_arr.astype(np.float32),
        "triangle_count": int(tris.shape[0]),
        "area": area,
        "signed_volume": signed_volume,
    }


def merge_mesh_chunks(
    name: str,
    pos_chunks: List[Any],
    norm_chunks: List[Any],
    area: float,
    signed_volume: float,
) -> Dict[str, Any]:
    """Concatenate per-face NumPy chunks into a single serializable mesh payload."""
    import numpy as np

    all_pos = np.concatenate(pos_chunks, axis=0)
    all_norm = np.concatenate(norm_chunks, axis=0)
    min_b = all_pos.min(axis=0)
    max_b = all_pos.max(axis=0)
    size_b = max_b - min_b
    tri_count = int(all_pos.shape[0] // 3)

    return {
        "mesh": {
            "name": name,
            "positions": np.round(all_pos, 5).reshape(-1).tolist(),
            "normals": np.round(all_norm, 5).reshape(-1).tolist(),
            "boundingSize": {
                "x": float(size_b[0]),
                "y": float(size_b[1]),
                "z": float(size_b[2]),
            },
        },
        "component": {
            "name": name,
            "triangleCount": tri_count,
            "vertexCount": tri_count * 3,
            "boundingSize": {
                "x": float(size_b[0]),
                "y": float(size_b[1]),
                "z": float(size_b[2]),
            },
        },
        "min_bound": min_b,
        "max_bound": max_b,
        "triangle_count": tri_count,
        "area": float(area),
        "volume": float(abs(signed_volume)),
    }
