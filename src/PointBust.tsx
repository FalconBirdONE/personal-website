import { useMemo, useRef, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { BUST_Y, resetView, ui } from "./ui";
import Ring from "./Ring";

const COUNT = 200000;
// lips region in normalized head space (2 units tall, y up, +z faces camera before rotation)
// ponytail: y read off the face.glb centre profile, width eyeballed
const LIPS = { x: 0, y: -0.27, rx: 0.28, ry: 0.14, seamW: 0.006 }; // seamW: half-height of the lip-line band
// nose (bridge to tip) gets its curvature glow damped so it doesn't dominate the profile
// cheeks (mirrored on |x|): extra mid-scale convexity so cheekbone, cheek hollow and jaw line each get their own soft shading
const CHEEK = { x: 0.42, y: -0.03, rx: 0.26, ry: 0.32 };
const NOSE = { x: 0, y: 0.1, rx: 0.2, ry: 0.28, keep: 0.35 };
// dot size per drawing-buffer pixel of height. Browser zoom changes devicePixelRatio but not the drawing buffer
// (CSS height * dpr = physical pixels), so tying size to the buffer keeps the dots-to-face ratio fixed at every zoom.
// ponytail: calibrated so a 1720px-tall buffer (MacBook Retina window at 100%) matches the old 2.2 * dpr look
const SIZE = 4.4 / 1720;
// on-screen bust size: the camera backs off by 1/BUST and the depth tint divides it back out, so only the size changes
const BUST = 0.68; // ponytail: 1 = original size; the name ring (world space) scales with it
const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
// low-power fallback (half the particles, same seeded set so the shading stays put): only on a real signal,
// a touch-first device that reports little memory. Never on a laptop/desktop.
const COARSE = window.matchMedia("(pointer: coarse)").matches;
const LOW_POWER = COARSE && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
const mobileMq = window.matchMedia("(max-width: 767px)");

const vertexShader = /* glsl */ `
  uniform float uSize;
  uniform float uTime;
  uniform float uBurst; // 0..1 scroll progress
  uniform vec2 uMouse; // cursor, view space at the bust's depth
  uniform float uMorph; // 0 home (centre) .. 1 docked (left / top on mobile)
  uniform float uScale; // docked bust scale
  uniform vec2 uShift; // docked bust offset, view space
  uniform mat4 uDock; // docked head rotation: the re-formed face turns to look at the card
  uniform vec2 uFocus; // eased hover lean direction
  uniform float uReduced; // prefers-reduced-motion: crossfade instead of flying
  uniform float uRes; // capped dpr / real dpr (<= 1 when the dpr cap lowers the resolution)
  varying float vTint;
  attribute float aSeed;
  attribute vec3 aDir;
  varying float vFlight;
  varying float vFade;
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
    vec4 mv = viewMatrix * wp;
    // navigation offset, in view space so it is independent of where the camera has orbited. The whole bust moves
    // as one; uMorph is the GSAP master tween (power3.inOut), so the bust's screen velocity is that curve exactly.
    vec3 c0 = (viewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; // bust centre
    vec3 md = (viewMatrix * uDock * vec4(p, 1.0)).xyz; // same particle, in the docked (card-facing) head
    vec3 goal = c0 + (md - c0) * uScale + vec3(uShift, 0.0);
    // navigation: the face comes apart in layers and re-forms at the docked spot. It sweeps across the face along the
    // direction of travel (right to left when moving left, bottom to top when moving up); the part nearest the destination leaves
    // first and lands first, so the new face builds from its leading edge while the old one peels off its back.
    // uMorph is linear (GSAP ease "none"); each particle eases its own flight. Reversing uMorph plays it backwards,
    // which is again "nearest layer to the destination first".
    vec2 sd = normalize(uShift + vec2(1e-5, 0.0));
    float o = clamp(0.5 + dot(mv.xy - c0.xy, sd) * 0.55, 0.0, 1.0); // 1 = leading edge
    o += (aSeed - 0.5) * 0.12; // continuous sweep, no cut layers; 0.12 = soft, overlapping front (no gaps)
    float e = smoothstep(0.0, 1.0, clamp((uMorph - (1.0 - o) * 0.5) / 0.5, 0.0, 1.0)); // 0.5 = each layer's flight share
    vFlight = sin(3.14159 * e) * (1.0 - uReduced);
    vec2 perp = vec2(-sd.y, sd.x);
    // no bulge toward the camera: perspective would fan the stream out vertically again; depth scatter only
    vec3 q = mix(mv.xyz, goal, e) + vec3(aDir.xy * 0.08, aDir.z * 0.2) * vFlight; // ponytail: 0.08 scatter, 0.2 depth
    // squeeze across the travel toward the line between the two bust centres (particles may overlap, it's 3D)
    vec2 path = c0.xy + uShift * e;
    q.xy -= perp * dot(q.xy - path, perp) * 0.55 * vFlight; // ponytail: 0.55 = how tight the stream gets (1 = a line)
    // reduced motion: no flight, just fade out at home and back in at the docked spot
    q = mix(q, mix(mv.xyz, goal, step(0.5, uMorph)), uReduced);
    vFade = mix(1.0, abs(1.0 - 2.0 * uMorph), uReduced);
    // hover lean toward a nav node, only at home; seed-varied so the cloud stretches a little rather than sliding
    q.xy += uFocus * (0.02 + 0.04 * aSeed) * (1.0 - uMorph) * (1.0 - uReduced);
    // ...and the particles on that side tint toward the accent
    vTint = smoothstep(0.0, 0.7, dot(q.xy - c0.xy, uFocus)) * 0.45 * (1.0 - uMorph);
    // hover: only ~40% of the particles near the cursor drift slightly away, and the push is zero at the
    // cursor itself (rises with distance, fades at the edge), so no empty spot opens under the pointer
    vec2 hd = q.xy - uMouse;
    float hl = length(hd);
    float hpick = step(0.6, fract(sin(dot(position, vec3(41.3, 17.9, 29.1))) * 43758.5453));
    float hf = hpick * smoothstep(0.0, 0.1, hl) * smoothstep(0.3, 0.1, hl) * (1.0 - uBurst) * (1.0 - vFlight) * (1.0 - uReduced);
    q.xy += normalize(hd + 1e-5) * hf * 0.02; // ponytail: 0.3 = radius, 0.02 = push, 0.6 = 40% of particles
    q.z += hf * 0.012;
    mv = vec4(q, 1.0);
    // 0 near, 1 far; divided by the portrait fit factor (same as ScrollRig) so a backed-off camera keeps the same tint
    float fit = max(1.0, 0.95 * projectionMatrix[0][0] / projectionMatrix[1][1]) / ${BUST.toFixed(3)};
    vDepth = clamp((-mv.z / fit - 2.0) / 2.0, 0.0, 1.0);
    // shading: key light + rim, so contours and features read
    // lit with a neighbourhood-smoothed normal: light flows across the face's planes instead of flickering per triangle
    vec3 n = normalize(mat3(viewMatrix) * mix(mat3(modelMatrix) * aLitNormal, mat3(uDock) * aLitNormal, e)); // GLSL has no mix() for matrices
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
    // uSize is in drawing-buffer pixels per unit and already scales with the buffer height (zoom invariant)
    float ps = uSize * mix(1.0, uScale, e) * mix(1.6, 0.5, vDepth) * (1.0 + aFeature * 0.3 + aSeam * 0.15) / -mv.z;
    // The camera sits 1/BUST further back, so ps is already scaled down. Take the whole-pixel size (min 2) this dot
    // had at the original bust size and scale it by BUST. Whole pixels can't represent the fraction, so pick the
    // larger/smaller size (or, below 2px, drop the dot) per particle so the covered area, and the look, match.
    // (the docked bust's scale and a dpr-capped, lower-resolution buffer go through the same correction)
    float k = ${BUST.toFixed(3)} * mix(1.0, uScale, e) * uRes;
    float s0 = max(2.0, floor(ps / k + 0.5)) * k;
    float lo = max(2.0, floor(s0));
    float pr = fract(sin(dot(position, vec3(63.7, 21.3, 91.1))) * 43758.5453);
    gl_PointSize = pr < (s0 * s0 - lo * lo) / (2.0 * lo + 1.0) ? lo + 1.0 : lo;
    gl_Position = projectionMatrix * mv;
    if (pr > s0 * s0 / 4.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // only bites when s0 < 2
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
  varying float vFlight;
  varying float vFade;
  varying float vTint;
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
    c = mix(c, vec3(0.486, 0.722, 1.0), vTint); // accent #7CB8FF, from hovering a nav label
    // opaque particles: brightness lives in the colour, not alpha
    float b = mix(0.78, 0.42, vDepth) * vLight * (1.0 + vFeature * 0.5 + vSeam * 1.5) * clamp(1.0 + vConv * 0.45, 0.78, 1.3);
    b *= 1.0 + vFlight * 0.1; // slightly brighter in flight; the clamp below still caps it (opaque, no additive build-up)
    gl_FragColor = vec4(c * clamp(b, 0.2, 1.0) * 0.8 * vFade, 1.0); // 0.8: overall dimmer, the name ring leads // 0.2 floor: shadowed / far-side dots stay visible, no dark 'holes'
  }
`;

// smoothed scroll progress, 0 at the top to 1 after two screens of scrolling
const scroll = { v: 0 };

// zoom into the burst: pull the camera in along its current view direction as you scroll.
// Also: gentle, clamped pan; reset view (ui.reset) eases the camera back to the default pose.
const off = new THREE.Vector3();
const home = new THREE.Vector3(0, 0, 1);
type Controls = { target: THREE.Vector3; update(): void };
function ScrollRig() {
  useFrame(({ camera, controls }, dt) => {
    const c = controls as unknown as Controls | null;
    const target = c ? c.target : new THREE.Vector3();
    target.clampLength(0, 0.35); // ponytail: pan limit, keeps the bust on screen
    const goal = Math.min(1, window.scrollY / (window.innerHeight * 2));
    scroll.v += (goal - scroll.v) * 0.08; // ponytail: 0.08 = smoothing
    // portrait screens: back the camera off so the head fits the width (aspect doesn't change with browser zoom)
    const fit = Math.max(1, 0.95 / (camera as THREE.PerspectiveCamera).aspect) / BUST;
    off.subVectors(camera.position, target);
    if (ui.reset) {
      const a = 1 - Math.exp(-dt * 5);
      target.lerp(origin, a);
      off.normalize().lerp(home, a);
      if (off.angleTo(home) < 0.005 && target.length() < 0.002) ui.reset = false;
    }
    off.setLength(THREE.MathUtils.lerp(3, 0.6, scroll.v ** 1.5) * fit); // ponytail: 3 -> 0.6 = zoom depth
    camera.position.addVectors(target, off);
    // landing framing: aim a little below the bust so it sits at BUST_Y, leaving room for the name ring under it.
    // Docked (panel open) the aim returns to the bust itself, so the docked pose is unchanged.
    const tan = Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2));
    const lift = 2 * (0.5 - BUST_Y) * off.length() * tan * (1 - ui.morph);
    camera.lookAt(target.x, target.y - lift, target.z);
    ui.lookY = target.y - lift;
  });
  return null;
}

function Bust() {
  const { scene } = useGLTF("/models/face.glb");
  const points = useRef<THREE.Points>(null!);
  const material = useRef<THREE.ShaderMaterial>(null!);

  const { positions, lit, features, seam, conv, seeds, dirs } = useMemo(() => {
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
    // navigation morph: per-particle stagger seed and burst direction (random unit vector)
    const seeds = new Float32Array(COUNT);
    const dirs = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      seeds[i] = rand();
      v.randomDirection().toArray(dirs, i * 3);
    }
    return { positions: arr, lit, features: feat, seam, conv, seeds, dirs };
  }, [scene]);

  const uniforms = useMemo(
    () => ({
      uSize: { value: 0 },
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uMouse: { value: new THREE.Vector2(9, 9) },
      uMorph: { value: 0 },
      uScale: { value: 1 },
      uShift: { value: new THREE.Vector2() },
      uDock: { value: new THREE.Matrix4() },
      uFocus: { value: new THREE.Vector2() },
      uReduced: { value: 0 },
      uRes: { value: 1 },
    }),
    []
  );

  const target = useMemo(() => new THREE.Vector2(), []);
  useFrame(({ clock, pointer, viewport, size, camera }, dt) => {
    const u = material.current.uniforms;
    const reduced = reducedMq.matches;
    if (!reduced) u.uTime.value = clock.elapsedTime; // reduced motion: shimmer frozen
    // read every frame, so window resizes and dpr changes (zoom, moving displays) apply without a remount
    u.uSize.value = SIZE * size.height * viewport.dpr;
    u.uRes.value = viewport.dpr / window.devicePixelRatio;
    const vp = viewport.getCurrentViewport(camera, origin); // world units visible at the bust's depth
    target.set((pointer.x * vp.width) / 2, (pointer.y * vp.height) / 2);
    u.uMouse.value.lerp(target, 0.1); // smoothing
    u.uBurst.value = scroll.v;
    // ui.morph is tweened by the HUD's GSAP master timeline; just read it
    u.uMorph.value = ui.morph;
    u.uReduced.value = reduced ? 1 : 0;
    // docked: same size, centred in the left 56% of the screen; on mobile, centred in the top 45%
    const mobile = mobileMq.matches;
    u.uScale.value = mobile ? 0.9 : 1;
    u.uShift.value.set(mobile ? 0 : -0.22 * vp.width * ui.side, mobile ? 0.275 * vp.height : 0);
    // the home pose looks screen-left; docked left of a right-hand card, mirror it so the face turns to the card
    const look = mobile ? HOME : ui.side > 0 ? MIRROR : HOME;
    u.uDock.value.makeRotationFromEuler(look);
    // bust centre on screen (CSS px), for the timing check in ?debug=timeline
    ui.bustX = size.width * (0.5 + (u.uShift.value.x * ui.morph) / vp.width);
    u.uFocus.value.lerp(reduced ? zero : ui.focus, 1 - Math.exp(-dt * 4));
  });

  return (
    <points ref={points} rotation={HOME}> {/* 3/4 profile, head tipped ~5deg forward (z) so the gaze sits slightly low */}
      <bufferGeometry drawRange={{ start: 0, count: LOW_POWER ? COUNT / 2 : COUNT }}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aLitNormal" args={[lit, 3]} />
        <bufferAttribute attach="attributes-aFeature" args={[features, 1]} />
        <bufferAttribute attach="attributes-aSeam" args={[seam, 1]} />
        <bufferAttribute attach="attributes-aConv" args={[conv, 1]} />
        <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
        <bufferAttribute attach="attributes-aDir" args={[dirs, 3]} />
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

const origin = new THREE.Vector3();
const HOME = new THREE.Euler(0.35, -0.8, 0.09);
const MIRROR = new THREE.Euler(0.35, 0.8, -0.09);
const zero = new THREE.Vector2();

useGLTF.preload("/models/face.glb");

// children: page overlay (the HUD), laid over the first screen so it scrolls away with it
export default function PointBust({ children }: { children?: ReactNode }) {
  return (
    <div style={{ position: "relative", height: "400vh" }}>
      <div
        className="stage"
        role="img"
        aria-label="Interactive 3D particle portrait of Shardul Shinde. Drag to rotate, double-click to reset the view."
        onDoubleClick={resetView}
      >
        <div className="grain" aria-hidden="true" />
        {/* dpr: follow the screen on desktop. Browser zoom raises devicePixelRatio while shrinking the CSS size, so
            the buffer stays at the screen's physical resolution (no extra cost vs 100%); a cap below the real ratio
            makes the browser upscale the canvas, which is what made the dots larger, softer and paler. Touch devices
            keep a cap of 2 for battery/fill-rate. uRes covers whatever the cap still clips. */}
        <Canvas camera={{ position: [0, 0, 3], fov: 45 }} dpr={[1, COARSE ? 2 : 4]} fallback={<p>A 3D particle portrait of Shardul Shinde.</p>}>
          <Bust />
          <Ring />
          <ScrollRig />
          {/* zoom is the page scroll, so no wheel zoom; polar limits keep the face from flipping over */}
          <OrbitControls
            makeDefault
            enableZoom={false}
            enableDamping
            panSpeed={0.4}
            minPolarAngle={Math.PI * 0.3}
            maxPolarAngle={Math.PI * 0.7}
          />
        </Canvas>
      </div>
      {children}
    </div>
  );
}
