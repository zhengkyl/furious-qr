"""Measure how often solved frames can be read, and write data/measured.json.

pip install opencv-python-headless zxing-cpp
Run `node src/prepare.ts` first. Takes about a minute on four cores.

1. OpenCV's reader on undistorted frames, solid colors versus patterned.
2. ZXing through a simulated camera (tilt, blur, uneven light, noise) for each
   reservedEc. Seeds are fixed per frame, so every variant sees the same camera.
"""
import json
from multiprocessing import Pool
from pathlib import Path
import cv2, numpy as np, zxingcpp

cv2.setNumThreads(1)
ROOT = Path(__file__).parent.parent
CACHE = ROOT / "cache"
TEXTS = json.loads((CACHE / "texts.json").read_text())
N, MARGIN, PX = 69, 2, 6  # PX is photo pixels per module
SIZE = (N + 2 * MARGIN + 32) * PX
BLUR, NOISE = 0.35 * PX, 5  # in photo pixels
RESERVES = [0, 3, 6, 9, 13]
STEP = 4  # only every 4th frame goes through the camera


def page(name, f):
    m = np.fromfile(CACHE / f"{name}.bin", np.uint8, N * N, offset=f * N * N).reshape(N, N)
    # undo the 90 degree rotation, like the video does
    a = np.rot90(np.where(m, 0, 255).astype(np.uint8), -1)
    a = np.pad(a, MARGIN, constant_values=255)
    return np.pad(a, 16, constant_values=235)  # whatever surrounds the video


def camera(img, seed):
    rng = np.random.default_rng(seed)
    up = 8
    big = cv2.resize(img, None, fx=up, fy=up, interpolation=cv2.INTER_NEAREST)
    s, size = big.shape[0], SIZE
    src = np.float32([[0, 0], [s, 0], [s, s], [0, s]])
    dst = src * size / s + rng.uniform(-0.07, 0.07, (4, 2)).astype(np.float32) * size
    big = cv2.GaussianBlur(big, (0, 0), s / size * 0.4)  # sensor pixel
    out = cv2.warpPerspective(big, cv2.getPerspectiveTransform(src, dst), (size, size), borderValue=200)
    out = cv2.GaussianBlur(out.astype(np.float32), (0, 0), BLUR)
    yy, xx = np.mgrid[0:size, 0:size] / size
    ang = rng.uniform(0, 2 * np.pi)
    light = 0.8 + 0.25 * (np.cos(ang) * xx + np.sin(ang) * yy)
    out = (out * 0.78 + 28) * light + rng.normal(0, NOISE, out.shape)
    return np.clip(out, 0, 255).astype(np.uint8)


def opencv(args):
    name, f = args
    img = cv2.resize(page(name, f), None, fx=PX, fy=PX, interpolation=cv2.INTER_NEAREST)
    det = cv2.QRCodeDetector()
    try:
        return int(det.detect(img)[0]), int(det.detectAndDecode(img)[0] == TEXTS[f])
    except cv2.error:
        return 0, 0


def zxing(args):
    name, f = args
    img = camera(page(name, f), f)
    found = zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.QRCode)
    return int(any(r.text == TEXTS[f] for r in found))


if __name__ == "__main__":
    out = {"frames": len(TEXTS), "wrong": json.loads((CACHE / "wrong.json").read_text())}
    with Pool(4) as p:
        for name in ["solid", "reserve_3"]:
            r = p.map(opencv, [(name, f) for f in range(len(TEXTS))], chunksize=16)
            out["opencv_solid" if name == "solid" else "opencv_pattern"] = {
                "found": sum(a for a, _ in r) / len(r),
                "read": sum(b for _, b in r) / len(r),
                "perFrame": "".join(str(b) for _, b in r),
            }
        sample = range(0, len(TEXTS), STEP)
        out["camera"] = {
            name: sum(p.map(zxing, [(name, f) for f in sample], chunksize=8)) / len(sample)
            for name in [f"reserve_{r}" for r in RESERVES]
        }
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/measured.json").write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps({k: v if not isinstance(v, dict) else {a: b for a, b in v.items() if a != "perFrame"} for k, v in out.items()}, indent=1))
