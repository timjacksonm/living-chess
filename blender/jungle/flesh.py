import os
import sys

import numpy as np
import openvdb

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from shapes import curve, unit


class Flesh:
    def __init__(self, low, high, voxel):
        self.voxel = voxel
        self.low = np.array([low[0], -4 * voxel, low[2]], np.float64)
        self.size = np.ceil((np.array(high) - self.low) / voxel).astype(int) + 1
        self.field = np.full(self.size, 1.0, np.float32)

    def window(self, low, high, margin):
        first = np.floor((np.asarray(low) - margin - self.low) / self.voxel).astype(int)
        last = np.ceil((np.asarray(high) + margin - self.low) / self.voxel).astype(int) + 1
        first, last = np.clip(first, 0, self.size), np.clip(last, 0, self.size)
        if np.any(last <= first):
            return None, None
        axes = [(np.arange(a, b) * self.voxel + o).astype(np.float32) for a, b, o in zip(first, last, self.low)]
        place = tuple(slice(a, b) for a, b in zip(first, last))
        return place, (axes[0][:, None, None], axes[1][None, :, None], axes[2][None, None, :])

    def join(self, place, distance, blend):
        here = self.field[place]
        near = np.clip(1 - np.abs(here - distance) / blend, 0, None)
        self.field[place] = np.minimum(here, distance) - near * near * blend * 0.25

    def cut(self, place, distance, blend):
        here = self.field[place]
        near = np.clip(1 - np.abs(here + distance) / blend, 0, None)
        self.field[place] = np.maximum(here, -distance) + near * near * blend * 0.25

    def merge(self, place, distance, blend, carve):
        (self.cut if carve else self.join)(place, distance.astype(np.float32), blend)

    def ball(self, center, radii, blend=0.02, axes=None, carve=False):
        center, radii = np.asarray(center, float), np.broadcast_to(np.asarray(radii, float), 3)
        reach = np.full(3, radii.max()) if axes is not None else radii
        place, p = self.window(center - reach, center + reach, blend + 3 * self.voxel)
        if place is None:
            return
        d = [a - c for a, c in zip(p, center.astype(np.float32))]
        if axes is not None:
            d = [sum(d[j] * np.float32(axes[j, i]) for j in range(3)) for i in range(3)]
        outer = np.sqrt(sum((a / np.float32(r)) ** 2 for a, r in zip(d, radii)))
        inner = np.sqrt(sum((a / np.float32(r * r)) ** 2 for a, r in zip(d, radii))) + 1e-6
        self.merge(place, outer * (outer - 1) / inner, blend, carve)

    def cord(self, points, radii, blend=0.02, flat=None, count=None, carve=False):
        points = np.asarray(points, float)
        count = count or (len(points) - 1) * 4 + 1
        path = curve(points, count) if len(points) > 2 else np.linspace(points[0], points[1], count)
        r = curve(np.asarray(radii, float)[:, None], count)[:, 0] if len(radii) > 2 else np.linspace(radii[0], radii[-1], count)
        r = np.maximum(r, 1e-4)
        reach = r.max()
        place, p = self.window(path.min(0) - reach, path.max(0) + reach, blend + 3 * self.voxel)
        if place is None:
            return
        best = None
        for a, b, ra, rb in zip(path[:-1], path[1:], r[:-1], r[1:]):
            step = b - a
            offset = [q - np.float32(c) for q, c in zip(p, a)]
            t = sum(o * np.float32(s) for o, s in zip(offset, step)) / np.float32(step @ step + 1e-12)
            t = np.clip(t, 0, 1)
            offset = [o - t * np.float32(s) for o, s in zip(offset, step)]
            square = sum(o * o for o in offset)
            shrink = 1.0
            if flat is not None:
                axis, ratio = unit(flat[0]), flat[1]
                along = sum(o * np.float32(n) for o, n in zip(offset, axis))
                square = square + along * along * np.float32(1 / ratio**2 - 1)
                shrink = ratio
            distance = (np.sqrt(np.maximum(square, 0)) - (np.float32(ra) + t * np.float32(rb - ra))) * np.float32(shrink ** 0.5)
            best = distance if best is None else np.minimum(best, distance)
        self.merge(place, best, blend, carve)

    def muscle(self, start, end, radius, bulge=None, blend=0.02, flat=None, belly=0.45, ends=0.35):
        start, end = np.asarray(start, float), np.asarray(end, float)
        bulge = np.asarray(bulge if bulge is not None else (0, 0, 0), float)
        step = end - start
        corners = np.array([start, end, start + bulge, end + bulge])
        place, p = self.window(corners.min(0) - radius, corners.max(0) + radius, blend + 3 * self.voxel)
        if place is None:
            return
        offset = [q - np.float32(c) for q, c in zip(p, start)]
        t = np.clip(sum(o * np.float32(c) for o, c in zip(offset, step)) / np.float32(step @ step), 0, 1)
        skew = np.log(0.5) / np.log(belly)
        swell = np.sin(np.pi * t**np.float32(skew)) ** 2
        offset = [o - t * np.float32(c) - swell * np.float32(w) for o, c, w in zip(offset, step, bulge)]
        square = sum(o * o for o in offset)
        shrink = 1.0
        if flat is not None:
            axis, shrink = unit(flat[0]), flat[1]
            along = sum(o * np.float32(n) for o, n in zip(offset, axis))
            square = square + along * along * np.float32(1 / shrink**2 - 1)
        thick = np.float32(radius) * (np.float32(ends) + np.float32(1 - ends) * swell)
        self.merge(place, (np.sqrt(np.maximum(square, 0)) - thick) * np.float32(shrink**0.5), blend, False)

    def sheet(self, center, axes, reach, thick, bend, outline, blend=0.02):
        center = np.asarray(center, float)
        place, p = self.window(center - reach, center + reach, blend + 3 * self.voxel)
        if place is None:
            return
        d = [a - np.float32(c) for a, c in zip(p, center)]
        along, off, up = (sum(d[j] * np.float32(axes[j, i]) for j in range(3)) for i in range(3))
        flat = np.sqrt(along * along + up * up)
        edge = flat - outline(np.arctan2(up, along)).astype(np.float32)
        away = np.abs(off - bend(along, up).astype(np.float32)) - thick
        distance = np.where((edge > 0) & (away > 0), np.sqrt(np.maximum(edge, 0) ** 2 + np.maximum(away, 0) ** 2), np.maximum(edge, away))
        self.merge(place, distance * np.float32(0.9), blend, False)

    def etch(self, depth, low, high):
        place, p = self.window(low, high, 0)
        if place is not None:
            self.field[place] += depth(*p).astype(np.float32)

    def soften(self, radius, keep):
        steps = max(1, round(radius / self.voxel))
        kernel = np.hanning(2 * steps + 3)[1:-1].astype(np.float32)
        kernel /= kernel.sum()
        bound = np.float32(4 * radius)
        sharp = np.clip(self.field, -bound, bound)
        sharp[:, :4] = sharp[:, 8:4:-1]
        soft = sharp
        for axis in range(3):
            pads = [(steps, steps) if i == axis else (0, 0) for i in range(3)]
            wide = np.pad(soft, pads, "edge")
            if axis == 1:
                wide[:, : steps + 4] = wide[:, 2 * steps + 8 : steps + 4 : -1]
            soft = np.zeros_like(sharp)
            for i, weight in enumerate(kernel):
                window = [slice(None)] * 3
                window[axis] = slice(i, i + sharp.shape[axis])
                soft += wide[tuple(window)] * weight
        axes = np.ix_(*(np.arange(n) * self.voxel + o for n, o in zip(self.size, self.low)))
        weight = np.clip(keep(*axes), 0, 1).astype(np.float32)
        self.field = np.where(np.abs(self.field) < bound, sharp + (soft - sharp) * weight, self.field)

    def loft(self, stations, blend=0.02, frame=None, power=2.0, carve=False):
        s = np.asarray(stations, float)
        x = np.linspace(s[0, 0], s[-1, 0], 160)
        rows = np.stack([np.interp(x, s[:, 0], s[:, i]) for i in range(1, 4)], 1)
        kernel = np.hanning(17)
        kernel /= kernel.sum()
        rows = np.stack([np.convolve(np.pad(c, 8, "edge"), kernel, "valid") for c in rows.T], 1)
        origin, axes = frame if frame is not None else (np.zeros(3), np.eye(3))
        corners = []
        for sx, (c, h, w) in zip(x[::10], rows[::10]):
            for y in (-w, w):
                for z in (c - h, c + h):
                    corners.append(origin + axes @ np.array([sx, y, z]))
        corners = np.array(corners)
        place, p = self.window(corners.min(0), corners.max(0), blend + 3 * self.voxel)
        if place is None:
            return
        d = [a - np.float32(c) for a, c in zip(p, origin)]
        if frame is not None:
            d = [sum(d[j] * np.float32(axes[j, i]) for j in range(3)) for i in range(3)]
        shape = np.broadcast_shapes(*(a.shape for a in d))
        lx = np.broadcast_to(d[0], shape)
        c, h, w = (np.interp(lx, x, rows[:, i]).astype(np.float32) for i in range(3))
        ry, rz = np.abs(d[1]) / w, np.abs(d[2] - c) / h
        ring = (ry**power + rz**power) ** (1 / power)
        distance = (ring - 1) * np.minimum(h, w)
        cap = np.maximum(np.float32(s[0, 0]) - lx, lx - np.float32(s[-1, 0]))
        distance = np.where(cap > 0, np.sqrt(np.maximum(distance, 0) ** 2 + cap**2), np.maximum(distance, cap))
        self.merge(place, distance, blend, carve)

    def solid(self):
        half = self.field[:, 4:, :]
        return np.concatenate([half[:, :0:-1, :], half], 1)

    def mesh(self):
        whole = self.solid()
        grid = openvdb.FloatGrid(1.0)
        grid.copyFromArray(whole)
        points, quads = grid.convertToQuads(0.0)
        origin = np.array([self.low[0], -(self.field.shape[1] - 5) * self.voxel, self.low[2]])
        return points * self.voxel + origin, quads.astype(np.int32)


def tilt(angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def swing(angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
