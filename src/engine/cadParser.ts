import type { CadImportSummary, Vector3Tuple } from '../types/engineering';

export interface ParsedCadGeometry {
  summary: CadImportSummary;
  meshes: Array<{
    name: string;
    positions: Float32Array;
    normals?: Float32Array;
    boundingSize: Vector3Tuple;
  }>;
}

function emptyBounds(): { min: Vector3Tuple; max: Vector3Tuple } {
  return {
    min: { x: Infinity, y: Infinity, z: Infinity },
    max: { x: -Infinity, y: -Infinity, z: -Infinity },
  };
}

function updateBounds(bounds: { min: Vector3Tuple; max: Vector3Tuple }, x: number, y: number, z: number) {
  if (x < bounds.min.x) bounds.min.x = x;
  if (y < bounds.min.y) bounds.min.y = y;
  if (z < bounds.min.z) bounds.min.z = z;
  if (x > bounds.max.x) bounds.max.x = x;
  if (y > bounds.max.y) bounds.max.y = y;
  if (z > bounds.max.z) bounds.max.z = z;
}

function finalizeBounds(bounds: { min: Vector3Tuple; max: Vector3Tuple }): {
  min: Vector3Tuple;
  max: Vector3Tuple;
  size: Vector3Tuple;
} {
  if (!Number.isFinite(bounds.min.x)) {
    return {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 0, y: 0, z: 0 },
      size: { x: 0, y: 0, z: 0 },
    };
  }
  return {
    min: bounds.min,
    max: bounds.max,
    size: {
      x: bounds.max.x - bounds.min.x,
      y: bounds.max.y - bounds.min.y,
      z: bounds.max.z - bounds.min.z,
    },
  };
}

function triangleAreaAndSignedVolume(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): { area: number; signedVol: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const crossX = aby * acz - abz * acy;
  const crossY = abz * acx - abx * acz;
  const crossZ = abx * acy - aby * acx;
  const area = 0.5 * Math.sqrt(crossX * crossX + crossY * crossY + crossZ * crossZ);

  const signedVol =
    (ax * (by * cz - bz * cy) +
      bx * (cy * az - cz * ay) +
      cx * (ay * bz - az * by)) /
    6.0;

  return { area, signedVol };
}

function isAsciiStl(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 84) return true;
  const view = new DataView(buffer);
  const triCount = view.getUint32(80, true);
  const expectedBinarySize = 84 + triCount * 50;
  if (expectedBinarySize === buffer.byteLength) return false;
  const head = new TextDecoder('ascii').decode(buffer.slice(0, Math.min(256, buffer.byteLength))).trimStart();
  return head.startsWith('solid') && head.includes('facet');
}

export function parseStlBuffer(filename: string, buffer: ArrayBuffer): ParsedCadGeometry {
  const bounds = emptyBounds();
  let positions: Float32Array;
  let normals: Float32Array;
  let triangleCount = 0;
  let totalArea = 0;
  let totalVol = 0;

  if (isAsciiStl(buffer)) {
    const text = new TextDecoder('utf-8').decode(buffer);
    const lines = text.split(/\r?\n/);
    const verts: number[] = [];
    const norms: number[] = [];
    let currentNormal = [0, 0, 1];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('facet normal')) {
        const parts = line.split(/\s+/);
        if (parts.length >= 5) {
          currentNormal = [parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0, parseFloat(parts[4]) || 0];
        }
      } else if (line.startsWith('vertex')) {
        const parts = line.split(/\s+/);
        if (parts.length >= 4) {
          const x = parseFloat(parts[1]) || 0;
          const y = parseFloat(parts[2]) || 0;
          const z = parseFloat(parts[3]) || 0;
          verts.push(x, y, z);
          norms.push(currentNormal[0], currentNormal[1], currentNormal[2]);
          updateBounds(bounds, x, y, z);
        }
      }
    }

    positions = new Float32Array(verts);
    normals = new Float32Array(norms);
    triangleCount = Math.floor(verts.length / 9);
    for (let i = 0; i < triangleCount; i++) {
      const o = i * 9;
      const { area, signedVol } = triangleAreaAndSignedVolume(
        positions[o], positions[o + 1], positions[o + 2],
        positions[o + 3], positions[o + 4], positions[o + 5],
        positions[o + 6], positions[o + 7], positions[o + 8],
      );
      totalArea += area;
      totalVol += signedVol;
    }
  } else {
    if (buffer.byteLength < 84) {
      throw new Error('Invalid binary STL file: header shorter than 84 bytes.');
    }
    const view = new DataView(buffer);
    triangleCount = view.getUint32(80, true);
    const maxPossibleTris = Math.floor((buffer.byteLength - 84) / 50);
    if (triangleCount > maxPossibleTris) {
      triangleCount = maxPossibleTris;
    }
    positions = new Float32Array(triangleCount * 9);
    normals = new Float32Array(triangleCount * 9);

    for (let i = 0; i < triangleCount; i++) {
      const offset = 84 + i * 50;
      const nx = view.getFloat32(offset, true);
      const ny = view.getFloat32(offset + 4, true);
      const nz = view.getFloat32(offset + 8, true);

      const ax = view.getFloat32(offset + 12, true);
      const ay = view.getFloat32(offset + 16, true);
      const az = view.getFloat32(offset + 20, true);
      const bx = view.getFloat32(offset + 24, true);
      const by = view.getFloat32(offset + 28, true);
      const bz = view.getFloat32(offset + 32, true);
      const cx = view.getFloat32(offset + 36, true);
      const cy = view.getFloat32(offset + 40, true);
      const cz = view.getFloat32(offset + 44, true);

      const base = i * 9;
      positions[base] = ax; positions[base + 1] = ay; positions[base + 2] = az;
      positions[base + 3] = bx; positions[base + 4] = by; positions[base + 5] = bz;
      positions[base + 6] = cx; positions[base + 7] = cy; positions[base + 8] = cz;

      for (let v = 0; v < 3; v++) {
        normals[base + v * 3] = nx;
        normals[base + v * 3 + 1] = ny;
        normals[base + v * 3 + 2] = nz;
      }

      updateBounds(bounds, ax, ay, az);
      updateBounds(bounds, bx, by, bz);
      updateBounds(bounds, cx, cy, cz);

      const { area, signedVol } = triangleAreaAndSignedVolume(ax, ay, az, bx, by, bz, cx, cy, cz);
      totalArea += area;
      totalVol += signedVol;
    }
  }

  if (triangleCount === 0) {
    throw new Error('No triangle facets were found in this STL file.');
  }

  const finalized = finalizeBounds(bounds);
  const componentName = filename.replace(/\.(stl)$/i, '');

  return {
    summary: {
      filename,
      format: 'STL',
      fileSizeBytes: buffer.byteLength,
      geometryType: 'stl_mesh',
      hasParametricPmi: false,
      unitDetected: 'Unitless Mesh (Assumed mm)',
      vertexCount: triangleCount * 3,
      triangleCount,
      boundingBoxMin: finalized.min,
      boundingBoxMax: finalized.max,
      boundingSize: finalized.size,
      surfaceArea: totalArea,
      volume: Math.abs(totalVol),
      components: [
        {
          name: componentName,
          triangleCount,
          vertexCount: triangleCount * 3,
          boundingSize: finalized.size,
        },
      ],
      warnings: [
        'STL files contain tessellated surface triangles only — parametric dimensions, GD&T, and manufacturing tolerances are NOT present in STL format.',
        'Define nominal dimensions and tolerances manually in Tolerance Analysis using the mesh bounding metrics as reference.',
      ],
    },
    meshes: [
      {
        name: componentName,
        positions,
        normals,
        boundingSize: finalized.size,
      },
    ],
  };
}

export function parseObjText(filename: string, text: string, byteLength: number): ParsedCadGeometry {
  const vertices: Array<[number, number, number]> = [];
  const groups = new Map<string, number[]>();
  let currentGroup = filename.replace(/\.obj$/i, '') || 'OBJ_Mesh';
  groups.set(currentGroup, []);

  const globalBounds = emptyBounds();
  const groupBounds = new Map<string, { min: Vector3Tuple; max: Vector3Tuple }>();
  groupBounds.set(currentGroup, emptyBounds());

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'v' && parts.length >= 4) {
      const x = parseFloat(parts[1]) || 0;
      const y = parseFloat(parts[2]) || 0;
      const z = parseFloat(parts[3]) || 0;
      vertices.push([x, y, z]);
      updateBounds(globalBounds, x, y, z);
    } else if ((cmd === 'o' || cmd === 'g') && parts.length >= 2) {
      currentGroup = parts.slice(1).join('_');
      if (!groups.has(currentGroup)) {
        groups.set(currentGroup, []);
        groupBounds.set(currentGroup, emptyBounds());
      }
    } else if (cmd === 'f' && parts.length >= 4) {
      const indices: number[] = [];
      for (let i = 1; i < parts.length; i++) {
        const idxStr = parts[i].split('/')[0];
        let idx = parseInt(idxStr, 10);
        if (Number.isNaN(idx)) continue;
        if (idx < 0) idx = vertices.length + idx;
        else idx = idx - 1;
        if (idx >= 0 && idx < vertices.length) {
          indices.push(idx);
        }
      }
      const target = groups.get(currentGroup)!;
      const gBound = groupBounds.get(currentGroup)!;
      for (let i = 1; i < indices.length - 1; i++) {
        const a = vertices[indices[0]];
        const b = vertices[indices[i]];
        const c = vertices[indices[i + 1]];
        target.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        updateBounds(gBound, a[0], a[1], a[2]);
        updateBounds(gBound, b[0], b[1], b[2]);
        updateBounds(gBound, c[0], c[1], c[2]);
      }
    }
  }

  const meshes: ParsedCadGeometry['meshes'] = [];
  const componentSummaries: CadImportSummary['components'] = [];
  let totalTriangles = 0;

  for (const [name, flatVerts] of groups.entries()) {
    if (flatVerts.length === 0) continue;
    const tris = flatVerts.length / 9;
    totalTriangles += tris;
    const fb = finalizeBounds(groupBounds.get(name)!);
    meshes.push({
      name,
      positions: new Float32Array(flatVerts),
      boundingSize: fb.size,
    });
    componentSummaries.push({
      name,
      triangleCount: tris,
      vertexCount: tris * 3,
      boundingSize: fb.size,
    });
  }

  if (totalTriangles === 0) {
    throw new Error('No valid polygon faces found in OBJ file.');
  }

  const finalized = finalizeBounds(globalBounds);

  return {
    summary: {
      filename,
      format: 'OBJ',
      fileSizeBytes: byteLength,
      geometryType: 'obj_mesh',
      hasParametricPmi: false,
      unitDetected: 'Unitless Mesh (Assumed mm)',
      vertexCount: vertices.length,
      triangleCount: totalTriangles,
      boundingBoxMin: finalized.min,
      boundingBoxMax: finalized.max,
      boundingSize: finalized.size,
      components: componentSummaries,
      warnings: [
        'OBJ files contain polygonal mesh geometry only — parametric dimensions and engineering tolerances are NOT stored in OBJ files.',
        'Use Tolerance Analysis to assign nominal values and tolerances to imported mesh components.',
      ],
    },
    meshes,
  };
}

export function parseStepPart21Text(filename: string, text: string, byteLength: number): ParsedCadGeometry {
  if (!text.includes('ISO-10303-21')) {
    throw new Error('Invalid STEP file: missing ISO-10303-21 Part 21 header.');
  }

  const schemaMatch = text.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  const schema = schemaMatch ? schemaMatch[1] : 'UNKNOWN_STEP_SCHEMA';

  // Parse entity map #ID = TYPE(ARGS);
  const entityRegex = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([^;]*)\)\s*;/g;
  const products: string[] = [];
  const productDefToName = new Map<string, string>();
  const rawLinks: Array<{ parentRef: string; childRef: string }> = [];
  const cartesianPoints: Array<[number, number, number]> = [];
  const bounds = emptyBounds();
  let explicitTolerancesFound = 0;
  let unitDetected = 'Millimetre (SI_UNIT inferred)';

  if (/CONVERSION_BASED_UNIT\s*\(\s*'INCH'/i.test(text)) {
    unitDetected = 'Inch (CONVERSION_BASED_UNIT)';
  } else if (/SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\./i.test(text)) {
    unitDetected = 'Millimetre (SI_UNIT .MILLI. .METRE.)';
  } else if (/SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\./i.test(text)) {
    unitDetected = 'Metre (SI_UNIT .METRE.)';
  }

  let match: RegExpExecArray | null;
  while ((match = entityRegex.exec(text)) !== null) {
    const id = `#${match[1]}`;
    const type = match[2];
    const args = match[3];

    if (type === 'PRODUCT') {
      const strMatch = args.match(/'([^']+)'/);
      if (strMatch && strMatch[1]) {
        products.push(strMatch[1]);
        productDefToName.set(id, strMatch[1]);
      }
    } else if (type === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE') {
      const refs = args.match(/#\d+/g);
      if (refs && refs.length >= 2) {
        rawLinks.push({ parentRef: refs[0], childRef: refs[1] });
      }
    } else if (type === 'CARTESIAN_POINT') {
      const coordMatch = args.match(/\(\s*([-+0-9.eE]+)\s*,\s*([-+0-9.eE]+)\s*,\s*([-+0-9.eE]+)\s*\)/);
      if (coordMatch) {
        const x = parseFloat(coordMatch[1]);
        const y = parseFloat(coordMatch[2]);
        const z = parseFloat(coordMatch[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          cartesianPoints.push([x, y, z]);
          updateBounds(bounds, x, y, z);
        }
      }
    } else if (
      type === 'PLUS_MINUS_TOLERANCE' ||
      type === 'DIMENSIONAL_SIZE' ||
      type === 'GEOMETRIC_TOLERANCE' ||
      type === 'FLATNESS_TOLERANCE' ||
      type === 'POSITION_TOLERANCE'
    ) {
      explicitTolerancesFound++;
    }
  }

  const uniqueProducts = Array.from(new Set(products));
  const componentList =
    uniqueProducts.length > 0 ? uniqueProducts : [filename.replace(/\.(step|stp)$/i, '')];

  const finalized = finalizeBounds(bounds);
  const size = finalized.size;

  // Build bounding-prism wireframe triangles so 3D viewport shows real STEP envelope when OpenCASCADE is not connected
  const minX = finalized.min.x;
  const minY = finalized.min.y;
  const minZ = finalized.min.z;
  const maxX = finalized.max.x === finalized.min.x ? finalized.min.x + 20 : finalized.max.x;
  const maxY = finalized.max.y === finalized.min.y ? finalized.min.y + 20 : finalized.max.y;
  const maxZ = finalized.max.z === finalized.min.z ? finalized.min.z + 20 : finalized.max.z;

  const boxTris = new Float32Array([
    // Front
    minX, minY, maxZ, maxX, minY, maxZ, maxX, maxY, maxZ,
    minX, minY, maxZ, maxX, maxY, maxZ, minX, maxY, maxZ,
    // Back
    maxX, minY, minZ, minX, minY, minZ, minX, maxY, minZ,
    maxX, minY, minZ, minX, maxY, minZ, maxX, maxY, minZ,
    // Top
    minX, maxY, maxZ, maxX, maxY, maxZ, maxX, maxY, minZ,
    minX, maxY, maxZ, maxX, maxY, minZ, minX, maxY, minZ,
    // Bottom
    minX, minY, minZ, maxX, minY, minZ, maxX, minY, maxZ,
    minX, minY, minZ, maxX, minY, maxZ, minX, minY, maxZ,
    // Right
    maxX, minY, maxZ, maxX, minY, minZ, maxX, maxY, minZ,
    maxX, minY, maxZ, maxX, maxY, minZ, maxX, maxY, maxZ,
    // Left
    minX, minY, minZ, minX, minY, maxZ, minX, maxY, maxZ,
    minX, minY, minZ, minX, maxY, maxZ, minX, maxY, minZ,
  ]);

  const assemblyLinks = rawLinks.map((l) => ({
    parent: productDefToName.get(l.parentRef) || `Entity ${l.parentRef}`,
    child: productDefToName.get(l.childRef) || `Entity ${l.childRef}`,
  }));

  return {
    summary: {
      filename,
      format: 'STEP',
      fileSizeBytes: byteLength,
      geometryType: 'step_brep_partial',
      hasParametricPmi: explicitTolerancesFound > 0,
      unitDetected,
      vertexCount: cartesianPoints.length,
      triangleCount: 0,
      boundingBoxMin: finalized.min,
      boundingBoxMax: finalized.max,
      boundingSize: size,
      components: componentList.map((name) => ({
        name,
        triangleCount: 0,
        vertexCount: Math.round(cartesianPoints.length / componentList.length),
        boundingSize: size,
      })),
      stepMetadata: {
        schema,
        productNames: componentList,
        assemblyLinks,
        explicitTolerancesFound,
        openCascadeRequiredForBrep: true,
      },
      warnings: [
        `STEP ISO-10303-21 metadata parsed (${schema}): extracted ${componentList.length} product(s) and ${cartesianPoints.length} CARTESIAN_POINT vertices.`,
        'Full NURBS B-Rep surface tessellation requires Open CASCADE (pythonocc-core / OCP) running in the optional Python geometry service; preview displays exact bounding envelope.',
        explicitTolerancesFound === 0
          ? 'No AP242 PMI tolerance entities found in this STEP file. Define tolerances manually in Tolerance Analysis.'
          : `Detected ${explicitTolerancesFound} AP242 tolerance/dimension entities.`,
      ],
    },
    meshes: [
      {
        name: componentList[0],
        positions: boxTris,
        boundingSize: size,
      },
    ],
  };
}

export function parseCadFile(filename: string, buffer: ArrayBuffer): ParsedCadGeometry {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.stl')) {
    return parseStlBuffer(filename, buffer);
  }
  if (lower.endsWith('.obj')) {
    const text = new TextDecoder('utf-8').decode(buffer);
    return parseObjText(filename, text, buffer.byteLength);
  }
  if (lower.endsWith('.step') || lower.endsWith('.stp')) {
    const text = new TextDecoder('utf-8').decode(buffer);
    return parseStepPart21Text(filename, text, buffer.byteLength);
  }
  throw new Error('Unsupported CAD format. Supported extensions: .step, .stp, .stl, .obj');
}

/** Generate a valid binary or ASCII STL test sample for quick verification */
export function createSampleBinaryStlBuffer(): ArrayBuffer {
  // Simple chamfered calibration block (12 triangles)
  const tris: number[][] = [
    // Bottom Z=0
    [0, 0, -1, 0, 0, 0, 40, 25, 0, 40, 0, 0],
    [0, 0, -1, 0, 0, 0, 0, 25, 0, 40, 25, 0],
    // Top Z=18
    [0, 0, 1, 0, 0, 18, 40, 0, 18, 40, 25, 18],
    [0, 0, 1, 0, 0, 18, 40, 25, 18, 0, 25, 18],
    // Front Y=0
    [0, -1, 0, 0, 0, 0, 40, 0, 0, 40, 0, 18],
    [0, -1, 0, 0, 0, 0, 40, 0, 18, 0, 0, 18],
    // Back Y=25
    [0, 1, 0, 0, 25, 0, 40, 25, 18, 40, 25, 0],
    [0, 1, 0, 0, 25, 0, 0, 25, 18, 40, 25, 18],
    // Left X=0
    [-1, 0, 0, 0, 0, 0, 0, 0, 18, 0, 25, 18],
    [-1, 0, 0, 0, 0, 0, 0, 25, 18, 0, 25, 0],
    // Right X=40
    [1, 0, 0, 40, 0, 0, 40, 25, 0, 40, 25, 18],
    [1, 0, 0, 40, 0, 0, 40, 25, 18, 40, 0, 18],
  ];
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  const header = 'TOLERANCE X Calibration Block 40x25x18mm';
  for (let i = 0; i < header.length; i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, tris.length, true);
  tris.forEach((t, idx) => {
    const o = 84 + idx * 50;
    for (let j = 0; j < 12; j++) {
      view.setFloat32(o + j * 4, t[j], true);
    }
  });
  return buf;
}

export function createSampleStepText(): string {
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('STEP AP214 Sample Bracket Assembly'),'2;1');
FILE_NAME('sample_flange_bracket.step','2026-12-18T08:00:00',('TOLERANCE X'),('Engineering Lab'),'','TOLERANCE X','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));
ENDSEC;
DATA;
#10=PRODUCT('Flange_Housing_Base','Flange_Housing_Base','',(#11));
#12=PRODUCT('Alignment_Bushing_Sleeve','Alignment_Bushing_Sleeve','',(#11));
#15=NEXT_ASSEMBLY_USAGE_OCCURRENCE('NAUO-1','Mount','',#10,#12,$);
#20=SI_UNIT(.MILLI.,.METRE.);
#30=CARTESIAN_POINT('P1',(0.0,0.0,0.0));
#31=CARTESIAN_POINT('P2',(65.0,0.0,0.0));
#32=CARTESIAN_POINT('P3',(65.0,42.0,0.0));
#33=CARTESIAN_POINT('P4',(0.0,42.0,28.5));
#40=DIMENSIONAL_SIZE(#10,'Bore_Diameter');
ENDSEC;
END-ISO-10303-21;
`;
}
