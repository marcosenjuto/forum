import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAVEATS, FIXTURES } from './fixtures';

const here = dirname(fileURLToPath(import.meta.url));
export const TMP_DIR = join(here, '.tmp');

/** Escribe los CSV de prueba y construye las dos bases con el constructor real. */
export default function setup() {
  const normalized = join(TMP_DIR, 'normalized');
  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(normalized, { recursive: true });
  for (const [table, csv] of Object.entries(FIXTURES)) writeFileSync(join(normalized, `${table}.csv`), csv + '\n', 'utf8');
  writeFileSync(join(normalized, '_data_caveats.md'), CAVEATS + '\n', 'utf8');
  const python = process.env.PYTHON ?? 'python';
  execFileSync(python, ['-X', 'utf8', '-m', 'pipeline.sqlite_build', '--normalized', normalized, '--out', join(TMP_DIR, 'build')], {
    cwd: join(here, '..', '..'),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
