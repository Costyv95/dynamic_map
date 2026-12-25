"""The picture that goes with a question about a new device: the map from above with a letter on each thing it could be."""
from __future__ import annotations

import io
import json
import os

SIZE, ROUND_M, RADIUS = 900, 1.2, 30    # the picture's longest side, the least shown around a thing, a letter's disc


def frame(points, box, room=1.0):
    """[left, top, right, bottom] around the points with `room` to spare, nearly square, inside `box`."""
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    half = max(max(xs) - min(xs), max(ys) - min(ys)) / 2 + room
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    return [max(box[0], cx - half), max(box[1], cy - half), min(box[2], cx + half), min(box[3], cy + half)]


def draw(data_dir, floors, candidates):
    """JPEG bytes, or None when the floor has no picture yet. Letters follow the candidates' order; one floor is shown, the first one's."""
    from PIL import Image, ImageDraw, ImageFont

    if not candidates:
        return None
    floor = next(f for f in floors if f.number == candidates[0]["floor"])
    marks = [(chr(65 + i), floor.at(o)) for i, c in enumerate(candidates) if (o := floor.find(c["id"]))]
    try:
        with open(os.path.join(data_dir, f"above_floor{floor.number}_lights.json"), encoding="utf-8") as fh:
            box = json.load(fh)["box"]
        with Image.open(os.path.join(data_dir, f"above_floor{floor.number}_color.webp")) as img:
            image = Image.new("RGB", img.size, "#e8e6e1")
            rgba = img.convert("RGBA")
            image.paste(rgba, mask=rgba.getchannel("A"))
    except (OSError, ValueError, KeyError):
        return None
    per = image.width / (box["w"] * floor.scale)     # pixels per metre
    spot = lambda p: ((p[0] - box["x"] * floor.scale) * per, (p[1] - box["y"] * floor.scale) * per)
    left, top, right, bottom = frame([spot(p) for _, p in marks], [0, 0, *image.size], ROUND_M * per)
    grow = SIZE / max(right - left, bottom - top)
    image = image.crop((round(left), round(top), round(right), round(bottom))).resize((round((right - left) * grow), round((bottom - top) * grow)))
    pen, font = ImageDraw.Draw(image), ImageFont.load_default(RADIUS * 1.3)
    for letter, p in marks:
        x, y = (spot(p)[0] - left) * grow, (spot(p)[1] - top) * grow
        pen.ellipse([x - RADIUS, y - RADIUS, x + RADIUS, y + RADIUS], fill="#0b63ce", outline="white", width=4)
        pen.text((x, y), letter, fill="white", font=font, anchor="mm")
    out = io.BytesIO()
    image.save(out, "JPEG", quality=85)
    return out.getvalue()
