import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { profile } from "./content";
import { ui } from "./ui";

const RING_TURN_SECONDS = 75; // one full turn (the straight line scrolls at the same rate); reduced motion: stopped
// ponytail: placement eyeballed against the bust in screenshots (head is 2 units tall, centred on the origin)
const RADIUS = 1.15;
const BAND = 0.167; // text height, world units
const Y = -0.8; // the bust's base: front arc below the chin, back arc behind the head
const FRONT = 0.92, BACK = 0.16; // opacity of the near / far half: the front reads first
const TILT = -0.16; // radians; negative lifts the front edge: the ring reads flatter, closer to the jaw line (0 = level)
const EXPAND = 1.3; // ring (and text) scale once it has risen to the top
const TOP = 0.86; // line height on screen: fraction of the half-viewport above the centre (~7% from the top)
// phases along ui.ring (0..1, linear in time, tweened by the HUD):
const RISE_END = 0.85; // rises over the face to the top, expanding
const EYES = 0.4; // ...passes the eyes here (= RING_LEAD / RING_DUR in Hud: the dissolve starts) and unravels,
const FLAT = 0.8; // ...arriving at the top already a straight line
const TEXT = `${profile.first} ${profile.last}  •  `.toUpperCase();
const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2); // = GSAP power3.inOut
const aim = new THREE.Vector3();

// One strip of text, bent in the vertex shader. Arc length is preserved: the strip is a circle of radius R that
// opens up (its curvature going to 0) into a straight line through the ring's front point, so the letters never
// stretch while it unravels. Rotation is a texture scroll, which is also the line's right-to-left ticker.
const vertexShader = /* glsl */ `
  uniform float uR;
  uniform float uBand;
  uniform float uUnroll;
  uniform float uOffset;
  varying vec2 vUv;
  void main() {
    float a = position.x * 6.2831853 * uR; // arc length from the front point
    float kap = (1.0 - uUnroll) / uR; // curvature: 1/R as a ring, 0 as a line
    vec3 p = kap > 1e-4 ? vec3(sin(a * kap) / kap, 0.0, uR - (1.0 - cos(a * kap)) / kap) : vec3(a, 0.0, uR);
    p.z -= uR * uUnroll; // the line settles on the ring's centre plane
    p.y = position.y * uBand;
    vUv = vec2(uv.x + uOffset, uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFront;
  uniform float uBack;
  varying vec2 vUv;
  void main() {
    // white text; the far half of the ring (seen from behind, mirrored) is dimmer so the near arc reads first
    gl_FragColor = vec4(1.0, 1.0, 1.0, texture2D(uMap, vUv).a * (gl_FrontFacing ? uFront : uBack));
  }
`;

// Name repeated around the bust: a canvas texture drawn in the page's own Geist Mono, whole repeats scaled to fit
// the circumference exactly, so there is no seam. The bust's dots occlude the far half (depth test, no depth write).
// On open it rises over the face, expands, and unravels into a straight line along the top; on close, the reverse.
export default function Ring() {
  const group = useRef<THREE.Group>(null!);
  const material = useRef<THREE.ShaderMaterial>(null!);
  const gl = useThree((s) => s.gl);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(document.createElement("canvas"));
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = gl.capabilities.getMaxAnisotropy();
    return t;
  }, [gl]);
  const uniforms = useMemo(
    () => ({
      uMap: { value: texture },
      uR: { value: RADIUS },
      uBand: { value: BAND },
      uUnroll: { value: 0 },
      uOffset: { value: 0 },
      uFront: { value: FRONT },
      uBack: { value: BACK },
    }),
    [texture]
  );

  useEffect(() => {
    let live = true;
    const h = 112; // px per band height
    const font = `500 ${h * 0.62}px "Geist Mono Variable", ui-monospace, monospace`;
    document.fonts.load(font).then(() => {
      if (!live) return;
      const c = texture.image as HTMLCanvasElement;
      const ctx = c.getContext("2d")!;
      ctx.font = font;
      const track = h * 0.62 * 0.18; // wide letter-spacing, drawn per glyph (ctx.letterSpacing isn't everywhere)
      const copy = [...TEXT].reduce((w, ch) => w + ctx.measureText(ch).width + track, 0);
      const n = Math.round((2 * Math.PI * RADIUS * h) / BAND / copy); // whole repeats around the circle
      c.width = Math.min(gl.capabilities.maxTextureSize, Math.ceil(n * copy));
      c.height = h;
      ctx.font = font;
      ctx.scale(c.width / (n * copy), 1); // last repeat ends exactly on the wrap: seamless
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "middle";
      let x = 0;
      for (let i = 0; i < n; i++)
        for (const ch of TEXT) {
          ctx.fillText(ch, x, h / 2);
          x += ctx.measureText(ch).width + track;
        }
      texture.dispose(); // the GPU copy was allocated at the canvas's default size: drop it so it re-allocates
      texture.needsUpdate = true;
    });
    return () => {
      live = false;
    };
  }, [texture, gl]);

  useFrame(({ camera }, dt) => {
    const u = material.current.uniforms;
    if (!reducedMq.matches) u.uOffset.value += dt / RING_TURN_SECONDS;
    const rise = ease(clamp01(ui.ring / RISE_END));
    const unroll = ease(clamp01((ui.ring - EYES) / (FLAT - EYES)));
    // top of the screen at the bust's depth, from wherever the camera is aimed right now
    const dist = camera.position.distanceTo(aim.set(0, ui.lookY, 0));
    const half = dist * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2));
    const s = 1 + (EXPAND - 1) * rise;
    group.current.position.y = THREE.MathUtils.lerp(Y, ui.lookY + half * TOP, rise);
    group.current.rotation.x = TILT * (1 - unroll);
    u.uR.value = RADIUS * s;
    u.uBand.value = BAND * s;
    u.uUnroll.value = unroll;
    // fades away as the landing's scroll burst zooms in
    const o = Math.max(0, 1 - window.scrollY / (window.innerHeight * 0.4));
    group.current.visible = o > 0.01;
    u.uFront.value = FRONT * o;
    u.uBack.value = BACK * o;
  });

  return (
    <group ref={group}>
      {/* raycast disabled: never takes pointer input (the bust hover reads the raw pointer anyway); the shader moves
          the vertices far outside the plane's bounds, so no frustum culling */}
      <mesh raycast={() => null} frustumCulled={false}>
        <planeGeometry args={[1, 1, 256, 1]} />
        <shaderMaterial
          ref={material}
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          side={THREE.DoubleSide}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
