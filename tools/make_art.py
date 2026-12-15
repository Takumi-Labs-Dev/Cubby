"""Draws every pixel-art asset for Cubby. Run from the repo root:  python tools/make_art.py
Needs pillow (pip install pillow). Change a colour or a coordinate, rerun, and the whole app re-themes.

Everything is drawn at its native size (no anti-aliasing); the app scales it by whole numbers."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "renderer" / "assets" / "art"
OUT.mkdir(parents=True, exist_ok=True)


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
    im.save(OUT / name)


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


def make_frames():
    save(frame(PANEL, RAISE, BG), "panel.png")
    save(frame(BG, C("17100e"), RAISE, inset=True), "inset.png")
    save(frame(RAISE, RAISE_L, PANEL), "button.png")
    save(frame(C("6a5247"), C("8d7365"), PANEL), "button-hover.png")
    save(frame(SAGE, C("c7ebcb"), SAGE_D), "button-primary.png")
    save(frame(C("b0e0b6"), C("d8f3db"), SAGE_D), "button-primary-hover.png")
    save(frame(PANEL, BG, RAISE, inset=True), "button-down.png")
    save(frame(SAGE_D, SAGE, C("48795a"), inset=True), "button-primary-down.png")
    save(frame(ROSE, C("f4aaa6"), C("b25a58")), "button-danger.png")
    save(frame(C("f09a96"), C("f9c2bf"), C("b25a58")), "button-danger-hover.png")
    save(frame(CREAM, C("ffffff"), MUTED), "plate.png")
    save(wood_cubby(), "cubby.png")

    tile = new(16, 16)
    d = ImageDraw.Draw(tile)
    rect(d, 0, 0, 15, 15, BG)
    for x, y in ((3, 3), (11, 9), (6, 13)):
        px(d, x, y, C("33271f"))
    px(d, 12, 2, C("382b24"))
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
def make_default_avatar():
    im = new(24, 24)
    d = ImageDraw.Draw(im)
    rect(d, 0, 0, 23, 23, RAISE)
    blobs(d, [((7, 3, 16, 12), MUTED), ((3, 14, 20, 30), MUTED)])
    save(im, "default-avatar.png")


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
    make_frames()
    make_icons()
    make_mascot()
    make_default_avatar()
    make_app_icon()
    print("art written to", OUT)
