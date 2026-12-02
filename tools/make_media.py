#!/usr/bin/env python3
"""Turn project GIFs/screenshots into small WebP files for the site (needs Pillow).

    python tools/make_media.py SRC.gif public/media/name.webp [--width 560] [--max-frames 80]

GIFs become animated WebP (frames sub-sampled, resized); still images become a single WebP.
"""
import argparse
from pathlib import Path

from PIL import Image, ImageSequence


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("src", type=Path)
    ap.add_argument("dst", type=Path)
    ap.add_argument("--width", type=int, default=560)
    ap.add_argument("--max-frames", type=int, default=80)
    a = ap.parse_args()

    im = Image.open(a.src)
    n = getattr(im, "n_frames", 1)
    a.dst.parent.mkdir(parents=True, exist_ok=True)
    scale = min(1.0, a.width / im.width)
    size = (round(im.width * scale), round(im.height * scale))
    if n == 1:
        im.convert("RGB").resize(size, Image.LANCZOS).save(a.dst, "WEBP", quality=72, method=6)
        print(f"{a.dst}: still {size}, {a.dst.stat().st_size // 1024} KB")
        return
    step = max(1, -(-n // a.max_frames))  # ceil
    frames, durations = [], []
    for i, frame in enumerate(ImageSequence.Iterator(im)):
        d = frame.info.get("duration", 80) or 80
        if i % step:
            durations[-1] += d
            continue
        frames.append(frame.convert("RGB").resize(size, Image.LANCZOS))
        durations.append(d)
    frames[0].save(a.dst, "WEBP", save_all=True, append_images=frames[1:], duration=durations,
                   loop=0, quality=55, method=4)
    print(f"{a.dst}: {len(frames)}/{n} frames {size}, {a.dst.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
