import { lstat, opendir, open } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const MAX_FILE = 128 * 1024;
const MAX_FILES = 250;
const MAX_ENTRIES = 4000;
const extensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.py', '.rb', '.go', '.java', '.sh', '.ps1', '.json', '.toml', '.yml', '.yaml', '.html']);
const ignored = new Set(['.git', '.borealis', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.venv', '.next']);
const rules = [
  ['security', 'high', 'credential-literal', /(?:\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\b\s*['"]?\s*[:=]\s*['"][^\s'"]{12,}['"]|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----)/i, 'Possible hard-coded credential', 'Use a secret store or environment variable. If the value is real, rotate it.'],
  ['security', 'medium', 'dynamic-evaluation', /\b(?:eval|exec)\s*\(|\bnew\s+Function\s*\(/, 'Dynamic code execution', 'Confirm the code string cannot come from an untrusted source. Prefer a structured parser.'],
  ['security', 'medium', 'html-assignment', /\.innerHTML\s*=/, 'Direct HTML assignment', 'Use textContent for text or sanitize untrusted HTML before inserting it.'],
  ['review', 'medium', 'empty-catch', /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*\}/, 'Empty error handler', 'Handle or log the error so failures can be diagnosed.'],
  ['review', 'low', 'follow-up', /\b(?:TODO|FIXME|HACK)\b/, 'Unresolved follow-up', 'Confirm this belongs in the change or track it in an issue.'],
];

function findingsForLine(path, line, content) {
  return rules.flatMap(([category, severity, rule, pattern, title, advice]) =>
    pattern.test(content) ? [{ path, line, category, severity, rule, title, advice }] : []
  );
}

export function reviewText(path, text) {
  return text.split(/\r?\n/).flatMap((line, index) => findingsForLine(path, index + 1, line));
}

export function reviewPatch(path, patch) {
  let lineNumber = null;
  const findings = [];
  for (const line of patch.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      lineNumber = Number(hunk[1]);
    } else if (lineNumber !== null) {
      if (line.startsWith('+')) findings.push(...findingsForLine(path, lineNumber, line.slice(1)));
      if (line.startsWith('+') || line.startsWith(' ')) lineNumber += 1;
    }
  }
  return findings;
}

export function report(source, count, findings, notes = []) {
  const order = { high: 0, medium: 1, low: 2 };
  findings.sort((left, right) => order[left.severity] - order[right.severity] || left.path.localeCompare(right.path) || left.line - right.line);
  return { source, count, findings: findings.slice(0, 300), totalFindings: findings.length, notes };
}

export async function reviewDirectory(root, label) {
  let count = 0;
  let visited = 0;
  let skipped = 0;
  const findings = [];
  const notes = [];
  const directories = [root];
  while (directories.length && visited < MAX_ENTRIES && count < MAX_FILES) {
    const directory = directories.pop();
    const entries = await opendir(directory);
    for await (const entry of entries) {
      if (visited >= MAX_ENTRIES || count >= MAX_FILES) break;
      visited += 1;
      if (ignored.has(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        directories.push(path);
        continue;
      }
      if (!entry.isFile()) continue;
      const displayPath = relative(root, path).replaceAll('\\', '/');
      if (/^\.env(?:$|\.(?!(?:example|sample|template)$).+)/i.test(entry.name)) {
        count += 1;
        findings.push({ path: displayPath, line: 1, category: 'security', severity: 'medium', rule: 'environment-file', title: 'Environment file present', advice: 'Check whether this file is excluded from version control.' });
        continue;
      }
      if (!extensions.has(extname(entry.name).toLowerCase())) continue;
      try {
        if ((await lstat(path)).size > MAX_FILE) {
          skipped += 1;
          continue;
        }
        const file = await open(path, 'r');
        try {
          const buffer = Buffer.alloc(MAX_FILE + 1);
          const { bytesRead } = await file.read(buffer);
          const source = buffer.subarray(0, bytesRead);
          if (bytesRead > MAX_FILE || source.includes(0)) {
            skipped += 1;
            continue;
          }
          count += 1;
          findings.push(...reviewText(displayPath, source.toString('utf8')));
        } finally {
          await file.close();
        }
      } catch {
        skipped += 1;
      }
    }
  }
  if (visited >= MAX_ENTRIES || count >= MAX_FILES) notes.push('Scan reached its traversal limit. Results cover a subset of the project.');
  if (skipped) notes.push(skipped + ' supported files were large, binary or unreadable.');
  return report(label, count, findings, notes);
}
