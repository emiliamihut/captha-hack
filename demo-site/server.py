"""Site de test: o carte de oaspeti in care poate scrie doar cine a trecut de verificare.

  python demo-site/server.py        (sau: npm run site)

Joaca rolul unui site oarecare care foloseste serviciul. E un server separat, cu API-ul
lui, si nu decide nimic singur: pentru fiecare mesaj intreaba serviciul de verificare
ce inseamna tokenul primit de la browser.
"""

from __future__ import annotations

import asyncio
import json
import os
import signal
import sys
from pathlib import Path
from urllib.parse import urlsplit

import aiohttp
from aiohttp import web

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))  # pornit ca script, din orice folder

from server.app import static_files  # noqa: E402
from server.config import DEMO_SITE_PORT, DEV_SITE_SECRET  # noqa: E402
from server.store import iso_now  # noqa: E402

PUBLIC_DIR = Path(__file__).resolve().parent / 'public'
MAX_BODY_BYTES = 10 * 1024
MAX_MESSAGES = 50
VERIFY_TIMEOUT_S = 5


def _clean(value, limit: int) -> str:
    return value.strip()[:limit] if isinstance(value, str) else ''


def _reply(status: int, body: dict) -> web.Response:
    return web.json_response(body, status=status, dumps=lambda data: json.dumps(data, ensure_ascii=False))


class Site:
    """Site-ul de test, construit dar nepornit.

      verify_url          unde ajunge serverul acesta la serviciul de verificare
      verify_public_url   unde ajunge browserul la serviciu; implicit aceeasi gazda ca site-ul,
                          pe portul serviciului
      secret              secretul site-ului, stiut doar de el si de serviciu
    """

    def __init__(self, verify_url=None, verify_public_url=None, secret=None):
        self.verify_url = verify_url or os.environ.get('VERIFY_URL') or 'http://localhost:3000'
        self.verify_public_url = verify_public_url or os.environ.get('VERIFY_PUBLIC_URL')
        self.secret = secret or os.environ.get('SITE_SECRET') or DEV_SITE_SECRET
        self.messages = []
        self.port = None
        self._runner = None

        self.web = web.Application(client_max_size=MAX_BODY_BYTES)
        self.web.router.add_get('/api/config', self._config)
        self.web.router.add_get('/api/messages', self._list)
        self.web.router.add_post('/api/messages', self._publish)
        self.web.router.add_get('/{tail:.*}', static_files(PUBLIC_DIR))

    async def _config(self, request: web.Request) -> web.Response:
        if self.verify_public_url:
            return _reply(200, {'verifyUrl': self.verify_public_url})
        port = urlsplit(self.verify_url).port
        host = request.url.host or 'localhost'
        if ':' in host:
            host = f'[{host}]'  # adresa IPv6
        return _reply(200, {'verifyUrl': f"http://{host}{f':{port}' if port else ''}"})

    async def _list(self, request: web.Request) -> web.Response:
        return _reply(200, {'messages': self.messages})

    async def _publish(self, request: web.Request) -> web.Response:
        body = {}
        if request.content_type == 'application/json':
            try:
                body = await request.json()
            except ValueError:
                return _reply(400, {'error': 'bad_request', 'message': 'Cererea nu a putut fi citită.'})
        if not isinstance(body, dict):
            body = {}
        name = _clean(body.get('name'), 40)
        text = _clean(body.get('text'), 280)
        token = body.get('token')
        if not name or not text:
            return _reply(400, {'error': 'bad_message', 'message': 'Scrie un nume și un mesaj.'})
        if not isinstance(token, str) or not token:
            return _reply(400, {'error': 'token_required', 'message': 'Lipsește tokenul de verificare.'})

        try:
            timeout = aiohttp.ClientTimeout(total=VERIFY_TIMEOUT_S)
            async with aiohttp.ClientSession(timeout=timeout) as http:
                async with http.post(f'{self.verify_url}/api/siteverify', json={'secret': self.secret, 'token': token}) as check:
                    accepted = check.status < 400
                    answer = await check.json()
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            return _reply(502, {'error': 'verify_unreachable', 'message': 'Serviciul de verificare nu răspunde.'})
        if not isinstance(answer, dict):
            return _reply(502, {'error': 'verify_unreachable', 'message': 'Serviciul de verificare nu răspunde.'})
        if not accepted:
            return _reply(502, {'error': 'verify_refused',
                                'message': f"Serviciul de verificare a refuzat cererea ({answer.get('error')})."})
        if not answer.get('success'):
            return _reply(403, {'error': 'bad_token', 'reason': answer.get('error'),
                                'message': 'Tokenul nu e valid sau a fost deja folosit.'})
        # Regula acestui site: publica doar daca verdictul sesiunii e "human".
        if answer.get('verdict') != 'human':
            return _reply(403, {'error': 'not_human', 'verdict': answer.get('verdict'),
                                'message': 'Verificarea nu a confirmat un om.'})

        self.messages.insert(0, {'name': name, 'text': text, 'at': iso_now()})
        del self.messages[MAX_MESSAGES:]
        return _reply(201, {'messages': self.messages})

    async def start(self, port: int = DEMO_SITE_PORT, host=None) -> int:
        """Porneste site-ul si intoarce portul pe care asculta."""
        self._runner = web.AppRunner(self.web, access_log=None, shutdown_timeout=1)
        await self._runner.setup()
        await web.TCPSite(self._runner, host, port).start()
        self.port = self._runner.addresses[0][1]
        return self.port

    async def close(self) -> None:
        if self._runner is not None:
            await self._runner.cleanup()
            self._runner = None


def create_site(**options) -> Site:
    return Site(**options)


async def main() -> None:
    site = create_site()
    try:
        port = await site.start(int(os.environ.get('SITE_PORT') or 0) or DEMO_SITE_PORT)
    except OSError as error:
        raise SystemExit(f'Site-ul de test nu a putut porni: {error}') from None
    print(f'Site-ul de test a pornit: http://localhost:{port}', flush=True)
    stop = asyncio.Event()
    for name in (signal.SIGINT, signal.SIGTERM):
        asyncio.get_running_loop().add_signal_handler(name, stop.set)
    await stop.wait()
    await site.close()


if __name__ == '__main__':
    asyncio.run(main())
