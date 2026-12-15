"""Draws every pixel-art asset for Cubby. Run from the repo root:  python tools/make_art.py
Needs pillow (pip install pillow). Change a colour or a coordinate, rerun, and the whole app re-themes.

Everything is drawn at its native size (no anti-aliasing); the app scales it by whole numbers."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "renderer" / "assets" / "art"
OUT.mkdir(parents=True, exist_ok=True)
CUR = OUT          # where save() writes; themed art switches this per theme


def C(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# ── Palette: cocoa wood, cream paper, sage and peach ──
INK = C("1b1411")
BG = C("2a201d")
PANEL = C("3b2e2a")
RAISE = C("5a443b")
RAISE_L = C("7a5f52")
CREAM = C("fff1d6")
MUTED = C("cbb8a0")
BUTTER = C("ffd98a")
BUTTER_D = C("d9a94f")
PEACH = C("f4a582")
SAGE = C("9ad1a1")
SAGE_D = C("5f9c6c")
ROSE = C("e8837f")
SKY = C("8ec5e8")
LAV = C("b9a2e0")
WOOD = C("a9744a")
WOOD_L = C("c9966a")
WOOD_D = C("6e4528")
CAVITY = C("2d211b")
CAVITY_D = C("221813")
FUR = C("d9a066")
FUR_L = C("f0cf9f")
FUR_D = C("a8703f")
CLEAR = (0, 0, 0, 0)


# Each theme recolours the frames, wood and background. Icons, mascot and pets stay the same.
# bg panel raise raise_l | wood wood_l wood_d | accent accent_l accent_d (primary buttons)
THEMES = {
    "cocoa":    dict(BG="2a201d", PANEL="3b2e2a", RAISE="5a443b", RAISE_L="7a5f52", WOOD="a9744a", WOOD_L="c9966a", WOOD_D="6e4528", CAVITY="2d211b", CAVITY_D="221813", ACC="9ad1a1", ACC_L="c7ebcb", ACC_D="5f9c6c", DOT="33271f"),
    "matcha":   dict(BG="1f2a22", PANEL="2b3a30", RAISE="45604f", RAISE_L="628069", WOOD="b59a63", WOOD_L="d3bb86", WOOD_D="7a6538", CAVITY="1d2a21", CAVITY_D="15201a", ACC="ffd98a", ACC_L="ffecb8", ACC_D="d9a94f", DOT="27362c"),
    "sakura":   dict(BG="2d2025", PANEL="43303a", RAISE="6a4a58", RAISE_L="8c6676", WOOD="d99aa6", WOOD_L="efbac3", WOOD_D="9b5d6c", CAVITY="2f1f27", CAVITY_D="24171d", ACC="f4a582", ACC_L="fbcdb4", ACC_D="c9754f", DOT="3a2a32"),
    "midnight": dict(BG="191c2b", PANEL="262b42", RAISE="404a73", RAISE_L="5d6a9c", WOOD="7d7fb8", WOOD_L="a0a2d6", WOOD_D="50528a", CAVITY="1a1d30", CAVITY_D="12141f", ACC="b9a2e0", ACC_L="dacdf2", ACC_D="8670b8", DOT="22263a"),
}


def apply_theme(name):
    g = globals()
    for k, v in THEMES[name].items():
        g[k] = C(v) if k != "DOT" else C(v)
    g["SAGE"], g["SAGE_L"], g["SAGE_D"] = g["ACC"], g["ACC_L"], g["ACC_D"]


def new(w, h):
    return Image.new("RGBA", (w, h), CLEAR)


def rect(d, x0, y0, x1, y1, c):
    d.rectangle((x0, y0, x1, y1), fill=c)


def px(d, x, y, c):
    d.point((x, y), fill=c)


def blobs(d, shapes):
    """Ellipses whose outlines merge into one silhouette: all outlines first, then all fills."""
    for (x0, y0, x1, y1), _ in shapes:
        d.ellipse((x0, y0, x1, y1), fill=INK)
    for (x0, y0, x1, y1), fill in shapes:
        d.ellipse((x0 + 1, y0 + 1, x1 - 1, y1 - 1), fill=fill)


def save(im, name):
    im.save(CUR / name)


def ascii_art(rows, color, w=12, h=12):
    """Rows of '#' and '.' turned into a centred w×h mask image."""
    for r in rows:
        assert len(r) <= w, f"icon row too wide: {r!r}"
    assert len(rows) <= h, "icon too tall"
    im = new(w, h)
    ox = (w - max(len(r) for r in rows)) // 2
    oy = (h - len(rows)) // 2
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == "#":
                im.putpixel((ox + x, oy + y), color)
    return im


# ─────────────────────────────────────────────────────────
#  9-slice frames (16×16, slice 6)
# ─────────────────────────────────────────────────────────
def frame(fill, light, dark, outline=INK, inset=False):
    im = new(16, 16)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 15, 15), fill=outline)
    d.rectangle((1, 1, 14, 14), fill=fill)
    top, bottom = (dark, light) if inset else (light, dark)
    rect(d, 1, 1, 14, 2, top)
    rect(d, 1, 1, 2, 14, top)
    rect(d, 1, 13, 14, 14, bottom)
    rect(d, 13, 1, 14, 14, bottom)
    rect(d, 3, 3, 12, 12, fill)
    for x, y in ((0, 0), (15, 0), (0, 15), (15, 15)):
        px(d, x, y, CLEAR)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        px(d, x, y, outline)
    return im


def wood_cubby():
    """A cubbyhole: wooden rim around a dark hollow with a shadow along the top and left."""
    im = new(16, 16)
    d = ImageDraw.Draw(im)
    rect(d, 0, 0, 15, 15, INK)
    rect(d, 1, 1, 14, 14, WOOD)
    rect(d, 1, 1, 14, 1, WOOD_L)
    rect(d, 1, 1, 1, 14, WOOD_L)
    rect(d, 1, 14, 14, 14, WOOD_D)
    rect(d, 14, 1, 14, 14, WOOD_D)
    rect(d, 3, 3, 12, 12, INK)
    rect(d, 4, 4, 11, 11, CAVITY)
    rect(d, 4, 4, 11, 5, CAVITY_D)
    rect(d, 4, 4, 5, 11, CAVITY_D)
    for x, y in ((0, 0), (15, 0), (0, 15), (15, 15)):
        px(d, x, y, CLEAR)
    return im


CURNAME = "cocoa"


def make_frames():
    save(frame(PANEL, RAISE, BG), "panel.png")
    save(frame(BG, INK, RAISE, inset=True), "inset.png")
    save(frame(RAISE, RAISE_L, PANEL), "button.png")
    save(frame(C("6a5247"), C("8d7365"), PANEL), "button-hover.png")
    save(frame(SAGE, SAGE_L, SAGE_D), "button-primary.png")
    save(frame(SAGE_L, C("ffffff"), SAGE_D), "button-primary-hover.png")
    save(frame(PANEL, BG, RAISE, inset=True), "button-down.png")
    save(frame(SAGE_D, SAGE, SAGE_D, inset=True), "button-primary-down.png")
    save(frame(ROSE, C("f4aaa6"), C("b25a58")), "button-danger.png")
    save(frame(C("f09a96"), C("f9c2bf"), C("b25a58")), "button-danger-hover.png")
    save(frame(CREAM, C("ffffff"), MUTED), "plate.png")
    save(wood_cubby(), "cubby.png")

    tile = new(32, 32)           # a quilted pattern: soft diamonds and tiny stitches
    d = ImageDraw.Draw(tile)
    rect(d, 0, 0, 31, 31, BG)
    soft = C(THEMES[CURNAME]["DOT"])
    for cx, cy in ((8, 8), (24, 24)):
        for i in range(0, 5):
            for x, y in ((cx - i, cy - 4 + i), (cx + i, cy - 4 + i), (cx - i, cy + 4 - i), (cx + i, cy + 4 - i)):
                px(d, x, y, soft)
    for x, y in ((24, 8), (8, 24)):
        rect(d, x - 1, y, x + 1, y, soft); rect(d, x, y - 1, x, y + 1, soft)
    save(tile, "tile.png")


# ─────────────────────────────────────────────────────────
#  Icons (12×12 masks, drawn cream; the UI shows them at 2×)
# ─────────────────────────────────────────────────────────
ICONS = {
    "accounts": ["##########", "#...##...#", "#...##...#", "#...##...#", "##########", "#...##...#", "#...##...#", "#...##...#", "##########"],
    "games": ["..######..", ".########.", "##.####.##", "#.#.##.#.#", "##.####.##", ".########.", "..##..##.."],
    "history": ["..####..", ".#....#.", "#..#...#", "#..#...#", "#..###.#", "#......#", ".#....#.", "..####.."],
    "settings": ["....##....", ".#.####.#.", "..######..", "###....###", "###....###", "..######..", ".#.####.#.", "....##...."],
    "lock": ["..####..", ".#....#.", ".#....#.", "########", "########", "###..###", "###..###", "########"],
    "unlock": ["..####..", ".#....#.", ".#......", "########", "########", "###..###", "###..###", "########"],
    "play": ["#.......", "###.....", "#####...", "#######.", "########", "#######.", "#####...", "###.....", "#......."],
    "plus": ["...#...", "...#...", "...#...", "#######", "...#...", "...#...", "...#..."],
    "minus": ["#######"],
    "close": ["#.....#", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#...#.", "#.....#"],
    "minimize": ["########"],
    "maximize": ["########", "#......#", "#......#", "#......#", "#......#", "########"],
    "check": ["......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
    "search": ["..###....", ".#...#...", "#.....#..", "#.....#..", "#.....#..", ".#...#...", "..###.#..", "......###", ".......##"],
    "edit": ["......##", ".....###", "....###.", "...###..", "..###...", ".###....", "###.....", "##......"],
    "trash": ["..####..", "########", "..#..#..", ".#.##.#.", ".#.##.#.", ".#.##.#.", ".######."],
    "window": ["##########", "#.#......#", "##########", "#........#", "#........#", "#........#", "##########"],
    "refresh": ["..####..", ".#....#.", "#....###", "#.....#.", "#.......", ".#....#.", "..####.."],
    "warn": ["...##...", "...##...", "..####..", "..#..#..", ".##..##.", ".######.", "########"],
    "dots": ["#..#..#"],
    "volume": ["...#....", "..##..#.", "####...#", "####.#.#", "####.#.#", "####...#", "..##..#.", "...#...."],
    "mute": ["...#....", "..##.#.#", "####..#.", "####..#.", "####.#.#", "####....", "..##....", "...#...."],
    "key": ["..###...", ".#...#..", ".#...#..", "..###...", "...#....", "...##...", "...#....", "...##..."],
    "star": ["...##...", "...##...", "########", ".######.", "..####..", ".##..##.", ".#....#."],
}


def make_icons():
    for name, rows in ICONS.items():
        save(ascii_art(rows, CREAM), f"icon-{name}.png")


# ─────────────────────────────────────────────────────────
#  Mascot: Cubby the hamster (32×32 frames)
# ─────────────────────────────────────────────────────────
MASCOT_POSES = ["idle", "wave_a", "wave_b", "sleep_a", "sleep_b", "happy"]


def mascot(pose):
    im = new(32, 32)
    d = ImageDraw.Draw(im)
    sleep = pose.startswith("sleep")
    dy = 2 if sleep else 0
    breathe = 1 if pose == "sleep_b" else 0

    blobs(d, [((4, 2 + dy, 11, 9 + dy), FUR), ((20, 2 + dy, 27, 9 + dy), FUR)])         # ears
    px(d, 7, 5 + dy, ROSE); px(d, 8, 5 + dy, ROSE); px(d, 23, 5 + dy, ROSE); px(d, 24, 5 + dy, ROSE)
    blobs(d, [((6, 14 + dy - breathe, 25, 30), FUR), ((3, 5 + dy, 28, 23 + dy), FUR)])   # body + head
    blobs(d, [((10, 20 + dy, 21, 30), FUR_L)])                                          # belly
    # face
    if sleep:
        for cx in (10, 20):
            for x, y in ((cx, 13), (cx + 1, 14), (cx + 2, 14), (cx + 3, 13)):
                px(d, x, y + dy, INK)
    elif pose == "happy":
        for cx in (10, 20):
            for x, y in ((cx, 15), (cx + 1, 14), (cx + 2, 14), (cx + 3, 15)):
                px(d, x, y + dy, INK)
    else:
        for cx in (11, 20):
            rect(d, cx, 12, cx + 1, 15, INK)
            px(d, cx, 12, CREAM)
    rect(d, 7, 17 + dy, 9, 18 + dy, ROSE)      # cheeks
    rect(d, 22, 17 + dy, 24, 18 + dy, ROSE)
    rect(d, 15, 16 + dy, 16, 17 + dy, ROSE)    # nose
    if pose == "happy":
        rect(d, 14, 19 + dy, 17, 21 + dy, INK)
        rect(d, 15, 21 + dy, 16, 21 + dy, ROSE)
    else:
        px(d, 14, 19 + dy, INK); px(d, 15, 20 + dy, INK); px(d, 16, 20 + dy, INK); px(d, 17, 19 + dy, INK)
    # arms
    if pose in ("wave_a", "wave_b"):
        a = pose == "wave_a"
        blobs(d, [((2, 22, 8, 28), FUR)])
        blobs(d, [((23 + (0 if a else 1), 9 if a else 10, 29 + (0 if a else 1), 20 if a else 21), FUR)])
    elif pose == "happy":
        blobs(d, [((0, 12, 6, 22), FUR), ((25, 12, 31, 22), FUR)])
    else:
        blobs(d, [((2, 22 + dy, 8, 28), FUR), ((23, 22 + dy, 29, 28), FUR)])
    # feet
    blobs(d, [((8, 28, 14, 31), FUR_D), ((17, 28, 23, 31), FUR_D)])
    return im


def make_mascot():
    sheet = new(32 * len(MASCOT_POSES), 32)
    for i, p in enumerate(MASCOT_POSES):
        sheet.alpha_composite(mascot(p), (i * 32, 0))
    save(sheet, "mascot.png")


# ─────────────────────────────────────────────────────────
#  Default avatar (24×24) and app icon
# ─────────────────────────────────────────────────────────
# 8 comfy animal faces, 24×24 each, side by side on one sheet. Pet 1 doubles as the default avatar.
PETS = ["hamster", "cat", "frog", "bear", "bunny", "duck", "fox", "panda"]
PET_BG = ["f4d9b0", "cdd6e8", "c7ebcb", "e6c9a8", "f6d4e0", "fff0b8", "ffd2b5", "d9e6d2"]


def pet(kind):
    im = new(24, 24)
    d = ImageDraw.Draw(im)
    rect(d, 0, 0, 23, 23, C(PET_BG[PETS.index(kind)]))
    fur = {"hamster": FUR, "cat": C("b8bdc9"), "frog": C("8fd19e"), "bear": C("b07c4f"), "bunny": C("fdf3f0"),
           "duck": C("ffe27a"), "fox": C("f09a55"), "panda": C("fffaf0")}[kind]
    ear_in = ROSE
    head = (3, 6, 20, 21)
    if kind == "hamster":
        blobs(d, [((3, 3, 9, 9), fur), ((14, 3, 20, 9), fur)])
    elif kind == "bear":
        blobs(d, [((2, 3, 8, 9), fur), ((15, 3, 21, 9), fur)])
    elif kind == "panda":
        blobs(d, [((2, 3, 8, 9), INK), ((15, 3, 21, 9), INK)])
    elif kind in ("cat", "fox"):
        for pts in (((3, 9), (4, 1), (11, 6)), ((20, 9), (19, 1), (12, 6))):
            d.polygon(pts, fill=fur, outline=INK)
        for pts in (((5, 6), (5, 3), (8, 5)), ((18, 6), (18, 3), (15, 5))):
            d.polygon(pts, fill=ear_in if kind == "cat" else INK)
    elif kind == "bunny":
        blobs(d, [((5, 0, 10, 11), fur), ((13, 0, 18, 11), fur)])
        for x0 in (7, 15):
            rect(d, x0, 3, x0 + 1, 8, ear_in)
    elif kind == "frog":
        blobs(d, [((3, 3, 10, 10), fur), ((13, 3, 20, 10), fur)])
        head = (2, 8, 21, 21)
    elif kind == "duck":
        blobs(d, [((9, 2, 14, 7), fur)])
    blobs(d, [(head, fur)])
    if kind == "fox":
        blobs(d, [((5, 14, 18, 21), C("fff3e6"))])
    if kind == "panda":
        blobs(d, [((5, 10, 10, 16), INK), ((13, 10, 18, 16), INK)])
    # eyes
    if kind == "frog":
        for cx in (6, 15):
            rect(d, cx, 5, cx + 2, 7, INK); px(d, cx, 5, CREAM)
    else:
        for cx in (7, 15):
            rect(d, cx, 11, cx + 1, 13, INK)
            px(d, cx, 11, CREAM)
    # cheeks, nose, mouth
    if kind not in ("panda",):
        rect(d, 4, 15, 5, 16, ROSE); rect(d, 18, 15, 19, 16, ROSE)
    if kind == "duck":
        rect(d, 8, 14, 15, 18, INK); rect(d, 9, 15, 14, 17, C("ff9f43")); rect(d, 9, 15, 14, 15, C("ffc078"))
    else:
        rect(d, 11, 14, 12, 15, ROSE if kind not in ("fox", "panda", "bear") else INK)
        px(d, 10, 17, INK); px(d, 11, 18, INK); px(d, 12, 18, INK); px(d, 13, 17, INK)
    if kind == "cat":
        for y in (15, 17):
            rect(d, 0, y, 2, y, INK); rect(d, 21, y, 23, y, INK)
    return im


def make_pets():
    sheet = new(24 * len(PETS), 24)
    for i, k in enumerate(PETS):
        sheet.alpha_composite(pet(k), (i * 24, 0))
    save(sheet, "pets.png")
    save(pet("hamster"), "default-avatar.png")


# ─────────────────────────────────────────────────────────
#  Decor: little things for the shelf (16×16, shown at 4×)
# ─────────────────────────────────────────────────────────
def make_decor():
    GREEN = C("6fbf7f"); GREEN_D = C("3f8a55"); POT = C("d98a5c"); POT_D = C("a85f3a")
    # a potted succulent
    im = new(16, 16); d = ImageDraw.Draw(im)
    blobs(d, [((2, 3, 7, 9), GREEN), ((8, 3, 13, 9), GREEN), ((5, 1, 10, 8), GREEN_D)])
    rect(d, 3, 9, 12, 9, INK); rect(d, 3, 10, 12, 14, INK); rect(d, 4, 10, 11, 13, POT); rect(d, 4, 10, 11, 10, C("efa57a")); rect(d, 4, 13, 11, 13, POT_D)
    save(im, "decor-plant.png")
    # a steaming mug
    im = new(16, 16); d = ImageDraw.Draw(im)
    rect(d, 3, 6, 11, 14, INK); rect(d, 4, 7, 10, 13, CREAM); rect(d, 4, 12, 10, 13, MUTED); rect(d, 4, 7, 10, 8, PEACH)
    rect(d, 11, 8, 13, 12, INK); rect(d, 12, 9, 12, 11, CREAM)
    for x, y in ((5, 3), (6, 2), (5, 1), (8, 4), (9, 3), (8, 2)):
        px(d, x, y, MUTED)
    save(im, "decor-mug.png")
    # a book stack
    im = new(16, 16); d = ImageDraw.Draw(im)
    for (y0, col) in ((10, ROSE), (6, SKY), (2, BUTTER)):
        rect(d, 1, y0, 14, y0 + 3, INK); rect(d, 2, y0 + 1, 13, y0 + 2, col); rect(d, 12, y0 + 1, 13, y0 + 2, CREAM)
    rect(d, 1, 14, 14, 14, INK)
    save(im, "decor-books.png")
    # a little lamp
    im = new(16, 16); d = ImageDraw.Draw(im)
    d.polygon(((3, 8), (5, 1), (10, 1), (12, 8)), fill=BUTTER, outline=INK)
    rect(d, 4, 3, 5, 6, C("fff2c4")); rect(d, 7, 8, 8, 12, INK); rect(d, 4, 12, 11, 14, INK); rect(d, 5, 13, 10, 13, WOOD)
    save(im, "decor-lamp.png")
    # sparkle (9×9)
    im = new(9, 9); d = ImageDraw.Draw(im)
    rect(d, 4, 0, 4, 8, BUTTER); rect(d, 0, 4, 8, 4, BUTTER); rect(d, 3, 3, 5, 5, CREAM)
    save(im, "sparkle.png")


def make_app_icon():
    base = new(128, 128)
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((0, 0, 127, 127), radius=22, fill=INK)
    d.rounded_rectangle((4, 4, 123, 123), radius=19, fill=WOOD)
    d.rounded_rectangle((4, 4, 123, 40), radius=19, fill=WOOD_L)
    rect(d, 4, 24, 123, 60, WOOD)
    d.rounded_rectangle((16, 16, 111, 111), radius=10, fill=INK)
    d.rounded_rectangle((19, 19, 108, 108), radius=8, fill=CAVITY)
    rect(d, 19, 19, 108, 30, CAVITY_D)
    rect(d, 19, 19, 30, 108, CAVITY_D)
    big = mascot("idle").resize((96, 96), Image.NEAREST)
    base.alpha_composite(big, (16, 18))
    save(base, "icon.png")
    base.resize((256, 256), Image.NEAREST).save(OUT / "icon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])


if __name__ == "__main__":
    import shutil
    for old in OUT.glob("*.png"):                      # frames now live in themes/<name>/
        if old.stem in ("panel", "inset", "plate", "cubby", "tile") or old.stem.startswith("button"):
            old.unlink()
    for name in THEMES:
        apply_theme(name)
        CURNAME = name
        CUR = OUT / "themes" / name
        CUR.mkdir(parents=True, exist_ok=True)
        make_frames()
    apply_theme("cocoa")
    CUR = OUT
    make_icons()
    make_mascot()
    make_pets()
    make_decor()
    make_app_icon()
    print("art written to", OUT)
