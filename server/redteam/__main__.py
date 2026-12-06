"""python -m server.redteam: campania echipei rosii, din terminal."""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
from pathlib import Path

from ..config import ROOT
from ..store import iso_now
from .attacker import MODEL, NAIVE_GENERATOR, ClaudeAttacker, Refused, ScriptedAttacker
from .campaign import DEFAULT_TARGET, Campaign, SiteRefused, latest_campaign, summary
from .envfile import load_env
from .report import write as write_report

NO_KEY = (
    'Lipsește cheia API. Deschide fișierul .env din rădăcina proiectului și pune cheia după egal:\n'
    '  ANTHROPIC_API_KEY=sk-ant-...\n'
    '(fără spații și fără ghilimele; .env nu intră în git). Apoi rulează din nou npm run redteam.'
)


def parse(argv):
    parser = argparse.ArgumentParser(prog='python -m server.redteam',
                                     description='Claude încearcă să păcălească proba Ecou din afara site-ului: doar prin HTTP, '
                                                 'vede doar verdictele. Pornește întâi site-ul (npm start).')
    parser.add_argument('--target', default=DEFAULT_TARGET, help=f'adresa site-ului testat (implicit {DEFAULT_TARGET})')
    parser.add_argument('--iterations', type=int, default=6, help='câte runde are voie să evolueze (implicit 6; se oprește singur dacă trece)')
    parser.add_argument('--trials', type=int, default=3, help='sesiuni noi pe rundă, pentru rata de trecere (implicit 3)')
    parser.add_argument('--effort', choices=('low', 'medium', 'high', 'xhigh', 'max'), default='high')
    parser.add_argument('--max-cost', type=float, default=10.0, help='nu mai cere runde noi peste atâția dolari (implicit 10)')
    parser.add_argument('--dry-run', action='store_true', help='fără API: un generator simplu, ca să verifici circuitul')
    parser.add_argument('--continue', dest='resume', action='store_true',
                        help='pornește de la jurnalul și cel mai bun generator al campaniei anterioare')
    parser.add_argument('--report', metavar='FOLDER', help='refă doar report.html dintr-o campanie salvată')
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse(argv)
    if args.report:
        folder = Path(args.report)
        report = json.loads((folder / 'campaign.json').read_text(encoding='utf-8'))
        print(f'Raport: {write_report(folder, report)}')
        return 0
    load_env(ROOT / '.env')
    if args.dry_run:
        attacker = ScriptedAttacker([NAIVE_GENERATOR])
    elif not (os.environ.get('ANTHROPIC_API_KEY') or os.environ.get('ANTHROPIC_AUTH_TOKEN')):
        print(NO_KEY, file=sys.stderr)
        return 2
    else:
        try:
            attacker = ClaudeAttacker(effort=args.effort)
        except ImportError:
            print('Lipsește pachetul anthropic. Rulează: npm run setup', file=sys.stderr)
            return 2
    out_dir = ROOT / 'data' / 'redteam' / re.sub(r'[:.]', '-', iso_now())
    who = 'generator simplu, fără API' if args.dry_run else f'{MODEL}, effort {args.effort}, plafon ${args.max_cost:g}'
    print(f'Echipa roșie Ecou: {args.iterations} runde × {args.trials} sesiuni pe {args.target}, doar verdictele, {who}')
    print(f'Raport (se actualizează după fiecare rundă): {out_dir / "report.html"}')
    previous = latest_campaign(ROOT / 'data' / 'redteam') if args.resume else None
    if args.resume:
        print(f'Continuă campania {previous["folder"]} ({len(previous["iterations"])} runde)' if previous
              else 'Nu există o campanie anterioară din afara site-ului: pornesc de la zero.')
    campaign = Campaign(attacker, target=args.target, iterations=args.iterations, trials=args.trials,
                        out_dir=out_dir, max_cost=None if args.dry_run else args.max_cost, previous=previous)
    try:
        report = asyncio.run(campaign.run())
    except SiteRefused as error:
        print(f'\nOprit: {error}', file=sys.stderr)
        if 'nu raspunde' in str(error):
            print('Pornește site-ul într-un alt terminal (npm start), apoi rulează din nou.', file=sys.stderr)
        return 1
    except Refused as error:
        print(f'Modelul a refuzat cererea: {error}', file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print('\nOprit. Rundele terminate sunt salvate.', file=sys.stderr)
        return 130
    except Exception as error:
        if type(error).__name__ == 'AuthenticationError':
            print('Cheia API e greșită sau revocată: verifică ANTHROPIC_API_KEY din .env.', file=sys.stderr)
            return 2
        raise
    print(summary(report))
    print(f'\nDesenele, rundă cu rundă: {out_dir / "report.html"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
