import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";

const BUST_GLB_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261115_071021_742152ba-5554-4270-9dc5-286bcff36a1a.glb";

const TOTAL_DOTS = 66000;
const CANDIDATE_COUNT = TOTAL_DOTS * 5; // 330,000
const DUST_COUNT = 900;

interface Props {
  onProgress: (progress: number) => void;
  onPhaseChange: (phase: "loading" | "ready") => void;
  onLoadError: () => void;
}

const BUST_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAssemble;
  uniform float uSize;
  uniform float uGlint;
  uniform float uShine;
  uniform vec2 uHead;
  uniform vec3 uLight;
  uniform vec3 uRingCenter;
  uniform float uRingRadius;

  attribute float aRand;
  attribute float aPart;
  attribute vec2 aShade;
  attribute vec3 aNormal;

  varying float vBright;
  varying float vAlpha;
  varying float vPart;
  varying float vGlint;
  varying float vShine;

  mat3 rotY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
  }

  mat3 rotX(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
  }

  void main() {
    float r2 = fract(sin(aRand * 91.7) * 43758.5453);

    // 1. Head turn around pivot (0, -1, 0)
    float head = smoothstep(-1.3, -0.6, position.y);
    mat3 R = rotY(uHead.x * (0.25 + 0.75 * head)) * rotX(uHead.y * head);
    vec3 pivot = vec3(0.0, -1.0, 0.0);
    vec3 turnedHome = R * (position - pivot) + pivot;
    vec3 n = normalize(R * aNormal);

    // 2. Breathing along turned normal
    vec3 home = turnedHome + n * (sin(uTime * 1.4 + aRand * 60.0) * 0.006);

    // 3. Entrance from ring
    float t = clamp((uAssemble - aRand * 0.45) / 0.55, 0.0, 1.0);
    float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;

    float ang = aRand * 6.2831853;
    float rRing = uRingRadius * (1.0 + (r2 - 0.5) * 0.06);
    vec3 start = uRingCenter + vec3(cos(ang) * rRing, sin(ang) * rRing, 0.0);

    vec3 arc = vec3(
      sin(aRand * 40.0 + uTime * 0.3),
      cos(aRand * 31.0),
      0.9 + r2 * 1.4
    ) * sin(e * 3.14159265) * 0.45;

    vec3 worldPos = mix(start, home, e) + arc;

    // 4. Light terms
    vec3 toLight = uLight - worldPos;
    float distSq = dot(toLight, toLight);
    float lit = max(dot(n, normalize(toLight)), 0.0) / (1.0 + distSq * 0.32);
    float key = max(dot(n, normalize(vec3(-0.5, 0.6, 0.7))), 0.0);
    vec3 viewNormal = normalize(normalMatrix * n);
    float facing = viewNormal.z;
    float rim = pow(1.0 - abs(facing), 3.0);

    // 5. Brightness
    float b = 0.3 + key * 0.22 + lit * 1.5 + rim * 0.14;
    b *= mix(0.55, 1.0, smoothstep(-0.3, 0.25, facing));

    // 6. Depth (ridge & thin)
    float ridge = aShade.x;
    float thin = aShade.y;
    b *= ridge > 0.0 ? (1.0 + ridge * 0.7) : (1.0 + ridge * 0.5);
    b += thin * (0.26 + key * 0.3);

    // 7. Parts
    if (abs(aPart - 2.0) < 0.1) b *= 0.9;
    if (aPart > 2.5) b *= 0.78;
    if (abs(aPart - 4.0) < 0.1) b *= 0.7;
    b *= (0.7 + r2 * 0.5);

    // 8. Glint across leaves & visor
    float glint = 0.0;
    if (aPart > 1.5) {
      glint = smoothstep(0.09, 0.0, abs(position.x - uGlint));
      b += glint * 1.2;
    }

    // 9. Diagonal shine sweep
    float band = turnedHome.y - turnedHome.x * 0.5 - uShine;
    float shine = exp(-band * band * 4.0);
    b += shine * 1.3;

    // 10 & 11. Alpha & Size
    vAlpha = mix(0.75, 1.0, e);
    vBright = b;
    vPart = aPart;
    vGlint = glint;
    vShine = shine;

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    float depth = max(0.2, -mvPos.z);
    gl_PointSize = uSize * (0.45 + r2 * r2 * 1.3) * (1.0 + shine * 0.6) / depth;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BUST_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uInk;
  uniform vec3 uBlue;
  uniform vec3 uCream;

  varying float vBright;
  varying float vAlpha;
  varying float vPart;
  varying float vGlint;
  varying float vShine;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float rSq = dot(uv, uv);
    if (rSq > 0.25) discard;

    float alpha = exp(-16.0 * rSq) * vAlpha;
    vec3 ink = uInk;
    ink = mix(ink, uCream, clamp(vShine * 0.6, 0.0, 1.0));
    if (abs(vPart - 4.0) < 0.1) {
      ink = mix(ink, uBlue, 0.6);
    }
    ink = mix(ink, uBlue, clamp(vGlint * 0.7, 0.0, 1.0));

    gl_FragColor = vec4(ink * vBright * alpha, alpha);
  }
`;

const DUST_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uOn;
  attribute float aRand;
  varying float vBright;

  void main() {
    vec3 pos = position;
    float speed = 0.03 + aRand * 0.05;
    pos.y = mod(pos.y + uTime * speed + 6.0, 12.0) - 6.0;
    pos.x += sin(uTime * 0.2 + aRand * 40.0) * 0.15;

    vBright = (0.1 + aRand * 0.18) * uOn;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float depth = max(0.2, -mvPos.z);
    gl_PointSize = uSize * (0.5 + aRand) / depth;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DUST_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uInk;
  varying float vBright;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float rSq = dot(uv, uv);
    if (rSq > 0.25) discard;
    float alpha = exp(-16.0 * rSq);
    gl_FragColor = vec4(uInk * vBright * alpha, alpha);
  }
`;

function buildNoaPointCloud(mesh: THREE.Mesh) {
  const geom = mesh.geometry.clone();
  mesh.updateWorldMatrix(true, false);
  geom.applyMatrix4(mesh.matrixWorld);
  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }
  const samplerMesh = new THREE.Mesh(geom);
  const sampler = new MeshSurfaceSampler(samplerMesh).build();

  const candPos = new Float32Array(CANDIDATE_COUNT * 3);
  const candNorm = new Float32Array(CANDIDATE_COUNT * 3);
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();

  for (let i = 0; i < CANDIDATE_COUNT; i++) {
    sampler.sample(tmpPos, tmpNorm);
    const i3 = i * 3;
    candPos[i3] = tmpPos.x;
    candPos[i3 + 1] = tmpPos.y;
    candPos[i3 + 2] = tmpPos.z;
    candNorm[i3] = tmpNorm.x;
    candNorm[i3 + 1] = tmpNorm.y;
    candNorm[i3 + 2] = tmpNorm.z;
  }

  // 1. Face height map for wraparound visor
  const CELL = 0.01;
  const faceGrid = new Map<string, number>();
  for (let i = 0; i < CANDIDATE_COUNT; i++) {
    const i3 = i * 3;
    const nz = candNorm[i3 + 2];
    if (nz < 0.2) continue;
    const x = candPos[i3];
    const y = candPos[i3 + 1];
    if (x < -0.32 || x > 0.32 || y < 0.2 || y > 0.45) continue;
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    const key = `${gx},${gy}`;
    const z = candPos[i3 + 2];
    const prev = faceGrid.get(key);
    if (prev === undefined || z > prev) {
      faceGrid.set(key, z);
    }
  }

  const getFaceHeight = (x: number, y: number): number => {
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    let maxZ = -Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const val = faceGrid.get(`${gx + dx},${gy + dy}`);
        if (val !== undefined && val > maxZ) maxZ = val;
      }
    }
    return maxZ;
  };

  // 2. Visor curve & dots (parts 3 & 4)
  const W = 0.215;
  const CLEARANCE = 0.028;
  const topEdge = (x: number) => 0.378 - 0.022 * Math.pow(x / W, 2);
  const lowEdge = (x: number) =>
    0.282 + 0.032 * Math.exp(-Math.pow(x / 0.034, 2)) + 0.026 * Math.pow(x / W, 4);

  let maxFrontFace = -Infinity;
  for (let x = -0.06; x <= 0.06; x += 0.01) {
    for (let y = 0.3; y <= 0.36; y += 0.01) {
      const h = getFaceHeight(x, y);
      if (h > maxFrontFace) maxFrontFace = h;
    }
  }
  const front = (Number.isFinite(maxFrontFace) ? maxFrontFace : 0.22) + CLEARANCE;

  let wrap = Infinity;
  for (let x = -W; x <= W; x += 0.01) {
    if (Math.abs(x) < 0.05) continue;
    const lo = lowEdge(x);
    const hi = topEdge(x);
    let need = -Infinity;
    for (let y = lo; y <= hi; y += 0.01) {
      const h = getFaceHeight(x, y);
      if (h > need) need = h;
    }
    if (Number.isFinite(need)) {
      const candidateWrap = (front - need - 0.7 * CLEARANCE) / (x * x);
      if (candidateWrap < wrap) wrap = candidateWrap;
    }
  }
  if (!Number.isFinite(wrap) || wrap <= 0) wrap = 2.4;

  const visorDots: Array<{ x: number; y: number; z: number; nx: number; ny: number; nz: number; part: number }> = [];
  const pushVisorDot = (x: number, y: number, zOffset: number, part: number) => {
    const z = front - wrap * x * x + zOffset;
    const nxRaw = 2 * wrap * x;
    const invLen = 1 / Math.hypot(nxRaw, 1);
    visorDots.push({ x, y, z, nx: nxRaw * invLen, ny: 0, nz: invLen, part });
  };

  // 950 top bar
  for (let i = 0; i < 950; i++) {
    const x = (Math.random() * 2 - 1) * W;
    const y = topEdge(x) - Math.pow(Math.random(), 1.8) * 0.016;
    pushVisorDot(x + (Math.random() - 0.5) * 0.002, y, 0.004 + (Math.random() - 0.5) * 0.002, 3);
  }
  // 380 lower edge
  for (let i = 0; i < 380; i++) {
    const x = (Math.random() * 2 - 1) * W;
    const y = lowEdge(x) + (Math.random() - 0.5) * 0.003;
    pushVisorDot(x + (Math.random() - 0.5) * 0.002, y, 0.002 + (Math.random() - 0.5) * 0.002, 3);
  }
  // 70 at each end
  for (const sign of [-1, 1]) {
    const x = sign * W;
    const lo = lowEdge(x);
    const hi = topEdge(x);
    for (let i = 0; i < 70; i++) {
      const y = lo + Math.random() * (hi - lo);
      pushVisorDot(x + (Math.random() - 0.5) * 0.002, y, (Math.random() - 0.5) * 0.002, 3);
    }
  }
  // 1,500 lens dots (part 4)
  for (let i = 0; i < 1500; i++) {
    const x = (Math.random() * 2 - 1) * W;
    const lo = lowEdge(x);
    const hi = topEdge(x);
    const y = lo + Math.random() * (hi - lo);
    pushVisorDot(x + (Math.random() - 0.5) * 0.002, y, (Math.random() - 0.5) * 0.002, 4);
  }
  // 70 per side for arms (part 3)
  for (const sign of [-1, 1]) {
    const endX = sign * W;
    const endZ = front - wrap * W * W;
    const armY = topEdge(endX) - 0.008;
    for (let i = 0; i < 70; i++) {
      const u = Math.random();
      const x = endX + sign * 0.03 * u + (Math.random() - 0.5) * 0.002;
      const y = armY + (Math.random() - 0.5) * 0.003;
      const z = endZ - 0.15 * u + (Math.random() - 0.5) * 0.002;
      visorDots.push({ x, y, z, nx: sign, ny: 0, nz: 0, part: 3 });
    }
  }

  // 3. Leaf sprig (part 2) & Bust candidates
  const leafIndices: number[] = [];
  const bustVoxelMap = new Map<string, number[]>();
  const VOXEL = 0.022;

  for (let i = 0; i < CANDIDATE_COUNT; i++) {
    const i3 = i * 3;
    const x = candPos[i3];
    const y = candPos[i3 + 1];
    const z = candPos[i3 + 2];

    const isLeaf = x > 0.13 && y > 0.6 && (x - 0.02) * (x - 0.02) + (z + 0.06) * (z + 0.06) > 0.035;
    if (isLeaf) {
      leafIndices.push(i);
      continue;
    }

    const vx = Math.floor(x / VOXEL);
    const vy = Math.floor(y / VOXEL);
    const vz = Math.floor(z / VOXEL);
    const vkey = `${vx},${vy},${vz}`;
    let bucket = bustVoxelMap.get(vkey);
    if (!bucket) {
      bucket = [];
      bustVoxelMap.set(vkey, bucket);
    }
    bucket.push(i);
  }

  const keptLeafCount = Math.floor(leafIndices.length * 0.6);
  const keptLeaves = leafIndices.slice(0, keptLeafCount);
  const bustNeeded = Math.max(0, TOTAL_DOTS - visorDots.length - keptLeaves.length);

  // Smallest voxel cap where sum(min(count, cap)) >= 1.8 * bustNeeded
  const targetPool = bustNeeded * 1.8;
  const counts = Array.from(bustVoxelMap.values(), (b) => b.length);
  let loCap = 1;
  let hiCap = counts.reduce((m, c) => (c > m ? c : m), 1);
  while (loCap < hiCap) {
    const mid = (loCap + hiCap) >> 1;
    let sum = 0;
    for (let i = 0; i < counts.length; i++) {
      sum += counts[i] < mid ? counts[i] : mid;
    }
    if (sum >= targetPool) hiCap = mid;
    else loCap = mid + 1;
  }

  const bustPool: number[] = [];
  for (const bucket of bustVoxelMap.values()) {
    const take = bucket.length < loCap ? bucket.length : loCap;
    for (let k = 0; k < take; k++) {
      bustPool.push(bucket[k]);
    }
  }
  // Fisher-Yates shuffle
  for (let i = bustPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = bustPool[i];
    bustPool[i] = bustPool[j];
    bustPool[j] = tmp;
  }
  const chosenBust = bustPool.slice(0, bustNeeded);

  // 4. Spatial hash for depth shading (aShade) using first half of candidates
  const R = 0.03;
  const halfCand = Math.floor(CANDIDATE_COUNT / 2);
  const shadeGrid = new Map<string, number[]>();
  for (let i = 0; i < halfCand; i++) {
    const i3 = i * 3;
    const gx = Math.floor(candPos[i3] / R);
    const gy = Math.floor(candPos[i3 + 1] / R);
    const gz = Math.floor(candPos[i3 + 2] / R);
    const key = `${gx},${gy},${gz}`;
    let list = shadeGrid.get(key);
    if (!list) {
      list = [];
      shadeGrid.set(key, list);
    }
    list.push(i);
  }

  const rawDotsCount = chosenBust.length + keptLeaves.length + visorDots.length;
  const modelX = new Float32Array(rawDotsCount);
  const modelY = new Float32Array(rawDotsCount);
  const modelZ = new Float32Array(rawDotsCount);
  const normX = new Float32Array(rawDotsCount);
  const normY = new Float32Array(rawDotsCount);
  const normZ = new Float32Array(rawDotsCount);
  const partAttr = new Float32Array(rawDotsCount);

  let cursor = 0;
  for (let i = 0; i < chosenBust.length; i++) {
    const idx3 = chosenBust[i] * 3;
    modelX[cursor] = candPos[idx3];
    modelY[cursor] = candPos[idx3 + 1];
    modelZ[cursor] = candPos[idx3 + 2];
    normX[cursor] = candNorm[idx3];
    normY[cursor] = candNorm[idx3 + 1];
    normZ[cursor] = candNorm[idx3 + 2];
    partAttr[cursor] = 1;
    cursor++;
  }
  for (let i = 0; i < keptLeaves.length; i++) {
    const idx3 = keptLeaves[i] * 3;
    modelX[cursor] = candPos[idx3];
    modelY[cursor] = candPos[idx3 + 1];
    modelZ[cursor] = candPos[idx3 + 2];
    normX[cursor] = candNorm[idx3];
    normY[cursor] = candNorm[idx3 + 1];
    normZ[cursor] = candNorm[idx3 + 2];
    partAttr[cursor] = 2;
    cursor++;
  }
  for (let i = 0; i < visorDots.length; i++) {
    const d = visorDots[i];
    modelX[cursor] = d.x;
    modelY[cursor] = d.y;
    modelZ[cursor] = d.z;
    normX[cursor] = d.nx;
    normY[cursor] = d.ny;
    normZ[cursor] = d.nz;
    partAttr[cursor] = d.part;
    cursor++;
  }

  const rawRidge = new Float32Array(rawDotsCount);
  const neighCounts = new Int32Array(rawDotsCount);
  const rSq = R * R;

  for (let i = 0; i < rawDotsCount; i++) {
    const px = modelX[i];
    const py = modelY[i];
    const pz = modelZ[i];
    const nx = normX[i];
    const ny = normY[i];
    const nz = normZ[i];
    const gx = Math.floor(px / R);
    const gy = Math.floor(py / R);
    const gz = Math.floor(pz / R);

    let sumOx = 0;
    let sumOy = 0;
    let sumOz = 0;
    let cnt = 0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = shadeGrid.get(`${gx + dx},${gy + dy},${gz + dz}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const ci3 = bucket[b] * 3;
            const ox = candPos[ci3] - px;
            const oy = candPos[ci3 + 1] - py;
            const oz = candPos[ci3 + 2] - pz;
            if (ox * ox + oy * oy + oz * oz <= rSq) {
              sumOx += ox;
              sumOy += oy;
              sumOz += oz;
              cnt++;
            }
          }
        }
      }
    }

    neighCounts[i] = cnt;
    if (cnt > 0) {
      const avgDot = (sumOx * nx + sumOy * ny + sumOz * nz) / cnt;
      rawRidge[i] = -avgDot / R;
    }
  }

  const absRidges = Array.from(rawRidge, (v) => Math.abs(v)).sort((a, b) => a - b);
  const p90 = absRidges[Math.floor(absRidges.length * 0.9)] || 1;
  const sortedCounts = Array.from(neighCounts).sort((a, b) => a - b);
  const medianCount = sortedCounts[Math.floor(sortedCounts.length * 0.5)] || 1;

  const positions = new Float32Array(rawDotsCount * 3);
  const normals = new Float32Array(rawDotsCount * 3);
  const shades = new Float32Array(rawDotsCount * 2);
  const rands = new Float32Array(rawDotsCount);

  let nonBustMinX = Infinity;
  let nonBustMaxX = -Infinity;

  for (let i = 0; i < rawDotsCount; i++) {
    const wx = modelX[i] * 2.8;
    const wy = modelY[i] * 2.8 - 0.68;
    const wz = modelZ[i] * 2.8;
    const i3 = i * 3;
    positions[i3] = wx;
    positions[i3 + 1] = wy;
    positions[i3 + 2] = wz;
    normals[i3] = normX[i];
    normals[i3 + 1] = normY[i];
    normals[i3 + 2] = normZ[i];

    const ridge = Math.max(-1, Math.min(1, rawRidge[i] / p90));
    const thin = Math.max(0, Math.min(1, 1 - neighCounts[i] / (0.55 * medianCount)));
    shades[i * 2] = ridge;
    shades[i * 2 + 1] = thin;
    rands[i] = Math.random();

    if (partAttr[i] > 1.5) {
      if (wx < nonBustMinX) nonBustMinX = wx;
      if (wx > nonBustMaxX) nonBustMaxX = wx;
    }
  }

  geom.dispose();

  const pointGeom = new THREE.BufferGeometry();
  pointGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  pointGeom.setAttribute("aNormal", new THREE.BufferAttribute(normals, 3));
  pointGeom.setAttribute("aShade", new THREE.BufferAttribute(shades, 2));
  pointGeom.setAttribute("aRand", new THREE.BufferAttribute(rands, 1));
  pointGeom.setAttribute("aPart", new THREE.BufferAttribute(partAttr, 1));

  return {
    geometry: pointGeom,
    nonBustMinX: Number.isFinite(nonBustMinX) ? nonBustMinX : -0.65,
    nonBustMaxX: Number.isFinite(nonBustMaxX) ? nonBustMaxX : 0.75,
  };
}

export const NoaBustCanvas: React.FC<Props> = ({ onProgress, onPhaseChange, onLoadError }) => {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: "high-performance",
      });
    } catch {
      onProgress(1);
      onPhaseChange("ready");
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x09090b, 1);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const target = new THREE.Vector3(0, -0.15, 0);

    const bustUniforms = {
      uTime: { value: 0 },
      uAssemble: { value: reducedMotion ? 1 : 0 },
      uSize: { value: 26 * dpr },
      uGlint: { value: -9 },
      uShine: { value: 99 },
      uHead: { value: new THREE.Vector2(0, 0) },
      uLight: { value: new THREE.Vector3(-1.4, 1.2, 1.6) },
      uRingCenter: { value: new THREE.Vector3(0, -0.15, 0) },
      uRingRadius: { value: 0.7 },
      uInk: { value: new THREE.Color(0xffffff) },
      uBlue: { value: new THREE.Color(0xd4d4d8) },
      uCream: { value: new THREE.Color(0xffffff) },
    };

    // Dust points (900)
    const dustGeom = new THREE.BufferGeometry();
    const dustPos = new Float32Array(DUST_COUNT * 3);
    const dustRand = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3] = (Math.random() * 2 - 1) * 9;
      dustPos[i * 3 + 1] = (Math.random() * 2 - 1) * 6;
      dustPos[i * 3 + 2] = -6 + Math.random() * 8;
      dustRand[i] = Math.random();
    }
    dustGeom.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dustGeom.setAttribute("aRand", new THREE.BufferAttribute(dustRand, 1));

    const dustUniforms = {
      uTime: { value: 0 },
      uSize: { value: 22 * dpr },
      uOn: { value: reducedMotion ? 1 : 0 },
      uInk: { value: new THREE.Color(0xffffff) },
    };
    const dustMat = new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: DUST_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(dustGeom, dustMat);
    dustPoints.frustumCulled = false;
    scene.add(dustPoints);

    const onResize = () => {
      const w = Math.max(1, container.clientWidth || window.innerWidth);
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      const aspect = w / h;
      const tan15 = Math.tan(THREE.MathUtils.degToRad(15));
      const dist = Math.max(2.35 / tan15, 1.7 / (tan15 * aspect));
      // Offset bust slightly left on wide screens so the right-side login card never covers her
      const offsetX = w >= 1024 ? 0.62 : 0;
      target.set(offsetX, -0.15, 0);
      camera.aspect = aspect;
      camera.position.set(offsetX, -0.15, dist);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      const pxWorld = (2 * dist * tan15) / h;
      bustUniforms.uRingCenter.value.set(offsetX, -0.15, 0);
      bustUniforms.uRingRadius.value = 92 * pxWorld;
    };
    onResize();
    window.addEventListener("resize", onResize);

    // Pointer tracking + raycast to z = 2.6
    let hasPointer = false;
    let lastPointerTime = -10;
    const ndc = new THREE.Vector2(0, 0);
    const raycaster = new THREE.Raycaster();
    const planeZ26 = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2.6);
    const hitPoint = new THREE.Vector3(-1.4, 1.2, 1.6);
    const headState = new THREE.Vector2(0, 0);

    const updatePointer = (e: PointerEvent) => {
      ndc.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      ndc.y = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
      hasPointer = true;
      lastPointerTime = performance.now() / 1000;
    };
    const clearPointer = () => {
      hasPointer = false;
    };
    window.addEventListener("pointermove", updatePointer, { passive: true });
    window.addEventListener("pointerdown", updatePointer, { passive: true });
    window.addEventListener("pointerleave", clearPointer);

    let disposed = false;
    let rafId = 0;
    let holdTimer: number | null = null;
    let bustPoints: THREE.Points | null = null;
    let nonBustMinX = -0.65;
    let nonBustMaxX = 0.75;
    let phaseReadySent = false;

    const startAnimationLoop = () => {
      if (disposed) return;
      let startTs = performance.now();
      let prevTs = startTs;
      let lastGlintStart = 4.6 - 4.2; // First glint at t = 4.6 s

      const tick = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTs) / 1000));
        prevTs = now;
        const t = (now - startTs) / 1000;

        if (reducedMotion) {
          bustUniforms.uAssemble.value = 1;
          bustUniforms.uTime.value = 0;
          dustUniforms.uTime.value = 0;
          dustUniforms.uOn.value = 1;
          if (!phaseReadySent) {
            phaseReadySent = true;
            onPhaseChange("ready");
          }
        } else {
          bustUniforms.uTime.value = t;
          dustUniforms.uTime.value = t;
          const assemble = Math.min(1, t / 2.6);
          bustUniforms.uAssemble.value = assemble;

          if (!phaseReadySent && assemble > 0.55) {
            phaseReadySent = true;
            onPhaseChange("ready");
          }

          dustUniforms.uOn.value += (1 - dustUniforms.uOn.value) * (1 - Math.exp(-dt * 0.8));

          // Diagonal shine: 2.34s -> 4.54s (once)
          if (t >= 2.34 && t <= 4.54) {
            const s = (t - 2.34) / 2.2;
            bustUniforms.uShine.value = 2.8 - (1 - (1 - s) * (1 - s)) * 7.4;
          } else {
            bustUniforms.uShine.value = 99;
          }

          // Sage glint at t = 4.6s, then every 4.2s over 0.9s
          if (t >= 4.6 && t - lastGlintStart >= 4.2) {
            lastGlintStart = t;
          }
          const glintElapsed = t - lastGlintStart;
          if (t >= 4.6 && glintElapsed >= 0 && glintElapsed <= 0.9) {
            const gs = glintElapsed / 0.9;
            bustUniforms.uGlint.value =
              nonBustMinX - 0.15 + gs * (nonBustMaxX - nonBustMinX + 0.3);
          } else {
            bustUniforms.uGlint.value = -9;
          }
        }

        // Light + Head target
        const nowSec = now / 1000;
        const pointerActive = hasPointer && nowSec - lastPointerTime < 1.5;

        if (pointerActive) {
          raycaster.setFromCamera(ndc, camera);
          if (raycaster.ray.intersectPlane(planeZ26, hitPoint)) {
            if (reducedMotion) {
              bustUniforms.uLight.value.copy(hitPoint);
            } else {
              bustUniforms.uLight.value.lerp(hitPoint, 1 - Math.exp(-dt * 5));
            }
          }
          if (!reducedMotion) {
            const factor = 1 - Math.exp(-dt * 3);
            headState.x += (0.5 * ndc.x - headState.x) * factor;
            headState.y += (0.18 * ndc.y - headState.y) * factor;
          }
        } else if (!reducedMotion) {
          const orbitTarget = new THREE.Vector3(
            1.9 * Math.sin(0.45 * t),
            0.5 + 0.8 * Math.cos(0.33 * t),
            2.6
          );
          bustUniforms.uLight.value.lerp(orbitTarget, 1 - Math.exp(-dt * 1.5));
          const factor = 1 - Math.exp(-dt * 1.5);
          headState.x += (0.35 * Math.sin(0.45 * t) - headState.x) * factor;
          headState.y += (0.12 * Math.cos(0.33 * t) - headState.y) * factor;
        }

        bustUniforms.uHead.value.set(headState.x, -headState.y);

        renderer.render(scene, camera);
        rafId = window.requestAnimationFrame(tick);
      };

      startTs = performance.now();
      prevTs = startTs;
      rafId = window.requestAnimationFrame(tick);
    };

    const loadBust = async () => {
      try {
        const res = await fetch(BUST_GLB_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const contentLength = Number(res.headers.get("Content-Length") || 0);
        let buffer: ArrayBuffer;

        if (res.body) {
          const reader = res.body.getReader();
          const chunks: Uint8Array[] = [];
          let received = 0;

          while (true) {
            const { done, value } = await reader.read();
            if (done || disposed) break;
            if (value) {
              chunks.push(value);
              received += value.byteLength;
              const prog = contentLength
                ? Math.min(0.99, received / contentLength)
                : Math.min(0.95, received / 1_500_000);
              onProgress(prog);
            }
          }

          if (disposed) return;
          const merged = new Uint8Array(received);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          buffer = merged.buffer;
        } else {
          buffer = await res.arrayBuffer();
        }

        if (disposed) return;

        const loader = new GLTFLoader();
        const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
          loader.parse(buffer, "", resolve, reject);
        });
        if (disposed) return;

        let firstMesh: THREE.Mesh | null = null;
        gltf.scene.traverse((obj) => {
          if (!firstMesh && (obj as THREE.Mesh).isMesh) {
            firstMesh = obj as THREE.Mesh;
          }
        });
        if (!firstMesh) throw new Error("No mesh found in bust GLB");

        const built = buildNoaPointCloud(firstMesh);
        nonBustMinX = built.nonBustMinX;
        nonBustMaxX = built.nonBustMaxX;

        const bustMat = new THREE.ShaderMaterial({
          uniforms: bustUniforms,
          vertexShader: BUST_VERTEX_SHADER,
          fragmentShader: BUST_FRAGMENT_SHADER,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        bustPoints = new THREE.Points(built.geometry, bustMat);
        bustPoints.frustumCulled = false;
        scene.add(bustPoints);

        onProgress(1);
        if (reducedMotion) {
          startAnimationLoop();
        } else {
          holdTimer = window.setTimeout(startAnimationLoop, 380);
        }
      } catch {
        if (disposed) return;
        onLoadError();
        // Ensure Login card stays usable even if offline/blocked
        onPhaseChange("ready");
      }
    };

    void loadBust();

    return () => {
      disposed = true;
      if (holdTimer !== null) window.clearTimeout(holdTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", updatePointer);
      window.removeEventListener("pointerdown", updatePointer);
      window.removeEventListener("pointerleave", clearPointer);
      if (bustPoints) {
        bustPoints.geometry.dispose();
        (bustPoints.material as THREE.Material).dispose();
      }
      dustGeom.dispose();
      dustMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onLoadError, onPhaseChange, onProgress]);

  return <div ref={stageRef} aria-hidden="true" className="fixed inset-0 z-0 h-full w-full" />;
};
