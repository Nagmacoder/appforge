import { cp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const TEMPLATES = join(ROOT, 'templates');
export type Files = Record<string, string>;

/** The model may write page and component files only. */
export function pathProblem(p: string): string | null {
  return /^src\/(pages|components)\/[A-Za-z][A-Za-z0-9]*\.tsx$/.test(p) ? null : `Not allowed to write "${p}"`;
}

const IMPORTS = new Set(['react', 'lucide-react', 'react-router-dom', '../ui/kit', '../lib/data', '../lib/runtime', '../lib/session', '../generated/meta', '../generated/types']);
const BANNED: [RegExp, string][] = [
  [/\bimport\s*\(/, 'dynamic import'], [/\brequire\s*\(/, 'require'], [/\bimport\s*\.\s*meta\b/, 'import.meta'],
  [/\b(eval|Function)\s*\(/, 'running text as code'], [/dangerouslySetInnerHTML|\.(inner|outer)HTML\b|insertAdjacentHTML/, 'raw HTML'],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/, 'network calls (use the data client)'],
  [/\b(localStorage|sessionStorage|indexedDB)\b|document\s*\.\s*cookie/, 'browser storage (use the data client)'],
  [/\b(globalThis|window)\b/, 'global objects'], [/@ts-(ignore|nocheck|expect-error)/, 'turning off type checks'],
];
/** First check: imports and forbidden features. A guardrail; the sandboxed preview is the actual boundary. */
export function sourceProblems(path: string, code: string): string[] {
  const out: string[] = []; const p = pathProblem(path); if (p) out.push(p);
  if (code.length > 60_000) out.push(`${path}: file is too long`);
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  for (const m of bare.matchAll(/(?:\bfrom|\bimport)\s*(['"])([^'"]+)\1/g)) {
    const s = m[2]!;
    if (!IMPORTS.has(s) && !/^(\.|\.\.\/components)\/[A-Za-z][A-Za-z0-9]*$/.test(s)) out.push(`${path}: import "${s}" is not allowed`);
  }
  for (const [re, what] of BANNED) if (re.test(bare)) out.push(`${path}: ${what} is not allowed`);
  if (path.startsWith('src/pages/') && !/export\s+default\b/.test(bare)) out.push(`${path}: needs a default export`);
  return out;
}

export async function writeFiles(dir: string, files: Files) {
  const base = resolve(dir) + sep;
  for (const [p, text] of Object.entries(files)) {
    const to = resolve(dir, p); if (!to.startsWith(base)) throw new Error(`Unsafe path: ${p}`);
    await mkdir(dirname(to), { recursive: true }); await writeFile(to, text);
  }
}

export async function copyTemplate(from: string, to: string) {
  await cp(join(TEMPLATES, from), to, { recursive: true, filter: s => !/(^|[\\/])(node_modules|dist|\.vite)([\\/]|$)/.test(s.slice(TEMPLATES.length)) });
}
export async function linkModules(from: string, dir: string) {
  await rm(join(dir, 'node_modules'), { recursive: true, force: true });
  await symlink(join(TEMPLATES, from, 'node_modules'), join(dir, 'node_modules'), 'junction');
}
export async function listFiles(dir: string, base = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(join(dir, base), { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist'].includes(e.name) || e.isSymbolicLink()) continue;
    const p = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await listFiles(dir, p)); else out.push(p);
  }
  return out.sort();
}
export const readText = (dir: string, p: string) => readFile(join(dir, p), 'utf8');
