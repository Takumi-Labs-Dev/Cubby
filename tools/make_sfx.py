"""Synthesises every Cubby sound. Run from the repo root:  python tools/make_sfx.py
Needs numpy (pip install numpy). Change a note or a decay, rerun, and the whole app sounds different.

Everything is soft on purpose: marimba plucks, wooden knocks, a drawer sliding. All sounds stay under ~0.8 s."""
import wave
from pathlib import Path
import numpy as np

OUT = Path(__file__).resolve().parent.parent / "renderer" / "assets" / "sounds"
OUT.mkdir(parents=True, exist_ok=True)
RATE = 32000
rng = np.random.default_rng(7)


def t(sec):
    return np.arange(int(RATE * sec)) / RATE


def pluck(freq, sec, decay=14.0, bend=0.0):
    """Soft marimba-like note."""
    x = t(sec)
    f = freq * (1 + bend * x / sec)
    ph = 2 * np.pi * np.cumsum(f) / RATE
    body = np.sin(ph) + 0.25 * np.sin(2 * ph) * np.exp(-x * 30) + 0.08 * np.sin(3 * ph) * np.exp(-x * 50)
    attack = np.minimum(1, x / 0.006)
    release = np.minimum(1, (sec - x) / 0.02)
    return body * attack * release * np.exp(-x * decay)


def seq(notes, gap):
    total = max(int(RATE * gap * i) + len(n) for i, n in enumerate(notes))
    out = np.zeros(total)
    for i, n in enumerate(notes):
        s = int(RATE * gap * i)
        out[s:s + len(n)] += n
    return out


def soften(sig, k=6):
    return np.convolve(sig, np.ones(k) / k, mode="same")


def knock(sec=0.05, f=240):
    x = t(sec)
    return (soften(rng.standard_normal(len(x)), 12) * 0.9 + np.sin(2 * np.pi * f * x)) * np.exp(-x * 120)


def mix(base, extra, at=0.0, gain=1.0):
    s = int(RATE * at)
    out = np.zeros(max(len(base), s + len(extra)))
    out[:len(base)] += base
    out[s:s + len(extra)] += extra * gain
    return out


def save(name, sig, peak):
    sig = sig / np.max(np.abs(sig)) * peak
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((sig * 32767).astype("<i2").tobytes())


C5, D5, E5, F5, G5, A5, B5 = 523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77
C6, D6, E6, G6 = 1046.5, 1174.7, 1318.5, 1568.0

save("hover", pluck(C6 * 1.2, 0.04, 90), 0.10)                                  # a tiny wooden tick
save("tap", mix(pluck(392, 0.09, 45), knock(0.05), 0, 1.2), 0.42)               # button press
save("select", pluck(A5, 0.1, 35, bend=0.25), 0.30)                             # pick a tab, a chip, a colour
save("on", seq([pluck(E5, 0.12, 24), pluck(A5, 0.2, 18)], 0.05), 0.36)
save("off", seq([pluck(A5, 0.12, 24), pluck(E5, 0.2, 18)], 0.05), 0.36)
save("open", seq([pluck(D5, 0.14, 20), pluck(A5, 0.2, 16)], 0.045), 0.30)       # a window or dialog opens
typ = pluck(1000, 0.03, 120) * 0.3
typ += knock(0.03, 300)[:len(typ)] * 0.6
save("type", typ, 0.22)                                                         # a key in a text box

# pop: a new account or game lands in its cubby (a bubble, then a soft knock)
pop = pluck(C6, 0.12, 22, bend=0.6)
pop = mix(pop, pluck(G6, 0.2, 14), 0.07, 0.7)
save("pop", mix(pop, knock(0.06, 180), 0.0, 0.6), 0.38)

# launch: a drawer slides open, then three rising notes
x = t(0.28)
slide = soften(rng.standard_normal(len(x)), 24) * np.sin(np.pi * x / 0.28) ** 2 * 0.5
launch = seq([pluck(G5, 0.22, 12), pluck(C6, 0.3, 10), pluck(E6, 0.42, 8)], 0.09)
save("launch", mix(launch, slide, 0.0, 0.8), 0.42)

save("error", soften(knock(0.2, 130), 10) * 2.0 + pluck(196, 0.2, 14, bend=-0.4) * 0.7, 0.40)   # a muffled "bonk"
save("lock", seq([pluck(G5, 0.12, 24), pluck(C5, 0.25, 12)], 0.06), 0.34)                       # key turns, drawer shuts
save("unlock", seq([pluck(C5, 0.12, 24), pluck(G5, 0.14, 20), pluck(C6, 0.3, 10)], 0.06), 0.36)
poof = soften(rng.standard_normal(int(RATE * 0.3)), 14) * np.exp(-t(0.3) * 14)
save("remove", mix(poof * 0.8, pluck(E5, 0.25, 12, bend=-0.3), 0.0, 0.6), 0.36)                # a soft poof

print("sounds written to", OUT)
