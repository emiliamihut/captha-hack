// Runs the project's Python (the .venv made by `npm run setup`) on macOS, Linux and Windows.
//   node scripts/python.js -m server     run something with the project's Python
//   node scripts/python.js --setup       create .venv and install requirements.txt
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';
const root = fileURLToPath(new URL('..', import.meta.url));

/** The interpreter the project runs on: PYTHON if set, else the one in .venv; null if missing. */
export function projectPython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  const python = path.join(root, '.venv', ...(windows ? ['Scripts', 'python.exe'] : ['bin', 'python']));
  return existsSync(python) ? python : null;
}

export const MISSING = 'Lipsește mediul Python al proiectului. Rulează o dată: npm run setup';

function setup() {
  // any Python 3.9+ on the machine can make the environment
  const candidates = windows ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']];
  for (const [command, ...first] of candidates) {
    const made = spawnSync(command, [...first, '-m', 'venv', '.venv'], { cwd: root, stdio: 'inherit' });
    if (made.error) continue; // not installed under this name: try the next
    if (made.status !== 0) return made.status ?? 1;
    const python = projectPython();
    if (!python) return 1;
    return spawnSync(python, ['-m', 'pip', 'install', '-r', 'requirements.txt'], { cwd: root, stdio: 'inherit' }).status ?? 1;
  }
  console.error('Nu găsesc Python. Instalează Python 3.9 sau mai nou, apoi rulează din nou npm run setup.');
  return 1;
}

function run(args) {
  const python = projectPython();
  if (!python) {
    console.error(MISSING);
    process.exit(1);
  }
  const child = spawn(python, args, { stdio: 'inherit' });
  // Ctrl+C reaches the child too: wait for it to close cleanly instead of leaving first.
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  child.on('error', (error) => { console.error(error.message); process.exit(1); });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--setup') process.exit(setup());
  else run(args);
}
