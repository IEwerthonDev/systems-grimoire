#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const run = (cmd, args, extra = {}) => spawnSync(cmd, args, { cwd: root, encoding: 'utf8', ...extra });

const pkgPath = join(root, 'package.json');
if (!existsSync(pkgPath)) process.exit(0);
let scripts = {};
try {
  scripts = JSON.parse(readFileSync(pkgPath, 'utf8')).scripts ?? {};
} catch {
  console.error('package.json inválido: conserte o JSON antes de terminar.');
  process.exit(2);
}
if (!scripts.typecheck) process.exit(0);

const dirty = run('git', ['status', '--porcelain', '--untracked-files=all']).stdout ?? '';
const unpushed = run('git', ['diff', '--name-only', '@{u}..HEAD']).stdout ?? '';
if (!/\.([cm]?[jt]sx?|json|vue|svelte)"?$/m.test(`${dirty}\n${unpushed}`)) process.exit(0);

const check = run('npm', ['run', '--silent', 'typecheck'], { timeout: 110_000, shell: process.platform === 'win32' });
if (check.error?.code === 'ETIMEDOUT') {
  console.log(JSON.stringify({ systemMessage: 'typecheck passou de 110 s e não terminou: não foi conferido neste turno.' }));
  process.exit(0);
}
if (check.status === 0) process.exit(0);

console.error(`npm run typecheck falhou. Corrija antes de terminar.\n${`${check.stdout ?? ''}${check.stderr ?? ''}`.slice(-6000)}`);
process.exit(2);
