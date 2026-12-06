"""Construieste serviciul de verificare: rutele HTTP, paginile si canalul in timp real."""

from __future__ import annotations

import asyncio
import signal
from pathlib import Path

import socketio
from aiohttp import web

from .config import load_config
from .devices import Devices
from .enrollment import Enrollment
from .errors import HttpError
from .probes import default_probes
from .routes import create_routes
from .runner import Runner
from .sessions import Sessions
from .shared import to_json
from .store import Store
from .tokens import Tokens

MAX_BODY_BYTES = 2 * 1024 * 1024
# Prin socket trec doar mesaje mici; datele mari (traseele) vin prin HTTP.
MAX_SOCKET_BYTES = 64 * 1024
SWEEP_SECONDS = 60
HELPER_DOWNLOAD_NAME = 'EstiUman-Helper-mac.zip'

# Clientul socket.io al paginilor. Paginile il cer de la /socket.io/, ca la serverul socket.io din Node.
SOCKET_CLIENT = 'vendor/socket.io.esm.min.js'

TEXT_TYPES = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain',
}


def stop_on_signal(stop: asyncio.Event) -> None:
    """La Ctrl+C sau la oprire, `stop` e setat si serverul inchide frumos."""
    loop = asyncio.get_running_loop()
    for name in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(name, stop.set)
        except NotImplementedError:  # Windows
            signal.signal(name, lambda *_: loop.call_soon_threadsafe(stop.set))


async def _no_server_header(request: web.Request, response: web.StreamResponse) -> None:
    """Raspunsurile nu spun cu ce e facut serverul."""
    response.headers.popall('Server', None)


def _json(data, status: int) -> web.Response:
    return web.json_response(data, status=status, dumps=to_json)


def _not_found() -> web.Response:
    return web.Response(status=404, text='Pagina nu există.', content_type='text/plain', charset='utf-8',
                        headers={'Cache-Control': 'no-cache'})


def _file_response(file: Path) -> web.FileResponse:
    response = web.FileResponse(file)
    kind = TEXT_TYPES.get(file.suffix.lower())
    if kind:
        response.headers['Content-Type'] = f'{kind}; charset=utf-8'
    # Browserul pastreaza fisierul, dar intreaba de fiecare data daca s-a schimbat. Fara antet
    # ghiceste singur cat sa-l pastreze si, dupa o schimbare, amesteca pagina noua cu scripturi
    # si stiluri vechi: arata stricat si butoanele nu mai fac nimic.
    response.headers['Cache-Control'] = 'no-cache'
    return response


def _cache_is_suspect(request: web.Request, file: Path) -> bool:
    """Copia paginii din browser e mai veche decat fisierul, sau omul a cerut reincarcare completa."""
    since = request.if_modified_since
    if since is None and 'If-None-Match' not in request.headers:
        # reincarcarea completa (Cmd+Shift+R) ocoleste copiile si trimite no-cache
        return 'no-cache' in request.headers.get('Cache-Control', '').lower()
    try:
        return since is not None and int(file.stat().st_mtime) > since.timestamp()
    except (OSError, ValueError, OverflowError):
        return False


def static_files(root: Path):
    """Fisierele unui folder, cu index.html pentru foldere. Fisierele cu punct in fata nu se dau."""
    base = root.resolve()

    async def handler(request: web.Request) -> web.StreamResponse:
        tail = request.match_info.get('tail', '')
        parts = tail.split('/')
        folder = tail == '' or tail.endswith('/')
        if folder:
            parts = parts[:-1]
        if any(part == '' or part.startswith('.') or '\\' in part or '\0' in part for part in parts):
            return _not_found()
        try:
            target = base.joinpath(*parts).resolve()
        except (OSError, ValueError):
            return _not_found()
        if target != base and base not in target.parents:
            return _not_found()
        if target.is_dir():
            if not folder:
                query = f'?{request.query_string}' if request.query_string else ''
                return web.Response(status=301, headers={'Location': f'{request.path}/{query}', 'Cache-Control': 'no-cache'})
            target = target / 'index.html'
        elif folder:
            return _not_found()
        if not target.is_file():
            return _not_found()
        response = _file_response(target)
        if target.suffix.lower() == '.html' and _cache_is_suspect(request, target):
            # Un browser cu o pagina veche poate tine si scripturi sau stiluri vechi, primite candva
            # fara Cache-Control: pe acelea nu le reverifica singur. Le arunca pe toate, pentru tot
            # site-ul, si le cere din nou.
            response.headers['Clear-Site-Data'] = '"cache"'
        return response

    return handler


class App:
    """Serviciul de verificare, construit dar nepornit. `overrides` schimba setarile in teste."""

    def __init__(self, **overrides):
        config = self.config = load_config(**overrides)
        probes = config.probes if config.probes is not None else default_probes()

        # Fara verificarea originii si fara antete CORS, ca la serverul socket.io din Node: accesul il
        # dau id-ul sesiunii si cheia dispozitivului, nu cookie-uri, iar un tunel sau un proxy care
        # schimba numele gazdei nu trebuie sa opreasca telefonul.
        self.sio = socketio.AsyncServer(async_mode='aiohttp', max_http_buffer_size=MAX_SOCKET_BYTES, cors_allowed_origins=[])
        self.sessions = Sessions(config)
        self.enrollment = Enrollment(config.data_dir, config.device_key)
        config.device_key = self.enrollment.key  # cea din mediu sau cea facuta acum
        self.devices = Devices(self.sio, self.sessions, self.enrollment, config)
        self.store = Store(config.data_dir)
        self.tokens = Tokens(config)
        self.runner = Runner(probes, self.devices, self.store, config)

        self.web = web.Application(client_max_size=MAX_BODY_BYTES, middlewares=[self._guard])
        self.web.on_response_prepare.append(_no_server_header)
        self.sio.attach(self.web)
        self.web.add_routes(create_routes(config, probes, self.sessions, self.devices, self.runner, self.tokens))
        self.web.router.add_get('/socket.io/socket.io.esm.min.js', self._socket_client)
        # aplicatia helper pentru Mac (helpers/trackpad/app), daca a fost construita
        self.web.router.add_get('/download/helper-mac.zip', self._download_helper)
        self.web.router.add_get('/shared/{tail:.*}', static_files(config.shared_dir))
        self.web.router.add_get('/{tail:.*}', static_files(config.web_dir))

        self._runner = None
        self._sweeper = None
        self.port = None

    @web.middleware
    async def _guard(self, request: web.Request, handler):
        """Raspunsurile de eroare si antetele comune."""
        api = request.path == '/api' or request.path.startswith('/api/')
        try:
            response = await handler(request)
        except HttpError as error:
            response = _json({'error': error.code, 'message': error.message}, error.status)
        except web.HTTPException as error:
            if error.status in (404, 405) and not request.path.startswith('/socket.io/'):
                if api:
                    response = _json({'error': 'not_found', 'message': 'Ruta nu există.'}, 404)
                else:
                    response = _not_found()
            elif api and 400 <= error.status < 500:
                # JSON stricat sau corp prea mare
                response = _json({'error': 'bad_request', 'message': 'Cererea nu a putut fi citită.'}, error.status)
            else:
                raise
        except asyncio.CancelledError:
            raise
        except Exception as error:
            self.config.log(error)
            response = _json({'error': 'server_error', 'message': 'Eroare de server.'}, 500)
        if not response.prepared:
            response.headers['X-Content-Type-Options'] = 'nosniff'
            if api:
                response.headers['Cache-Control'] = 'no-store'
        return response

    async def _socket_client(self, request: web.Request) -> web.StreamResponse:
        file = self.config.web_dir / SOCKET_CLIENT
        return _file_response(file) if file.is_file() else _not_found()

    async def _download_helper(self, request: web.Request) -> web.StreamResponse:
        file = self.config.helper_app_file
        if not file.is_file():
            return web.Response(
                status=404,
                text='Aplicația helper nu e construită pe acest server (npm run app).',
                content_type='text/plain',
                charset='utf-8',
            )
        return web.FileResponse(file, headers={
            'Content-Type': 'application/zip',
            'Content-Disposition': f'attachment; filename={HELPER_DOWNLOAD_NAME}',
        })

    async def _sweep(self) -> None:
        while True:
            await asyncio.sleep(SWEEP_SECONDS)
            self.sessions.sweep()

    async def start(self, port=None, host=None) -> int:
        """Porneste serverul si intoarce portul pe care asculta."""
        self._runner = web.AppRunner(self.web, access_log=None, shutdown_timeout=1)
        await self._runner.setup()
        site = web.TCPSite(self._runner, self.config.host if host is None else host,
                           self.config.port if port is None else port)
        await site.start()
        self.port = self._runner.addresses[0][1]
        self._sweeper = asyncio.ensure_future(self._sweep())
        return self.port

    async def close(self) -> None:
        if self._sweeper is not None:
            self._sweeper.cancel()
            self._sweeper = None
        await self.devices.flush()
        try:
            await asyncio.wait_for(self.sio.eio.disconnect(), 5)  # toate conexiunile
        except Exception:
            pass
        await self.devices.close()
        await self.sio.shutdown()
        if self._runner is not None:
            await self._runner.cleanup()
            self._runner = None


def create_app(**overrides) -> App:
    return App(**overrides)
