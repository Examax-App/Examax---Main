"""
The short's soundtrack and sound effects, synthesised from scratch like the
launch film's (compose.py, whose instruments and effects this reuses), so
every sound in it is Examax's own.

    python3 remotion/audio/short.py            # needs numpy + scipy

Writes 48 kHz stereo WAVs into remotion/public/short/:

    music.wav     90 s, 120 BPM (a bar is 2 s, 60 frames), D major
    click.wav, key-1..3.wav, pop.wav, whoosh.wav, success.wav   as the film's
    tick.wav      a soft high tick for a list item checking off

Energetic but warm: IV – V – iii – vi (G – A – F♯m – Bm), an electric piano
on the offbeats, a sung-sounding formant lead, and a four-on-the-floor that
drops out for the progress section and builds back for the close. The
sections sit on the short's scene cuts (components/short-film/timeline.ts):

    bars  0–1    0–4 s   intro: pad opening from a muffled swell, a long "ah"
    bars  2–4    4–10 s  lift: plucks, shaker, a snare roll and riser
    bars  5–16  10–34 s  groove A: the drop — kick, bass, keys, arpeggio, claps
    bars 17–25  34–52 s  groove B: + the vocal lead, sixteenth shakers
    bars 26–29  52–60 s  groove C: everything, the arpeggio an octave up
    bars 30–32  60–66 s  breakdown: keys, pad and the lead alone
    bars 33–35  66–72 s  build: the kick comes back, then the roll and riser
    bars 36–40  72–82 s  drop D: the hit, everything, a bell over the lead
    bars 41–44  82–90 s  close: a second hit, G – A – D, ringing out
"""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compose as kit  # noqa: E402  (the film's instruments, effects and sound effects)
from compose import SR, adsr, bandpass, highpass, lowpass, midi, place, saw, t_of  # noqa: E402

BPM = 120
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 45
LENGTH = BARS * BAR
N = int(SR * LENGTH)
OUT = Path(__file__).resolve().parents[1] / "public" / "short"
rng = np.random.default_rng(1090)

# --------------------------------------------------------------------------
# Harmony
# --------------------------------------------------------------------------

# Chords as (bass root, pad triad, keys voicing), MIDI.
G = (43, [55, 59, 62], [55, 59, 62, 66])  # Gmaj7
A = (45, [57, 61, 64], [57, 61, 64, 67])  # A7
FSM = (42, [54, 57, 61], [54, 57, 61, 64])  # F♯m7
BM = (47, [54, 59, 62], [57, 59, 62, 66])  # Bm7
D = (38, [54, 57, 62], [57, 62, 66, 69])  # D(add the 3rd on top)
LOOP = [G, A, FSM, BM]

SECTIONS = [  # (first bar, name, chords — looped across the section when shorter)
    (0, "intro", [G, A]),
    (2, "lift", [BM, G, A]),
    (5, "A", LOOP),
    (17, "B", LOOP + LOOP + [A]),
    (26, "C", LOOP),
    (30, "break", [G, A, FSM]),
    (33, "build", [BM, G, A]),
    (36, "D", LOOP + [A]),
    (41, "close", [G, A, D, D]),
]


def section(bar: int) -> tuple[str, tuple]:
    for start, name, chords in reversed(SECTIONS):
        if bar >= start:
            return name, chords[(bar - start) % len(chords)]
    raise ValueError(bar)


# --------------------------------------------------------------------------
# New instruments (the rest come from compose.py)
# --------------------------------------------------------------------------


def epiano(freq: float, seconds: float, velocity: float = 1.0) -> np.ndarray:
    """A Rhodes-like FM tine: bright on the strike, mellowing as it rings, with a slow tremolo."""
    n = int(seconds * SR)
    t = t_of(n)
    index = (1.6 * np.exp(-t * 7) + 0.22) * velocity
    tone = np.sin(2 * np.pi * freq * t + index * np.sin(2 * np.pi * freq * t))
    tine = np.sin(2 * np.pi * freq * 14 * t) * np.exp(-t * 45) * 0.07 * velocity
    env = np.exp(-t * 1.4) * np.minimum(1, t * 500)
    tail = min(n, int(0.04 * SR))
    env[n - tail :] *= np.linspace(1, 0, tail)
    return (tone + tine) * env * (1 + 0.07 * np.sin(2 * np.pi * 4.6 * t))


FORMANTS = {
    "a": [(800, 90, 1.0), (1150, 100, 0.5), (2900, 140, 0.22)],
    "o": [(480, 70, 1.0), (820, 90, 0.42), (2830, 120, 0.12)],
    "e": [(420, 70, 1.0), (1950, 110, 0.38), (2600, 140, 0.2)],
}


def vox(freq: float, seconds: float, vowel: str = "a") -> np.ndarray:
    """A sung vowel: a breathy saw with vibrato, shaped by three formant bands."""
    n = int(seconds * SR)
    t = t_of(n)
    vibrato = 1 + 0.007 * np.sin(2 * np.pi * 5.4 * t) * np.minimum(1, t * 2.5)
    phase = np.cumsum(freq * vibrato) / SR
    source = 2 * (phase % 1.0) - 1 + rng.standard_normal(n) * 0.06
    out = np.zeros(n)
    for centre, width, gain in FORMANTS[vowel]:
        out += bandpass(source, centre - width, centre + width) * gain
    return out * adsr(n, 0.02, 0.12, 0.78, min(0.12, seconds / 3)) * 2.2


def shaker() -> np.ndarray:
    n = int(0.09 * SR)
    t = t_of(n)
    noise = bandpass(rng.standard_normal(n), 5500, 13000, 2)
    return noise * np.minimum(1, t * 900) * np.exp(-t * 55)


def snare() -> np.ndarray:
    n = int(0.25 * SR)
    t = t_of(n)
    noise = bandpass(rng.standard_normal(n), 1400, 8000) * np.exp(-t * 26)
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 32) * 0.6
    return np.tanh((noise + body) * 1.2)


def crash(seconds: float = 2.6) -> np.ndarray:
    n = int(seconds * SR)
    t = t_of(n)
    noise = lowpass(highpass(rng.standard_normal(n), 4500, 2), 13000)
    return noise * np.exp(-t * 1.7) * np.minimum(1, t * 800)


def swell(seconds: float) -> np.ndarray:
    """A reversed cymbal, rising into the downbeat that follows it."""
    x = crash(seconds)[::-1]
    return x * np.linspace(0.2, 1, len(x)) ** 2


def sub(freq: float, seconds: float) -> np.ndarray:
    n = int(seconds * SR)
    return np.sin(2 * np.pi * freq * t_of(n)) * adsr(n, 0.01, 0.2, 0.85, 0.15)


# --------------------------------------------------------------------------
# Arrangement
# --------------------------------------------------------------------------

# The lead: a four-bar phrase over G – A – F♯m – Bm (beat in the phrase, MIDI note, beats held, vowel).
PHRASE = [
    (0, 74, 1, "a"), (1, 76, 0.5, "o"), (1.5, 78, 1.5, "a"), (3, 76, 1, "e"),
    (4, 76, 0.5, "a"), (4.5, 78, 0.5, "o"), (5, 81, 2, "a"), (7, 78, 1, "e"),
    (8, 78, 1, "a"), (9, 76, 0.5, "o"), (9.5, 73, 1.5, "a"), (11, 76, 1, "e"),
    (12, 74, 1.5, "a"), (13.5, 76, 0.5, "o"), (14, 78, 2, "a"),
]


def compose() -> np.ndarray:
    music = np.zeros((2, N))
    pads = np.zeros((2, N))
    keys = np.zeros((2, N))
    plucks = np.zeros((2, N))
    lead = np.zeros((2, N))
    drums = np.zeros((2, N))
    kicks: list[float] = []

    def kick_at(at: float, gain: float) -> None:
        place(drums, kit.kick(), at, gain)
        kicks.append(at)

    for bar in range(BARS):
        start = bar * BAR
        part, (root, triad, voicing) = section(bar)

        # Pads: the triad an octave up, spread wide; the close holds its last chord to the end.
        if part == "close" and bar == 44:
            pass
        else:
            length = BAR * (2 if part == "close" and bar == 43 else 1) + 0.6
            gain = 0.12 if part in ("A", "B", "C", "D") else 0.075 if part == "break" else 0.16
            for i, note in enumerate(triad):
                place(pads, kit.pad_note(midi(note + 12), length), start, gain, pan=(i - 1) * 0.5)

        # Keys: sustained in the soft sections, offbeat stabs in the grooves.
        if part in ("intro", "break", "close"):
            if not (part == "close" and bar == 44):
                for i, note in enumerate(voicing):
                    place(keys, epiano(midi(note), BAR * (2 if bar == 43 else 1) + 0.8, 0.8), start + i * 0.012, 0.065 if part == "break" else 0.1, pan=(i - 1.5) * 0.3)
        elif part == "lift":
            for beat in (0, 2):
                for i, note in enumerate(voicing):
                    place(keys, epiano(midi(note), BEAT * 2, 0.8), start + beat * BEAT + i * 0.01, 0.09, pan=(i - 1.5) * 0.3)
        else:
            for beat in (0, 1.5, 2.5, 3.5):
                accent = 1.0 if beat == 0 else 0.8
                for i, note in enumerate(voicing):
                    place(keys, epiano(midi(note), BEAT * 0.55, accent), start + beat * BEAT + i * 0.008, 0.085 * accent, pan=(i - 1.5) * 0.35)

        # Bass: pumping eighths in the grooves, held notes elsewhere; a sub under the soft parts.
        if part in ("A", "B", "C", "D"):
            for e in range(8):
                place(music, kit.bass_note(midi(root), BEAT / 2 * 0.85), start + e * BEAT / 2, 0.15 if e % 2 else 0.11)
        elif part == "build":
            for q in range(4 if bar < 35 else 8):
                step = BEAT if bar < 35 else BEAT / 2
                place(music, kit.bass_note(midi(root), step * 0.9), start + q * step, 0.12)
        elif part in ("lift", "break"):
            place(music, sub(midi(root - 12 if root > 40 else root), BAR * 0.98), start, 0.22 if part == "lift" else 0.11)
        elif part == "close" and bar < 44:
            place(music, kit.bass_note(midi(root), BAR * (1.95 if bar == 43 else 0.95)), start, 0.15)

        # Arpeggio: sixteenths through the chord, an octave up in groove C and the last drop.
        tones = [triad[0], triad[1], triad[2], triad[0] + 12, triad[2], triad[1] + 12, triad[2] + 12, triad[1]]
        if part in ("A", "B", "C", "D", "lift", "build"):
            lift = 24 if part in ("C", "D") else 12
            bright = {"lift": 1200 + 600 * (bar - 2), "build": 1600 + 700 * (bar - 33)}.get(part, 2800)
            for s in range(16):
                if part == "B" and s % 2:
                    continue
                note = tones[s % len(tones)] + lift
                accent = 1.0 if s % 4 == 0 else 0.7
                place(plucks, kit.pluck(midi(note), bright=bright), start + s * BEAT / 4, 0.11 * accent, pan=0.4 if s % 2 else -0.4)

        # Drums.
        if part in ("A", "B", "C", "D"):
            for q in range(4):
                kick_at(start + q * BEAT, 0.36)
                place(drums, kit.hat(open_=q % 2 == 1), start + q * BEAT + BEAT / 2, 0.13 if q % 2 else 0.18, pan=0.2)
            if part != "A" or bar >= 9:
                for q in (1, 3):
                    place(drums, kit.clap(), start + q * BEAT, 0.28, pan=-0.05)
            if part in ("B", "C", "D"):
                for s in range(16):
                    place(drums, shaker(), start + s * BEAT / 4, 0.09 if s % 2 else 0.05, pan=-0.3)
            if bar in (16, 25, 29, 40):  # a fill into the next section
                for s in range(8):
                    place(drums, snare(), start + 3 * BEAT + s * BEAT / 8, 0.08 + 0.025 * s, pan=0.05)
        elif part == "lift":
            for s in range(16):
                place(drums, shaker(), start + s * BEAT / 4, 0.07 if s % 2 else 0.04, pan=-0.3)
            if bar == 3:
                place(drums, kit.clap(), start + 3 * BEAT, 0.2)
            if bar == 4:
                for s in range(16):
                    place(drums, snare(), start + s * BEAT / 4, 0.04 + 0.012 * s, pan=0.05)
        elif part == "build":
            steps = {33: 4, 34: 8, 35: 16}[bar]
            for s in range(steps):
                kick_at(start + s * BAR / steps, 0.22 + 0.04 * (bar - 33))
            if bar == 35:
                for s in range(32):
                    place(drums, snare(), start + s * BEAT / 8, 0.03 + 0.006 * s, pan=0.05)
            if bar >= 34:
                for s in range(16):
                    place(drums, shaker(), start + s * BEAT / 4, 0.06, pan=-0.3)
        elif part == "close" and bar < 43:
            for q in range(4):
                kick_at(start + q * BEAT, 0.3)
            for q in (1, 3):
                place(drums, kit.clap(), start + q * BEAT, 0.2)

    # The lead: sung in groove B and the breakdown, sung and belled in the last drop.
    def phrase(at_bar: int, gain: float, bells: bool, octave: int = 0, bars: int = 4) -> None:
        for beat, note, held, vowel in PHRASE:
            if beat >= bars * 4:
                continue
            at = at_bar * BAR + beat * BEAT
            place(lead, vox(midi(note + octave), held * BEAT * 0.92, vowel), at, gain, pan=0.12)
            if bells:
                place(music, kit.bell(midi(note + 12)), at, 0.08, pan=-0.2)

    for block in (17, 21):
        phrase(block, 0.15, False)
    phrase(30, 0.12, False, bars=3)
    for block in (36,):
        phrase(block, 0.16, True)
    # The close answers with the phrase's opening, slowly, over G – A – D.
    for beat, note in ((0, 74), (2, 76), (4, 78), (6, 76), (8, 81), (10, 78)):
        place(lead, vox(midi(note), BEAT * 1.8, "a"), 41 * BAR + beat * BEAT, 0.14, pan=0.1)
        place(music, kit.bell(midi(note + 12), 2.2), 41 * BAR + beat * BEAT, 0.09, pan=-0.15)
    place(lead, vox(midi(74), BAR * 1.6, "o"), 43 * BAR, 0.12)

    # The intro's long "ah", opening the film.
    place(lead, vox(midi(66), BAR * 1.7, "a"), 0.15 * BAR, 0.1)
    place(lead, vox(midi(69), BAR * 0.9, "o"), 1.0 * BAR, 0.08)

    # Risers, swells and the hits, on the cuts that carry the story.
    place(music, kit.noise_riser(BAR * 1.5), 5 * BAR - BAR * 1.5, 0.2)
    place(music, kit.noise_riser(BAR * 3), 36 * BAR - BAR * 3, 0.26)
    place(music, kit.noise_riser(BAR * 1), 41 * BAR - BAR, 0.18)
    for bar in (5, 17, 26, 36, 41):
        place(drums, swell(1.6), bar * BAR - 1.6, 0.16)
        place(drums, crash(), bar * BAR, 0.16, pan=0.15)
    place(music, kit.impact(), 5 * BAR, 0.28)
    place(music, kit.impact(), 36 * BAR, 0.4)
    place(music, kit.impact(), 41 * BAR, 0.34)

    # Sidechain: everything melodic breathes with the kick.
    duck = np.ones(N)
    for at in kicks:
        s = int(at * SR)
        e = min(N, s + int(0.3 * SR))
        duck[s:e] = np.minimum(duck[s:e], 1 - 0.5 * np.exp(-t_of(e - s) * 13))
    for layer in (pads, keys, plucks):
        layer *= duck
    lead *= 0.6 + 0.4 * duck

    # The intro opens from a muffled swell, as the film's does.
    intro = int(2 * BAR * SR)
    for layer in (pads, keys):
        for ch in range(2):
            head = layer[ch, :intro]
            swept = np.zeros_like(head)
            chunks = 32
            for i in range(chunks):
                a, b = i * intro // chunks, (i + 1) * intro // chunks
                cutoff = 300 * (5000 / 300) ** (i / chunks)
                swept[a:b] = lowpass(head[max(0, a - 4000) : b], cutoff)[-(b - a) :]
            layer[ch, :intro] = swept
    pads[:, : int(1.0 * SR)] *= np.linspace(0, 1, int(1.0 * SR))

    # The breakdown sits back: darker pads, softer keys.
    a, b = int(30 * BAR * SR), int(33 * BAR * SR)
    for ch in range(2):
        pads[ch, a:b] = lowpass(pads[ch, a:b], 2200)

    plucks = kit.delay(plucks, 0.375, 0.4, 0.4)
    lead = kit.delay(lead, 0.375, 0.3, 0.3)
    music += lowpass(pads, 5600) + keys + plucks + lead + drums
    music = kit.reverb(music, 2.6, 0.2)

    # Master: clear the rumble, glue, and land at -1 dBFS with a soft tail.
    music = np.vstack([highpass(ch, 32, 2) for ch in music])
    music = np.tanh(music * 1.25) / np.tanh(1.25)
    music = limit(music / np.max(np.abs(music)), drive_db=3.0)
    tail = int(2.5 * SR)
    music[:, -tail:] *= np.linspace(1, 0, tail) ** 1.6
    return music / np.max(np.abs(music)) * 10 ** (-1 / 20)


def limit(x: np.ndarray, drive_db: float, ceiling: float = 0.89, release: float = 0.08) -> np.ndarray:
    """A peak limiter: push the mix up by `drive_db`, then pull back whatever would pass the ceiling.

    The gain follows the peaks instantly (with 2 ms of look-ahead, so the
    attack lands before the transient) and recovers over `release` seconds,
    so loud passages come up to the level the platforms play at without the
    flattening a harder clip would give.
    """
    driven = x * 10 ** (drive_db / 20)
    peak = np.max(np.abs(driven), axis=0)
    ahead = int(0.002 * SR)
    peak = np.maximum.accumulate(np.lib.stride_tricks.sliding_window_view(np.pad(peak, (0, ahead), mode="edge"), ahead + 1), axis=1)[:, -1]
    wanted = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
    gain = np.empty_like(wanted)
    fall = np.exp(-1 / (release * SR))
    level = 1.0
    for i, w in enumerate(wanted):
        level = w if w < level else w + (level - w) * fall
        gain[i] = level
    return driven * gain


def sfx_tick() -> np.ndarray:
    n = int(0.12 * SR)
    t = t_of(n)
    tone = np.sin(2 * np.pi * 2350 * t) * np.exp(-t * 60) + 0.4 * np.sin(2 * np.pi * 3520 * t) * np.exp(-t * 80)
    return kit.stereo(tone * 0.6)


def write(name: str, data: np.ndarray) -> None:
    from scipy.io import wavfile

    data = data / max(1.0, np.max(np.abs(data)))
    pcm = (np.clip(data, -1, 1) * 32767).astype(np.int16).T
    wavfile.write(OUT / name, SR, pcm)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    write("music.wav", compose())
    write("click.wav", kit.sfx_click())
    for i in (1, 2, 3):
        write(f"key-{i}.wav", kit.sfx_key(i))
    write("pop.wav", kit.sfx_pop())
    write("whoosh.wav", kit.sfx_whoosh())
    write("success.wav", kit.sfx_success())
    write("tick.wav", sfx_tick())
    print("wrote", sorted(p.name for p in OUT.glob("*.wav")))
