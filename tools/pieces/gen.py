#!/usr/bin/env python3
"""Generate Picasso-style single-line chess pieces as SVG.

Each piece is one continuous pen stroke that wanders: the contour is drawn,
then the pen doubles back through the body to add the interior marks (base
band, collar, eye) without ever lifting. A few pieces get a second, shorter
stroke for the cubist tell — the knight's mane echo, the king's floating
cross, the queen's displaced eye.

Design rules, in order of importance:
  1. It must read as the piece at 34px on a phone. Silhouette first.
  2. It must look drawn, not plotted: Catmull-Rom through hand-placed points
     with a small seeded wobble, round caps, uneven curvature.
  3. One line. The contour and the interior marks are the same stroke; the
     interior is just the part where the pen doubles back.

Two inks, one drawing:
  * white is the line alone, drawn on the glass in dark ink.
  * black is the same line flooded with ink; the interior marks are then
    scratched back out in the light of the glass. No halo, no sticker edge.

Output: public/pieces/<color><type>.svg, 72x72 viewBox, pathLength=100 on
every path so the client can animate a draw-on without measuring anything.
"""
from __future__ import annotations

import random
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "public" / "pieces"

BOX = 72.0


# ---------- geometry ----------

def catmull_rom(pts, tension=1.0):
    """Catmull-Rom through pts -> cubic bezier path data."""
    n = len(pts)
    if n < 2:
        return ""
    if n == 2:
        return f"M{pts[0][0]:.2f} {pts[0][1]:.2f} L{pts[1][0]:.2f} {pts[1][1]:.2f}"
    p = [pts[0]] + list(pts) + [pts[-1]]
    out = [f"M{p[1][0]:.2f} {p[1][1]:.2f}"]
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6 * tension, p1[1] + (p2[1] - p0[1]) / 6 * tension)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6 * tension, p2[1] - (p3[1] - p1[1]) / 6 * tension)
        out.append(f"C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {p2[0]:.2f} {p2[1]:.2f}")
    return " ".join(out)


def wobble(pts, amount, seed):
    """Nudge interior points so the line is not mechanically even."""
    rng = random.Random(seed)
    out = []
    for i, (x, y) in enumerate(pts):
        if i == 0:
            out.append((x, y))
            continue
        out.append((x + rng.uniform(-amount, amount), y + rng.uniform(-amount, amount)))
    return out


# ---------- the drawings ----------
# "o" is the contour, "i" is the pen doubling back through the body.
# Coordinates in a 72x72 box: foot at y=63, crown near y=11.

PAWN = {
    "o": [
        (20, 63), (52, 63),            # foot
        (50, 57), (46, 53),            # up the base
        (41, 50),                      # the collar, right lip
        (42, 45),                      # neck
        (47, 39), (47, 31), (43, 24),  # head, right side
        (36, 20), (29, 23),            # crown of the head
        (25, 30), (26, 39),            # head, left side
        (30, 45),                      # neck
        (31, 50),                      # the collar, left lip
        (26, 53), (22, 57), (20, 63),  # down the base, close the foot
    ],
    "i": [(31, 46), (36, 44), (41, 46)],   # the collar
}

ROOK = {
    "o": [
        (19, 63), (53, 63),
        (51, 57), (48, 53),
        (47, 30),                      # right wall
        (45, 25),                      # collar
        (44, 14), (40, 13), (39, 20),  # first battlement
        (35, 20), (34, 13), (31, 13),  # second
        (30, 20), (26, 20), (25, 13),  # third
        (21, 14), (22, 25),
        (23, 30), (23, 53),            # left wall
        (21, 57), (19, 63),
    ],
    "i": [(30, 29), (36, 28), (42, 29)],   # the collar band
}

KNIGHT = {
    "o": [
        (20, 63), (53, 63),            # the plinth, left to right
        (52, 57),                      # up its right side
        (55, 47), (53, 35),            # back of the neck, the mane
        (48, 25), (44, 19),            # up to the poll
        (40, 12), (37, 19),            # the ear
        (33, 17), (29, 21),            # forehead
        (24, 24), (20, 27),            # the nose
        (21, 32), (26, 33),            # mouth
        (29, 40), (32, 48),            # throat, chest
        (35, 55), (34, 58),            # front of the neck
        (24, 57),                      # back along the plinth top
        (20, 63),                      # close
    ],
    "i": [(30, 26), (34, 27), (38, 25)],   # the eye
}

BISHOP = {
    "o": [
        (20, 63), (52, 63),
        (50, 57), (45, 53),
        (41, 48),                      # collar
        (46, 42), (48, 34), (44, 25),  # right of the mitre
        (39, 18), (36, 10),            # to the point
        (33, 18), (28, 25),            # left of the mitre
        (25, 34), (27, 42),
        (31, 48), (27, 53),
        (22, 57), (20, 63),
    ],
    "i": [(36, 25), (38, 32)],             # the slit
}

QUEEN = {
    "o": [
        (19, 63), (53, 63),
        (51, 57), (46, 53),
        (43, 47),                      # collar
        (46, 41), (46, 35),            # right of the body
        (49, 26),                      # to the right horn
        (53, 15), (48, 18), (46, 24),  # crown point 1
        (44, 17), (42, 11), (40, 17),  # crown point 2
        (38, 24),                      # valley
        (36, 12), (34, 24),            # crown point 3 (centre)
        (32, 17), (30, 11), (28, 17),  # crown point 4
        (26, 24), (24, 18), (19, 15),  # crown point 5
        (23, 26), (26, 35),            # down the left of the body
        (26, 41), (29, 47),
        (26, 53), (21, 57), (19, 63),
    ],
    "i": [(30, 36), (36, 35), (42, 36)],   # the girdle
}

KING = {
    "o": [
        (19, 63), (53, 63),
        (51, 57), (46, 53),
        (43, 47),
        (46, 41), (46, 34),
        (48, 27),                      # right shoulder
        (44, 22), (40, 24),            # right of the crown band
        (36, 20), (32, 24),            # crown band, centre
        (28, 22), (24, 27),            # left shoulder
        (26, 34), (26, 41),
        (29, 47), (26, 53), (21, 57), (19, 63),
    ],
    "i": [(29, 25), (36, 24), (43, 25)],   # the crown band
}

DETAILS = {
    # second strokes: the cubist tells
    "k": [[(36, 4), (36, 19)], [(30, 8), (42, 8)]],   # the cross, floating
    "q": [[(31, 30), (35, 32), (39, 30)]],             # the displaced eye
    "n": [[(48, 33), (51, 43)]],                       # the mane, echoed
}

PIECES = {"p": PAWN, "r": ROOK, "n": KNIGHT, "b": BISHOP, "q": QUEEN, "k": KING}


# ---------- paint ----------

DARK = "#14161a"     # the ink
LIGHT = "#efe8d8"    # the light of the glass, for marks scratched into ink


def build(color: str, kind: str) -> str:
    seed = (sum(ord(ch) for ch in kind) * 31 + (0 if color == "w" else 977)) & 0xFFFF
    piece = PIECES[kind]

    d_out = catmull_rom(wobble(piece["o"], 0.85, seed))
    d_in = catmull_rom(wobble(piece["i"], 0.7, seed + 5))

    if color == "w":
        out_paint = f'fill="none" stroke="{DARK}" stroke-width="2.7"'
        in_paint = f'fill="none" stroke="{DARK}" stroke-width="2.3"'
        det_paint = f'fill="none" stroke="{DARK}" stroke-width="2.2"'
    else:
        # the silhouette is solid ink; the doubled-back marks are light
        out_paint = f'fill="{DARK}" stroke="{DARK}" stroke-width="2.2"'
        in_paint = f'fill="none" stroke="{LIGHT}" stroke-width="1.9" stroke-opacity="0.92"'
        det_paint = f'fill="none" stroke="{LIGHT}" stroke-width="1.9" stroke-opacity="0.92"'

    paths = [
        f'<path class="s" d="{d_out}" pathLength="100" {out_paint} '
        f'stroke-linecap="round" stroke-linejoin="round"/>',
        f'<path class="d" d="{d_in}" pathLength="100" {in_paint} '
        f'stroke-linecap="round" stroke-linejoin="round"/>',
    ]
    for i, det in enumerate(DETAILS.get(kind, [])):
        d = catmull_rom(wobble(det, 0.4, seed + 13 * (i + 1)))
        paths.append(
            f'<path class="d" d="{d}" pathLength="100" {det_paint} '
            f'stroke-linecap="round" stroke-linejoin="round"/>'
        )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {BOX:.0f} {BOX:.0f}">'
        + "".join(paths)
        + "</svg>\n"
    )


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for color in ("w", "b"):
        for kind in PIECES:
            (OUT / f"{color}{kind}.svg").write_text(build(color, kind))
    print(f"wrote {len(PIECES) * 2} pieces to {OUT}")


if __name__ == "__main__":
    main()
