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
# tap: a soft bubble "bloop" with a tiny wooden tok under it. Rounder and quieter than a plain click.
x = t(0.11)
bloop = np.sin(2 * np.pi * np.cumsum(420 + 520 * (1 - np.exp(-x * 40))) / RATE) * np.exp(-x * 38) * np.minimum(1, x / 0.004)
bloop += 0.25 * np.sin(2 * np.pi * np.cumsum(840 + 1040 * (1 - np.exp(-x * 40))) / RATE) * np.exp(-x * 60)
save("tap", mix(bloop, knock(0.03, 170), 0.0, 0.35), 0.40)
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



# ── Ambient: a slow lo-fi loop. Warm pad chords, sparse music-box notes, soft vinyl dust. Loops without a seam. ──
def ambient():
    rg = np.random.default_rng(11)
    seg, tail = 6.0, 2.0
    n = int(RATE * seg * 4)
    buf = np.zeros(n + int(RATE * tail))
    chords = [                                        # Fmaj7, Em7, Dm7, Cmaj7: a gentle walk down
        [174.61, 220.0, 261.63, 329.63],
        [164.81, 196.0, 246.94, 293.66],
        [146.83, 174.61, 220.0, 261.63],
        [130.81, 164.81, 196.0, 246.94],
    ]
    for ci, ch in enumerate(chords):
        start = int(RATE * seg * ci)
        x = t(seg + tail)
        env = np.minimum(1, x / 1.8) ** 2 * np.minimum(1, (seg + tail - x) / 2.0) ** 2
        pad = np.zeros(len(x))
        for f in ch:
            for det in (-0.9, 0.0, 1.1):              # three slightly detuned voices make it wide and warm
                ph = 2 * np.pi * (f + det * 0.35) * x + rg.uniform(0, 6.28)
                pad += (np.sin(ph) + 0.18 * np.sin(2 * ph)) * (0.55 if det == 0 else 0.35)
        pad *= 1 + 0.12 * np.sin(2 * np.pi * 0.17 * x + ci)      # slow breathing
        bass = np.sin(2 * np.pi * (ch[0] / 2) * x) * 0.9
        buf[start:start + len(x)] += (pad * 0.11 + bass * 0.16) * env
        k = 0.0                                       # music box notes, picked from the chord
        while k < seg:
            f = rg.choice(ch) * rg.choice([2, 4])
            note = pluck(f, 2.4, rg.uniform(2.2, 3.5))
            note[:int(RATE * 1.2)] += 0.12 * pluck(f * 2.76, 1.2, 7)
            s0 = start + int(RATE * k)
            buf[s0:s0 + len(note)] += note * rg.uniform(0.05, 0.11)
            k += rg.choice([0.75, 1.5, 1.5, 2.25])
    # vinyl dust: very sparse soft ticks plus a faint hiss
    dust = np.zeros(len(buf))
    for i in rg.integers(0, len(buf) - 400, int(seg * 4 * 5)):
        dust[i:i + 3] += rg.uniform(0.15, 0.5) * rg.choice([-1, 1])
    buf += soften(dust, 5) * 0.06 + soften(rg.standard_normal(len(buf)), 20) * 0.003
    loop = buf[:n].copy()
    loop[:len(buf) - n] += buf[n:]                    # fold the tail onto the start: no click at the seam
    wrapped = np.concatenate([loop[-8:], loop, loop[:8]])   # smooth across the seam too
    return soften(wrapped, 4)[8:-8]


save("ambient", ambient(), 0.5)

print("sounds written to", OUT)
