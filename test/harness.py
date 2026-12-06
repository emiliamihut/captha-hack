"""Ajutoare pentru teste: serviciul pornit pe un port liber, pagini si dispozitive de test."""

from __future__ import annotations

import asyncio
import json
import math
import tempfile
from pathlib import Path
from types import SimpleNamespace

import aiohttp
import socketio

from device_channel import Channel, generate_device_key, public_key_of
from server.app import create_app
from server.shared import SEALED_EVENTS, VERSION, play_ms

FIXTURES = Path(__file__).resolve().parent / 'fixtures'
_DEFAULT = object()


class Refused(Exception):
    """Serverul a refuzat conexiunea; mesajul e codul refuzului."""


class Inbox:
    """Strange evenimentele unui socket, ca testul sa le poata astepta pe rand."""

    def __init__(self, name: str):
        self._name = name
        self._items = asyncio.Queue()

    def put(self, item) -> None:
        self._items.put_nowait(item)

    def count(self) -> int:
        return self._items.qsize()

    async def next(self, ms: int = 1000):
        try:
            return await asyncio.wait_for(self._items.get(), ms / 1000)
        except asyncio.TimeoutError:
            raise AssertionError(f'Niciun „{self._name}” în {ms} ms.') from None


class Client:
    """O conexiune socket.io de test."""

    def __init__(self, url: str, auth):
        self._url = url
        self._auth = auth
        self._listeners = {}
        self._refusal = None
        self.io = socketio.AsyncClient(reconnection=False)
        self.on('connect_error', self._refused)

    def _refused(self, data=None) -> None:
        self._refusal = data.get('message') if isinstance(data, dict) else data

    def on(self, event: str, listener) -> None:
        """listener(*args) e chemat la fiecare `event`; poate fi async."""
        if event not in self._listeners:
            self._listeners[event] = []

            async def dispatch(*args):
                for each in list(self._listeners[event]):
                    result = each(*args)
                    if asyncio.iscoroutine(result):
                        await result

            self.io.on(event, dispatch)
        self._listeners[event].append(listener)

    def answer(self, event: str, responder) -> None:
        """Ce intoarce responder(*args) pleaca inapoi ca raspuns (ack) la `event`."""
        async def respond(*args):
            result = responder(*args)
            return await result if asyncio.iscoroutine(result) else result

        self.io.on(event, respond)

    def inbox(self, event: str) -> Inbox:
        box = Inbox(event)
        self.on(event, lambda *args: box.put(args[0] if args else None))
        return box

    async def connect(self) -> 'Client':
        try:
            await self.io.connect(self._url, auth=self._auth, transports=['websocket'], wait_timeout=5)
        except socketio.exceptions.ConnectionError as error:
            raise Refused(self._refusal or str(error)) from None
        return self

    async def call(self, event: str, data=None, ms: int = 1000):
        """Trimite si asteapta raspunsul serverului."""
        return await self.io.call(event, data, timeout=ms / 1000)

    async def emit(self, event: str, data=None) -> None:
        await self.io.emit(event, data)

    async def close(self) -> None:
        try:
            await self.io.disconnect()
        except Exception:
            pass


class DeviceClient:
    """Un dispozitiv de test, primit de server.

    `states` si `messages` dau starile si mesajele probelor deja decriptate;
    `state_frames` si `frames` le dau asa cum au venit pe fir.
    """

    def __init__(self, client: Client, keys, enroll_key):
        self.socket = client
        self.keys = keys
        self.code = None
        self._channel = None
        self.states = Inbox('device:state')
        self.messages = Inbox('probe')
        self.state_frames = client.inbox('device:state')
        self.frames = client.inbox('probe')
        opened = {'device:state': self.states, 'probe': self.messages}

        def challenged(challenge):
            self._channel = Channel(keys, challenge, enroll_key)
            return self._channel.reply

        client.answer('device:challenge', challenged)
        for event in SEALED_EVENTS:
            client.on(event, lambda frame, event=event: opened[event].put(self._channel.open(event, frame)))

    def open(self, frame, event: str = 'probe'):
        return self._channel.open(event, frame)


class Service:
    """Serviciul pornit pentru un test."""

    def __init__(self, app, url: str, data_dir: Path):
        self.app = app
        self.url = url
        self.data_dir = data_dir
        self.config = app.config
        self.enrollment = app.enrollment
        self._clients = []
        self._http = aiohttp.ClientSession()

    async def api(self, method: str, route: str, body=_DEFAULT, headers=None) -> SimpleNamespace:
        """O cerere catre /api. `headers` adauga antete, ca un browser de pe alt site."""
        options = {} if body is _DEFAULT else {'data': json.dumps(body), 'headers': {'Content-Type': 'application/json'}}
        if headers:
            options['headers'] = {**options.get('headers', {}), **headers}
        async with self._http.request(method, f'{self.url}/api{route}', **options) as response:
            # un raspuns 204 nu are corp
            body = await response.json() if response.status != 204 else None
            return SimpleNamespace(status=response.status, body=body, headers=response.headers)

    async def post_raw(self, path: str, text: str) -> SimpleNamespace:
        """O cerere cu corpul dat ca text, cum ar trimite-o un client stricat."""
        headers = {'Content-Type': 'application/json'}
        async with self._http.post(f'{self.url}{path}', data=text.encode('utf-8'), headers=headers) as response:
            return SimpleNamespace(status=response.status, body=await response.json(), headers=response.headers)

    async def get(self, path: str, **options) -> SimpleNamespace:
        """O pagina sau un fisier al serverului."""
        async with self._http.get(f'{self.url}{path}', allow_redirects=False, **options) as response:
            return SimpleNamespace(status=response.status, body=await response.read(), headers=response.headers)

    def socket(self, auth) -> Client:
        """O conexiune inca nedeschisa: `await client.connect()`."""
        client = Client(self.url, auth)
        self._clients.append(client)
        return client

    async def device(self, auth=None, ready: bool = True, keys=None, enroll_key=_DEFAULT) -> DeviceClient:
        """Conecteaza un dispozitiv si asteapta prima lui stare (cu codul de legare).

        Implicit se declara si pregatit, ca un telefon pe care omul a atins "Pregateste vibratiile".
          keys         aceeasi pereche de chei = acelasi dispozitiv la reconectare
          enroll_key   cheia de inscriere; implicit cea a serverului (None = fara inscriere)
        Daca serverul refuza dispozitivul, arunca Refused cu codul refuzului.
        """
        keys = keys or generate_device_key()
        enroll_key = self.config.device_key if enroll_key is _DEFAULT else enroll_key
        client = self.socket({
            'role': 'device', 'v': VERSION, 'publicKey': public_key_of(keys), 'name': 'Telefon de test', **(auth or {}),
        })
        device = DeviceClient(client, keys, enroll_key)
        refused = asyncio.get_running_loop().create_future()

        def on_refused(data=None):
            if not refused.done():
                refused.set_exception(Refused(data.get('error') if isinstance(data, dict) else 'refused'))

        client.on('device:refused', on_refused)
        await client.connect()
        first = asyncio.ensure_future(device.states.next())
        await asyncio.wait({first, refused}, return_when=asyncio.FIRST_COMPLETED)
        if refused.done():
            first.cancel()
            raise refused.exception()
        refused.cancel()
        device.code = first.result()['code']
        if ready:
            await client.call('device:ready', {})
        return device

    async def session(self, body=_DEFAULT) -> dict:
        return (await self.api('POST', '/sessions', body)).body

    async def close(self) -> None:
        for client in self._clients:
            await client.close()
        await self._http.close()
        await self.app.close()


class Booter:
    """Porneste servicii pentru un test si le opreste la sfarsit."""

    def __init__(self):
        self._services = []
        self._folders = []

    async def __call__(self, **overrides) -> Service:
        """Serviciul pe un port liber, cu date intr-un folder temporar."""
        if 'data_dir' not in overrides:
            folder = tempfile.TemporaryDirectory(prefix='esti-uman-')
            self._folders.append(folder)
            overrides['data_dir'] = folder.name
        overrides.setdefault('log', lambda error: None)
        app = create_app(**overrides)
        port = await app.start(port=0, host='127.0.0.1')
        service = Service(app, f'http://127.0.0.1:{port}', Path(overrides['data_dir']))
        self._services.append(service)
        return service

    async def close(self) -> None:
        for service in reversed(self._services):
            await service.close()
        for folder in self._folders:
            folder.cleanup()


class Clock:
    """Ceas fals: testul muta timpul cu `clock.time += ms`."""

    def __init__(self, time: int = 1_000_000):
        self.time = time

    def __call__(self) -> int:
        return self.time


async def wait(ms: int) -> None:
    await asyncio.sleep(ms / 1000)


def pulses(pattern) -> int:
    """Cate pulsuri are un tipar de vibratii, adica cifra pe care o simte omul."""
    return sum(1 for index, ms in enumerate(pattern) if index % 2 == 0 and ms > 0)


def haptic_of(view: dict) -> dict:
    return next(probe for probe in view['probes'] if probe['id'] == 'haptic')


async def pass_haptic(app: Service, sid: str, device: DeviceClient, clock: Clock, answer=lambda digit, step: digit) -> dict:
    """Trece proba haptica ca un om: la fiecare cifra lasa vibratia sa se termine, apoi raspunde.

    Timpul trece pe ceasul fals `clock` (dat la pornire ca `now=clock`).
    `answer(digit, step)` poate schimba raspunsul; implicit e cifra corecta.
    """
    started = await app.api('POST', f'/sessions/{sid}/probes/haptic/start')
    assert started.status == 200, f"Proba nu a pornit: {started.body.get('error')}"
    while True:
        message = await device.messages.next()
        assert message['type'] == 'play', f"Așteptam „play”, a venit „{message['type']}”."
        digit = pulses(message['payload']['pattern'])
        clock.time += play_ms(digit) + 400
        reply = await app.api('POST', f'/sessions/{sid}/probes/haptic/submit', {'digit': answer(digit, message['payload']['step'])})
        if reply.body.get('done'):
            assert (await device.messages.next())['type'] == 'end'
            return reply.body


def _recording(shape: str) -> dict:
    return json.loads((FIXTURES / f'ecou-{shape}.json').read_text(encoding='utf-8'))


def human_session(challenge=None, shapes=None) -> dict:
    """O sesiune Ecou reala, desenata pe trackpad: doua figuri, fiecare de doua ori. Vine din
    doua inregistrari ale aceleiasi persoane, puse una dupa alta.

    Intoarce { payload, elapsedMs, rounds }: ce a trimis pagina, cat a trecut pe ceasul
    serverului si ce s-a cerut. Cu `challenge` (cel primit la pornirea probei), se
    deseneaza figurile cerute de server, din punctele de pornire alese de el.
    """
    if shapes is None:
        shapes = [asked['shape'] for asked in challenge['rounds']] if challenge else ['circle', 'star']
    first, second = (_recording(shape) for shape in shapes)
    later = first['elapsedMs'] + 400

    def shift(value):
        return [time + later for time in value] if isinstance(value, list) else value + later

    drawn = first['payload']['attempts'] + [
        {**attempt, 'times': {key: shift(value) for key, value in attempt['times'].items()}}
        for attempt in second['payload']['attempts']
    ]
    attempts = []
    for index, attempt in enumerate(drawn):
        start = challenge['rounds'][index // 2].get('start') if challenge else None
        if not start:
            attempts.append(attempt)
            continue
        dx = start[0] * attempt['board'][2] - attempt['dot'][0]
        dy = start[1] * attempt['board'][3] - attempt['dot'][1]
        attempts.append({
            **attempt,
            'dot': [attempt['dot'][0] + dx, attempt['dot'][1] + dy],
            'points': [{**point, 'x': point['x'] + dx, 'y': point['y'] + dy} for point in attempt['points']],
            'approach': [[x + dx, y + dy, *rest] for x, y, *rest in attempt['approach']],
        })
    rounds = []
    for index, shape in enumerate(shapes):
        dot, board = attempts[index * 2]['dot'], attempts[index * 2]['board']
        rounds.append({'shape': shape, 'start': [dot[0] / board[2], dot[1] / board[3]]})
    return {'payload': {**first['payload'], 'attempts': attempts}, 'elapsedMs': later + second['elapsedMs'], 'rounds': rounds}


def circle(count: int = 32, radius: float = 100) -> list:
    """Un traseu valid pentru Ecou: un cerc calculat, din `count` puncte."""
    return [
        [300 + radius * math.cos(index / count * 2 * math.pi), 200 + radius * math.sin(index / count * 2 * math.pi), index * 16]
        for index in range(count)
    ]


def computed() -> list:
    """Patru desene calculate, cat cere proba Ecou: doua figuri, fiecare de doua ori."""
    return [{'points': circle()} for _ in range(4)]
