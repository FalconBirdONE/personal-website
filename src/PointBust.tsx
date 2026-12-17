import { useMemo, useRef, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { BUST_Y, HEAD_YAW, resetView, ui } from "./ui";
import Ring from "./Ring";

const COUNT = 200000;
// what shows through the face (neck, far side of the head) is dimmed this much by a black veil just under the skin
const SEE_THROUGH = 0.41;
let waited = 0; // s the bust has been ready while the loader finishes its first wave
const LOADER_HIT = 1.2; // s into the loader video when its wave reaches the screen edges (render_loader.py HIT)
const INTRO_SECONDS = 2.2; // load-in: a wave of dots ripples out from the centre and settles into the face
const SIZE = 4.5 / 1720; // ponytail: dot size; smaller = more "made of particles", ~1px dots at typical sizes
const BUST = 0.75; // ponytail: 1 = original size; the name ring (world space) scales with it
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
  uniform float uIntro; // load-in wave: 0 all dots at the head's centre .. 1 settled
  varying float vTint;
  varying float vPulse;
  varying float vCore;
  attribute float aSeed;
  attribute vec3 aDir;
  varying float vFlight;
  varying float vFade;
  attribute vec3 aLitNormal;
  varying float vDepth;
  varying float vLight;
  void main() {
    // tiny per-particle shimmer (~0.15% of head height) so the cloud feels alive and volumetric
    vec3 p = position + 0.001725 * vec3(
      sin(uTime * 0.9 + position.y * 40.0 + position.z * 17.0),
      cos(uTime * 0.8 + position.x * 40.0 + position.z * 23.0),
      sin(uTime * 0.7 + position.x * 31.0 + position.y * 19.0)
    );
    // load-in: a spherical wavefront leaves the head's centre at constant speed. Each dot waits at the centre until
    // the front reaches its radius, rides out to its place, then rings along its normal (a damped ripple trailing
    // the front), so the surface settles in waves. ponytail: 2.6 = travel to clear the ~1.2 head radius plus the tail
    float behind = uIntro * 2.8 - 0.45 - length(position); // > 0: the front has passed this dot (0.45: the core holds a beat)
    float arrive = smoothstep(-0.2, 0.12, behind);
    vCore = 1.0 - arrive;
    float ring = sin(behind * 30.0) * exp(-behind * 5.0) * step(0.0, behind) * (1.0 - smoothstep(0.75, 1.0, uIntro));
    // before the front arrives, every dot sits in a tiny ball at the centre: the same glowing dot as the loader's core.
    // ponytail: 0.012 world = ~3px radius at the landing framing; aDir is a random unit vector, cbrt(seed) fills the ball
    vec3 core = aDir * 0.012 * pow(aSeed, 0.333);
    p = mix(core, p, arrive) + aLitNormal * ring * 0.04; // ponytail: 30 = ripple frequency, 0.04 = height
    vPulse = exp(-abs(behind) * 10.0) * (1.0 - uIntro); // the wavefront glows as it passes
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
    // Measure depth from the head centre, independent of camera distance and burst motion.
    vec3 local = mix(mat3(modelMatrix) * position, mat3(uDock) * position, e);
    vDepth = 0.5 - 0.5 * (mat3(viewMatrix) * local).z;
    vec3 n = normalize(mat3(viewMatrix) * mix(mat3(modelMatrix) * aLitNormal, mat3(uDock) * aLitNormal, e));
    // One key light, short/loop lighting: high camera-left, ~50 deg off axis, on the side the face turns away from.
    // Raking enough that brows, nose, cheekbones, lips and jaw model themselves. Fixed to the view, so it stays
    // flattering as you orbit. ponytail: no self-shadowing (no nose shadow); add a shadow pass if it's missed.
    vec3 L = normalize(vec3(-0.7, 0.55, 0.6));
    float key = max(dot(n, L), 0.0) * 1.2; // ponytail: 1.2 = light intensity
    float spec = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 24.0) * 0.42; // sheen on ridges
    float rim = pow(1.0 - max(n.z, 0.0), 3.0) * 0.18; // faint edge so the shadow side keeps its silhouette
    vLight = clamp(0.05 + key * 0.9 + spec + rim, 0.0, 1.0);
    // Match projected area continuously, including subpixel dots.
    float ps = uSize * mix(1.0, uScale, e) / max(-mv.z, 0.1);
    float lo = floor(ps);
    float up = (ps * ps - lo * lo) / (2.0 * lo + 1.0);
    float diameter = aSeed < up ? lo + 1.0 : lo;
    gl_PointSize = max(1.0, diameter);
    // stipple: shadows shed dots instead of only dimming, so the form reads through dot density
    // (shadow keeps 66% of its dots, dark ones, so the shadowed skin still covers what's behind it)
    bool drop = (diameter < 1.0 || rnd.x > 0.66 + 0.34 * vLight) && vCore < 0.5; // ponytail: 0.66 = dots kept in full shadow; the core keeps every dot
    gl_Position = drop ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vDepth;
  varying float vLight;
  varying float vFlight;
  varying float vFade;
  varying float vTint;
  varying float vPulse;
  varying float vCore;
  uniform float uBurstF;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard; // hard-edged solid disc
    // light ramp: deep blue in shadow to cool white in the key
    vec3 c = mix(vec3(0.05, 0.2, 0.75), vec3(0.85, 0.97, 1.0), vLight);
    c = mix(c, vec3(0.486, 0.722, 1.0), vTint); // accent #7CB8FF, from hovering a nav label
    // opaque particles: brightness lives in the colour, not alpha
    float b = mix(1.0, 0.55, vDepth) * (0.2 + 0.85 * vLight) * (1.0 + vFlight * 0.1);
    c = mix(c, vec3(0.85, 0.95, 1.0), vPulse * 0.6);
    b *= 1.0 + vPulse * 1.5;
    // the core: plain white, like the loader's centre dot
    c = mix(c, vec3(1.0), vCore);
    b = mix(b, 1.0, vCore);
    // the burst dissolves as About rises in under it
    gl_FragColor = vec4(c * min(b, 1.0) * vFade, 1.0 - smoothstep(0.45, 0.95, uBurstF));
  }
`;

// smoothed scroll progress, 0 at the top to 1 after two screens of scrolling
const scroll = { v: 0 };

// zoom into the burst: pull the camera in along its current view direction as you scroll.
// Also: gentle, clamped pan; reset view (ui.reset) eases the camera back to the default pose.
const off = new THREE.Vector3();
const home = new THREE.Vector3(0, 0.16, 1).normalize();
type Controls = { target: THREE.Vector3; update(): void };
function ScrollRig() {
  useFrame(({ camera, controls }, dt) => {
    const c = controls as unknown as Controls | null;
    const target = c ? c.target : new THREE.Vector3();
    target.clampLength(0, 0.35); // ponytail: pan limit, keeps the bust on screen
    // two phases, in screens of scroll: 0..1 the name ring rises through the head into the title strip,
    // then 1..2 the burst
    const y = window.scrollY / window.innerHeight;
    ui.ring += (Math.min(1, Math.max(0, y)) - ui.ring) * 0.08; // ponytail: 0.08 = smoothing
    scroll.v += (Math.min(1, Math.max(0, y - 1)) - scroll.v) * 0.1;
    // portrait screens: back the camera off so the head fits the width (aspect doesn't change with browser zoom)
    const fit = Math.max(1, 0.95 / (camera as THREE.PerspectiveCamera).aspect) / BUST;
    off.subVectors(camera.position, target);
    if (ui.reset) {
      const a = 1 - Math.exp(-dt * 5);
      target.lerp(origin, a);
      off.normalize().lerp(home, a);
      if (off.angleTo(home) < 0.005 && target.length() < 0.002) ui.reset = false;
    }
    ui.zoom = THREE.MathUtils.lerp(1, 0.2, scroll.v ** 1.5); // ponytail: 1 -> 0.2 = zoom depth
    off.setLength(3 * ui.zoom * fit);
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
  const veilMat = useRef<THREE.MeshBasicMaterial>(null!);

  const { positions, lit, seeds, dirs, veil } = useMemo(() => {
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
    // veil: the head mesh, same transform, sunk 1% under the surface so the skin's own dots stay in front of it
    const veil = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    veil.translate(-center.x, -center.y, -center.z).scale(s, s, s);
    if (!veil.attributes.normal) veil.computeVertexNormals();
    const vp = veil.attributes.position, vn = veil.attributes.normal;
    for (let i = 0; i < vp.count; i++) vp.setXYZ(i, vp.getX(i) - vn.getX(i) * 0.02, vp.getY(i) - vn.getY(i) * 0.02, vp.getZ(i) - vn.getZ(i) * 0.02);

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
    // navigation morph: per-particle stagger seed and burst direction (random unit vector)
    const seeds = new Float32Array(COUNT);
    const dirs = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      seeds[i] = rand();
      v.randomDirection().toArray(dirs, i * 3);
    }
    return { positions: arr, lit, seeds, dirs, veil };
  }, [scene]);

  const uniforms = useMemo(
    () => ({
      uSize: { value: 0 },
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uBurstF: { value: 0 },
      uIntro: { value: 0 },
      uMouse: { value: new THREE.Vector2(9, 9) },
      uMorph: { value: 0 },
      uScale: { value: 1 },
      uShift: { value: new THREE.Vector2() },
      uDock: { value: new THREE.Matrix4() },
      uFocus: { value: new THREE.Vector2() },
      uReduced: { value: 0 },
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
    const vp = viewport.getCurrentViewport(camera, origin); // world units visible at the bust's depth
    target.set((pointer.x * vp.width) / 2, (pointer.y * vp.height) / 2);
    u.uMouse.value.lerp(target, 0.1); // smoothing
    // load-in: the HTML loader (index.html) stays up until its wave has reached the screen edges and the whole outline
    // is lit (video 1.85..2.1s, render_loader.py), even if the bust is ready sooner. Then it hands over: the page's own
    // outline (index.html .edge-outline) holds the light while the bust's wave ripples the face out (vertex shader).
    const root = document.documentElement;
    if (!root.dataset.ready) {
      const v = document.querySelector<HTMLVideoElement>(".loader-video");
      waited += dt;
      const shown = !v || v.paused || reduced || (v.currentTime >= 1.85 && v.currentTime < 2.1) || waited > 5; // ponytail: 5s guard for a stalled video
      if (shown) {
        // the loader ends each wave with a light climbing the side edges; start the scroll hint at the same point of
        // its cycle, so the hint carries on the loader's rhythm (hud.css .edge, timing in model-src/render_loader.py)
        if (v) root.style.setProperty("--hint-phase", `${(((v.currentTime - LOADER_HIT) % 3) + 3) % 3}s`);
        root.dataset.ready = "1"; // after the phase: this starts the hint's clock
        // once faded, take the loader and outline out of the page: Safari re-samples its toolbar colour from what's left
        setTimeout(() => document.querySelectorAll(".loader, .edge-outline").forEach((el) => el.remove()), 1600);
      }
    }
    if (root.dataset.ready) ui.intro = reduced ? 0 : Math.max(0, ui.intro - Math.min(dt, 1 / 30) / INTRO_SECONDS); // dt capped: the first frame follows a long build
    u.uIntro.value = 1 - ui.intro;
    u.uBurst.value = u.uBurstF.value = scroll.v;
    points.current.visible = scroll.v < 0.995; // fully faded: stop drawing
    // the veil only darkens a settled face: the burst flies dots away from it, the wave hasn't built the skin yet
    veilMat.current.opacity = SEE_THROUGH * (1 - scroll.v) * (1 - ui.intro);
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
    <>
    {/* drawn last: darkens only dots that are behind the skin */}
    <mesh geometry={veil} rotation={HOME} renderOrder={1}>
      <meshBasicMaterial ref={veilMat} color="black" transparent opacity={SEE_THROUGH} depthWrite={false} />
    </mesh>
    <points ref={points} rotation={HOME}>
      <bufferGeometry drawRange={{ start: 0, count: LOW_POWER ? COUNT / 2 : COUNT }}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aLitNormal" args={[lit, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
        <bufferAttribute attach="attributes-aDir" args={[dirs, 3]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
      />
    </points>
    </>
  );
}

const origin = new THREE.Vector3();
const HOME = new THREE.Euler(0, HEAD_YAW, 0);
const MIRROR = new THREE.Euler(0, -HEAD_YAW, 0);
const zero = new THREE.Vector2();

useGLTF.preload("/models/face.glb");

// children: page overlay (the HUD). The stage stays fixed for the whole site: the name strip is the title bar.
// 250vh: the About section (App) rises in from 1.5 screens, while the burst fades out
export default function PointBust({ children }: { children?: ReactNode }) {
  return (
    <div style={{ position: "relative", height: "250vh" }}>
      <div
        className="stage"
        role="img"
        aria-label="Interactive 3D particle portrait of Shardul Shinde. Drag to rotate, double-click to reset the view."
        onDoubleClick={resetView}
      >
        <div className="grain" aria-hidden="true" />
        <div className="title-scrim" aria-hidden="true" />
        <Canvas camera={{ position: [0, 0.48, 3], fov: 45 }} dpr={[1, COARSE ? 2 : 4]} fallback={<p>A 3D particle portrait of Shardul Shinde.</p>}>
          <Bust />
          <Ring />
          <ScrollRig />
          {/* zoom is the page scroll, so no wheel zoom; polar limits keep the face from flipping over */}
          <OrbitControls
            makeDefault
            enableZoom={false}
            enableDamping
            rotateSpeed={0.85}
            onStart={() => { ui.reset = false; }}
            // TEMP: logs the pose after each drag, to pick a new default view. Remove once set.
            onEnd={(e) => {
              const c = e?.target as unknown as { object: THREE.Camera; target: THREE.Vector3 };
              const d = c.object.position.clone().sub(c.target).normalize();
              console.log("POSE", JSON.stringify({ dir: d.toArray().map((x) => +x.toFixed(4)), target: c.target.toArray().map((x) => +x.toFixed(4)) }));
            }}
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
