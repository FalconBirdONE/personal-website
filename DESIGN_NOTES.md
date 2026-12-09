# Point-cloud bust: design notes

All look changes live in `src/PointBust.tsx` (shaders + point sampling). `public/models/face.glb` has never been edited.

## How it works
- 200,000 points are sampled on the mesh surface with a seeded PRNG, so every reload gives the same dots.
- Dots are opaque, hard-edged, whole-pixel discs (min 2px). No transparency, no additive blending.
- Brightness is carried in colour. Near dots are brighter and paler; far dots are dimmer and bluer.
- Click and drag to orbit with the mouse (no pan; wheel zoom is off so the page can scroll; touch devices scroll instead of orbiting). Head sits at a 3/4 angle, tipped slightly down.
- No hover effect. A very small per-particle shimmer (0.001725) gives the cloud depth.
- **Scroll burst:** the page is 400vh with a sticky canvas. Over the first two screens of scrolling, every particle flies up and out (staggered, accelerating; `uBurst` in the vertex shader) while the camera zooms from 3 to 0.6 units (`ScrollRig`).

## Shading (what makes features read)
- **Lighting:** wrapped key light on a neighbourhood-smoothed normal, a cool fill from the right, and a rim term.
- **Curvature (`feat`):** two scales. Fine (0.035) picks out lips, eyelids and nostrils. Coarse (0.1) picks out nose bridge, cheekbones and jaw.
- **Convexity (`conv`):** fine (0.07) and broad (0.22, shows the cheeks). Ridges go brighter and paler, hollows darker and bluer.
- **Smooth fields:** neighbourhood means are blended trilinearly between cells, which removed the square white patches. Cells with fewer than 4 points get no highlight.
- **Hair:** features and convexity are 40% weaker above y ~ 0.7 (hair stays textured, just calmer).
- **Nose:** curvature glow is damped to 35% (`NOSE.keep`) so it doesn't dominate the profile.

## Lips
- Located by reading the mesh profile: lip line at y = -0.27 (normalized head space), upper lip -0.13 to -0.25, lower lip -0.28 to -0.37, chin starts about -0.46.
- Lips get edge emphasis only (fine curvature x(1 + 2.4*lips), plus a faint 0.15 body), no coloured fill and no red tint.
- A thin white line (`seamW` 0.006) marks the gap between the lips.

## Current tunables
| What | Value | Where |
|---|---|---|
| Brightness (near / far dots) | 0.78 / 0.22, cap 1.0 | fragment shader, `b` |
| Key / ambient light | 0.66 / 0.2 | vertex shader, `vLight` |
| Ridge/hollow brightness swing | 0.5 | fragment shader, `clamp(1.0 + vConv * 0.5 ...)` |
| Feature brightness boost | 0.5 | fragment shader |
| Ridge / hollow colour shift | 0.2 / 0.22 | fragment shader |
| Forehead / jaw colour drift | 0.08 | fragment shader |
| Dot size | 2.2 x dpr | `uSize` |
| Particle count | 200,000 | `COUNT` |

## Things tried and dropped
- Hover push-away, then hover turning dots white, then no hover at all.
- Red/coral lips (disliked). Rings around the eyes, and a painted iris/catchlight (reverted). The mesh has no iris, so gaze cannot be set.
- Cell-averaged shading and `Math.random` sampling (caused moving square patches).
- Vite devtools removal (reverted, still installed).

## Known limits
- The mesh has no texture or vertex colours, so skin tone, eye colour and hair colour cannot be shown. Everything comes from shape.
- Structural changes to the face (fuller lips, different nose) need editing in Blender, not here.
