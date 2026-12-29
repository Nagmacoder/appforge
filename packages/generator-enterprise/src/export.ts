import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from '@appforge/generator-prototype';
import { zipSync, type Zippable } from 'fflate';

const ID = ['-c', 'user.name=AppForge', '-c', 'user.email=appforge@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true'];
export async function git(dir: string, args: string[], env: Record<string, string> = {}) {
  const r = await run('git', [...ID, ...args], { cwd: dir, env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', ...env } });
  if (!r.ok) throw new Error(`git ${args[0]} failed: ${r.out.slice(0, 400)}`); return r.out.trim();
}
export async function commitAll(dir: string, message: string): Promise<string> {
  if (!(await readdir(dir)).includes('.git')) await git(dir, ['init', '-q', '-b', 'main']);
  await git(dir, ['add', '-A']); await git(dir, ['commit', '-q', '--allow-empty', '-m', message]); return git(dir, ['rev-parse', 'HEAD']);
}

/** Source and full git history, without installed packages. */
export async function zipProject(dir: string, top: string): Promise<Uint8Array> {
  const files: Zippable = {};
  const walk = async (d: string, rel: string) => { for (const n of await readdir(d)) { if (n === 'node_modules' || n === 'dist' || n === '.env') continue; const p = join(d, n); const s = await lstat(p); if (s.isSymbolicLink()) continue; if (s.isDirectory()) await walk(p, `${rel}/${n}`); else files[`${rel}/${n}`] = await readFile(p); } };
  await walk(dir, top); return zipSync(files, { level: 6 });
}

export function checkRemote(url: string): string {
  let u: URL; try { u = new URL(url); } catch { throw new Error('Enter the full https:// address of the repository'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw new Error('Enter an https:// address without a user name, password or extra parts');
  return u.href;
}
/** The token travels in the environment of one git process. It is not stored, logged or passed as an argument. */
export async function pushProject(dir: string, url: string, token: string) {
  const to = checkRemote(url); if (!/^[\x21-\x7e]{8,500}$/.test(token)) throw new Error('That does not look like an access token');
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
  try { await git(dir, ['push', to, 'HEAD:refs/heads/main'], { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `http.${new URL(to).origin}/.extraHeader`, GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}` }); }
  catch (e) { throw new Error(String(e instanceof Error ? e.message : e).replaceAll(token, '***').replaceAll(basic, '***')); }
}
