"""Shared photo coverage derived from the template decoration's alpha channel."""
from functools import lru_cache
from pathlib import Path
from PIL import Image


@lru_cache(maxsize=2)
def _read_mask(filename, modified_ns):
    with Image.open(filename) as source:
        mask = source.convert('RGBA')
    if mask.size != (1080, 1920):
        mask = mask.resize((1080, 1920), Image.Resampling.LANCZOS)
    alpha = mask.getchannel('A')
    # Exported PNGs have a 1–3px antialias fringe around the outer canvas.
    # Only seal that fringe where the adjacent interior is fully opaque.
    for y in range(1920):
        for x in (0, 1, 2, 1077, 1078, 1079):
            if alpha.getpixel((min(1076, max(3, x)), min(1916, max(3, y)))) == 255:
                alpha.putpixel((x, y), 255)
    for y in (0, 1, 2, 1917, 1918, 1919):
        for x in range(1080):
            if alpha.getpixel((min(1076, max(3, x)), min(1916, max(3, y)))) == 255:
                alpha.putpixel((x, y), 255)
    mask.putalpha(alpha)
    # Even partially transparent gradient pixels must remain covered by the photo.
    box = alpha.point(lambda a: 255 if a < 255 else 0).getbbox()
    return mask, box


@lru_cache(maxsize=64)
def _bounds(filename, modified_ns):
    # Metadata requests only need four numbers, not 19 full-size RGBA layers.
    return _read_mask(filename, modified_ns)[1]


def template_background(cfg, root, *, bounds_only=False):
    filename = Path(root) / cfg.get('bg_img', '')
    try:
        key = (str(filename), filename.stat().st_mtime_ns)
        mask, box = (None, _bounds(*key)) if bounds_only else _read_mask(*key)
    except (OSError, ValueError):
        return None, None
    if box is None:
        return mask, None
    x, y, right, bottom = box
    return mask, dict(x=x, y=y, width=right-x, height=bottom-y,
                      allow_shrink=cfg.get('allow_background_shrink', False))
