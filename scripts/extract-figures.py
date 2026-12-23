#!/usr/bin/env python3
"""Crop source figures from rendered official page images.

Coordinates are PDF points (top-left origin) and are converted using each
rendered page's dimensions. Outputs WebP files into content/assets and the
public content-asset directory.

Usage: python3 scripts/extract-figures.py [exam-id ...]
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PAGE_ROOT = ROOT / "content" / "raw" / "pages"
ASSET_DIR = ROOT / "content" / "assets"
PUBLIC_DIR = ROOT / "public" / "assets" / "content"

# exam id -> asset slug -> (exam page, (left, top, right, bottom) in PDF points)
FIGURES: dict[str, dict[str, tuple[int, tuple[int, int, int, int]]]] = {
    "mat-a-635-2026-f1": {
        "figura-1": (4, (289, 202, 540, 358)),
        "figura-2": (5, (185, 65, 440, 222)),
        "figura-3": (6, (420, 390, 540, 575)),
        "figura-4": (7, (195, 310, 440, 480)),
        "figura-5": (9, (160, 140, 445, 298)),
        "figura-6": (12, (200, 145, 435, 269)),
    },
    "mat-a-635-2026-f2": {
        "figura-1": (7, (183, 97, 400, 370)),
        "figura-2": (8, (205, 95, 392, 275)),
        "figura-3": (9, (188, 125, 422, 340)),
        "figura-4": (10, (236, 326, 409, 561)),
        "figura-5": (11, (188, 116, 400, 328)),
        "figura-6": (12, (199, 120, 403, 362)),
    },
}


def main() -> None:
    selected = sys.argv[1:] or sorted(FIGURES)
    unknown = [exam_id for exam_id in selected if exam_id not in FIGURES]
    if unknown:
        raise SystemExit(f"Unknown exam id(s): {', '.join(unknown)}")

    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

    for exam_id in selected:
        page_dir = PAGE_ROOT / f"{exam_id}-exam"
        for slug, (page, box) in FIGURES[exam_id].items():
            source = page_dir / f"page-{page}.webp"
            if not source.exists():
                raise SystemExit(f"Missing rendered page: {source}. Run npm run content:extract first.")
            image = Image.open(source).convert("RGB")
            sx = image.width / 595.28
            sy = image.height / 841.89
            pixel_box = tuple(round(value * (sx if index % 2 == 0 else sy)) for index, value in enumerate(box))
            cropped = image.crop(pixel_box)
            target = ASSET_DIR / f"{exam_id}-{slug}.webp"
            cropped.save(target, "WEBP", quality=92, method=6)
            shutil.copy2(target, PUBLIC_DIR / target.name)
            print(f"{target.relative_to(ROOT)} {cropped.width}x{cropped.height}")


if __name__ == "__main__":
    main()
