import fs from 'node:fs';
import path from 'node:path';

/**
 * Zero-dependency static security & code hygiene linter for Ordaris Runtime.
 * Complements `tsc --noEmit` (`npm run lint`) with repository-specific invariants.
 */

const ROOT = process.cwd();
const SCAN_DIRS = ['src', 'server.ts'];
const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.mjs']);

const RULES = [
  {
    id: 'no-eval',
    pattern: /\beval\s*\(/,
    message: 'Avoid eval(); use safe parsers (e.g. evaluateSafeArithmetic).',
  },
  {
    id: 'no-new-function',
    pattern: /\bnew\s+Function\s*\(/,
    message: 'Avoid new Function(); use safe parsers.',
  },
  {
    id: 'no-sync-log-append',
    pattern: /fs\.appendFileSync\s*\(/,
    message: 'Avoid synchronous fs.appendFileSync() in runtime code; use buffered async logging.',
  },
];

function collectFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    return CODE_EXT.has(path.extname(targetPath)) ? [targetPath] : [];
  }
  const files = [];
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    const full = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full));
    } else if (CODE_EXT.has(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}

const findings = [];

for (const relTarget of SCAN_DIRS) {
  const absTarget = path.join(ROOT, relTarget);
  for (const file of collectFiles(absTarget)) {
    const relFile = path.relative(ROOT, file).replace(/\\/g, '/');
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
        return;
      }
      for (const rule of RULES) {
        if (rule.pattern.test(line)) {
          findings.push(`${relFile}:${idx + 1} [${rule.id}] ${rule.message}`);
        }
      }
    });
  }
}

const dockerfilePath = path.join(ROOT, 'Dockerfile');
if (fs.existsSync(dockerfilePath)) {
  const dockerText = fs.readFileSync(dockerfilePath, 'utf8');
  if (/chmod\s+-R\s+777\b/.test(dockerText)) {
    findings.push('Dockerfile [no-chmod-777] Avoid recursive chmod 777.');
  }
  if (!/^USER\s+\S+/m.test(dockerText)) {
    findings.push('Dockerfile [non-root-user] Container should specify a non-root USER.');
  }
}

const ciPath = path.join(ROOT, '.github/workflows/ci.yml');
if (fs.existsSync(ciPath)) {
  const ciText = fs.readFileSync(ciPath, 'utf8');
  if (/--no-frozen-lockfile/.test(ciText)) {
    findings.push('.github/workflows/ci.yml [frozen-lockfile] Do not fall back to --no-frozen-lockfile in CI.');
  }
}

if (findings.length > 0) {
  console.error('Static lint check failed:\n' + findings.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

console.log('Static lint check passed (0 issues).');
