import numpy as np


def smooth(a, b, x):
    span = np.asarray(b - a, np.float32)
    span = np.where(np.abs(span) < 1e-9, 1e-9, span)
    t = np.clip((x - a) / span, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def spectral(size, seed, slope=2.0, low=1.0, high=None):
    rng = np.random.default_rng(seed)
    fx = np.fft.rfftfreq(size) * size
    fy = np.fft.fftfreq(size) * size
    radius = np.sqrt(fx[None, :] ** 2 + fy[:, None] ** 2)
    gain = np.where(radius > 0, np.maximum(radius, 1e-6) ** (-slope / 2 - 0.5), 0)
    gain *= smooth(low * 0.5, low, radius)
    if high is not None:
        gain *= np.exp(-((radius / high) ** 2))
    noise = np.fft.rfft2(rng.standard_normal((size, size)).astype(np.float32))
    out = np.fft.irfft2(noise * gain, s=(size, size)).astype(np.float32)
    return out / (out.std() + 1e-9)


def worley(size, cells, seed, jitter=1.0, warp=None):
    rng = np.random.default_rng(seed)
    wide, tall = cells if isinstance(cells, tuple) else (cells, cells)
    points = 0.5 + (rng.random((tall, wide, 2)) - 0.5) * jitter
    ids = rng.random((tall, wide)).astype(np.float32)
    axis = (np.arange(size) + 0.5) / size
    x, y = np.meshgrid(axis * wide, axis * tall)
    x = x.astype(np.float32)
    y = y.astype(np.float32)
    if warp is not None:
        x = x + warp[0] * wide
        y = y + warp[1] * tall
    cx = np.floor(x).astype(np.int32)
    cy = np.floor(y).astype(np.int32)
    first = np.full((size, size), 9.0, np.float32)
    second = np.full((size, size), 9.0, np.float32)
    owner = np.zeros((size, size), np.float32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            gx = cx + ox
            gy = cy + oy
            p = points[gy % tall, gx % wide]
            d = np.hypot(gx + p[..., 0] - x, gy + p[..., 1] - y).astype(np.float32)
            closer = d < first
            second = np.where(closer, first, np.minimum(second, d))
            owner = np.where(closer, ids[gy % tall, gx % wide], owner)
            first = np.where(closer, d, first)
    return first, second, owner


def blur(field, sigma):
    size = field.shape[0]
    fx = np.fft.rfftfreq(size)
    fy = np.fft.fftfreq(size)
    gain = np.exp(-2 * (np.pi * sigma) ** 2 * (fx[None, :] ** 2 + fy[:, None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(field) * gain, s=field.shape).astype(np.float32)


def normals(height, metres_per_pixel):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * metres_per_pixel)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * metres_per_pixel)
    n = np.stack([-dx, -dy, np.ones_like(height)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def cavity(height, metres_per_pixel, radii=(0.01, 0.03, 0.09, 0.25), gain=0.9):
    dark = np.zeros_like(height)
    for radius in radii:
        around = blur(height, radius / metres_per_pixel)
        dark += np.clip((around - height) / radius, 0, 1.2)
    return np.exp(-gain * dark)


def srgb(hex_color):
    c = np.array([int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def encode(linear):
    c = np.clip(linear, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def ramp(t, stops):
    out = np.zeros(t.shape + (3,), np.float32)
    positions = [s[0] for s in stops]
    colors = [srgb(s[1]) for s in stops]
    for channel in range(3):
        out[..., channel] = np.interp(t, positions, [c[channel] for c in colors])
    return out
