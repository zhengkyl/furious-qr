"""Scan the QR codes straight out of the finished MP4.

Usage: python3 tools/check_video.py out/bad_apple_qr.mp4 [--phone]
--phone shrinks the frame and blurs it first, like a camera pointed at a screen.
"""
import subprocess, sys, collections
import cv2, zxingcpp

path = sys.argv[1]
phone = "--phone" in sys.argv
cap = cv2.VideoCapture(path)
fps = cap.get(cv2.CAP_PROP_FPS)
total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
print(f"{total / fps:.1f}s at {fps:.0f} fps")
seen, hits = collections.OrderedDict(), collections.Counter()
step = max(1, round(fps / 5))
f = 0
while True:
    ok = cap.grab()
    if not ok:
        break
    # the middle of each 5 fps picture, for the scenes made of playing frames
    if f % step == step // 2:
        _, img = cap.retrieve()
        if phone:
            img = cv2.GaussianBlur(cv2.resize(img, None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA), (0, 0), 1.6)
        r = zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.QRCode)
        sec = int(f / fps)
        hits[sec] += bool(r)
        for x in r:
            seen.setdefault(x.text, []).append(f / fps)
    f += 1
bar = "".join("#" if hits[s] == 5 else "+" if hits[s] else "." for s in range(total // round(fps)))
for i in range(0, len(bar), 60):
    print(f"{i:4}s {bar[i:i + 60]}")
for t, at in seen.items():
    print(f"{at[0]:7.1f}s to {at[-1]:6.1f}s  x{len(at):<4} {t}")
