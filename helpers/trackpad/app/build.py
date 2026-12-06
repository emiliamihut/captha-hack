"""Construieste aplicatia helper pentru Mac si o impacheteaza pentru descarcare:

  npm run app   →   EstiUman-Helper-mac.zip, servit de server la /download/helper-mac.zip
  (direct: python3 helpers/trackpad/app/build.py [alta-arhiva.zip])

Are nevoie de macOS cu swiftc. Aplicatia iese pentru Apple Silicon si pentru Intel, cu
playerul (../player.swift) inauntru: pe Mac-ul omului nu mai trebuie nimic instalat.

Nu e semnata cu un cont de dezvoltator Apple. La prima deschidere macOS o opreste, iar omul
o permite din Configurari sistem → Intimitate si securitate → "Deschide oricum".
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))  # pornit ca script, din orice folder

from server.config import load_config  # noqa: E402

TARGETS = ['arm64-apple-macos12', 'x86_64-apple-macos12']


def run(*args) -> None:
    subprocess.run([str(arg) for arg in args], check=True, stdin=subprocess.DEVNULL)


def compile_universal(name: str, sources: list, work: Path, macos: Path) -> None:
    """Compileaza `sources` pentru fiecare procesor si lipeste bucatile intr-un singur program."""
    slices = []
    for target in TARGETS:
        piece = work / f"{name}-{target.split('-')[0]}"
        built = subprocess.run(
            ['swiftc', '-O', '-target', target, *map(str, sources), '-o', str(piece)],
            stdin=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
        )
        if built.returncode == 0:
            slices.append(piece)
        else:
            reason = (built.stderr.strip().splitlines() or ['eroare necunoscută'])[0]
            print(f'  {name}: nu se poate compila pentru {target} ({reason})', file=sys.stderr)
    if not slices:
        raise SystemExit(f'{name} nu s-a compilat pentru niciun procesor')
    run('lipo', '-create', *slices, '-output', macos / name)


def build(archive: Path) -> None:
    work = archive.parent / 'build'
    bundle = work / 'Esti uman Helper.app'
    macos = bundle / 'Contents' / 'MacOS'

    shutil.rmtree(work, ignore_errors=True)
    macos.mkdir(parents=True)
    print('Compilez aplicația helper…', flush=True)
    compile_universal('EstiUmanHelper', sorted(HERE.glob('*.swift')), work, macos)
    compile_universal('trackpad-player', [HERE.parent / 'player.swift'], work, macos)
    shutil.copyfile(HERE / 'Info.plist', bundle / 'Contents' / 'Info.plist')

    # semnatura locala ("ad-hoc"): fara ea, programele pentru Apple Silicon nu pornesc deloc
    run('codesign', '--force', '--deep', '--sign', '-', bundle)
    run('codesign', '--verify', '--deep', '--strict', bundle)

    # arhiva apare intreaga: serverul o poate servi chiar in timpul unei reconstruiri
    draft = archive.with_name(f'{archive.name}.tmp')
    draft.unlink(missing_ok=True)
    run('ditto', '-c', '-k', '--keepParent', bundle, draft)
    draft.replace(archive)


def main() -> None:
    if sys.platform != 'darwin':
        raise SystemExit('Aplicația helper se construiește doar pe macOS.')
    served = load_config().helper_app_file
    archive = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else served
    try:
        build(archive)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f'Construirea s-a oprit: {error.cmd[0]} a ieșit cu codul {error.returncode}.') from None
    print(f'Gata: {archive}')
    if archive == served:
        print('Serverul o dă la /download/helper-mac.zip.')


if __name__ == '__main__':
    main()
