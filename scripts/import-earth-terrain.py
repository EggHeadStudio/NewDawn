"""Generate the offline Earth profile with Python, NumPy and SciPy."""
import gzip
import hashlib
import io
import math
import struct
import subprocess
import zipfile
from pathlib import Path

import numpy as np
from scipy.io import netcdf_file


def download(url, checksum):
    data = subprocess.check_output(["curl", "-fgLsS", "--max-time", "120", url])
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f"Earth source checksum changed: {url}")
    return data


def simplify(points):
    keep = {0, len(points) - 1}
    pending = [(0, len(points) - 1)]
    while pending:
        a, b = pending.pop()
        if b - a <= 1:
            continue
        segment = points[b] - points[a]
        offsets = points[a + 1:b] - points[a]
        length = segment @ segment
        if length:
            offsets -= np.clip((offsets @ segment) / length, 0, 1)[:, None] * segment
        errors = np.einsum("ij,ij->i", offsets, offsets)
        index = int(errors.argmax())
        if errors[index] > 0.0012 ** 2:
            i = a + 1 + index
            keep.add(i)
            pending.extend(((a, i), (i, b)))
    return np.rint(points[sorted(keep)] * 100000).astype(np.int32)


def coast_edges(data):
    counts = {}
    offset = 100
    while offset < len(data):
        record, words = struct.unpack_from(">2i", data, offset)
        start = offset + 8
        offset = start + words * 2
        if record == 11:  # Natural Earth's artificial Null Island.
            continue
        rings, size = struct.unpack_from("<2i", data, start + 36)
        breaks = struct.unpack_from(f"<{rings}i", data, start + 44) + (size,)
        vertices = np.frombuffer(data, "<f8", size * 2, start + 44 + 4 * rings).reshape(-1, 2)
        for a, b in zip(breaks, breaks[1:]):
            points = simplify(vertices[a:b]).tolist()
            for p, q in zip(points, points[1:]):
                if p == q:
                    continue
                key = tuple(sorted((tuple(p), tuple(q))))
                counts[key] = not counts.get(key, False)
    return np.array([(*a, *b) for (a, b), keep in counts.items() if keep], dtype="<i4")


def land_mask(edges):
    rows = [[] for _ in range(720)]
    for ax, ay, bx, by in edges / 100000:
        if ay == by:
            continue
        lo, hi = sorted((ay, by))
        for j in range(max(0, math.ceil((lo + 90) * 4 - 0.5)), min(720, math.ceil((hi + 90) * 4 - 0.5))):
            lat = (j + 0.5) / 4 - 90
            rows[j].append(ax + (bx - ax) * (lat - ay) / (by - ay))
    centers = (np.arange(1440) + 0.5) / 4 - 180
    mask = [np.searchsorted(sorted(crossings), centers, side="right") % 2 for crossings in rows]
    return np.packbits(mask, bitorder="little").tobytes()


def main():
    relief = download(
        "https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.nc?altitude[0:6:10800][0:6:21600]",
        "54ee8b0a8e0477131de631c0d82a935a93780e436ef136c3ccb46c195c3ba27b",
    )
    land = download(
        "https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip",
        "e547d749445eaa0964aba76738090ec88f5e63c4585122170f98c67a7ea922dc",
    )
    with netcdf_file(io.BytesIO(relief), mmap=False) as source:
        altitude = source.variables["altitude"].data[:, :-1].astype("<i2")
        grid = np.diff(altitude, axis=1, prepend=np.zeros_like(altitude[:, :1])).astype("<i2").tobytes()
    with zipfile.ZipFile(io.BytesIO(land)) as source:
        edges = coast_edges(source.read("ne_10m_land.shp"))
    mask = land_mask(edges)
    # Polygon closure along the antimeridian and South Pole is not a shore.
    ax, ay, bx, by = edges.T
    edges = edges[~(((ax == bx) & (np.abs(ax) == 18000000)) | ((ay == by) & (np.abs(ay) == 9000000)))]
    order = np.lexsort((edges[:, 0], edges[:, 1] // 25000, edges[:, 0] // 25000))
    edges = edges[order]
    edges[:, 2:] -= edges[:, :2]
    edges[1:, :2] = np.diff(edges[:, :2], axis=0)
    binary = b"NDE1" + struct.pack("<I", len(edges)) + grid + mask + edges.tobytes()
    target = Path(__file__).resolve().parents[1] / "public/assets/maps/earth-terrain-v1.pack"
    target.write_bytes(gzip.compress(binary, compresslevel=6, mtime=0))
    print(f"{len(edges):,} coast segments; {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
