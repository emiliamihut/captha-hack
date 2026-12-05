import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../../server/config.js';

// Construieste aplicatia helper pentru Mac si o impacheteaza pentru descarcare:
//   npm run app   →   EstiUman-Helper-mac.zip, servit de server la /download/helper-mac.zip
// Are nevoie de macOS cu swiftc. Aplicatia iese pentru Apple Silicon si pentru Intel, cu
// playerul (../player.swift) inauntru: pe Mac-ul omului nu mai trebuie nici Node, nici swiftc.
//
// Nu e semnata cu un cont de dezvoltator Apple. La prima deschidere macOS o opreste, iar omul
// o permite din Configurari sistem → Intimitate si securitate → „Deschide oricum”.

const here = fileURLToPath(new URL('.', import.meta.url));
const zip = loadConfig().helperAppFile;
const work = path.join(path.dirname(zip), 'build');
const bundle = path.join(work, 'Esti uman Helper.app');
const macos = path.join(bundle, 'Contents', 'MacOS');
const TARGETS = ['arm64-apple-macos12', 'x86_64-apple-macos12'];

const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'] });

/** Compileaza `sources` pentru fiecare procesor si lipeste bucatile intr-un singur program. */
function compile(name, sources) {
  const slices = [];
  for (const target of TARGETS) {
    const slice = path.join(work, `${name}-${target.split('-')[0]}`);
    try {
      execFileSync('swiftc', ['-O', '-target', target, ...sources, '-o', slice], { stdio: ['ignore', 'inherit', 'pipe'] });
      slices.push(slice);
    } catch (error) {
      console.error(`  ${name}: nu se poate compila pentru ${target} (${String(error.stderr).trim().split('\n')[0]})`);
    }
  }
  if (slices.length === 0) throw new Error(`${name} nu s-a compilat pentru niciun procesor`);
  run('lipo', ['-create', ...slices, '-output', path.join(macos, name)]);
}

if (process.platform !== 'darwin') {
  console.error('Aplicația helper se construiește doar pe macOS.');
  process.exit(1);
}

rmSync(work, { recursive: true, force: true });
mkdirSync(macos, { recursive: true });
console.log('Compilez aplicația helper…');
compile('EstiUmanHelper', readdirSync(here).filter((name) => name.endsWith('.swift')).map((name) => path.join(here, name)));
compile('trackpad-player', [path.join(here, '..', 'player.swift')]);
copyFileSync(path.join(here, 'Info.plist'), path.join(bundle, 'Contents', 'Info.plist'));

// semnatura locala ("ad-hoc"): fara ea, programele pentru Apple Silicon nu pornesc deloc
run('codesign', ['--force', '--deep', '--sign', '-', bundle]);
run('codesign', ['--verify', '--deep', '--strict', bundle]);

// arhiva apare intreaga: serverul o poate servi chiar in timpul unei reconstruiri
const draft = `${zip}.tmp`;
rmSync(draft, { force: true });
run('ditto', ['-c', '-k', '--keepParent', bundle, draft]);
renameSync(draft, zip);
console.log(`Gata: ${zip}\nServerul o dă la /download/helper-mac.zip.`);
