"""Setarile serverului: variabile de mediu, apoi ce se da la constructie (folosit in teste)."""

from __future__ import annotations

import math
import os
import socket
import sys
import time
import traceback
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent

# Secret comun doar pentru rulat local. La orice instalare reala setati SITE_SECRET.
DEV_SITE_SECRET = 'secret-doar-pentru-local'

# Portul site-ului de test (demo-site).
DEMO_SITE_PORT = 4000

# Adresele de la care vine o cerere facuta chiar de pe acest calculator.
LOCAL_ADDRESSES = ('127.0.0.1', '::1', '::ffff:127.0.0.1')


def _positive(name: str, fallback):
    try:
        value = float(os.environ.get(name, ''))
    except ValueError:
        return fallback
    if not math.isfinite(value) or value <= 0:
        return fallback
    return int(value) if value.is_integer() else value


def _minutes(name: str, fallback: float) -> int:
    """Minute din mediu, in milisecunde. 0 opreste regula."""
    try:
        value = float(os.environ.get(name, ''))
    except ValueError:
        value = fallback
    if not math.isfinite(value) or value < 0:
        value = fallback
    return int(value * 60_000)


def _list(name: str):
    raw = os.environ.get(name)
    if not raw:
        return None
    return [item.strip() for item in raw.split(',') if item.strip()]


def lan_addresses() -> list:
    """Adresele IPv4 ale calculatorului in reteaua locala."""
    found = []
    try:
        # nu trimite nimic: doar afla prin ce adresa ar iesi calculatorul in retea
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(('10.255.255.255', 1))
            found.append(probe.getsockname()[0])
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.append(info[4][0])
    except OSError:
        pass
    unique = []
    for address in found:
        if not address.startswith('127.') and address != '0.0.0.0' and address not in unique:
            unique.append(address)
    return unique


def _log(error) -> None:
    if isinstance(error, BaseException):
        traceback.print_exception(type(error), error, error.__traceback__, file=sys.stderr)
    else:
        print(error, file=sys.stderr)


def load_config(**overrides) -> SimpleNamespace:
    hosts = ['localhost', '127.0.0.1', *lan_addresses()]
    config = SimpleNamespace(
        port=_positive('PORT', 3000),
        # 0.0.0.0: serverul e vizibil in reteaua locala, ca telefonul sa poata deschide /device/.
        host=os.environ.get('HOST', '0.0.0.0'),
        web_dir=ROOT / 'web',
        shared_dir=ROOT / 'shared',
        data_dir=Path(os.environ.get('DATA_DIR') or ROOT / 'data'),
        # Aplicatia helper pentru Mac (helpers/trackpad/app). Serverul o da la descarcare daca exista.
        helper_app_file=ROOT / 'node_modules' / '.cache' / 'esti-uman' / 'app' / 'EstiUman-Helper-mac.zip',
        # "production" opreste resetarea probei Ecou la reincarcarea demo-ului local.
        production='production' in (os.environ.get('APP_ENV'), os.environ.get('NODE_ENV')),

        session_ttl_ms=_positive('SESSION_TTL_MS', 30 * 60_000),
        sessions_per_minute=_positive('SESSIONS_PER_MINUTE', 300),  # pe adresa IP
        max_sessions=5000,
        max_pair_tries=10,  # coduri de dispozitiv incercate intr-o sesiune
        # Dupa un verdict "bot", adresa lui nu mai primeste sesiuni atata timp (implicit 30 s). 0 = fara blocare.
        bot_ban_ms=_minutes('BOT_BAN_MINUTES', 0.5),
        pairs_per_minute=30,  # coduri de dispozitiv incercate de pe o adresa IP

        # Site-urile care folosesc verificarea.
        site_secret=os.environ.get('SITE_SECRET', DEV_SITE_SECRET),
        token_ttl_ms=2 * 60_000,
        return_origins=_list('RETURN_ORIGINS') or [f'http://{host}:{DEMO_SITE_PORT}' for host in hosts],

        # Cheia de inscriere a dispozitivelor. Goala: serverul isi face una in data/device-key.
        device_key=os.environ.get('DEVICE_KEY', ''),
        # Frana la ghicit, pe dispozitiv: atatea porniri de proba fara "human" sunt libere,
        # apoi fiecare asteapta de doua ori mai mult decat cea dinainte, pana la maxim.
        device_free_runs=_positive('DEVICE_FREE_RUNS', 5),
        device_cooldown_ms=30_000,
        device_cooldown_max_ms=60 * 60_000,

        # Proba de luminozitate pe calculatorul local: tokenul il stie doar helperul pornit de
        # lansator (npm run dev). Gol: helperul se leaga prin cod, ca orice alt dispozitiv.
        brightness_local_token=os.environ.get('BRIGHTNESS_LOCAL_TOKEN', ''),

        probes=None,  # None = probele din server/probes
        now=lambda: int(time.time() * 1000),
        log=_log,
    )
    for name, value in overrides.items():
        if not hasattr(config, name):
            raise TypeError(f'Setare necunoscuta: {name}')
        setattr(config, name, value)
    config.web_dir = Path(config.web_dir)
    config.shared_dir = Path(config.shared_dir)
    config.data_dir = Path(config.data_dir)
    config.helper_app_file = Path(config.helper_app_file)
    return config
