import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";

const COUNT = 200000;
// lips region in normalized head space (2 units tall, y up, +z faces camera before rotation)
// ponytail: y read off the face.glb centre profile, width eyeballed
const LIPS = { x: 0, y: -0.27, rx: 0.28, ry: 0.14, seamW: 0.006 }; // seamW: half-height of the lip-line band
// nose (bridge to tip) gets its curvature glow damped so it doesn't dominate the profile
// cheeks (mirrored on |x|): extra mid-scale convexity so cheekbone, cheek hollow and jaw line each get their own soft shading
const CHEEK = { x: 0.42, y: -0.03, rx: 0.26, ry: 0.32 };
const NOSE = { x: 0, y: 0.1, rx: 0.2, ry: 0.28, keep: 0.35 };

const vertexShader = /* glsl */ `
  uniform float uSize;
  uniform float uTime;
  uniform float uBurst; // 0..1 scroll progress
  uniform vec2 uMouse; // cursor in world space
  attribute vec3 aLitNormal;
  attribute float aFeature;
  attribute float aSeam;
  attribute float aConv;
  varying float vSeam;
  varying float vConv;
  varying float vY;
  varying float vDepth;
  varying float vLight;
  varying float vFeature;
  void main() {
    // tiny per-particle shimmer (~0.15% of head height) so the cloud feels alive and volumetric
    vec3 p = position + 0.001725 * vec3(
      sin(uTime * 0.9 + position.y * 40.0 + position.z * 17.0),
      cos(uTime * 0.8 + position.x * 40.0 + position.z * 23.0),
      sin(uTime * 0.7 + position.x * 31.0 + position.y * 19.0)
    );
    // scroll burst: every particle flies up and out, staggered by a per-particle random, accelerating
    vec3 rnd = fract(sin(vec3(
      dot(position, vec3(127.1, 311.7, 74.7)),
      dot(position, vec3(269.5, 183.3, 246.1)),
      dot(position, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
    float t = clamp((uBurst - rnd.z * 0.35) / 0.65, 0.0, 1.0);
    vec3 dir = vec3((rnd.x - 0.5) * 1.6, 0.9 + rnd.y * 1.6, (rnd.z - 0.5) * 1.6); // mostly world-up
    vec4 wp = modelMatrix * vec4(p, 1.0);
    wp.xyz += dir * t * t * 3.5;
    // hover: only ~40% of the particles near the cursor drift slightly away, and the push is zero at the
    // cursor itself (rises with distance, fades at the edge), so no empty spot opens under the pointer
    vec2 hd = wp.xy - uMouse;
    float hl = length(hd);
    float hpick = step(0.6, fract(sin(dot(position, vec3(41.3, 17.9, 29.1))) * 43758.5453));
    float hf = hpick * smoothstep(0.0, 0.1, hl) * smoothstep(0.3, 0.1, hl) * (1.0 - uBurst);
    wp.xy += normalize(hd + 1e-5) * hf * 0.02; // ponytail: 0.3 = radius, 0.02 = push, 0.6 = 40% of particles
    wp.z += hf * 0.012;
    vec4 mv = viewMatrix * wp;
    vDepth = clamp((-mv.z - 2.0) / 2.0, 0.0, 1.0); // 0 near, 1 far
    // shading: key light + rim, so contours and features read
    // lit with a neighbourhood-smoothed normal: light flows across the face's planes instead of flickering per triangle
    vec3 n = normalize(mat3(viewMatrix) * mat3(modelMatrix) * aLitNormal);
    // wrapped key (soft terminator): gradual falloff into shadow, no hard edge
    float w = clamp(dot(n, normalize(vec3(-0.5, 0.6, 0.8))) * 0.6 + 0.4, 0.0, 1.0);
    float key = w * w;
    float rim = pow(1.0 - abs(n.z), 2.0);
    float fill = max(dot(n, normalize(vec3(0.7, -0.2, 0.5))), 0.0);
    vLight = 0.42 + key * 0.66 + fill * 0.12 + rim * 0.26; // ponytail: key 0.66 = how much the facial planes read
    vFeature = aFeature;
    vSeam = aSeam;
    vConv = aConv;
    vY = position.y;
    // whole device pixels (min 2) so every dot has crisp, definite edges
    gl_PointSize = max(2.0, floor(uSize * mix(1.6, 0.5, vDepth) * (1.0 + aFeature * 0.3 + aSeam * 0.15) / -mv.z + 0.5));
    gl_Position = projectionMatrix * mv;
    // skin going inward (hollows) is sparser, by geometry rather than by lighting: thin out up to 35% of the dots there
    float h = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    if (h < max(-aConv, 0.0) * 0.35) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying float vDepth;
  varying float vLight;
  varying float vFeature;
  varying float vSeam;
  varying float vConv;
  varying float vY;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard; // hard-edged solid disc
    vec3 c = mix(vec3(0.6, 1.0, 1.0), vec3(0.1, 0.4, 0.95), vDepth);
    c = mix(c, vec3(1.0), vFeature * 0.1);
    // colour by form: ridges (nose bridge, brows, cheekbones, lips) pale, cavities (eye sockets, nostrils, under-lip) deep blue
    c = mix(c, vec3(0.85, 1.0, 1.0), max(vConv, 0.0) * 0.2);
    c = mix(c, vec3(0.05, 0.25, 0.85), max(-vConv, 0.0) * 0.22);
    // gentle vertical drift: cooler forehead, greener jaw/chin
    c = mix(c, vec3(0.5, 0.7, 1.0), smoothstep(0.2, 1.0, vY) * 0.08);
    c = mix(c, vec3(0.3, 1.0, 0.8), smoothstep(-0.2, -0.8, vY) * 0.08);
    c = mix(c, vec3(1.0), vSeam * 0.85);
    // opaque particles: brightness lives in the colour, not alpha
    float b = mix(0.78, 0.42, vDepth) * vLight * (1.0 + vFeature * 0.5 + vSeam * 1.5) * clamp(1.0 + vConv * 0.45, 0.78, 1.3);
    gl_FragColor = vec4(c * clamp(b, 0.2, 1.0), 1.0); // 0.2 floor: shadowed / far-side dots stay visible, no dark 'holes'
  }
`;

// smoothed scroll progress, 0 at the top to 1 after two screens of scrolling
const scroll = { v: 0 };

// zoom into the burst: pull the camera in along its current view direction as you scroll
function ScrollRig() {
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const target = Math.min(1, window.scrollY / (window.innerHeight * 2));
    scroll.v += (target - scroll.v) * 0.08; // ponytail: 0.08 = smoothing
    camera.position.setLength(THREE.MathUtils.lerp(3, 0.6, scroll.v ** 1.5)); // ponytail: 3 -> 0.6 = zoom depth
  });
  return null;
}

function Bust() {
  const { scene } = useGLTF("/models/face.glb");
  const points = useRef<THREE.Points>(null!);
  const material = useRef<THREE.ShaderMaterial>(null!);
  const dpr = useThree((s) => s.gl.getPixelRatio());

  const { positions, lit, features, seam, conv } = useMemo(() => {
    scene.updateMatrixWorld(true);
    let mesh: THREE.Mesh | undefined;
    scene.traverse((o) => {
      if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
    });
    if (!mesh) throw new Error("No mesh found in face.glb");

    // seeded PRNG: same dots on every reload (Math.random made the sparse-cell artefacts move around)
    let seed = 1234567;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const sampler = new MeshSurfaceSampler(mesh);
    // setRandomGenerator exists in three but is missing from @types/three
    (sampler as unknown as { setRandomGenerator(f: () => number): void }).setRandomGenerator(rand);
    sampler.build();
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const arr = new Float32Array(COUNT * 3);
    const nrm = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      sampler.sample(v, n);
      v.applyMatrix4(mesh.matrixWorld);
      n.transformDirection(mesh.matrixWorld);
      arr.set([v.x, v.y, v.z], i * 3);
      nrm.set([n.x, n.y, n.z], i * 3);
    }

    // center and scale to ~2 units tall
    const box = new THREE.Box3();
    for (let i = 0; i < COUNT; i++) box.expandByPoint(v.fromArray(arr, i * 3));
    const center = box.getCenter(new THREE.Vector3());
    const s = 2 / (box.max.y - box.min.y);
    for (let i = 0; i < COUNT; i++) {
      v.fromArray(arr, i * 3).sub(center).multiplyScalar(s);
      arr.set([v.x, v.y, v.z], i * 3);
    }

    // Neighbourhood mean of a per-point 3-vector, trilinearly blended between cell centres so the result
    // varies continuously (no square cell patches). Returns null where the neighbourhood is too sparse.
    const hash = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
    const neighbourhood = (cell: number, vals: Float32Array) => {
      const bins = new Map<number, [number, number, number, number]>();
      for (let i = 0; i < COUNT; i++) {
        const h = hash(Math.floor(arr[i * 3] / cell), Math.floor(arr[i * 3 + 1] / cell), Math.floor(arr[i * 3 + 2] / cell));
        const b = bins.get(h) ?? [0, 0, 0, 0];
        b[0] += vals[i * 3]; b[1] += vals[i * 3 + 1]; b[2] += vals[i * 3 + 2]; b[3]++;
        bins.set(h, b);
      }
      return (i: number): [number, number, number] | null => {
        const gx = arr[i * 3] / cell - 0.5, gy = arr[i * 3 + 1] / cell - 0.5, gz = arr[i * 3 + 2] / cell - 0.5;
        const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
        const fx = gx - ix, fy = gy - iy, fz = gz - iz;
        let sx = 0, sy = 0, sz = 0, w = 0;
        for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
          const b = bins.get(hash(ix + dx, iy + dy, iz + dz));
          if (!b) continue;
          const k = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
          sx += k * b[0]; sy += k * b[1]; sz += k * b[2]; w += k * b[3];
        }
        return w < 4 ? null : [sx / w, sy / w, sz / w];
      };
    };
    // feature = local normal variation (eyes, brows, nose, lips, cheekbones, jaw, chin).
    // Two scales: fine catches eyelids/lips/nostrils, coarse catches nose bridge, cheekbones, jaw.
    const curvature = (cell: number, gain: number) => {
      const mean = neighbourhood(cell, nrm);
      return (i: number) => {
        const m = mean(i);
        return m ? Math.min(1, (1 - Math.hypot(m[0], m[1], m[2])) * gain) : 0;
      };
    };
    const fine = curvature(0.035, 4);
    const coarse = curvature(0.1, 3); // ponytail: tune cells and gains
    // convexity: are the neighbours behind (ridge, +) or in front (cavity, -) of this point along its normal?
    // Two scales: fine (nose, lips, sockets) and broad (cheeks, cheekbones, jaw volume).
    const convexity = (cell: number, gain: number) => {
      const mean = neighbourhood(cell, arr);
      return (i: number) => {
        const m = mean(i);
        if (!m) return 0;
        const d = (m[0] - arr[i * 3]) * nrm[i * 3] + (m[1] - arr[i * 3 + 1]) * nrm[i * 3 + 1] + (m[2] - arr[i * 3 + 2]) * nrm[i * 3 + 2];
        return Math.max(-1, Math.min(1, (-d / cell) * gain));
      };
    };
    const convFine = convexity(0.07, 6);
    const convBroad = convexity(0.22, 8); // ponytail: tune cell and gain; this is what shows cheeks
    const convMid = convexity(0.13, 7); // between nose-scale and whole-cheek scale: cheekbone, hollow, jaw
    // lighting normal: raw normal blended toward its neighbourhood mean (cell ~0.05 = smaller than nose/lips, so features survive)
    const meanN = neighbourhood(0.05, nrm);
    const lit = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const m = meanN(i);
      const len = m ? Math.hypot(m[0], m[1], m[2]) : 0;
      const k = len > 0.3 ? 0.75 : 0; // ponytail: 0.75 = smoothness; thin/noisy spots (hair) keep their raw normal
      for (let a = 0; a < 3; a++) lit[i * 3 + a] = nrm[i * 3 + a] * (1 - k) + (k && m ? (m[a] / len) * k : 0);
      v.fromArray(lit, i * 3).normalize().toArray(lit, i * 3);
    }
    const conv = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const cx = (Math.abs(arr[i * 3]) - CHEEK.x) / CHEEK.rx;
      const cy = (arr[i * 3 + 1] - CHEEK.y) / CHEEK.ry;
      const t = nrm[i * 3 + 2] > 0 ? Math.max(0, 1 - Math.hypot(cx, cy)) : 0;
      const cheek = t * t * (3 - 2 * t); // smoothstep falloff, no visible region edge
      conv[i] = Math.max(-1, Math.min(1, convFine(i) * 0.7 + convBroad(i) * 0.8 + convMid(i) * (0.3 + 0.35 * cheek)));
    }
    const feat = new Float32Array(COUNT);
    const seam = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const dx = (arr[i * 3] - LIPS.x) / LIPS.rx;
      const dy = (arr[i * 3 + 1] - LIPS.y) / LIPS.ry;
      const lips = nrm[i * 3 + 2] > 0.2 ? Math.max(0, 1 - Math.hypot(dx, dy)) ** 0.5 : 0;
      const band = Math.max(0, 1 - Math.abs(arr[i * 3 + 1] - LIPS.y) / LIPS.seamW);
      seam[i] = nrm[i * 3 + 2] > 0.2 ? band * Math.min(1, lips * 2) * Math.max(0.5, fine(i)) * 0.75 : 0; // 0.75: lips -25%
      // lips: edges only (boosted fine curvature, broad coarse glow faded out), no ellipse fill
      const nx = (arr[i * 3] - NOSE.x) / NOSE.rx;
      const ny = (arr[i * 3 + 1] - NOSE.y) / NOSE.ry;
      const nose = nrm[i * 3 + 2] > 0 ? Math.max(0, 1 - Math.hypot(nx, ny)) : 0;
      feat[i] = Math.min(1, Math.max(fine(i) ** (1 + lips) * (1 + 2.4 * lips), coarse(i) * (1 - lips), lips * 0.15) * (1 - 0.25 * lips)) * (1 - nose * (1 - NOSE.keep));
    }
    // hair (dense, noisy mesh above the hairline, y > ~0.72): calm the speckle by 40%, don't remove it
    for (let i = 0; i < COUNT; i++) {
      const t = Math.min(1, Math.max(0, (arr[i * 3 + 1] - 0.7) / 0.15));
      const k = 1 - 0.4 * t * t * (3 - 2 * t); // ponytail: 0.4 = strength, 0.7 = hairline y
      feat[i] *= k;
      conv[i] *= k;
    }
    return { positions: arr, lit, features: feat, seam, conv };
  }, [scene]);

  const uniforms = useMemo(
    () => ({
      uSize: { value: 2.2 * dpr },
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uMouse: { value: new THREE.Vector2(9, 9) },
    }),
    [dpr]
  );

  const target = useMemo(() => new THREE.Vector2(), []);
  useFrame(({ clock, pointer, viewport }) => {
    material.current.uniforms.uTime.value = clock.elapsedTime;
    target.set((pointer.x * viewport.width) / 2, (pointer.y * viewport.height) / 2);
    material.current.uniforms.uMouse.value.lerp(target, 0.1); // smoothing
    material.current.uniforms.uBurst.value = scroll.v;
  });

  return (
    <points ref={points} rotation={[0.35, -0.8, 0.09]}> {/* 3/4 profile, head tipped ~5deg forward (z) so the gaze sits slightly low */}
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aLitNormal" args={[lit, 3]} />
        <bufferAttribute attach="attributes-aFeature" args={[features, 1]} />
        <bufferAttribute attach="attributes-aSeam" args={[seam, 1]} />
        <bufferAttribute attach="attributes-aConv" args={[conv, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
      />
    </points>
  );
}

useGLTF.preload("/models/face.glb");

export default function PointBust() {
  // touch drag would block page scrolling (OrbitControls sets touch-action: none), so orbit is mouse-only
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  return (
    <div style={{ height: "400vh", background: "#000" }}>
      <div style={{ position: "sticky", top: 0, width: "100%", height: "100vh" }}>
        <Canvas camera={{ position: [0, 0, 3], fov: 45 }} dpr={[1, 3]}>
          <Bust />
          <ScrollRig />
          <OrbitControls enablePan={false} enableZoom={false} enableRotate={!touch} enableDamping minDistance={0.3} maxDistance={6} />
        </Canvas>
      </div>
    </div>
  );
}
