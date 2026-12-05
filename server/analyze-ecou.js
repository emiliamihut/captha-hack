import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export function analyzeEcou(record) {
  const python = process.env.ECOU_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const args = ['-m', 'server.ecou_analysis'];
  if (process.env.ECOU_REFERENCE) args.push('--reference', process.env.ECOU_REFERENCE);

  return new Promise((resolve, reject) => {
    // Lasă timp pentru încărcarea NumPy și SciPy inclusiv de pe un disc Windows montat în WSL.
    const options = { cwd: root, timeout: 60_000, maxBuffer: 128 * 1024, windowsHide: true };
    const child = execFile(python, args, options, (error, stdout) => {
      if (error) {
        if (error.killed) {
          reject(new Error('Analiza Ecou a depășit limita de 60 de secunde.', { cause: error }));
          return;
        }
        reject(error);
        return;
      }
      try {
        const analysis = JSON.parse(stdout);
        if (!['human', 'unclear'].includes(analysis.verdict) || !analysis.metrics) {
          throw new Error('Răspuns invalid de la motorul Ecou.');
        }
        resolve(analysis);
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.on('error', (error) => {
      // Dacă Python a ieșit, callback-ul execFile va raporta cauza procesului.
      if (error.code !== 'EPIPE') reject(error);
    });
    child.stdin.end(JSON.stringify(record));
  });
}
