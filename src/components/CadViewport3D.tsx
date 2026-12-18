import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  GitBranch,
  Layers,
  Maximize2,
  Palette,
} from 'lucide-react';
import type {
  CadComponent,
  ClearanceFitResult,
  LengthUnit,
  StackUpResult,
  ToleranceDimension,
} from '../types/engineering';
import { formatDimension, formatSignedTolerance } from '../engine/units';

export interface CadViewportHandle {
  captureSnapshot: () => string | null;
  resetCamera: () => void;
}

interface CadViewport3DProps {
  components: CadComponent[];
  dimensions: ToleranceDimension[];
  stackUp: StackUpResult;
  clearanceFit: ClearanceFitResult;
  unit: LengthUnit;
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
  importedMeshes?: Array<{
    componentId: string;
    name: string;
    positions: number[];
    normals?: number[];
  }>;
  compact?: boolean;
}

interface ProjectedLabel {
  id: string;
  text: string;
  subtext: string;
  direction: 1 | -1;
  x: number;
  y: number;
  visible: boolean;
}

const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createProceduralBrushedBump(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 115 + Math.floor(((Math.sin(y * 0.7) + Math.cos(y * 2.3)) * 0.5 + 0.5) * 26);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function buildCompositeComponentGroup(
  comp: CadComponent,
  bumpMap: THREE.Texture,
  importedMeshData?: { positions: number[]; normals?: number[] },
): THREE.Group {
  const group = new THREE.Group();
  group.name = comp.id;
  group.userData.componentId = comp.id;

  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(comp.color),
    metalness: comp.metalness,
    roughness: comp.roughness,
    bumpMap,
    bumpScale: 0.04,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(comp.color).offsetHSL(0, 0, 0.08),
    metalness: Math.min(0.95, comp.metalness + 0.08),
    roughness: Math.max(0.12, comp.roughness - 0.15),
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
  });

  const addPartWithEdges = (geo: THREE.BufferGeometry, mat: THREE.Material, addEdges = true) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData.componentId = comp.id;
    group.add(mesh);

    if (addEdges) {
      const edges = new THREE.EdgesGeometry(geo, 28);
      const lines = new THREE.LineSegments(edges, edgeMat);
      lines.userData.isEdgeHelper = true;
      mesh.add(lines);
    }
    return mesh;
  };

  if (importedMeshData && importedMeshData.positions.length >= 9) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(importedMeshData.positions), 3),
    );
    if (importedMeshData.normals && importedMeshData.normals.length === importedMeshData.positions.length) {
      geo.setAttribute(
        'normal',
        new THREE.BufferAttribute(new Float32Array(importedMeshData.normals), 3),
      );
    } else {
      geo.computeVertexNormals();
    }
    geo.computeBoundingBox();

    if (comp.shapeType === 'step_wireframe') {
      const wireMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.18,
        roughness: 0.4,
        metalness: 0.2,
        depthWrite: false,
      });
      const mesh = addPartWithEdges(geo, wireMat, false);
      const edges = new THREE.EdgesGeometry(geo, 10);
      const lineSegs = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
      );
      mesh.add(lineSegs);
    } else {
      addPartWithEdges(geo, baseMat, importedMeshData.positions.length < 60000);
    }
  } else {
    const d = comp.dimensions;
    switch (comp.shapeType) {
      case 'hollow_housing': {
        // Sectioned half-cutaway housing so internal stack-up parts remain clearly visible!
        const outerR = d.outerRadius ?? 34;
        const innerR = d.innerRadius ?? 24;
        const len = d.length ?? 58;

        const shape = new THREE.Shape();
        // Keep back/bottom solid (1.15*PI -> 0.40*PI) so front-top (+Z/+Y) opens toward isometric camera
        shape.absarc(0, 0, outerR, Math.PI * 1.15, Math.PI * 0.4, false);
        shape.lineTo(Math.cos(Math.PI * 0.4) * innerR, Math.sin(Math.PI * 0.4) * innerR);
        shape.absarc(0, 0, innerR, Math.PI * 0.4, Math.PI * 1.15, true);
        shape.closePath();

        const bodyGeo = new THREE.ExtrudeGeometry(shape, {
          depth: len,
          bevelEnabled: true,
          bevelThickness: 1.0,
          bevelSize: 0.8,
          bevelSegments: 2,
          curveSegments: 36,
        });
        bodyGeo.rotateY(Math.PI / 2);
        bodyGeo.translate(-len / 2, 0, 0);
        addPartWithEdges(bodyGeo, baseMat);

        // Rear shoulder flange plate
        const shoulderShape = new THREE.Shape();
        shoulderShape.absarc(0, 0, outerR + 4, 0, Math.PI * 2, false);
        const hole = new THREE.Path();
        hole.absarc(0, 0, innerR * 0.65, 0, Math.PI * 2, true);
        shoulderShape.holes.push(hole);
        const flangeGeo = new THREE.ExtrudeGeometry(shoulderShape, {
          depth: 6,
          bevelEnabled: true,
          bevelThickness: 0.6,
          bevelSize: 0.6,
          bevelSegments: 2,
          curveSegments: 36,
        });
        flangeGeo.rotateY(Math.PI / 2);
        flangeGeo.translate(-len / 2 - 4, 0, 0);
        addPartWithEdges(flangeGeo, accentMat);

        // 4 mounting bolts on flange
        const boltGeo = new THREE.CylinderGeometry(2.2, 2.2, 3, 6);
        boltGeo.rotateZ(Math.PI / 2);
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2 + Math.PI / 4;
          const bolt = addPartWithEdges(boltGeo, accentMat, false);
          bolt.position.set(-len / 2 - 5, Math.sin(ang) * (outerR - 1), Math.cos(ang) * (outerR - 1));
        }
        break;
      }

      case 'stepped_shaft': {
        const r = d.outerRadius ?? 12.5;
        const len = d.length ?? 76;
        const profile = [
          new THREE.Vector2(0, -len / 2),
          new THREE.Vector2(r * 0.72, -len / 2),
          new THREE.Vector2(r * 0.85, -len / 2 + 2),
          new THREE.Vector2(r * 0.85, -len / 4),
          new THREE.Vector2(r, -len / 4 + 1.5),
          new THREE.Vector2(r, len / 3),
          new THREE.Vector2(r * 0.82, len / 3 + 1.5),
          new THREE.Vector2(r * 0.82, len / 2 - 2),
          new THREE.Vector2(r * 0.68, len / 2),
          new THREE.Vector2(0, len / 2),
        ];
        const shaftGeo = new THREE.LatheGeometry(profile, 32);
        shaftGeo.rotateZ(-Math.PI / 2);
        addPartWithEdges(shaftGeo, baseMat);

        // Keyway collar accent
        const collarGeo = new THREE.CylinderGeometry(r * 1.06, r * 1.06, 5, 24);
        collarGeo.rotateZ(Math.PI / 2);
        const collar = addPartWithEdges(collarGeo, accentMat);
        collar.position.set(-len * 0.25, 0, 0);
        break;
      }

      case 'ball_bearing': {
        const outerR = d.outerRadius ?? 23.5;
        const innerR = d.innerRadius ?? 12.5;
        const len = d.length ?? 12;
        const midR = (outerR + innerR) / 2;

        // Outer race
        const outerShape = new THREE.Shape();
        outerShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
        const outerHole = new THREE.Path();
        outerHole.absarc(0, 0, midR + 2.2, 0, Math.PI * 2, true);
        outerShape.holes.push(outerHole);
        const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
          depth: len,
          bevelEnabled: true,
          bevelThickness: 0.4,
          bevelSize: 0.4,
          bevelSegments: 2,
          curveSegments: 32,
        });
        outerGeo.rotateY(Math.PI / 2);
        outerGeo.translate(-len / 2, 0, 0);
        addPartWithEdges(outerGeo, baseMat);

        // Inner race
        const innerShape = new THREE.Shape();
        innerShape.absarc(0, 0, midR - 2.2, 0, Math.PI * 2, false);
        const innerHole = new THREE.Path();
        innerHole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
        innerShape.holes.push(innerHole);
        const innerGeo = new THREE.ExtrudeGeometry(innerShape, {
          depth: len,
          bevelEnabled: true,
          bevelThickness: 0.4,
          bevelSize: 0.4,
          bevelSegments: 2,
          curveSegments: 32,
        });
        innerGeo.rotateY(Math.PI / 2);
        innerGeo.translate(-len / 2, 0, 0);
        addPartWithEdges(innerGeo, baseMat);

        // Bearing balls
        const ballGeo = new THREE.SphereGeometry(2.6, 16, 16);
        const ballMat = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          metalness: 0.95,
          roughness: 0.1,
        });
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2;
          const ball = addPartWithEdges(ballGeo, ballMat, false);
          ball.position.set(0, Math.sin(ang) * midR, Math.cos(ang) * midR);
        }
        break;
      }

      case 'helical_gear': {
        const outerR = d.outerRadius ?? 21;
        const innerR = d.innerRadius ?? 12.5;
        const len = d.length ?? 22;
        const teeth = d.teeth ?? 18;

        const gearShape = new THREE.Shape();
        const rootR = outerR - 2.4;
        for (let i = 0; i < teeth; i++) {
          const a0 = (i / teeth) * Math.PI * 2;
          const step = (Math.PI * 2) / teeth;
          const a1 = a0 + step * 0.22;
          const a2 = a0 + step * 0.42;
          const a3 = a0 + step * 0.72;
          if (i === 0) gearShape.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
          else gearShape.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
          gearShape.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
          gearShape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
          gearShape.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
        }
        gearShape.closePath();
        const bore = new THREE.Path();
        bore.absarc(0, 0, innerR, 0, Math.PI * 2, true);
        gearShape.holes.push(bore);

        const gearGeo = new THREE.ExtrudeGeometry(gearShape, {
          depth: len * 0.55,
          bevelEnabled: true,
          bevelThickness: 0.4,
          bevelSize: 0.3,
          bevelSegments: 1,
        });
        gearGeo.rotateY(Math.PI / 2);
        gearGeo.translate(-len / 2, 0, 0);
        addPartWithEdges(gearGeo, baseMat);

        // Hub boss extension
        const hubShape = new THREE.Shape();
        hubShape.absarc(0, 0, innerR + 4.5, 0, Math.PI * 2, false);
        const hubHole = new THREE.Path();
        hubHole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
        hubShape.holes.push(hubHole);
        const hubGeo = new THREE.ExtrudeGeometry(hubShape, {
          depth: len * 0.45,
          bevelEnabled: true,
          bevelThickness: 0.3,
          bevelSize: 0.3,
          bevelSegments: 1,
          curveSegments: 28,
        });
        hubGeo.rotateY(Math.PI / 2);
        hubGeo.translate(-len / 2 + len * 0.55, 0, 0);
        addPartWithEdges(hubGeo, accentMat);
        break;
      }

      case 'spacer_ring': {
        const outerR = d.outerRadius ?? 19;
        const innerR = d.innerRadius ?? 12.6;
        const len = d.length ?? 3;
        const shape = new THREE.Shape();
        shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
        const hole = new THREE.Path();
        hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
        shape.holes.push(hole);
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: len,
          bevelEnabled: true,
          bevelThickness: 0.25,
          bevelSize: 0.25,
          bevelSegments: 2,
          curveSegments: 32,
        });
        geo.rotateY(Math.PI / 2);
        geo.translate(-len / 2, 0, 0);
        addPartWithEdges(geo, baseMat);
        break;
      }

      case 'retaining_ring': {
        const outerR = d.outerRadius ?? 15;
        const innerR = d.innerRadius ?? 12;
        const len = d.length ?? 2;
        const shape = new THREE.Shape();
        shape.absarc(0, 0, outerR, 0.25, Math.PI * 2 - 0.25, false);
        shape.lineTo(Math.cos(Math.PI * 2 - 0.25) * innerR, Math.sin(Math.PI * 2 - 0.25) * innerR);
        shape.absarc(0, 0, innerR, Math.PI * 2 - 0.25, 0.25, true);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: len,
          bevelEnabled: true,
          bevelThickness: 0.2,
          bevelSize: 0.2,
          bevelSegments: 1,
          curveSegments: 32,
        });
        geo.rotateY(Math.PI / 2);
        geo.translate(-len / 2, 0, 0);
        addPartWithEdges(geo, baseMat);
        break;
      }

      case 'bored_plate': {
        const w = d.width ?? 60;
        const h = d.height ?? 48;
        const depth = d.depth ?? 22;
        const boreR = d.innerRadius ?? 12.5;
        const r = 4;

        const shape = new THREE.Shape();
        shape.moveTo(-w / 2 + r, -h / 2);
        shape.lineTo(w / 2 - r, -h / 2);
        shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
        shape.lineTo(w / 2, h / 2 - r);
        shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
        shape.lineTo(-w / 2 + r, h / 2);
        shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
        shape.lineTo(-w / 2, -h / 2 + r);
        shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

        const centerHole = new THREE.Path();
        centerHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
        shape.holes.push(centerHole);

        // 4 corner bolt holes
        const boltOffsetX = w / 2 - 7;
        const boltOffsetY = h / 2 - 7;
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const mh = new THREE.Path();
            mh.absarc(sx * boltOffsetX, sy * boltOffsetY, 2.4, 0, Math.PI * 2, true);
            shape.holes.push(mh);
          }
        }

        const geo = new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: true,
          bevelThickness: 0.7,
          bevelSize: 0.7,
          bevelSegments: 2,
          curveSegments: 32,
        });
        geo.translate(0, 0, -depth / 2);
        addPartWithEdges(geo, baseMat);

        // Bore chamfer sleeve accent
        const sleeveShape = new THREE.Shape();
        sleeveShape.absarc(0, 0, boreR + 2.2, 0, Math.PI * 2, false);
        const sleeveHole = new THREE.Path();
        sleeveHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
        sleeveShape.holes.push(sleeveHole);
        const sleeveGeo = new THREE.ExtrudeGeometry(sleeveShape, {
          depth: depth + 1.5,
          bevelEnabled: true,
          bevelThickness: 0.3,
          bevelSize: 0.3,
          bevelSegments: 1,
          curveSegments: 32,
        });
        sleeveGeo.translate(0, 0, -(depth + 1.5) / 2);
        addPartWithEdges(sleeveGeo, accentMat);
        break;
      }

      case 'dowel_pin':
      default: {
        const r = d.outerRadius ?? 12.5;
        const len = d.length ?? 46;
        const profile = [
          new THREE.Vector2(0, -len / 2),
          new THREE.Vector2(r * 0.85, -len / 2),
          new THREE.Vector2(r, -len / 2 + 1.8),
          new THREE.Vector2(r, len / 2 - 1.8),
          new THREE.Vector2(r * 0.85, len / 2),
          new THREE.Vector2(0, len / 2),
        ];
        const pinGeo = new THREE.LatheGeometry(profile, 32);
        pinGeo.rotateX(Math.PI / 2);
        addPartWithEdges(pinGeo, baseMat);

        // Center groove collar
        const grooveGeo = new THREE.CylinderGeometry(r * 1.015, r * 1.015, 2.5, 32);
        grooveGeo.rotateX(Math.PI / 2);
        addPartWithEdges(grooveGeo, accentMat);
        break;
      }
    }
  }

  group.position.set(comp.position.x, comp.position.y, comp.position.z);
  return group;
}

export const CadViewport3D = forwardRef<CadViewportHandle, CadViewport3DProps>(function CadViewport3D(
  {
    components,
    dimensions,
    stackUp,
    clearanceFit,
    unit,
    selectedComponentId,
    onSelectComponent,
    importedMeshes,
    compact = false,
  },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [showChainOverlay, setShowChainOverlay] = useState(true);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [colorMode, setColorMode] = useState<'material' | 'status'>('material');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);
  const [webglError, setWebglError] = useState<string | null>(null);

  const propsRef = useRef({
    components,
    dimensions,
    stackUp,
    clearanceFit,
    unit,
    selectedComponentId,
    onSelectComponent,
    importedMeshes,
    explodeFactor,
    showChainOverlay,
    showAnnotations,
    colorMode,
  });

  propsRef.current = {
    components,
    dimensions,
    stackUp,
    clearanceFit,
    unit,
    selectedComponentId,
    onSelectComponent,
    importedMeshes,
    explodeFactor,
    showChainOverlay,
    showAnnotations,
    colorMode,
  };

  const sceneApiRef = useRef<{
    rebuildScene: () => void;
    updateVisualStates: () => void;
    setCameraPreset: (preset: 'iso' | 'front' | 'top' | 'right') => void;
    requestRender: () => void;
    captureSnapshot: () => string | null;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => sceneApiRef.current?.captureSnapshot() ?? null,
    resetCamera: () => sceneApiRef.current?.setCameraPreset('iso'),
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL context could not be initialized in this browser environment.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(container.clientWidth, 320);
    const initH = Math.max(container.clientHeight, 260);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0e14);
    scene.fog = new THREE.FogExp2(0x0b0e14, 0.0022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.5, 2000);
    camera.position.set(78, 52, 92);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 20;
    controls.maxDistance = 600;
    controls.target.set(0, 0, 0);

    // Three-point CAD studio lighting
    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
    keyLight.position.set(70, 110, 80);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -80;
    keyLight.shadow.camera.right = 80;
    keyLight.shadow.camera.top = 80;
    keyLight.shadow.camera.bottom = -80;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
    rimLight.position.set(-80, 40, -70);
    scene.add(rimLight);

    // Precision CAD grid & origin axes
    const grid = new THREE.GridHelper(240, 24, 0x263248, 0x161d29);
    grid.position.y = -42;
    scene.add(grid);

    const axes = new THREE.AxesHelper(24);
    axes.position.set(-85, -41.5, -85);
    scene.add(axes);

    const assemblyRoot = new THREE.Group();
    scene.add(assemblyRoot);

    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);

    const bumpMap = createProceduralBrushedBump();
    const componentGroups = new Map<string, THREE.Group>();
    const currentExplodeMap = new Map<string, number>();

    let cameraTransition: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    let currentExplodeProgress = 0;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateProjectedAnnotations() {
      const { dimensions: dims, unit: u, showAnnotations: showAnn, showChainOverlay: showChain } =
        propsRef.current;
      if (!showAnn && !showChain) {
        setProjectedLabels([]);
        return;
      }
      const activeDims = dims.filter((d) => d.inChain).slice(0, 6);
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      if (w === 0 || h === 0) return;

      const labels: ProjectedLabel[] = activeDims.map((dim, idx) => {
        const compGroup = componentGroups.get(dim.componentId);
        const spreadX = (idx - (activeDims.length - 1) / 2) * 28;
        const staggerY = idx % 2 === 0 ? 34 : -32;
        if (compGroup) {
          const box = new THREE.Box3().setFromObject(compGroup);
          box.getCenter(_vec3);
          _vec3.x += spreadX * 0.35;
          _vec3.y = idx % 2 === 0 ? box.max.y + 12 : box.min.y - 10;
        } else {
          _vec3.set(spreadX, staggerY, 0);
        }
        _vec3.project(camera);
        const visible = _vec3.z < 1 && _vec3.z > -1;
        const rawX = ((_vec3.x + 1) / 2) * w;
        const rawY = ((-_vec3.y + 1) / 2) * h;
        // Clamp away from top-left badge and bottom control dock
        const sx = Math.max(95, Math.min(w - 95, rawX));
        const sy = Math.max(78, Math.min(h - 118, rawY));
        return {
          id: dim.id,
          text: `${dim.direction === 1 ? '+' : '-'}${formatDimension(dim.nominal, u)} ${u}`,
          subtext: `${dim.featureName} (${formatSignedTolerance(dim.upperTol, u)} / ${formatSignedTolerance(dim.lowerTol, u)})`,
          direction: dim.direction,
          x: sx,
          y: sy,
          visible,
        };
      });
      setProjectedLabels(labels);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const targetExplode = propsRef.current.explodeFactor;
        let stillAnimating = false;

        if (Math.abs(currentExplodeProgress - targetExplode) > 0.002) {
          currentExplodeProgress = isSoftwareGl
            ? targetExplode
            : THREE.MathUtils.damp(currentExplodeProgress, targetExplode, 9, dt);
          if (Math.abs(currentExplodeProgress - targetExplode) > 0.002) stillAnimating = true;
          else currentExplodeProgress = targetExplode;
        }

        // Apply explode offsets
        for (const comp of propsRef.current.components) {
          const grp = componentGroups.get(comp.id);
          if (!grp) continue;
          grp.position.set(
            comp.position.x + comp.explodeVector.x * currentExplodeProgress,
            comp.position.y + comp.explodeVector.y * currentExplodeProgress,
            comp.position.z + comp.explodeVector.z * currentExplodeProgress,
          );
          currentExplodeMap.set(comp.id, currentExplodeProgress);
        }

        if (cameraTransition) {
          if (isSoftwareGl) {
            camera.position.copy(cameraTransition.pos);
            controls.target.copy(cameraTransition.target);
            cameraTransition = null;
          } else {
            const alpha = 1 - Math.exp(-8 * dt);
            camera.position.lerp(cameraTransition.pos, alpha);
            controls.target.lerp(cameraTransition.target, alpha);
            if (camera.position.distanceTo(cameraTransition.pos) < 0.25) {
              camera.position.copy(cameraTransition.pos);
              controls.target.copy(cameraTransition.target);
              cameraTransition = null;
            } else {
              stillAnimating = true;
            }
          }
        }

        controls.update();
        renderer.render(scene, camera);
        updateProjectedAnnotations();

        const done = () => {
          renderBusy = false;
          if (stillAnimating || renderDirty) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function rebuildOverlay() {
      while (overlayGroup.children.length > 0) {
        const obj = overlayGroup.children[0];
        overlayGroup.remove(obj);
      }

      if (!propsRef.current.showChainOverlay) return;
      const chainDims = propsRef.current.dimensions.filter((d) => d.inChain);
      if (chainDims.length === 0) return;

      let cursorX = -25;
      chainDims.forEach((dim, idx) => {
        const y = 32 + idx * 5.5;
        const len = Math.max(10, Math.min(35, dim.nominal * 0.65));
        const dir = new THREE.Vector3(dim.direction, 0, 0);
        const origin = new THREE.Vector3(
          dim.direction === 1 ? cursorX : cursorX + len,
          y,
          0,
        );
        const arrowColor = dim.direction === 1 ? 0x06b6d4 : 0xf59e0b;
        const arrow = new THREE.ArrowHelper(dir, origin, len, arrowColor, 3.2, 2.0);
        overlayGroup.add(arrow);
        cursorX += dim.direction === 1 ? len * 0.35 : -len * 0.2;
      });
    }

    function updateVisualStates() {
      const {
        components: comps,
        selectedComponentId: selId,
        colorMode: mode,
        stackUp: su,
        clearanceFit: cf,
      } = propsRef.current;

      for (const comp of comps) {
        const grp = componentGroups.get(comp.id);
        if (!grp) continue;
        grp.visible = comp.visible;

        const isSelected = comp.id === selId;
        let statusColor: THREE.Color | null = null;
        if (mode === 'status') {
          const compContribs = su.contributions.filter((c) => c.componentName === comp.name);
          const totalShare = compContribs.reduce((s, c) => s + c.rssVarianceSharePct, 0);
          if (cf.available && cf.classification === 'Interference Fit') {
            statusColor = new THREE.Color('#ef4444');
          } else if (totalShare >= 35) {
            statusColor = new THREE.Color('#f59e0b');
          } else if (compContribs.length > 0) {
            statusColor = new THREE.Color('#10b981');
          } else {
            statusColor = new THREE.Color('#475569');
          }
        }

        grp.traverse((child) => {
          if ((child as THREE.Mesh).isMesh && !child.userData.isEdgeHelper) {
            const mesh = child as THREE.Mesh;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (mat && mat.color) {
              if (statusColor) {
                mat.color.copy(statusColor);
              } else {
                mat.color.set(comp.color);
              }
              mat.emissive.setHex(isSelected ? 0x0891b2 : 0x000000);
              mat.emissiveIntensity = isSelected ? 0.35 : 0;
            }
          }
        });
      }
      rebuildOverlay();
      requestRender();
    }

    function fitCameraToAssembly() {
      const box = new THREE.Box3().setFromObject(assemblyRoot);
      if (box.isEmpty()) {
        camera.position.set(78, 52, 92);
        controls.target.set(0, 0, 0);
        controls.update();
        return;
      }
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 24);
      const dist = maxDim * 2.35;
      camera.position.set(center.x + dist * 0.62, center.y + dist * 0.42, center.z + dist * 0.78);
      controls.target.copy(center);
      controls.update();
      grid.position.y = box.min.y - 8;
      axes.position.set(box.min.x - 16, box.min.y - 7.5, box.min.z - 16);
    }

    function rebuildScene() {
      while (assemblyRoot.children.length > 0) {
        const child = assemblyRoot.children[0];
        assemblyRoot.remove(child);
      }
      componentGroups.clear();

      const { components: comps, importedMeshes: meshes } = propsRef.current;
      for (const comp of comps) {
        const meshPayload = meshes?.find((m) => m.componentId === comp.id);
        const grp = buildCompositeComponentGroup(comp, bumpMap, meshPayload);
        assemblyRoot.add(grp);
        componentGroups.set(comp.id, grp);
      }

      fitCameraToAssembly();
      updateVisualStates();
    }

    function setCameraPreset(preset: 'iso' | 'front' | 'top' | 'right') {
      const box = new THREE.Box3().setFromObject(assemblyRoot);
      const center = box.isEmpty() ? new THREE.Vector3(0, 0, 0) : box.getCenter(new THREE.Vector3());
      const size = box.isEmpty() ? new THREE.Vector3(60, 60, 60) : box.getSize(new THREE.Vector3());
      const dist = Math.max(size.x, size.y, size.z, 24) * 2.35;

      if (preset === 'iso') {
        _targetPos.set(center.x + dist * 0.62, center.y + dist * 0.42, center.z + dist * 0.78);
      } else if (preset === 'front') {
        _targetPos.set(center.x, center.y, center.z + dist);
      } else if (preset === 'top') {
        _targetPos.set(center.x, center.y + dist, center.z + 0.01);
      } else {
        _targetPos.set(center.x + dist, center.y, center.z);
      }

      cameraTransition = {
        pos: _targetPos.clone(),
        target: center.clone(),
      };
      requestRender();
    }

    // Raycasting on pointer click (distinguishing click vs orbit drag)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(assemblyRoot.children, true);
      if (hits.length > 0) {
        const compId = hits[0].object.userData.componentId as string | undefined;
        propsRef.current.onSelectComponent(compId || null);
      } else {
        propsRef.current.onSelectComponent(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onControlsStart = () => {
      cameraTransition = null;
    };
    const onControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL rendering context was interrupted.');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    sceneApiRef.current = {
      rebuildScene,
      updateVisualStates,
      setCameraPreset,
      requestRender,
      captureSnapshot: () => {
        try {
          renderer.render(scene, camera);
          return renderer.domElement.toDataURL('image/png');
        } catch {
          return null;
        }
      },
    };

    rebuildScene();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      bumpMap.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild meshes when component geometry signature changes
  const geometrySignature = components
    .map((c) => `${c.id}:${c.shapeType}:${JSON.stringify(c.dimensions)}`)
    .join('|') + `::${importedMeshes?.length ?? 0}`;

  useEffect(() => {
    sceneApiRef.current?.rebuildScene();
  }, [geometrySignature]);

  // Update visibility, selection highlight, color mode, explode, and overlays without tearing down canvas
  useEffect(() => {
    sceneApiRef.current?.updateVisualStates();
  }, [
    components,
    selectedComponentId,
    colorMode,
    explodeFactor,
    showChainOverlay,
    showAnnotations,
    dimensions,
    stackUp,
    clearanceFit,
    unit,
  ]);

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#0B0E14] border border-[#242B38] rounded-lg ${
        compact ? 'h-[360px]' : 'h-full min-h-[480px]'
      }`}
      data-testid="cad-3d-viewport"
    >
      {/* Dedicated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* WebGL Error fallback */}
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0E14]/95 p-6 text-center">
          <div className="max-w-md space-y-2">
            <p className="text-sm font-semibold text-slate-200">3D Viewport Unavailable</p>
            <p className="text-xs text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Projected 3D Tolerance Dimension Annotations */}
      {showAnnotations && projectedLabels.length > 0 && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {projectedLabels.map(
            (lbl) =>
              lbl.visible &&
              lbl.x > 40 &&
              lbl.x < 1200 &&
              lbl.y > 24 &&
              lbl.y < 760 && (
                <div
                  key={lbl.id}
                  style={{
                    transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
                  }}
                  className="absolute top-0 left-0 bg-[#12161F]/90 border border-[#2D3748] rounded px-2 py-1 text-[11px] shadow-md"
                >
                  <div className="flex items-center gap-1.5 font-mono-tabular font-semibold text-slate-100 whitespace-nowrap">
                    <span className={lbl.direction === 1 ? 'text-cyan-400' : 'text-amber-400'}>
                      {lbl.text}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 whitespace-nowrap max-w-[180px] truncate">
                    {lbl.subtext}
                  </div>
                </div>
              ),
          )}
        </div>
      )}

      {/* Minimal Top-Left Viewport Info */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-3 text-[11px] text-slate-400 bg-[#12161F]/90 border border-[#242B38] rounded px-2.5 py-1.5">
        <span className="font-semibold text-slate-200">3D Assembly Viewport</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular">
          {components.filter((c) => c.visible).length}/{components.length} visible
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular">Unit: {unit}</span>
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[95%] z-10">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          aria-label={dockCollapsed ? 'Show 3D viewport controls' : 'Hide 3D viewport controls'}
          className="mb-1 flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#12161F]/95 border border-[#242B38] text-[11px] font-medium text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors whitespace-nowrap"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-3 px-3 py-2 rounded-lg bg-[#12161F]/95 border border-[#242B38] shadow-xl">
            {/* Camera Presets */}
            <div className="flex items-center gap-1 pr-2 border-r border-[#242B38]">
              <Compass className="w-3.5 h-3.5 text-slate-400 mr-1" />
              {(['iso', 'front', 'top', 'right'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => sceneApiRef.current?.setCameraPreset(preset)}
                  className="px-2 py-1 text-[11px] font-medium uppercase rounded text-slate-300 hover:bg-[#1E2634] hover:text-cyan-300 transition-colors whitespace-nowrap"
                >
                  {preset}
                </button>
              ))}
              <button
                type="button"
                onClick={() => sceneApiRef.current?.rebuildScene()}
                title="Fit assembly in view"
                aria-label="Fit assembly in view"
                className="p-1 rounded text-slate-300 hover:bg-[#1E2634] hover:text-cyan-300 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Exploded View Slider */}
            <div className="flex items-center gap-2 pr-2 border-r border-[#242B38]">
              <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <label htmlFor="explode-slider" className="text-[11px] text-slate-300 whitespace-nowrap">
                Explode
              </label>
              <input
                id="explode-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={explodeFactor}
                onChange={(e) => setExplodeFactor(parseFloat(e.target.value))}
                className="w-24 accent-cyan-500 cursor-pointer"
              />
              <span className="text-[11px] font-mono-tabular text-slate-400 w-8 text-right">
                {Math.round(explodeFactor * 100)}%
              </span>
            </div>

            {/* Overlay & Color Mode Toggles */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowChainOverlay((v) => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  showChainOverlay
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Chain Vectors</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAnnotations((v) => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  showAnnotations
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Dimensions</span>
              </button>

              <button
                type="button"
                onClick={() => setColorMode((m) => (m === 'material' ? 'status' : 'material'))}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  colorMode === 'status'
                    ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                    : 'text-slate-300 hover:text-slate-100 border border-[#242B38]'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>{colorMode === 'material' ? 'Material View' : 'Tolerance Status'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
