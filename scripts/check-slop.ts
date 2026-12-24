import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

export interface SlopViolation {
  file: string;
  line: number;
  rule: string;
  snippet: string;
}

export interface ScanResult {
  violations: SlopViolation[];
  allowedCount: number;
}

const ALLOW_RE = /\/\/\s*allow:\s*\S+/;
const CONSOLE_RE = /\bconsole\.(?:log|debug|info)\s*\(/;
const ANY_RE = /(?::\s*any\b|\bas\s+any\b|<any>)/;
const TS_SUPPRESS_RE = /@ts-(?:ignore|expect-error)\b(.*)$/;
const TODO_RE = /\b(?:TODO|FIXME)\b/;
const COMMENTED_CODE_RE =
  /^\s*\/\/\s*(?:import\b|const\s+\w|let\s+\w|return(?:\s|;|[({])|if\s*\(|function\s*(?:\w|\()|await\s+\w)/;

const SCAN_ROOTS = [
  'packages/server/index.ts',
  'packages/server/src/lib',
  'packages/server/src/routes',
  'packages/server/src/types',
  'packages/client/src',
];

const SOURCE_EXT_RE = /\.(?:ts|tsx|js|jsx)$/;

export function scanContent(filePath: string, content: string): ScanResult {
  const normalized = filePath.replace(/\\/g, '/');
  const isLogger = normalized.endsWith('packages/server/src/lib/logger.ts');
  const lines = content.split(/\r?\n/);
  const violations: SlopViolation[] = [];
  let allowedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    let rule: string | null = null;

    if (!isLogger && CONSOLE_RE.test(line)) {
      rule = 'console';
    } else if (ANY_RE.test(line)) {
      rule = 'any';
    } else if (TS_SUPPRESS_RE.test(line)) {
      const match = line.match(TS_SUPPRESS_RE);
      const trailing = match?.[1]?.replace(/^\s*\*\/|\*\/\s*$/g, '').trim() ?? '';
      if (!trailing) rule = 'ts-suppress';
    } else if (TODO_RE.test(line)) {
      rule = 'todo';
    } else if (COMMENTED_CODE_RE.test(line)) {
      rule = 'commented-code';
    }

    if (!rule) continue;
    if (ALLOW_RE.test(line)) {
      allowedCount++;
      continue;
    }

    violations.push({
      file: normalized,
      line: lineNo,
      rule,
      snippet: line.trim(),
    });
  }

  return { violations, allowedCount };
}

function collectFiles(rootDir: string, entry: string): string[] {
  const fullPath = join(rootDir, entry);
  const stat = statSync(fullPath);
  if (stat.isFile()) return [fullPath];

  const out: string[] = [];
  for (const name of readdirSync(fullPath)) {
    const child = join(entry, name);
    const childFull = join(rootDir, child);
    const childStat = statSync(childFull);
    if (childStat.isDirectory()) {
      out.push(...collectFiles(rootDir, child));
    } else if (SOURCE_EXT_RE.test(name) && !/\.test\.(?:ts|tsx|js|jsx)$/.test(name)) {
      out.push(childFull);
    }
  }
  return out;
}

if (import.meta.main) {
  const cwd = process.cwd();
  const files = SCAN_ROOTS.flatMap((entry) => collectFiles(cwd, entry));
  const allViolations: SlopViolation[] = [];
  let totalAllowed = 0;

  for (const file of files) {
    const rel = relative(cwd, file);
    const content = readFileSync(file, 'utf8');
    const result = scanContent(rel, content);
    allViolations.push(...result.violations);
    totalAllowed += result.allowedCount;
  }

  if (allViolations.length > 0) {
    for (const v of allViolations) {
      console.error(`${v.file}:${v.line}: [${v.rule}] ${v.snippet}`);
    }
    console.error(`\ncheck-slop failed: ${allViolations.length} violation(s), ${totalAllowed} allowed.`);
    process.exit(1);
  }

  console.log(`check-slop passed: ${files.length} files scanned, 0 violations, ${totalAllowed} allowed.`);
}
