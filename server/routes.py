"""Rutele HTTP de sub /api."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
from urllib.parse import urlsplit

from aiohttp import web
from yarl import URL

from .config import LOCAL_ADDRESSES, lan_addresses
from .errors import HttpError
from .qr import qr_svg
from .shared import BRIGHTNESS_OBSERVE_MS, BRIGHTNESS_WINDOW_MS, to_json

_PAIR_FRAGMENT = re.compile(r'(pair=[A-Za-z0-9_-]{16,64})?')
_LOCAL_HOST = re.compile(r'(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?', re.IGNORECASE)


class Limiter:
    """Cel mult `per_minute` chemari pe minut pentru fiecare cheie."""

    def __init__(self, per_minute, now):
        self._per_minute = per_minute
        self._now = now
        self._window_start = now()
        self._counts = {}

    def allow(self, key) -> bool:
        if self._now() - self._window_start >= 60_000:
            self._counts.clear()
            self._window_start = self._now()
        count = self._counts.get(key, 0) + 1
        self._counts[key] = count
        return count <= self._per_minute


def _same_secret(given, expected: str) -> bool:
    def digest(text: str) -> bytes:
        return hashlib.sha256(text.encode('utf-8')).digest()

    return isinstance(given, str) and hmac.compare_digest(digest(given), digest(expected))


def _local_port(request: web.Request) -> int:
    name = request.transport.get_extra_info('sockname') if request.transport else None
    return name[1] if name else 0


async def read_body(request: web.Request):
    """Corpul JSON al cererii: un dict sau o lista. None daca cererea nu trimite JSON."""
    if request.content_type != 'application/json':
        return None
    text = await request.text()
    if not text.strip():
        return {}
    try:
        body = json.loads(text)
    except ValueError:
        raise web.HTTPBadRequest()
    if not isinstance(body, (dict, list)):
        raise web.HTTPBadRequest()
    return body


def _field(body, name):
    return body.get(name) if isinstance(body, dict) else None


def _same_origin(request: web.Request) -> bool:
    """Cererea vine de la o pagina a acestui server (sau nu vine dintr-un browser)."""
    origin = request.headers.get('Origin')
    return not origin or origin == f"{request.scheme}://{request.headers.get('Host', '')}"


def create_routes(config, probes, sessions, devices, runner, tokens) -> list:
    allow_session = Limiter(config.sessions_per_minute, config.now)
    allow_pair = Limiter(config.pairs_per_minute, config.now)

    def reply(data, status: int = 200) -> web.Response:
        return web.json_response(data, status=status, dumps=to_json)

    def is_local_demo(request: web.Request) -> bool:
        return request.remote in LOCAL_ADDRESSES and not config.production

    def client_of(request: web.Request) -> str:
        """Adresa vizitatorului. Prin tunelul pornit pe acest calculator, cea data de tunel."""
        remote = request.remote or ''
        if remote in LOCAL_ADDRESSES:
            forwarded = request.headers.get('CF-Connecting-IP', '').strip()
            if 0 < len(forwarded) <= 45:
                return forwarded
        return remote

    def session_of(request: web.Request):
        session = sessions.get(request.match_info['sid'])
        if session is None:
            raise HttpError(404, 'session_not_found', 'Sesiunea nu există sau a expirat.')
        return session

    def probe_of(request: web.Request):
        probe = probes.get(request.match_info['probe'])
        if probe is None:
            raise HttpError(404, 'probe_not_found', 'Proba nu există.')
        return probe

    def allowed_return(raw) -> URL:
        """Adresa la care pagina are voie sa se intoarca dupa verificare."""
        url = None
        try:
            if isinstance(raw, str):
                url = URL(raw)
                if str(url.origin()) not in config.return_origins:
                    url = None
        except ValueError:
            url = None
        if url is None:
            raise HttpError(400, 'return_not_allowed', 'Adresa de întoarcere nu e pe lista serverului (RETURN_ORIGINS).')
        return url

    async def info(request: web.Request) -> web.Response:
        port = _local_port(request)
        return reply({
            'lanUrls': [f'http://{address}:{port}' for address in lan_addresses()],
            'helperApp': config.helper_app_file.exists(),  # pagina arata descarcarea doar daca are ce da
        })

    # QR doar pentru pagina de dispozitiv a acestui server, eventual cu tokenul de legare,
    # ca sa nu devina un generator de QR pentru orice.
    async def qr(request: web.Request) -> web.Response:
        raw = request.query.get('url')
        href = None
        if isinstance(raw, str) and len(raw) <= 300 and not re.search(r'[\s\\\x00-\x1f\x7f]', raw):
            try:
                url = urlsplit(raw)
                host = url.netloc.lower()
                port = _local_port(request)
                hosts = [request.headers.get('Host', '').lower(), *(f'{address}:{port}' for address in lan_addresses())]
                ok = (
                    url.scheme in ('http', 'https')
                    and host != ''
                    and '@' not in host
                    and host in hosts
                    and url.path == '/device/'
                    and '?' not in raw
                    and _PAIR_FRAGMENT.fullmatch(url.fragment) is not None
                    and raw.count('#') <= 1
                )
                if ok:
                    href = f'{url.scheme}://{host}/device/' + (f'#{url.fragment}' if url.fragment else '')
            except ValueError:
                href = None
        if href is None:
            raise HttpError(400, 'bad_url', 'Codul QR se face doar pentru pagina de dispozitiv a acestui server.')
        return web.Response(text=qr_svg(href), content_type='image/svg+xml', charset='utf-8')

    # ── Sesiuni ────────────────────────────────────────────────────────────────

    async def create_session(request: web.Request) -> web.Response:
        body = await read_body(request)
        if not allow_session.allow(request.remote):
            raise HttpError(429, 'too_many_sessions', 'Prea multe sesiuni într-un minut. Încearcă puțin mai târziu.')
        client = client_of(request)
        if runner.ban_left_ms(client) > 0:
            raise HttpError(403, 'access_denied', 'Acces refuzat: verificarea a detectat automatizare.')
        session = sessions.create()
        session.client = client
        # Browserul care avea deja un dispozitiv legat il pastreaza in sesiunea noua.
        previous = sessions.get(_field(body, 'previous'))
        if previous is not None:
            devices.transfer(previous, session)
        return reply(runner.describe(session), 201)

    async def get_session(request: web.Request) -> web.Response:
        return reply(runner.describe(session_of(request)))

    async def refresh_ecou(request: web.Request) -> web.Response:
        session = session_of(request)
        if is_local_demo(request):
            state = session.probes.get('ecou')
            if state is not None:
                state.run = None  # o analiza deja pornita nu mai poate actualiza runda noua
                state.result = None
        return reply(runner.describe(session))

    async def pair_device(request: web.Request) -> web.Response:
        body = await read_body(request)
        session = session_of(request)
        # codul are doar patru caractere: fara limita, ar putea fi ghicit din multe sesiuni
        if not allow_pair.allow(request.remote):
            raise HttpError(429, 'too_many_pair_tries', 'Prea multe coduri încercate. Încearcă puțin mai târziu.')
        devices.pair(session, _field(body, 'code'))
        return reply(runner.describe(session))

    # link de legare pentru QR: telefonul care il deschide se leaga direct, fara cod
    async def pair_link(request: web.Request) -> web.Response:
        return reply(devices.pair_link(session_of(request)), 201)

    # pagina renunta la dispozitiv, de exemplu ca sa lege telefonul in locul altuia
    async def release_device(request: web.Request) -> web.Response:
        session = session_of(request)
        devices.release(session)
        return reply(runner.describe(session))

    # ── Probe ──────────────────────────────────────────────────────────────────

    async def start_probe(request: web.Request) -> web.Response:
        session = session_of(request)
        probe = probe_of(request)
        # Doar demo local: o pagina de la distanta nu are voie sa umble la ecranul acestui calculator.
        if probe.id == 'brightness' and config.brightness_local_token:
            local = (
                is_local_demo(request)
                and _LOCAL_HOST.fullmatch(request.headers.get('Host', '')) is not None
                and _same_origin(request)
                and request.headers.get('Sec-Fetch-Site') not in ('cross-site', 'same-site')
            )
            if not local:
                raise HttpError(403, 'brightness_local_only',
                                'Deschide verificarea prin lumină pe http://localhost, pe calculatorul care rulează helperul.')
            devices.auto_pair_brightness(session)
        return reply(await runner.start(session, probe))

    # Pagina intreaba cand are voie sa raspunda. Pana la sfarsitul intervalului de observare nu
    # afla daca helperul a terminat mai devreme: durata redarii ar spune ceva despre numar.
    async def brightness_status(request: web.Request) -> web.Response:
        session = session_of(request)
        state = session.probes.get('brightness')
        run = state.run if state is not None else None
        play_id = run.secret.get('play_id') if run is not None else None
        if play_id is None or play_id != request.query.get('id'):
            return reply({'state': 'failed'})
        started = run.secret['started']
        release = started + BRIGHTNESS_OBSERVE_MS
        now = config.now()
        if now < release:
            return reply({'state': 'observing'})
        if now > started + BRIGHTNESS_WINDOW_MS:
            return reply({'state': 'failed'})
        playback = devices.brightness_playback(session, play_id, release)
        return reply({'state': 'ready' if playback == 'ok' else 'failed'})

    # Pagina isi reinnoieste dreptul scurt asupra ecranului; plecarea ei anuleaza doar redarea aceasta.
    async def brightness_control(request: web.Request) -> web.Response:
        body = await read_body(request)
        if not _same_origin(request) or request.headers.get('Sec-Fetch-Site') == 'cross-site':
            raise HttpError(403, 'brightness_origin', 'Origine nepermisă.')
        session = session_of(request)
        state = session.probes.get('brightness')
        run = state.run if state is not None else None
        play_id, action = _field(body, 'id'), _field(body, 'action')
        if action not in ('lease', 'cancel') or not isinstance(play_id, str):
            raise HttpError(400, 'bad_payload', 'Comandă invalidă.')
        if run is not None and run.secret.get('play_id') == play_id:
            if devices.brightness_playback(session, play_id) == 'pending':
                devices.send_to_device(session, {'probe': 'brightness', 'type': action, 'payload': {'id': play_id}})
            if action == 'cancel':
                state.run = None
        return web.Response(status=204)

    async def submit_probe(request: web.Request) -> web.Response:
        body = await read_body(request)
        payload = {} if body is None else body
        return reply(await runner.submit(session_of(request), probe_of(request), payload))

    # ── Pentru site-urile care folosesc verificarea ────────────────────────────

    # Pagina cere un token dupa ce are un verdict si il duce site-ului.
    async def issue_token(request: web.Request) -> web.Response:
        body = await read_body(request)
        session = session_of(request)
        view = runner.describe(session)
        if view['verdict'] == 'pending':
            raise HttpError(409, 'no_verdict', 'Termină mai întâi cel puțin o probă.')
        if session.token_issued:
            raise HttpError(409, 'token_already_issued', 'Sesiunea a dat deja un token. Pornește o sesiune nouă.')
        target = allowed_return(body['returnUrl']) if isinstance(body, dict) and 'returnUrl' in body else None

        session.token_issued = True
        issued = tokens.issue({
            'verdict': view['verdict'],
            'probes': {probe['id']: probe['result']['verdict'] if probe['result'] else None for probe in view['probes']},
        })
        redirect = None
        if target is not None:
            if not target.path:
                target = target.with_path('/', keep_query=True, keep_fragment=True)
            redirect = str(target.update_query(token=issued['token']))
        return reply({'token': issued['token'], 'expiresAt': issued['expiresAt'], 'redirect': redirect}, 201)

    # Serverul site-ului intreaba aici ce inseamna tokenul. Raspunsul e valabil o singura data.
    async def site_verify(request: web.Request) -> web.Response:
        body = await read_body(request)
        if not _same_secret(_field(body, 'secret'), config.site_secret):
            raise HttpError(401, 'bad_secret', 'Secretul site-ului e greșit.')
        return reply(tokens.redeem(_field(body, 'token')))

    async def missing(request: web.Request) -> web.Response:
        raise HttpError(404, 'not_found', 'Ruta nu există.')

    return [
        web.get('/api/info', info),
        web.get('/api/qr', qr),
        web.post('/api/sessions', create_session),
        web.get('/api/sessions/{sid}', get_session),
        web.post('/api/sessions/{sid}/probes/ecou/refresh', refresh_ecou),
        web.post('/api/sessions/{sid}/device', pair_device),
        web.post('/api/sessions/{sid}/pair-link', pair_link),
        web.delete('/api/sessions/{sid}/device', release_device),
        web.get('/api/sessions/{sid}/probes/brightness/status', brightness_status),
        web.post('/api/sessions/{sid}/probes/brightness/control', brightness_control),
        web.post('/api/sessions/{sid}/probes/{probe}/start', start_probe),
        web.post('/api/sessions/{sid}/probes/{probe}/submit', submit_probe),
        web.post('/api/sessions/{sid}/token', issue_token),
        web.post('/api/siteverify', site_verify),
        web.route('*', '/api', missing),
        web.route('*', '/api/{tail:.*}', missing),
    ]
