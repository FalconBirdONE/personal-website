import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";

const COUNT = 90000;
// lips region in normalized head space (2 units tall, y up, +z faces camera before rotation)
// ponytail: y read off the face.glb centre profile, width eyeballed
const LIPS = { x: 0, y: -0.27, rx: 0.28, ry: 0.14, seamW: 0.006 }; // seamW: half-height of the lip-line band
// nose (bridge to tip) gets its curvature glow damped so it doesn't dominate the profile
const NOSE = { x: 0, y: 0.1, rx: 0.2, ry: 0.28, keep: 0.35 };

const vertexShader = /* glsl */ `
  uniform vec2 uMouse;
  uniform float uTime;
  uniform float uRadius;
  uniform float uSize;
  attribute vec3 aNormal;
  attribute float aFeature;
  attribute float aSeam;
  varying float vSeam;
  varying float vDepth;
  varying float vLight;
  varying float vFeature;
  varying float vHover;
  void main() {
    vec3 p = position;
    // slow drift
    p += 0.004 * vec3(
      sin(uTime + position.y * 10.0),
      cos(uTime + position.x * 10.0),
      sin(uTime * 0.7 + position.z * 10.0)
    );
    // cursor highlight, in world space so it holds under rotation
    vec4 w = modelMatrix * vec4(p, 1.0);
    vHover = smoothstep(uRadius, 0.0, length(w.xy - uMouse));
    vec4 mv = viewMatrix * w;
    vDepth = clamp((-mv.z - 2.0) / 2.0, 0.0, 1.0); // 0 near, 1 far
    // shading: key light + rim, so contours and features read
    vec3 n = normalize(mat3(viewMatrix) * mat3(modelMatrix) * aNormal);
    float key = max(dot(n, normalize(vec3(-0.5, 0.6, 0.8))), 0.0);
    float rim = pow(1.0 - abs(n.z), 2.0);
    vLight = 0.4 + key * 0.35 + rim * 0.3;
    vFeature = aFeature;
    vSeam = aSeam;
    gl_PointSize = uSize * mix(1.6, 0.5, vDepth) * (1.0 + aFeature * 0.3 + aSeam * 0.15) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vDepth;
  varying float vLight;
  varying float vFeature;
  varying float vHover;
  varying float vSeam;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard; // crisp dot, thin soft rim
    vec3 c = mix(vec3(0.6, 1.0, 1.0), vec3(0.1, 0.4, 0.95), vDepth);
    c = mix(c, vec3(1.0), vFeature * 0.15);
    c = mix(c, vec3(1.0), max(vHover, vSeam * 0.85));
    float a = (1.0 - smoothstep(0.38, 0.5, d)) * mix(0.47, 0.13, vDepth) * vLight * (1.0 + vFeature * 0.8 + vSeam * 1.5);
    gl_FragColor = vec4(c, min(max(a, vHover * 0.77), 0.68));
  }
`;

function Bust() {
  const { scene } = useGLTF("/models/face.glb");
  const material = useRef<THREE.ShaderMaterial>(null!);
  const target = useMemo(() => new THREE.Vector2(), []);
  const points = useRef<THREE.Points>(null!);
  const dpr = useThree((s) => s.gl.getPixelRatio());

  const { positions, normals, features, seam } = useMemo(() => {
    scene.updateMatrixWorld(true);
    let mesh: THREE.Mesh | undefined;
    scene.traverse((o) => {
      if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
    });
    if (!mesh) throw new Error("No mesh found in face.glb");

    const sampler = new MeshSurfaceSampler(mesh).build();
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

    // feature = local normal variation (eyes, brows, nose, lips, cheekbones, jaw, chin).
    // Two scales: fine catches eyelids/lips/nostrils, coarse catches nose bridge, cheekbones, jaw.
    const curvature = (cell: number, gain: number) => {
      const key = (i: number) =>
        [0, 1, 2].map((k) => Math.floor(arr[i * 3 + k] / cell)).join(",");
      const bins = new Map<string, [number, number, number, number]>();
      for (let i = 0; i < COUNT; i++) {
        const b = bins.get(key(i)) ?? [0, 0, 0, 0];
        b[0] += nrm[i * 3]; b[1] += nrm[i * 3 + 1]; b[2] += nrm[i * 3 + 2]; b[3]++;
        bins.set(key(i), b);
      }
      return (i: number) => {
        const b = bins.get(key(i))!;
        return Math.min(1, (1 - Math.hypot(b[0], b[1], b[2]) / b[3]) * gain);
      };
    };
    const fine = curvature(0.035, 4);
    const coarse = curvature(0.1, 3); // ponytail: tune cells and gains
    const feat = new Float32Array(COUNT);
    const seam = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const dx = (arr[i * 3] - LIPS.x) / LIPS.rx;
      const dy = (arr[i * 3 + 1] - LIPS.y) / LIPS.ry;
      const lips = nrm[i * 3 + 2] > 0.2 ? Math.max(0, 1 - Math.hypot(dx, dy)) ** 0.5 : 0;
      const band = Math.max(0, 1 - Math.abs(arr[i * 3 + 1] - LIPS.y) / LIPS.seamW);
      seam[i] = nrm[i * 3 + 2] > 0.2 ? band * Math.min(1, lips * 2) * Math.max(0.5, fine(i)) : 0;
      // lips: edges only (boosted fine curvature, broad coarse glow faded out), no ellipse fill
      const nx = (arr[i * 3] - NOSE.x) / NOSE.rx;
      const ny = (arr[i * 3 + 1] - NOSE.y) / NOSE.ry;
      const nose = nrm[i * 3 + 2] > 0 ? Math.max(0, 1 - Math.hypot(nx, ny)) : 0;
      feat[i] = Math.min(1, Math.max(fine(i) * (1 + lips), coarse(i) * (1 - lips))) * (1 - nose * (1 - NOSE.keep));
    }
    return { positions: arr, normals: nrm, features: feat, seam };
  }, [scene]);

  const uniforms = useMemo(
    () => ({
      uMouse: { value: new THREE.Vector2(9, 9) },
      uTime: { value: 0 },
      uRadius: { value: 0.27 },
      uSize: { value: 3.5 * dpr },
    }),
    [dpr]
  );

  useFrame(({ clock, pointer, viewport }) => {
    const u = material.current.uniforms;
    u.uTime.value = clock.elapsedTime;
    target.set((pointer.x * viewport.width) / 2, (pointer.y * viewport.height) / 2);
    u.uMouse.value.lerp(target, 0.1); // smoothing
    // side-on view (~35deg), slow sway + pointer parallax for depth
    points.current.rotation.set(-pointer.y * 0.08, -0.6 + Math.sin(clock.elapsedTime * 0.3) * 0.1 + pointer.x * 0.15, 0);
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aNormal" args={[normals, 3]} />
        <bufferAttribute attach="attributes-aFeature" args={[features, 1]} />
        <bufferAttribute attach="attributes-aSeam" args={[seam, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

useGLTF.preload("/models/face.glb");

export default function PointBust() {
  return (
    <div style={{ width: "100%", height: "100vh", background: "#000" }}>
      <Canvas camera={{ position: [0, 0, 3], fov: 45 }} dpr={[1, 3]}>
        <Bust />
      </Canvas>
    </div>
  );
}