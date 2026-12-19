import unittest

try:
    import numpy as np
    _HAS_NUMPY = True
except ImportError:
    np = None  # type: ignore[assignment]
    _HAS_NUMPY = False

from python_backend.geometry_utils import (
    clamp_deflection_params,
    compute_adaptive_deflection,
    merge_mesh_chunks,
    parse_step_header_metadata,
    process_face_triangles,
    sanitize_filename,
    validate_step_extension,
    validate_step_header,
)


class TestGeometryUtils(unittest.TestCase):
    def test_sanitize_and_extension_validation(self):
        self.assertEqual(sanitize_filename("../../evil/part;name$.step"), "part_name_.step")
        self.assertTrue(validate_step_extension("assembly.STEP"))
        self.assertTrue(validate_step_extension("housing.stp"))
        self.assertFalse(validate_step_extension("mesh.stl"))
        self.assertFalse(validate_step_extension(None))

    def test_step_header_and_metadata_extraction(self):
        sample = (
            "ISO-10303-21;\n"
            "HEADER;\n"
            "FILE_SCHEMA(('AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF'));\n"
            "ENDSEC;\n"
            "DATA;\n"
            "#10=PRODUCT('Housing_Body','Housing_Body','',(#11));\n"
            "#12=PRODUCT('Drive_Pin','Drive_Pin','',(#11));\n"
            "#20=SI_UNIT(.MILLI.,.METRE.);\n"
            "#30=DIMENSIONAL_SIZE(#10,'Bore');\n"
            "#31=FLATNESS_TOLERANCE('F1','',(0.02));\n"
            "ENDSEC;\n"
            "END-ISO-10303-21;\n"
        ).encode("utf-8")

        self.assertTrue(validate_step_header(sample))
        self.assertFalse(validate_step_header(b"solid ascii stl"))

        meta = parse_step_header_metadata(sample)
        self.assertEqual(meta["schema"], "AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF")
        self.assertEqual(meta["unitCode"], "mm")
        self.assertEqual(meta["productNames"], ["Housing_Body", "Drive_Pin"])
        self.assertEqual(meta["explicitTolerancesFound"], 2)

    def test_adaptive_deflection_and_clamping(self):
        lin, ang, max_t = clamp_deflection_params(0.0001, 5.0, 9999999)
        self.assertEqual(lin, 0.005)
        self.assertEqual(ang, 1.0)
        self.assertEqual(max_t, 500_000)

        self.assertAlmostEqual(compute_adaptive_deflection(100.0, None), 0.12)
        self.assertAlmostEqual(compute_adaptive_deflection(100.0, 0.02), 0.02)

    @unittest.skipUnless(_HAS_NUMPY, "numpy not installed in container")
    def test_process_face_triangles_orientation_and_degenerate_filter(self):
        nodes = [
            [0.0, 0.0, 0.0],
            [10.0, 0.0, 0.0],
            [0.0, 10.0, 0.0],
            [0.0, 0.0, 0.0],  # degenerate vertex
        ]
        tris = [
            [0, 1, 2],  # normal +Z, area 50
            [0, 0, 3],  # degenerate, must be filtered out
        ]

        fwd = process_face_triangles(nodes, tris, reversed_orientation=False, smooth_normals=True)
        self.assertEqual(fwd["triangle_count"], 1)
        self.assertAlmostEqual(fwd["area"], 50.0)
        np.testing.assert_allclose(fwd["normals"][0], [0.0, 0.0, 1.0], atol=1e-6)

        rev = process_face_triangles(nodes, tris, reversed_orientation=True, smooth_normals=False)
        self.assertEqual(rev["triangle_count"], 1)
        np.testing.assert_allclose(rev["normals"][0], [0.0, 0.0, -1.0], atol=1e-6)

        merged = merge_mesh_chunks("PlateFace", [fwd["positions"]], [fwd["normals"]], fwd["area"], 0.0)
        self.assertEqual(merged["triangle_count"], 1)
        self.assertEqual(len(merged["mesh"]["positions"]), 9)
        self.assertAlmostEqual(merged["component"]["boundingSize"]["x"], 10.0)


if __name__ == "__main__":
    unittest.main()
