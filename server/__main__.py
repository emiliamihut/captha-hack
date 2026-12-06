"""Porneste serviciul de verificare.

  python -m server            porneste serverul
  python -m server --watch    il reporneste singur cand se schimba codul din server/ (dezvoltare)
"""

from __future__ import annotations

import asyncio
import errno
import functools
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

from .app import create_app
from .config import DEV_SITE_SECRET, ROOT, lan_addresses

WATCH_SECONDS = 0.5
say = functools.partial(print, flush=True)


async def main() -> None:
    app = create_app()
    config = app.config
    try:
        await app.start()
    except OSError as error:
        await app.close()
        if error.errno == errno.EADDRINUSE:
            raise SystemExit(f'Portul {config.port} e ocupat: rulează deja un server? Oprește-l sau pornește cu PORT=<alt port>.') from None
        raise

    say('Serviciul de verificare a pornit.')
    say(f'  pe acest calculator:  http://localhost:{config.port}')
    for address in lan_addresses():
        say(f'  în rețeaua locală:    http://{address}:{config.port}')
    # Doar dispozitivele inscrise primesc cifrele. Cheia de inscriere apare numai aici, in terminal.
    say(f'  dispozitive înscrise: {app.enrollment.count()}')
    say('  trackpad:             npm run trackpad (pe acest calculator se înscrie singur)')
    built = config.helper_app_file.exists()
    say(f"  aplicația helper:     {'pagina o dă la descărcare' if built else 'npm run app o construiește, apoi pagina o dă la descărcare'}")
    # cheia venita din mediu nu se scrie in terminal: jurnalele pot ajunge la altii
    shown_key = '<DEVICE_KEY>' if os.environ.get('DEVICE_KEY') else config.device_key
    say(f'  telefon, o dată:      <adresa https a serviciului>/device/#key={shown_key}')
    say('                        apoi scanează codul QR din pagina deschisă prin https.')
    if not app.enrollment.strong_key:
        say('  DEVICE_KEY e prea scurtă: folosește cel puțin 16 caractere aleatoare.')
    if config.site_secret == DEV_SITE_SECRET:
        say('  SITE_SECRET nu e setat: se folosește secretul de dezvoltare.')

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for name in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(name, stop.set)
    await stop.wait()
    await app.close()


def _stamps() -> dict:
    """Cand a fost schimbat ultima oara fiecare fisier Python al serverului."""
    stamps = {}
    for file in Path(__file__).resolve().parent.rglob('*.py'):
        try:
            stamps[str(file)] = file.stat().st_mtime_ns
        except OSError:
            pass  # sters intre timp
    return stamps


def watch() -> None:
    """Tine serverul pornit si il reporneste la fiecare schimbare din server/. Sesiunile se pierd la repornire."""
    def on_term(signum, frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, on_term)
    child = None
    try:
        while True:
            seen = _stamps()
            child = subprocess.Popen([sys.executable, '-m', 'server'], cwd=str(ROOT))
            while child.poll() is None and _stamps() == seen:
                time.sleep(WATCH_SECONDS)
            if child.poll() is None:
                say('S-a schimbat codul: repornesc serverul…')
                child.terminate()
                child.wait()
            else:
                say(f'Serverul s-a oprit (cod {child.returncode}). Îl repornesc la următoarea schimbare din server/.')
                while _stamps() == seen:
                    time.sleep(WATCH_SECONDS)
    except KeyboardInterrupt:
        pass
    finally:
        # la Ctrl+C serverul primeste si el semnalul; ii lasam timp sa inchida frumos
        if child is not None and child.poll() is None:
            try:
                child.wait(timeout=1)
            except (subprocess.TimeoutExpired, KeyboardInterrupt):
                child.terminate()
                child.wait()


if __name__ == '__main__':
    if '--watch' in sys.argv[1:]:
        watch()
    else:
        asyncio.run(main())
