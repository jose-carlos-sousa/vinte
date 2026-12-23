#!/usr/bin/env python3
"""Crop a figure from a rendered PDF page image.

Usage:
  python3 scripts/crop-figure.py <document-id> <page> <x0> <y0> <x1> <y1> <asset-id>

Coordinates are PDF points (top-left origin on an A4 page) and are scaled
using the rendered page dimensions. Output is written to content/assets and
public/assets/content.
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


def main() -> None:
    if len(sys.argv) != 8:
        raise SystemExit(
            "Usage: python3 scripts/crop-figure.py <document-id> <page> <x0> <y0> <x1> <y1> <asset-id>"
        )
    doc_id, page_arg, x0_arg, y0_arg, x1_arg, y1_arg, asset_id = sys.argv[1:]
    page = int(page_arg)
    box = tuple(float(value) for value in (x0_arg, y0_arg, x1_arg, y1_arg))
    if not asset_id.endswith(".webp"):
        asset_id += ".webp"
    source = PAGE_ROOT / doc_id / f"page-{page}.webp"
    if not source.exists():
        raise SystemExit(f"Missing rendered page: {source}. Run npm run content:extract -- --images --only={doc_id} first.")
    image = Image.open(source).convert("RGB")
    sx = image.width / 595.28
    sy = image.height / 841.89
    pixel_box = (
        round(box[0] * sx),
        round(box[1] * sy),
        round(box[2] * sx),
        round(box[3] * sy),
    )
    if pixel_box[2] <= pixel_box[0] or pixel_box[3] <= pixel_box[1]:
        raise SystemExit(f"Invalid crop box: {box}")
    cropped = image.crop(pixel_box)
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    target = ASSET_DIR / asset_id
    cropped.save(target, "WEBP", quality=92, method=6)
    shutil.copy2(target, PUBLIC_DIR / asset_id)
    print(f"{target.relative_to(ROOT)} {cropped.width}x{cropped.height}")


if __name__ == "__main__":
    main()
