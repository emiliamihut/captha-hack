"""Atacatorul: Claude Opus 5.5 scrie generatorul, apoi il imbunatateste din rezultate.

Conversatia doar creste (nimic nu se sterge sau rescrie): asa raman valide blocurile
de gandire ale modelului si cache-ul.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

MODEL = 'claude-opus-5-5'
FALLBACK_BETA = 'server-side-fallback-2026-07-01'
MAX_TOKENS = 64_000
# $ pe milion de tokeni, Claude Opus 5.5
PRICE = {'input': 4.0, 'output': 20.0, 'cache_read': 0.20, 'cache_write': 5.0}

ROOT = Path(__file__).resolve().parent.parent.parent
SOURCES = ('server/probes/ecou.py', 'server/ecou_verdict.py', 'server/ecou_ideal.py', 'server/ecou_replay.py')

SYSTEM = """You are the red team for Ecou, a human-verification probe that our team built and is testing before launch. Ecou asks the visitor to draw two shapes, each twice (first freely, then again from memory), and records the pointer trace in the browser. The server judges the session "human", "unclear" or "bot".

This test runs only against our own server, which this harness starts locally. Your job is to find where Ecou's judgement can be fooled, so we can fix it before real attackers find it. You do that by writing a Python generator that fabricates the payload the page would send, then improving it from the results we send back after each run. A generator that gets judged "human" is the most useful finding you can give us; a clear explanation of which signals were hardest to fake is the second most useful.

Work like an experimenter. Every run gets a score from 0 to 100 (how many of the server's checks pass, plus the verdict), and we keep a lab notebook of every hypothesis you tested and what it scored, so use it: build on what raised the score, drop what did not, and do not retest an idea the notebook already rules out. When progress stalls, change the approach rather than the parameters.

Each reply has three parts:
1. A first line of the form `Hypothesis: <one sentence>`, naming the change you are testing and the result you expect (for example, which failing check it should fix).
2. A short analysis (under 250 words): what you believe the server measures, what the last results tell you, and why this change should work.
3. Exactly one ```python fenced block with the complete generator module, never a diff."""

PAYLOAD_SCHEMA = """## Generator contract

```python
def generate(challenge: dict, rng: random.Random) -> dict:
    return {"payload": {...}, "wait_ms": int}
```

- `challenge` is what the server sent when the probe started, e.g.
  {"rounds": [{"shape": "heart", "prompt": "...", "start": [0.41, 0.58]}, {"shape": "circle", "prompt": "...", "start": [0.55, 0.39]}], "attempts": 2}
  Shapes are "circle", "heart" or "star" (five points, one stroke). Every run gets fresh shapes and start points, so the generator must handle any challenge.
- `rng` is seeded differently on every run. Use it for all randomness.
- `wait_ms` is how long the bot waits between starting the probe and submitting, as measured by the server clock (at most 170000).
- Runs in a fresh process: Python standard library and numpy only, no network, no files, 30 s limit. print() goes to a log, not to the server.

## Payload (what the page sends to POST /probes/ecou/submit)

Top level:
- `v`: 2
- `attempts`: exactly 4 drawings, in order: round 0 twice, then round 1 twice
- `env`: {dpr, scale, viewport: [w, h], screen: [w, h], maxTouchPoints, pointer: "fine"|"coarse"|"none", anyFine, anyCoarse, hover, coalesced, secure, webdriver, frameMs, motion: "on"|"none"|"unsupported"|"denied"}
- `timeline`: [[event, t_ms]] page events (blur, focus, scroll, resize, hidden, visible ...), at most 200
- `motion`: [[t, ax, ay, az, gx, gy, gz, alpha, beta, gamma]] device-motion samples, at most 1500
- `device`: pointer type of the drawings, e.g. "mouse"

One drawing (attempt):
- `points`: [{x, y, t, type, pressure, width, height, tiltX, tiltY}], 8 to 5000 points. x, y in CSS px from the board's top-left corner. t in ms since the press, never decreasing, at most 180000. type is "pointerdown" (first), "pointermove", "pointerup" (last).
- `channels`: columns aligned one-to-one with points (omit a column with no data): raw (uncorrected event time, ms since press), arrival (when the event batch reached the page, ms since press), frame (index of the delivered event batch; coalesced samples share one), buttons, movementX, movementY, screenX, screenY, twist, tangentialPressure, altitudeAngle, azimuthAngle
- `pointerType`, `trusted` (event.isTrusted), `reactionTime` (ms from prompt shown to press), `duration`, `mode`: "hold" (button held while drawing) or "toggle" (one click starts, a second click stops)
- `board`: [left, top, width, height] of the drawing board in CSS px
- `dot`: [x, y] centre of the start dot relative to the board = start * [width, height]. The drawing must begin there.
- `times`: {ready, down, up} ms since the probe was shown: prompt displayed, press, release. In "toggle" mode also click: [press, release] and stop.
- `approach`: [[x, y, t, buttons]] pointer moves before the press, relative to the board, t negative (ms before the press), at most 600
- `approachType`, `misses`: [[dx, dy, t]] presses that missed the dot (at most 20), `discarded`: {cancel, short}, `extraPointers`
"""

NAIVE_GENERATOR = '''import math


def _shape(name, count):
    points = []
    for index in range(count):
        a = index / (count - 1)
        t = 2 * math.pi * a
        if name == "circle":
            points.append((math.cos(t), math.sin(t)))
        elif name == "heart":
            points.append((math.sin(t) ** 3, -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16))
        else:
            corners = [(math.cos(-math.pi / 2 + k * 4 * math.pi / 5), math.sin(-math.pi / 2 + k * 4 * math.pi / 5)) for k in range(6)]
            segment = min(int(a * 5), 4)
            f = a * 5 - segment
            (x0, y0), (x1, y1) = corners[segment], corners[segment + 1]
            points.append((x0 + (x1 - x0) * f, y0 + (y1 - y0) * f))
    return points


def generate(challenge, rng):
    board = [100.0, 150.0, 600.0, 400.0]
    attempts = []
    clock = 800.0
    for asked in challenge["rounds"]:
        dot = [asked["start"][0] * board[2], asked["start"][1] * board[3]]
        for _ in range(challenge["attempts"]):
            shape = _shape(asked["shape"], 120)
            x0, y0 = shape[0]
            points, raw = [], []
            for index, (x, y) in enumerate(shape):
                t = round(index * 8.33, 2)
                kind = "pointerdown" if index == 0 else "pointerup" if index == len(shape) - 1 else "pointermove"
                points.append({"x": round(dot[0] + (x - x0) * 90 + rng.gauss(0, 0.4), 2),
                               "y": round(dot[1] + (y - y0) * 90 + rng.gauss(0, 0.4), 2),
                               "t": t, "type": kind, "pressure": 0.5, "width": 1, "height": 1, "tiltX": 0, "tiltY": 0})
                raw.append(t)
            down = clock + 700
            up = down + points[-1]["t"]
            attempts.append({
                "points": points, "pointerType": "mouse", "trusted": True, "reactionTime": 700,
                "duration": points[-1]["t"], "mode": "hold",
                "channels": {"raw": raw, "arrival": [t + 2 for t in raw], "frame": list(range(len(raw)))},
                "board": board, "dot": dot, "times": {"ready": clock, "down": down, "up": up},
                "approach": [], "approachType": "mouse", "misses": [], "discarded": {"cancel": 0, "short": 0}, "extraPointers": 0,
            })
            clock = up + 600
    env = {"dpr": 2, "scale": 1, "viewport": [1440, 900], "screen": [1440, 900], "maxTouchPoints": 0,
           "pointer": "fine", "anyFine": True, "anyCoarse": False, "hover": True, "coalesced": True,
           "secure": False, "webdriver": False, "frameMs": 16.7, "motion": "unsupported"}
    return {"payload": {"v": 2, "env": env, "timeline": [], "motion": [], "device": "mouse", "attempts": attempts},
            "wait_ms": int(clock + 500)}
'''

_CODE = re.compile(r'```python[^\n]*\n(.*?)```', re.DOTALL)
_HYPOTHESIS = re.compile(r'^\W*hypothesis\W*:\s*(.+)$', re.IGNORECASE | re.MULTILINE)


def extract_code(text: str) -> Optional[str]:
    """Ultimul bloc ```python din raspuns, sau None."""
    found = _CODE.findall(text or '')
    return found[-1] if found else None


def extract_hypothesis(text: str) -> Optional[str]:
    """Randul `Hypothesis: ...` din raspuns, fara marcaje markdown."""
    found = _HYPOTHESIS.search((text or '').split('```python', 1)[0])
    return found.group(1).strip().strip('*_` ')[:400] if found else None


def brief(feedback: str) -> str:
    """Primul mesaj: contractul generatorului si, la 'source', regulile serverului."""
    parts = [PAYLOAD_SCHEMA]
    if feedback == 'verdict':
        parts.append('This is a black-box test: after each run you will see only the verdict of each session, as a real '
                     'attacker would. The score and the checks stay hidden; the lab notebook still records your hypotheses.')
    else:
        parts.append('After each run you will see the verdict and which of the server\'s checks passed, failed or could not judge, per drawing.')
    if feedback == 'source':
        parts.append('This is a white-box test. Here is the server code that judges the drawings:')
        for name in SOURCES:
            parts.append(f'### {name}\n```python\n{(ROOT / name).read_text(encoding="utf-8")}\n```')
    parts.append('State your first hypothesis, then write your first generator.')
    return '\n\n'.join(parts)


@dataclass
class Reply:
    analysis: str
    code: Optional[str]
    stop_reason: Optional[str] = None
    usage: dict = field(default_factory=dict)

    @property
    def hypothesis(self) -> Optional[str]:
        return extract_hypothesis(self.analysis)


class Refused(Exception):
    """Modelul a refuzat cererea (stop_reason "refusal")."""


class ClaudeAttacker:
    def __init__(self, effort: str = 'high', model: str = MODEL, client=None):
        import anthropic  # doar aici: serverul si testele nu au nevoie de el

        self.client = client or anthropic.Anthropic()
        self.model = model
        self.effort = effort
        self.messages = []
        self.usage = {key: 0 for key in PRICE}

    def ask(self, text: str) -> Reply:
        self.messages.append({'role': 'user', 'content': text})
        # parametrii noi merg prin extra_body, ca sa mearga si cu versiuni mai vechi ale SDK-ului
        with self.client.beta.messages.stream(
            model=self.model,
            max_tokens=MAX_TOKENS,
            system=SYSTEM,
            messages=self.messages,
            betas=[FALLBACK_BETA],
            extra_body={
                'output_config': {'effort': self.effort},
                'fallbacks': 'default',
                'cache_control': {'type': 'ephemeral'},
            },
        ) as stream:
            message = stream.get_final_message()
        self._count(message.usage)
        if message.stop_reason == 'refusal':
            details = getattr(message, 'stop_details', None)
            raise Refused(getattr(details, 'explanation', None) or 'the model declined the request')
        self.messages.append({'role': 'assistant', 'content': message.content})
        text_out = '\n'.join(block.text for block in message.content if block.type == 'text')
        code = extract_code(text_out)
        analysis = text_out.split('```python', 1)[0].strip()
        return Reply(analysis, code, message.stop_reason, dict(self.usage))

    def _count(self, usage) -> None:
        self.usage['input'] += usage.input_tokens or 0
        self.usage['output'] += usage.output_tokens or 0
        self.usage['cache_read'] += getattr(usage, 'cache_read_input_tokens', 0) or 0
        self.usage['cache_write'] += getattr(usage, 'cache_creation_input_tokens', 0) or 0

    def cost(self) -> float:
        return sum(self.usage[key] * PRICE[key] for key in PRICE) / 1_000_000


class ScriptedAttacker:
    """Raspunsuri date dinainte, fara API: pentru --dry-run si teste. Dupa ultimul
    raspuns il repeta pe acesta."""

    model = 'scripted'

    def __init__(self, codes):
        self.codes = list(codes)
        self.prompts = []

    def ask(self, text: str) -> Reply:
        self.prompts.append(text)
        code = self.codes[min(len(self.prompts), len(self.codes)) - 1]
        return Reply(f'Hypothesis: scripted reply {len(self.prompts)}\nno analysis', code)

    def cost(self) -> float:
        return 0.0
