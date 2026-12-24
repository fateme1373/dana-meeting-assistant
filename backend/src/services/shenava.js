import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PYTHON_SCRIPT = path.resolve(__dirname, '../../python/transcribe_shenava.py');

export function transcribeWithShenava(filePath) {
  return new Promise((resolve, reject) => {
    const py = spawn('python', [PYTHON_SCRIPT, filePath], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';

    py.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });

    py.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    py.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`Shenava ASR failed (code ${code}): ${stderr || stdout}`));
      }
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(parsed);
      } catch (err) {
        reject(new Error(`Failed to parse Shenava output: ${err.message}\nRaw: ${stdout}`));
      }
    });
  });
}
