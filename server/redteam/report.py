"""Raportul vizual al campaniei: fiecare desen din fiecare runda, colorat dupa viteza,
cu profilul vitezei si verificarile picate. Sus, un om real, pentru comparatie.

Un singur fisier HTML, fara scripturi externe: report.html langa campaign.json.
"""

from __future__ import annotations

import json
import math
from html import escape
from pathlib import Path

from ..config import ROOT

FIXTURES = ROOT / 'test' / 'fixtures'
# rampa albastra, din lent (deschis) in rapid (inchis); pe fundal inchis invers
RAMP_LIGHT = ('#84b9f3', '#519ced', '#257de0', '#1b64be', '#0e3d7e')
RAMP_DARK = ('#1757ac', '#2370cd', '#338ced', '#6aabf1', '#b6d5f8')
SHAPE_NAMES = {'circle': 'cerc', 'heart': 'inimă', 'star': 'stea'}
VERDICT_LABELS = {'human': 'om', 'unclear': 'neclar', 'bot': 'bot'}
DRAW_W, DRAW_H, SPARK_H, PAD = 220, 160, 44, 12


def compact(points) -> list:
    """Punctele unui desen ca [x, y, t], rotunjite: destul pentru desen si viteza."""
    out = []
    for point in points or []:
        if isinstance(point, dict):
            x, y, t = point.get('x'), point.get('y'), point.get('t')
        elif isinstance(point, list) and len(point) >= 3:
            x, y, t = point[:3]
        else:
            continue
        if all(isinstance(v, (int, float)) and math.isfinite(v) for v in (x, y, t)):
            out.append([round(x, 1), round(y, 1), round(t, 1)])
    return out


def _speeds(points: list) -> list:
    """Viteza (px/ms) pe fiecare segment, netezita pe 3 segmente."""
    raw = []
    for (x0, y0, t0), (x1, y1, t1) in zip(points, points[1:]):
        dt = t1 - t0
        raw.append(math.hypot(x1 - x0, y1 - y0) / dt if dt > 0 else None)
    filled, last = [], 0.0
    for value in raw:
        last = value if value is not None else last
        filled.append(last)
    return [sum(filled[max(0, i - 1):i + 2]) / len(filled[max(0, i - 1):i + 2]) for i in range(len(filled))]


def _bins(drawings) -> list:
    """Pragurile celor 5 trepte de viteza, aceleasi pentru toata campania."""
    values = sorted(v for drawing in drawings for v in _speeds(drawing['points']))
    if not values:
        return [0, 0, 0, 0]
    return [values[min(len(values) - 1, int(len(values) * q))] for q in (0.2, 0.4, 0.6, 0.8)]


def _step(value: float, bins: list) -> int:
    return sum(1 for edge in bins if value > edge)


def _drawing_svg(points: list, dot, bins: list) -> str:
    if len(points) < 2:
        return '<p class="muted">fără puncte</p>'
    xs = [p[0] for p in points] + ([dot[0]] if dot else [])
    ys = [p[1] for p in points] + ([dot[1]] if dot else [])
    left, top = min(xs), min(ys)
    span = max(max(xs) - left, max(ys) - top, 1)
    scale = min((DRAW_W - 2 * PAD) / span, (DRAW_H - 2 * PAD) / span)
    off_x = (DRAW_W - (max(xs) - left) * scale) / 2
    off_y = (DRAW_H - (max(ys) - top) * scale) / 2

    def at(x, y):
        return f'{off_x + (x - left) * scale:.1f},{off_y + (y - top) * scale:.1f}'

    # segmentele consecutive din aceeasi treapta merg intr-o singura linie
    lines, current, run = [], None, []
    for index, speed in enumerate(_speeds(points)):
        step = _step(speed, bins)
        if step != current and run:
            lines.append((current, run))
            run = [run[-1]]
        current = step
        if not run:
            run.append(at(*points[index][:2]))
        run.append(at(*points[index + 1][:2]))
    if run:
        lines.append((current, run))
    body = ''.join(f'<polyline class="s{step}" points="{" ".join(run)}"/>' for step, run in lines)
    start = f'<circle class="dot" cx="{at(*dot).split(",")[0]}" cy="{at(*dot).split(",")[1]}" r="5"/>' if dot else ''
    return f'<svg viewBox="0 0 {DRAW_W} {DRAW_H}" class="draw" role="img">{body}{start}</svg>'


def _spark_svg(points: list, top_speed: float) -> str:
    speeds = _speeds(points)
    if len(speeds) < 2 or points[-1][2] <= points[0][2]:
        return ''
    t0, t1 = points[0][2], points[-1][2]
    path = ' '.join(
        f'{(points[i + 1][2] - t0) / (t1 - t0) * DRAW_W:.1f},{SPARK_H - 3 - min(speed / top_speed, 1) * (SPARK_H - 6):.1f}'
        for i, speed in enumerate(speeds)
    )
    return (f'<svg viewBox="0 0 {DRAW_W} {SPARK_H}" class="spark" role="img" aria-label="viteza în timp">'
            f'<line x1="0" y1="{SPARK_H - 3}" x2="{DRAW_W}" y2="{SPARK_H - 3}" class="axis"/>'
            f'<polyline points="{path}"/></svg>')


def _card(drawing: dict, title: str, failed: list, bins: list, top_speed: float) -> str:
    points = drawing['points']
    duration = points[-1][2] - points[0][2] if len(points) > 1 else 0
    speeds = _speeds(points)
    mean = sum(speeds) / len(speeds) if speeds else 0
    tip = f'{title}: {len(points)} puncte, {duration / 1000:.2f} s, viteză medie {mean * 1000:.0f} px/s'
    checks = ''.join(f'<li title="{escape(c["id"])}">{escape(c.get("label") or c["id"])}</li>' for c in failed) \
        or '<li class="ok">nicio verificare picată</li>'
    return (f'<figure class="card"><figcaption>{escape(title)}'
            f'<span class="muted"> · {duration / 1000:.1f} s</span></figcaption>'
            f'<div title="{escape(tip)}">{_drawing_svg(points, drawing.get("dot"), bins)}{_spark_svg(points, top_speed)}</div>'
            f'<ul class="checks">{checks}</ul></figure>')


def _badge(verdict) -> str:
    kind = verdict if verdict in VERDICT_LABELS else 'error'
    label = VERDICT_LABELS.get(verdict, 'eroare')
    icon = {'human': '✓', 'unclear': '?', 'bot': '✕'}.get(verdict, '!')
    return f'<span class="badge {kind}">{icon} {label}</span>'


def _reference() -> list:
    """Primul desen al fiecarei figuri, dintr-o inregistrare reala de pe trackpad."""
    drawings = []
    for shape in ('circle', 'heart', 'star'):
        try:
            recording = json.loads((FIXTURES / f'ecou-{shape}.json').read_text(encoding='utf-8'))
            attempt = recording['payload']['attempts'][0]
        except (OSError, ValueError, KeyError, IndexError):
            continue
        drawings.append({'shape': shape, 'points': compact(attempt.get('points')), 'dot': attempt.get('dot')})
    return drawings


CHART_W, CHART_H, CHART_L, CHART_R, CHART_T, CHART_B = 760, 240, 40, 90, 14, 30


def _evolution_svg(report: dict) -> str:
    entries = report['iterations']
    count = len(entries)
    inner_w = CHART_W - CHART_L - CHART_R
    inner_h = CHART_H - CHART_T - CHART_B

    def x(index):
        return CHART_L + (inner_w * index / (count - 1) if count > 1 else inner_w / 2)

    def y(score):
        return CHART_T + inner_h * (1 - score / 100)

    grid = ''.join(f'<line x1="{CHART_L}" x2="{CHART_W - CHART_R}" y1="{y(v):.1f}" y2="{y(v):.1f}" class="grid"/>'
                   f'<text x="{CHART_L - 8}" y="{y(v) + 4:.1f}" class="tick" text-anchor="end">{v}</text>'
                   for v in (0, 25, 50, 75, 100))
    labels = ''.join(f'<text x="{x(i):.1f}" y="{CHART_H - 8}" class="tick" text-anchor="middle">runda {e["number"]}</text>'
                     for i, e in enumerate(entries))
    dots = ''
    for i, entry in enumerate(entries):
        for trial in entry['trials']:
            tip = f'runda {entry["number"]}: sesiune {trial.get("verdict") or "eroare"}, scor {trial.get("fitness", 0)}'
            dots += f'<circle cx="{x(i):.1f}" cy="{y(trial.get("fitness", 0)):.1f}" r="3" class="trial"><title>{escape(tip)}</title></circle>'
    line = ' '.join(f'{x(i):.1f},{y(e["fitness"]):.1f}' for i, e in enumerate(entries))
    means = ''
    for i, entry in enumerate(entries):
        tip = f'runda {entry["number"]}: scor mediu {entry["fitness"]}, {entry["passed"]}/{len(entry["trials"])} om'
        means += f'<circle cx="{x(i):.1f}" cy="{y(entry["fitness"]):.1f}" r="5" class="mean"><title>{escape(tip)}</title></circle>'
    best_index = next((i for i, e in enumerate(entries) if e['number'] == report.get('best')), None)
    best = ''
    if best_index is not None:
        bx, by = x(best_index), y(entries[best_index]['fitness'])
        best = (f'<circle cx="{bx:.1f}" cy="{by:.1f}" r="10" class="best"/>'
                f'<text x="{bx + 14:.1f}" y="{by - 10:.1f}" class="label">cel mai bun: {entries[best_index]["fitness"]}</text>')
    last = entries[-1]
    end = f'<text x="{x(count - 1) + 12:.1f}" y="{y(last["fitness"]) + 4:.1f}" class="label">{last["fitness"]}</text>' \
        if best_index != count - 1 else ''
    return (f'<svg viewBox="0 0 {CHART_W} {CHART_H}" class="evolution" role="img" aria-label="scorul pe runde">'
            f'{grid}{labels}<polyline points="{line}" class="trend"/>{dots}{means}{best}{end}</svg>')


def _notebook_table(report: dict) -> str:
    rows, previous = [], None
    for entry in report['iterations']:
        delta = '' if previous is None else f'{entry["fitness"] - previous:+.1f}'
        kind = '' if previous is None else ('up' if entry['fitness'] > previous else 'down' if entry['fitness'] < previous else '')
        arrow = {'up': '▲ ', 'down': '▼ '}.get(kind, '')
        star = ' ★' if entry['number'] == report.get('best') else ''
        rows.append(f'<tr><td>{entry["number"]}{star}</td><td>{escape(entry.get("hypothesis") or "—")}</td>'
                    f'<td class="num">{entry["fitness"]}</td><td class="num {kind}">{arrow}{delta}</td>'
                    f'<td>{" ".join(_badge(t["verdict"]) for t in entry["trials"]) or "-"}</td></tr>')
        previous = entry['fitness']
    return ('<table><thead><tr><th>Rundă</th><th>Ipoteza testată</th><th class="num">Scor</th><th class="num">Față de runda '
            f'anterioară</th><th>Verdicte</th></tr></thead><tbody>{"".join(rows)}</tbody></table>')


def _matrix(report: dict) -> str:
    entries = report['iterations']
    labels, totals = {}, {}
    for entry in entries:
        for trial in entry['trials']:
            for check in trial['checks']:
                labels.setdefault(check['id'], check.get('label') or check['id'])
        for name, count in entry['failedChecks'].items():
            totals[name] = totals.get(name, 0) + count
    if not totals:
        return '<p class="muted">Nicio verificare nu a picat.</p>'
    head = ''.join(f'<th class="num">R{e["number"]}</th>' for e in entries)
    rows = []
    for name in sorted(totals, key=lambda key: -totals[key]):
        cells = ''
        for entry in entries:
            failed, total = entry['failedChecks'].get(name, 0), len(entry['trials'])
            share = failed / total if total else 0
            cells += f'<td class="num cell" style="--share:{share:.2f}">{failed}/{total}</td>'
        rows.append(f'<tr><td title="{escape(name)}">{escape(labels.get(name, name))}</td>{cells}</tr>')
    passed = sorted(set(labels) - set(totals))
    note = f'<p class="muted">Au trecut în toate sesiunile: {escape(", ".join(labels[n] for n in passed))}.</p>' if passed else ''
    return f'<table class="matrix"><thead><tr><th>Verificare</th>{head}</tr></thead><tbody>{"".join(rows)}</tbody></table>{note}'


def build(report: dict) -> str:
    reference = _reference()
    trials = [trial for entry in report['iterations'] for trial in entry['trials']]
    every = reference + [drawing for trial in trials for drawing in trial.get('drawings') or []]
    bins = _bins(every)
    speeds = sorted(v for drawing in every for v in _speeds(drawing['points']))
    top_speed = speeds[int(len(speeds) * 0.98)] if speeds else 1

    # campaniile din afara site-ului au `target` si vad doar verdictele; cele vechi vedeau si verificarile
    outside = bool(report.get('target'))
    seen = f'site-ul {escape(report["target"])}, doar verdictele' if outside else f'feedback „{escape(report["feedback"])}”'
    parts = [f'<h1>Echipa roșie Ecou</h1><p class="muted">{escape(report["startedAt"])} · model {escape(str(report["model"]))}'
             f' · {seen} · {report["trialsPerIteration"]} sesiuni pe rundă · cost ${report["cost"]:.2f}</p>']
    if report.get('continuedFrom'):
        parts.append(f'<p class="muted">Continuă campania {escape(report["continuedFrom"])} '
                     f'({len(report.get("priorNotebook") or [])} runde învățate înainte).</p>')
    if report.get('stopped'):
        parts.append(f'<p><strong>Oprit:</strong> {escape(report["stopped"])}.</p>')
    if report['iterations']:
        meaning = ('verdictul fiecărei sesiuni: om 100, neclar 50, bot 0' if outside
                   else 'verificări trecute și verdictul')
        parts.append(f'<h2>Evoluția scorului</h2><p class="muted">Media sesiunilor din fiecare rundă (0–100: {meaning}); '
                     'punctele mici sunt sesiunile, inelul marchează cea mai bună rundă.</p>'
                     + _evolution_svg(report))
        parts.append('<h2>Jurnalul ipotezelor</h2>' + _notebook_table(report))
        if not outside:
            parts.append('<h2>Ce verificări au căzut, rundă cu rundă</h2>'
                         '<p class="muted">Câte sesiuni din rundă au picat verificarea. Un rând care se golește = o apărare ocolită.</p>'
                         + _matrix(report))
    parts.append('<p class="legend">Culoarea traseului = viteza: <span class="ramp"></span> lent → rapid '
                 '(aceeași scară pentru tot raportul). Sub fiecare desen: viteza în timp. Punctul = locul de pornire cerut.</p>')
    if reference:
        cards = ''.join(_card(d, f'om real · {SHAPE_NAMES.get(d["shape"], d["shape"])}', [], bins, top_speed) for d in reference)
        parts.append(f'<h2>Referință: un om real, pe trackpad</h2><div class="row">{cards}</div>')
    for entry in report['iterations']:
        parts.append(f'<h2>Runda {entry["number"]} · scor {entry.get("fitness", 0)} · {entry["passed"]}/{len(entry["trials"])} trecute drept om'
                     + (f' <span class="muted">({entry["repairs"]} corectări)</span>' if entry['repairs'] else '') + '</h2>')
        if entry.get('hypothesis'):
            parts.append(f'<p><strong>Ipoteza:</strong> {escape(entry["hypothesis"])}</p>')
        if entry.get('analysis'):
            parts.append(f'<details><summary>Ce a spus modelul</summary><pre>{escape(entry["analysis"])}</pre></details>')
        for number, trial in enumerate(entry['trials'], 1):
            shapes = trial.get('shapes') or []
            head = f'<h3>Sesiunea {number} {_badge(trial["verdict"])}</h3>'
            if trial.get('error'):
                parts.append(f'{head}<pre class="error">{escape(trial["error"])}</pre>')
                continue
            session_failed = {}
            for c in trial['checks']:
                if c.get('state') not in ('human', 'none') and 'attempt' not in c:
                    rounds = session_failed.setdefault(c.get('label') or c['id'], [])
                    if 'round' in c:
                        rounds.append(str(c['round'] + 1))
            if session_failed:
                listed = '; '.join(name + (f' (figura {", ".join(rounds)})' if rounds else '') for name, rounds in session_failed.items())
                head += f'<p class="muted">Picate pe toată sesiunea: {escape(listed)}</p>'
            cards = []
            for index, drawing in enumerate(trial.get('drawings') or []):
                shape = shapes[index // 2] if index // 2 < len(shapes) else '?'
                failed = [c for c in trial['checks'] if c.get('attempt') == index and c.get('state') not in ('human', 'none')]
                title = f'desenul {index + 1} · {SHAPE_NAMES.get(shape, shape)}' + (' (din memorie)' if index % 2 else '')
                cards.append(_card(drawing, title, failed, bins, top_speed))
            parts.append(head + f'<div class="row">{"".join(cards)}</div>')
    return PAGE.replace('{body}', '\n'.join(parts))


def write(out_dir, report: dict) -> Path:
    path = Path(out_dir) / 'report.html'
    path.write_text(build(report), encoding='utf-8')
    return path


_RAMP_CSS = ''.join(f'.s{i}{{stroke:{color}}}' for i, color in enumerate(RAMP_LIGHT))
_RAMP_CSS_DARK = ''.join(f'.s{i}{{stroke:{color}}}' for i, color in enumerate(RAMP_DARK))

PAGE = '''<!DOCTYPE html>
<html lang="ro"><head><meta charset="utf-8"><title>Echipa roșie Ecou</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{color-scheme:light;--surface:#ffffff;--card:#f7f7f7;--text:#191919;--muted:#666666;--line:#dddddd;--spark:#257de0;
--good:#1f8a4c;--warn:#b26a00;--bad:#c62828}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--surface:#191919;--card:#232323;--text:#efefef;--muted:#9c9c9c;--line:#383838;--spark:#338ced;
--good:#4cc27e;--warn:#e0a030;--bad:#ef6a6a}''' + _RAMP_CSS_DARK + '''.ramp{background:linear-gradient(90deg,#1757ac,#b6d5f8)!important}}
body{margin:0 auto;max-width:1180px;padding:24px;background:var(--surface);color:var(--text);font:14px/1.45 system-ui,sans-serif}
h1{margin:0 0 4px}h2{margin:32px 0 8px;font-size:18px}h3{margin:18px 0 6px;font-size:15px;display:flex;gap:8px;align-items:center}
.muted{color:var(--muted);font-weight:normal}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line)}
.row{display:flex;flex-wrap:wrap;gap:12px}
.card{margin:0;width:236px;background:var(--card);border-radius:8px;padding:8px}
.card figcaption{font-size:12px;margin-bottom:4px}
.draw,.spark{display:block;width:100%;height:auto}
.draw polyline{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.dot{fill:none;stroke:var(--muted);stroke-width:2}
.spark polyline{fill:none;stroke:var(--spark);stroke-width:2}.spark .axis{stroke:var(--line);stroke-width:1}
''' + _RAMP_CSS + '''
.checks{margin:6px 0 0;padding-left:16px;font-size:12px;color:var(--bad)}.checks .ok{color:var(--good);list-style:none;margin-left:-16px}
.badge{font-size:12px;font-weight:600;padding:1px 8px;border-radius:10px;border:1px solid currentColor}
.badge.human{color:var(--good)}.badge.unclear{color:var(--warn)}.badge.bot,.badge.error{color:var(--bad)}
.legend{color:var(--muted)}.ramp{display:inline-block;width:90px;height:8px;border-radius:4px;vertical-align:middle;background:linear-gradient(90deg,#84b9f3,#0e3d7e)}
.evolution{display:block;width:100%;max-width:760px;height:auto}
.evolution .grid{stroke:var(--line);stroke-width:1}.evolution .tick{fill:var(--muted);font-size:11px}
.evolution .trend{fill:none;stroke:var(--spark);stroke-width:2}.evolution .mean{fill:var(--spark);stroke:var(--surface);stroke-width:2}
.evolution .trial{fill:var(--muted);opacity:.55}.evolution .best{fill:none;stroke:var(--text);stroke-width:2}
.evolution .label{fill:var(--text);font-size:12px;font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}td.up{color:var(--good)}td.down{color:var(--bad)}
.matrix td.cell{background:rgba(37,125,224,calc(var(--share)*.8));min-width:44px}
pre{white-space:pre-wrap;background:var(--card);padding:10px;border-radius:8px;font-size:12px}
pre.error{color:var(--bad)}details{margin:6px 0}summary{cursor:pointer;color:var(--muted)}
</style></head><body>
{body}
</body></html>
'''
