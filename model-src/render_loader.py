# Pre-renders the loader video: one particle wave swells out from the centre dot; the moment it reaches the screen
# edges, they light up like an outline (spreading from each edge's middle to the corners), and the light then climbs
# the left and right edges exactly like the scroll hint (hud.css .edge, edge-rise), so the hint can take over in phase.
#
# The wave front is an ellipse with the frame's aspect, and the page stretches the video to the viewport
# (object-fit: fill), so the front meets all four edges at the same moment on any screen. A portrait render serves phones.
#
#   python3 render_loader.py <frames dir> <width> <height>
#   ffmpeg -framerate 30 -i <frames>/f%04d.png -c:v libx264 -pix_fmt yuv420p -crf 28 -preset veryslow -movflags +faststart out.mp4
#
# Timing constants are shared with the page: LOOP and HIT must match index.html (LOADER_LOOP / LOADER_HIT).
import numpy as np, sys, os
from PIL import Image

OUT, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
FPS, LOOP, HIT = 30, 3.0, 1.2  # s: loop length; when the front reaches the edge midpoints
OUTLINE_HOLD = 2.1  # s: the outline is fully lit from ~1.7 (corners) to here; the page hands over at 1.85
CX, CY = 0.5 * W, 0.52 * H  # origin: the loader core dot / bust centre
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

# ---- particles: a jittered field over the frame (a little past it, so lifted particles enter from below the edge)
N = int(W * H * 0.32)  # ponytail: density; ~0.3 dots per pixel reads as a surface, not noise
px = rng.uniform(-8, W + 8, N)
py = rng.uniform(-8, H + 40, N)
seed = rng.random(N)
# normalised elliptical radius: 1 at every edge midpoint, ~1.41 at the corners
ex = np.where(px < CX, CX, W - CX)
ey = np.where(py < CY, CY, H - CY)
e = np.hypot((px - CX) / ex, (py - CY) / ey)

def swell(d):
    """wave height profile across the front (d = e - front, in elliptical units): a steep face ahead, a long gentle
    back behind, and a couple of small trailing ripples - an ocean swell, not a sine."""
    face = np.exp(-(d / 0.008) ** 2) * (d >= 0)  # steep leading face
    back = np.exp(-(d / 0.022) ** 2) * (d < 0)  # long back slope
    trail = 0.2 * np.sin(d * 260) * np.exp(d * 40) * (d < 0)  # ripples left behind, dying out
    return face + back + trail

SPEED = 1.0 / HIT  # elliptical units per second

# ---- scroll-hint band, the CSS keyframes re-implemented (cubic-bezier(0.45, 0, 0.25, 1), 3s, keyframes below)
def bezier(x1, y1, x2, y2):
    def f(x):
        t = np.clip(x, 0, 1)
        for _ in range(12):  # Newton on x(t)
            xt = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3 - x
            dx = 3 * (1 - t) ** 2 * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2)
            t = np.clip(t - xt / np.maximum(dx, 1e-6), 0, 1)
        return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3
    return f
ease = bezier(0.45, 0, 0.25, 1)
def keyed(u, keys):
    for (a, va), (b, vb) in zip(keys, keys[1:]):
        if a <= u <= b:
            return va + (vb - va) * float(ease((u - a) / (b - a)))
    return keys[-1][1]
def band(u):
    """(band top in px, opacity) at fraction u of the 3s hint cycle"""
    p = keyed(u, [(0, 0.0), (0.652, 1.0), (1, 1.0)])
    o = keyed(u, [(0, 0.0), (0.115, 1.0), (0.537, 0.8), (0.652, 0.0), (1, 0.0)])
    return H - p * (H + 0.65 * H), o
BW = int(W * 0.13)  # ~190 CSS px at typical desktop widths
bx = np.arange(BW)
band_x = 0.14 * np.clip(1 - bx / (0.75 * BW), 0, 1) + 0.35 * (bx < max(1, W // 1280))  # glow + 1px line
yy = np.arange(H)[:, None]
def band_mask(top):
    v = (yy - top) / (0.65 * H)
    return np.clip(np.minimum(v / 0.45, (1 - v) / 0.45), 0, 1) * ((v >= 0) & (v <= 1))

# ---- outline: each border pixel flashes when the front passes it, then fades
def edge_e(sx, sy):
    return np.hypot((sx - CX) / np.where(sx < CX, CX, W - CX), (sy - CY) / np.where(sy < CY, CY, H - CY))
top_e, bot_e = edge_e(np.arange(W), np.zeros(W)), edge_e(np.arange(W), np.full(W, H - 1))
lef_e, rig_e = edge_e(np.zeros(H), np.arange(H)), edge_e(np.full(H, W - 1), np.arange(H))
DEPTH = max(8, int(min(W, H) * 0.05))
glow = 0.8 * np.exp(-np.arange(DEPTH) / (DEPTH / 4.0))
glow[:2] = 2.2  # the line itself: 2px, full brightness
ACCENT = np.array([0.486, 0.722, 1.0])

# soft splat kernel (3x3 gaussian): round, anti-aliased dots instead of hard pixels
KERNEL = [(ox, oy, np.exp(-(ox * ox + oy * oy) / (2 * 0.6 ** 2))) for ox in (-1, 0, 1) for oy in (-1, 0, 1)]
ksum = sum(w for *_, w in KERNEL)

def frame(t):
    img = np.zeros((H, W, 3), np.float32)
    front = SPEED * t
    h = swell(e - front) * (front < 1.6)  # gone once it has passed the corners
    lift = h * (0.012 * H) * np.minimum(1, e * 3)  # crest lifts particles up the screen: the swell reads in 3D
    sx, sy = px, py - lift
    lit = (0.012 + 0.03 * seed + 1.1 * np.clip(h, 0, None)) * np.clip(0.6 + 0.6 * e, 0, 1)
    col = np.where(h[:, None] > 0.35, np.array([0.9, 0.97, 1.0]), np.array([0.32, 0.55, 1.0])) * lit[:, None]
    ok = (sx >= 1) & (sx < W - 2) & (sy >= 1) & (sy < H - 2)
    sx, sy, col = sx[ok], sy[ok], col[ok]
    ix, iy = np.rint(sx).astype(int), np.rint(sy).astype(int)
    for ox, oy, w in KERNEL:
        np.add.at(img, (iy + oy, ix + ox), col * (w / ksum * 2.2))
    # outline flash, from each edge's middle out to the corners as the front sweeps past
    def flash(edge):
        # lights the moment the front passes, holds until every edge (corners included) is lit and the page has taken
        # over (OUTLINE_HOLD, = index.html), then fades out before the loop wraps
        dt = t - edge / SPEED
        on = np.where(dt >= 0, 1.0, np.exp(dt / 0.03))
        return on * np.clip(1 - (t - OUTLINE_HOLD) / 0.7, 0, 1)
    for vals, side in ((flash(top_e), "t"), (flash(bot_e), "b"), (flash(lef_e), "l"), (flash(rig_e), "r")):
        g = vals[:, None] * glow[None, :]
        c = g[..., None] * (0.55 * ACCENT + 0.45)
        if side == "t": img[:DEPTH] += c.transpose(1, 0, 2)
        if side == "b": img[H - DEPTH:] += c.transpose(1, 0, 2)[::-1]
        if side == "l": img[:, :DEPTH] += c
        if side == "r": img[:, W - DEPTH:] += c[:, ::-1]
    # the climb: the scroll hint's band, starting as the front hits the side edges; periodic, so the loop is seamless
    top, o = band(((t - HIT) % LOOP) / LOOP)
    if o > 0:
        m = (band_mask(top) * o)[:, :, None] * band_x[None, :, None]
        img[:, :BW] += m
        img[:, W - BW:] += m[:, ::-1]
    img = 1 - np.exp(-img * 1.5)  # soft clip
    return (np.clip(img, 0, 1) ** (1 / 1.1) * 255).astype(np.uint8)

for i in range(int(LOOP * FPS)):
    Image.fromarray(frame(i / FPS)).save(f"{OUT}/f{i:04d}.png")
print("done", W, H, N)
