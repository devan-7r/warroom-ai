import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes the horizontal head turn (radians) so the robot alternates looking
 * left (< 0) and right (> 0) to "read" left and right page text while scrolling.
 */
export function computeScrollReadYaw(scrollProgress: number): number {
  const clamped = Math.max(0, Math.min(2, scrollProgress));
  return -Math.sin(clamped * Math.PI * 1.9) * 0.52;
}

function createGradientRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createConicGradient((200 * Math.PI) / 180, cx, cy);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.2, "#d4d4d8");
    grad.addColorStop(0.4, "#52525b");
    grad.addColorStop(0.6, "#f4f4f5");
    grad.addColorStop(0.8, "#71717a");
    grad.addColorStop(1, "#ffffff");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function makeRoundedRectPath(w: number, h: number, r: number): THREE.Path {
  const p = new THREE.Path();
  const hw = w / 2;
  const hh = h / 2;
  p.moveTo(-hw + r, -hh);
  p.lineTo(hw - r, -hh);
  p.quadraticCurveTo(hw, -hh, hw, -hh + r);
  p.lineTo(hw, hh - r);
  p.quadraticCurveTo(hw, hh, hw - r, hh);
  p.lineTo(-hw + r, hh);
  p.quadraticCurveTo(-hw, hh, -hw, hh - r);
  p.lineTo(-hw, -hh + r);
  p.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return p;
}

function remapGeometryUVsToBounds(geom: THREE.BufferGeometry, w: number, h: number) {
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  if (!pos || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, x / w + 0.5, y / h + 0.5);
  }
  uv.needsUpdate = true;
}

/**
 * Full-screen fixed Three.js boxy ceramic AI robot canvas synchronized to
 * 3-section scroll storytelling (Intro -> Pipeline close-up -> Reviews quote face).
 */
export const WarroomRobotCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      canvas.dataset.webgl = "unavailable";
      return;
    }

    canvas.dataset.webgl = "active";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    envScene.dispose();

    const camera = new THREE.PerspectiveCamera(
      30,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.1,
      100
    );

    // Pure monochrome studio lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x18181b, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(-3, 5, 4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.radius = 6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe4e4e7, 1.4);
    rimLight.position.set(4, 2, -4);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xd4d4d8, 2.0, 6);
    fillLight.position.set(-3.2, 1.2, 0.6);
    scene.add(fillLight);

    // Materials
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f4f5,
      roughness: 0.34,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
      envMapIntensity: 0.9,
    });
    const shellLightMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.3,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
      envMapIntensity: 0.9,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.5,
      metalness: 0.35,
      envMapIntensity: 0.9,
    });
    const deepDarkMat = new THREE.MeshStandardMaterial({
      color: 0x09090b,
      roughness: 0.6,
      metalness: 0.25,
      envMapIntensity: 0.9,
    });
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.88,
      envMapIntensity: 0.9,
    });

    const ringTex = createGradientRingTexture();
    const ringMat = new THREE.MeshPhysicalMaterial({
      map: ringTex,
      emissiveMap: ringTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.24,
      roughness: 0.5,
      clearcoat: 0.35,
      envMapIntensity: 0.9,
    });

    // Dynamic 512px Face Canvas
    const faceCanvas = document.createElement("canvas");
    faceCanvas.width = 512;
    faceCanvas.height = 512;
    const faceCtx = faceCanvas.getContext("2d");
    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;

    const screenMat = new THREE.MeshPhysicalMaterial({
      color: 0x050507,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: faceTex,
      emissiveIntensity: 1.6,
    });

    // Build Robot Assembly
    const sceneRoot = new THREE.Group();
    scene.add(sceneRoot);

    const robotBody = new THREE.Group();
    sceneRoot.add(robotBody);

    // Pedestal under feet
    const pedestal = new THREE.Mesh(new RoundedBoxGeometry(1.7, 1.6, 1.7, 3, 0.08), pedestalMat);
    pedestal.position.set(0, -2.22, 0);
    pedestal.receiveShadow = true;
    sceneRoot.add(pedestal);

    // Head Pivot at y = 0.78
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.78, 0);
    robotBody.add(headPivot);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.78, 0);
    headPivot.add(headGroup);

    const skull = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.42, 1.3, 4, 0.2), shellMat);
    skull.castShadow = true;
    skull.receiveShadow = true;
    headGroup.add(skull);

    const darkBack = new THREE.Mesh(
      new RoundedBoxGeometry(1.28, 1.14, 0.9, 3, 0.12),
      darkMat
    );
    darkBack.position.set(0, -0.02, -0.34);
    darkBack.castShadow = true;
    headGroup.add(darkBack);

    // Circuit micro bars scattered over back & top
    for (let i = 0; i < 26; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.06 + (i % 3) * 0.03, 0.025, 0.025),
        deepDarkMat
      );
      if (i < 16) {
        const col = i % 4;
        const row = Math.floor(i / 4);
        bar.position.set(-0.36 + col * 0.24, -0.34 + row * 0.22, -0.8);
      } else {
        const j = i - 16;
        bar.rotation.y = Math.PI / 2;
        bar.position.set(-0.34 + (j % 5) * 0.17, 0.56, -0.45 + Math.floor(j / 5) * 0.2);
      }
      headGroup.add(bar);
    }

    // Extruded Face Ring with UV-mapped gradient
    const ringShape = makeRoundedRectShape(1.5, 1.44, 0.3);
    ringShape.holes.push(makeRoundedRectPath(1.08, 1.02, 0.2));
    const ringGeo = new THREE.ExtrudeGeometry(ringShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 3,
    });
    remapGeometryUVsToBounds(ringGeo, 1.5, 1.44);
    const faceRing = new THREE.Mesh(ringGeo, ringMat);
    faceRing.position.set(0, 0, 0.6);
    faceRing.castShadow = true;
    headGroup.add(faceRing);

    // Inner Shell-Light Bezel
    const bezelShape = makeRoundedRectShape(1.12, 1.06, 0.2);
    bezelShape.holes.push(makeRoundedRectPath(0.92, 0.86, 0.14));
    const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, {
      depth: 0.06,
      bevelEnabled: false,
    });
    const bezel = new THREE.Mesh(bezelGeo, shellLightMat);
    bezel.position.set(0, 0, 0.62);
    headGroup.add(bezel);

    // Glossy Face Screen Plate
    const screenGeo = new THREE.ShapeGeometry(makeRoundedRectShape(0.9, 0.84, 0.12));
    remapGeometryUVsToBounds(screenGeo, 0.9, 0.84);
    const faceScreen = new THREE.Mesh(screenGeo, screenMat);
    faceScreen.position.set(0, 0, 0.685);
    headGroup.add(faceScreen);

    // Ears + Right Loop Cable
    const earGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 24);
    const leftEar = new THREE.Mesh(earGeo, shellMat);
    leftEar.rotation.z = Math.PI / 2;
    leftEar.position.set(-0.78, 0.04, 0);
    leftEar.castShadow = true;
    headGroup.add(leftEar);

    const leftCap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 20), darkMat);
    leftCap.rotation.z = Math.PI / 2;
    leftCap.position.set(-0.85, 0.04, 0);
    headGroup.add(leftCap);

    const rightEar = new THREE.Mesh(earGeo, shellMat);
    rightEar.rotation.z = Math.PI / 2;
    rightEar.position.set(0.78, 0.04, 0);
    rightEar.castShadow = true;
    headGroup.add(rightEar);

    const rightCap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 20), darkMat);
    rightCap.rotation.z = Math.PI / 2;
    rightCap.position.set(0.85, 0.04, 0);
    headGroup.add(rightCap);

    const cable = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 12, 24, Math.PI), darkMat);
    cable.position.set(0.78, -0.32, 0);
    cable.rotation.z = -Math.PI;
    cable.rotation.y = Math.PI / 2;
    headGroup.add(cable);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.26, 20), darkMat);
    neck.position.set(0, 0.64, 0);
    robotBody.add(neck);

    // Torso
    const torso = new THREE.Mesh(new RoundedBoxGeometry(1.22, 1.12, 0.92, 4, 0.24), shellMat);
    torso.position.set(0, 0.04, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    robotBody.add(torso);

    const chestSlab = new THREE.Mesh(
      new RoundedBoxGeometry(0.94, 0.56, 0.14, 3, 0.06),
      shellLightMat
    );
    chestSlab.position.set(0, 0.18, 0.43);
    robotBody.add(chestSlab);

    // 3 Monochrome Glowing Chest LEDs
    const ledColors = [0xffffff, 0xd4d4d8, 0xa1a1aa];
    ledColors.forEach((col, i) => {
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 12, 12),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 1.5,
        })
      );
      led.position.set(-0.14 + i * 0.14, 0.31, 0.51);
      robotBody.add(led);
    });

    // Two dark vertical chest vents with half-torus lips
    [-0.18, 0.18].forEach((vx) => {
      const slot = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.24, 0.05, 2, 0.02), deepDarkMat);
      slot.position.set(vx, 0.02, 0.49);
      robotBody.add(slot);

      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 8, 16, Math.PI), darkMat);
      lip.position.set(vx, 0.14, 0.49);
      robotBody.add(lip);
    });

    // Dark Pelvis
    const pelvis = new THREE.Mesh(new RoundedBoxGeometry(0.88, 0.34, 0.68, 3, 0.1), darkMat);
    pelvis.position.set(0, -0.58, 0);
    pelvis.castShadow = true;
    robotBody.add(pelvis);

    // Arms helper
    const makeArm = (side: -1 | 1) => {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(side * 0.78, 0.34, 0);
      shoulderPivot.rotation.z = side * 0.16;
      robotBody.add(shoulderPivot);

      const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), darkMat);
      shoulderPivot.add(shoulderBall);

      const upperArm = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.5, 0.26, 3, 0.1), shellMat);
      upperArm.position.set(0, -0.28, 0);
      upperArm.castShadow = true;
      shoulderPivot.add(upperArm);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(0, -0.56, 0);
      elbowPivot.rotation.x = -0.35;
      shoulderPivot.add(elbowPivot);

      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), darkMat);
      elbowPivot.add(elbowBall);

      const forearm = new THREE.Mesh(
        new RoundedBoxGeometry(0.28, 0.48, 0.28, 3, 0.1),
        shellLightMat
      );
      forearm.position.set(0, -0.26, 0);
      forearm.castShadow = true;
      elbowPivot.add(forearm);

      const thumb = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.16, 0.09, 2, 0.03), darkMat);
      thumb.position.set(-side * 0.14, -0.38, 0.1);
      elbowPivot.add(thumb);

      return { shoulderPivot, elbowPivot };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // Legs helper
    const makeLeg = (side: -1 | 1) => {
      const hip = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), darkMat);
      hip.position.set(side * 0.28, -0.74, 0);
      robotBody.add(hip);

      const thigh = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.5, 0.34, 3, 0.1), shellMat);
      thigh.position.set(side * 0.28, -1.02, 0);
      thigh.castShadow = true;
      robotBody.add(thigh);

      const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), darkMat);
      ankle.position.set(side * 0.28, -1.28, 0);
      robotBody.add(ankle);

      const foot = new THREE.Mesh(
        new RoundedBoxGeometry(0.36, 0.18, 0.52, 3, 0.07),
        shellLightMat
      );
      foot.position.set(side * 0.28, -1.36, 0.08);
      foot.castShadow = true;
      robotBody.add(foot);
    };
    makeLeg(-1);
    makeLeg(1);

    // Face & animation state
    let smoothedScrollP = 0;
    let scrollActivity = 0;
    let lastScrollY = window.scrollY;
    let scrollReadYaw = 0;
    const pointer = { x: 0, y: 0, sx: 0, sy: 0, speed: 0 };
    let ctaHovered = false;
    let quoteAlpha = 0;
    let blinkAmount = 0;
    let blinkTimer = 3.2;
    let blinking = false;
    let blinkProgress = 0;
    let prevTime = performance.now();
    let rafId = 0;

    type RobotEmotion = "happy" | "curious" | "excited" | "thinking" | "quote";
    let currentEmotion: RobotEmotion = "happy";
    let currentGazeSide = "center";
    canvas.dataset.emotion = currentEmotion;
    canvas.dataset.gazeSide = currentGazeSide;

    const drawFace = (
      emotion: RobotEmotion,
      t: number,
      dt: number,
      readYaw: number,
      readActivity: number
    ) => {
      if (!faceCtx) return;

      const isQuoteMode = emotion === "quote";
      const targetQuoteAlpha = isQuoteMode ? 1 : 0;
      if (quoteAlpha < targetQuoteAlpha) quoteAlpha = Math.min(1, quoteAlpha + 0.05);
      else if (quoteAlpha > targetQuoteAlpha) quoteAlpha = Math.max(0, quoteAlpha - 0.05);

      if (!isQuoteMode) {
        blinkTimer -= dt;
        if (blinkTimer <= 0 && !blinking) {
          blinking = true;
          blinkProgress = 0;
          blinkTimer = 2.5 + Math.random() * 3.0;
        }
        if (blinking) {
          blinkProgress += dt / 0.18;
          if (blinkProgress >= 1) {
            blinking = false;
            blinkAmount = 0;
          } else {
            blinkAmount = Math.sin(blinkProgress * Math.PI) * 0.9;
          }
        }
      }

      faceCtx.fillStyle = "#000000";
      faceCtx.fillRect(0, 0, 512, 512);

      // Eye gaze shifts toward the turned side while reading + follows cursor
      const readScanX = Math.sin(t * 7.2) * 16 * readActivity;
      const gx = Math.max(-34, Math.min(34, pointer.sx * 24 + readYaw * 38 + readScanX));
      const gy = Math.max(
        -20,
        Math.min(20, pointer.sy * 16 + Math.abs(readYaw) * 8 + Math.sin(t * 4.5) * 4 * readActivity)
      );

      const eyeAlpha = 1 - quoteAlpha;
      if (eyeAlpha > 0.01) {
        faceCtx.save();
        faceCtx.globalAlpha = eyeAlpha;
        faceCtx.fillStyle = "#ffffff";
        faceCtx.strokeStyle = "#ffffff";
        faceCtx.shadowColor = "#ffffff";
        faceCtx.shadowBlur = emotion === "excited" ? 24 : 18;
        faceCtx.lineCap = "round";
        faceCtx.lineWidth = 14;

        const lx = 196 + gx;
        const rx = 316 + gx;
        const ly = 248 + gy;
        const ryBase = 244 + gy;

        if (emotion === "excited" && !blinking) {
          // Happy chevron ^ ^ eyes + big cheerful curved smile
          [lx, rx].forEach((ex, i) => {
            const ey = i === 0 ? ly : ryBase;
            faceCtx.beginPath();
            faceCtx.arc(ex, ey + 14, 28, Math.PI * 1.15, Math.PI * 1.85);
            faceCtx.stroke();
          });

          faceCtx.lineWidth = 11;
          faceCtx.beginPath();
          faceCtx.arc(256 + gx * 0.6, 304 + gy * 0.5, 42, Math.PI * 0.12, Math.PI * 0.88);
          faceCtx.stroke();
        } else if (emotion === "thinking") {
          // Focused analytical eyes + animated neural thinking dots
          const squash = blinking ? 0.12 : 0.68;
          faceCtx.beginPath();
          faceCtx.ellipse(lx, ly - 4, 30, 32 * squash, 0, 0, Math.PI * 2);
          faceCtx.fill();

          faceCtx.beginPath();
          faceCtx.ellipse(rx, ryBase - 4, 30, 32 * squash, 0, 0, Math.PI * 2);
          faceCtx.fill();

          // Sweeping thinking wave dots below eyes
          for (let i = 0; i < 3; i++) {
            const bounce = Math.sin(t * 6 - i * 0.85) * 6;
            faceCtx.beginPath();
            faceCtx.arc(224 + i * 32 + gx * 0.4, 326 + bounce + gy * 0.3, 8, 0, Math.PI * 2);
            faceCtx.fill();
          }
        } else if (emotion === "curious") {
          // Wide expressive left eye + slightly squinted curious right eye + small "o" mouth
          const eyeH = Math.max(3, 38 * (1 - blinkAmount));
          faceCtx.beginPath();
          faceCtx.ellipse(lx, ly - 6, 34, eyeH * 1.1, 0, 0, Math.PI * 2);
          faceCtx.fill();

          faceCtx.beginPath();
          faceCtx.ellipse(rx, ryBase + 2, 26, eyeH * 0.72, 0, 0, Math.PI * 2);
          faceCtx.fill();

          faceCtx.lineWidth = 10;
          faceCtx.beginPath();
          faceCtx.arc(258 + gx * 0.5, 322 + gy * 0.4, 15, 0, Math.PI * 2);
          faceCtx.stroke();
        } else {
          // Warm welcoming default eyes tracking cursor + friendly smile
          const eyeH = Math.max(3, 36 * (1 - blinkAmount));
          faceCtx.beginPath();
          faceCtx.ellipse(lx, ly, 29, eyeH, 0, 0, Math.PI * 2);
          faceCtx.fill();

          faceCtx.beginPath();
          faceCtx.ellipse(rx, ryBase, 29, eyeH, 0, 0, Math.PI * 2);
          faceCtx.fill();

          faceCtx.lineWidth = 10;
          faceCtx.beginPath();
          faceCtx.arc(256 + gx * 0.5, 304 + gy * 0.4, 28, Math.PI * 0.18, Math.PI * 0.82);
          faceCtx.stroke();
        }

        faceCtx.restore();
      }

      if (quoteAlpha > 0.01) {
        faceCtx.save();
        faceCtx.globalAlpha = quoteAlpha;
        faceCtx.fillStyle = "#ffffff";
        faceCtx.shadowColor = "#ffffff";
        faceCtx.shadowBlur = 18;
        faceCtx.font = '900 420px "Arial Black", Impact, sans-serif';
        faceCtx.textAlign = "center";
        faceCtx.textBaseline = "middle";
        faceCtx.fillText("“", 256, 360);
        faceCtx.restore();
      }

      faceTex.needsUpdate = true;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      const dx = nx - pointer.x;
      const dy = ny - pointer.y;
      pointer.speed = Math.min(1, pointer.speed * 0.65 + Math.hypot(dx, dy) * 2.2);
      pointer.x = nx;
      pointer.y = ny;
    };

    const onCtaHover = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      ctaHovered = Boolean(custom.detail);
    };

    const onScroll = () => {
      const dy = Math.abs(window.scrollY - lastScrollY);
      lastScrollY = window.scrollY;
      scrollActivity = Math.min(1, scrollActivity + Math.max(0.28, dy / 180));
    };

    const onResize = () => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h, false);
    };

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      const t = now / 1000;

      const rawP = Math.max(
        0,
        Math.min(2, window.scrollY / Math.max(1, window.innerHeight))
      );
      smoothedScrollP += (rawP - smoothedScrollP) * 0.08;
      scrollActivity *= 0.94;

      pointer.sx += (pointer.x - pointer.sx) * 0.08;
      pointer.sy += (pointer.y - pointer.sy) * 0.08;
      pointer.speed *= 0.93;

      // Turn head side-to-side across scroll bands so the robot looks and reads left/right panels
      scrollReadYaw = computeScrollReadYaw(smoothedScrollP);

      // Determine active emotion from scroll + cursor speed/position + CTA hover
      let nextEmotion: RobotEmotion = "happy";
      if (smoothedScrollP > 1.55 && scrollActivity < 0.16) {
        nextEmotion = "quote";
      } else if (ctaHovered || pointer.speed > 0.14) {
        nextEmotion = "excited";
      } else if (smoothedScrollP > 0.55 || scrollActivity > 0.22) {
        nextEmotion = "thinking";
      } else if (
        Math.abs(pointer.sx) > 0.42 ||
        Math.abs(pointer.sy) > 0.42 ||
        Math.abs(scrollReadYaw) > 0.28
      ) {
        nextEmotion = "curious";
      }
      if (nextEmotion !== currentEmotion) {
        currentEmotion = nextEmotion;
        canvas.dataset.emotion = currentEmotion;
      }

      const camBlend = easeInOutCubic(Math.min(1, smoothedScrollP));
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const aspect = Math.max(0.45, Math.min(2.4, vw / vh));

      // Keep robot comfortably framed across portrait phones, tablets, laptops, and ultrawides
      const portraitBoost = aspect < 1 ? 1 + (1 - aspect) * 0.68 : 1;
      const mobileScale = vw < 640 ? 1.24 : vw < 1024 ? 1.12 : 1;
      const responsiveZoom = Math.min(1.85, mobileScale * portraitBoost);

      const camZ = lerp(11.4, 6.8, camBlend) * responsiveZoom;
      const camY = lerp(1.1, 1.95, camBlend) + (vw < 768 ? 0.12 : 0);
      const lookY = lerp(0.55, 1.72, camBlend) - (vw < 768 ? 0.18 : 0);

      camera.position.set(pointer.sx * 0.25, camY - pointer.sy * 0.1, camZ);
      camera.lookAt(0, lookY, 0);

      // Subtle torso turn toward whichever side the robot is reading + cursor
      const baseYaw = lerp(-0.08, -0.02, camBlend);
      robotBody.rotation.y = baseYaw + scrollReadYaw * 0.34 + pointer.sx * 0.14;
      robotBody.position.y =
        Math.sin(t * 1.4) * 0.02 +
        (nextEmotion === "excited" ? Math.abs(Math.sin(t * 7)) * 0.035 : 0);

      // Turn head naturally left/right while scrolling through left & right content rails
      const hYaw =
        lerp(-0.1, 0, camBlend) +
        scrollReadYaw +
        pointer.sx * 0.36 +
        Math.sin(t * 5.2) * 0.04 * scrollActivity;
      const hPitch =
        lerp(0.06, 0.02, camBlend) +
        pointer.sy * 0.16 +
        Math.abs(scrollReadYaw) * 0.12 +
        Math.sin(t * 0.9) * 0.02 +
        Math.sin(t * 4.2) * 0.045 * scrollActivity;
      const hRoll =
        lerp(0.06, 0, camBlend) +
        Math.sin(t * 0.7) * 0.02 -
        scrollReadYaw * 0.14 +
        (nextEmotion === "curious" ? -pointer.sx * 0.08 : 0);

      headPivot.rotation.set(hPitch, hYaw, hRoll);

      const nextGazeSide = hYaw < -0.14 ? "left" : hYaw > 0.14 ? "right" : "center";
      if (nextGazeSide !== currentGazeSide) {
        currentGazeSide = nextGazeSide;
        canvas.dataset.gazeSide = currentGazeSide;
      }

      const waveBoost = nextEmotion === "excited" ? 0.18 : 0.05;
      const waveSpeed = nextEmotion === "excited" ? 5.2 : 1.4;
      leftArm.shoulderPivot.rotation.x = Math.sin(t * waveSpeed - 1) * waveBoost;
      leftArm.elbowPivot.rotation.x = -0.35 + Math.sin(t * waveSpeed - 1) * waveBoost;
      rightArm.shoulderPivot.rotation.x = Math.sin(t * waveSpeed + 1) * waveBoost;
      rightArm.elbowPivot.rotation.x = -0.35 + Math.sin(t * waveSpeed + 1) * waveBoost;

      drawFace(nextEmotion, t, dt, scrollReadYaw, scrollActivity);

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("warroom:cta-hover", onCtaHover);
    window.addEventListener("resize", onResize);
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("warroom:cta-hover", onCtaHover);
      window.removeEventListener("resize", onResize);
      if (rafId) window.cancelAnimationFrame(rafId);
      envRT.dispose();
      pmrem.dispose();
      ringTex.dispose();
      faceTex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="warroom-robot-canvas"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      aria-hidden="true"
    />
  );
};
