import { spawn } from 'node:child_process';

export interface RunResult { ok: boolean; code: number | null; out: string; timedOut: boolean }

/** Fixed arguments, no shell, limited time and output, and an environment with no secrets in it. */
export function run(cmd: string, args: string[], o: { cwd: string; timeoutMs?: number; env?: Record<string, string>; signal?: AbortSignal }): Promise<RunResult> {
  const keep = ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'ComSpec', 'PATHEXT', 'ProgramData', 'ProgramFiles', 'LANG', 'PLAYWRIGHT_BROWSERS_PATH', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'];
  const env: Record<string, string> = { NO_COLOR: '1', CI: '1' };
  for (const k of keep) if (process.env[k]) env[k] = process.env[k]!;
  return new Promise(done => {
    const p = spawn(cmd, args, { cwd: o.cwd, env: { ...env, ...o.env }, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let out = '', timedOut = false;
    const add = (b: Buffer) => { if (out.length < 200_000) out += b.toString(); };
    const kill = () => { try { if (process.platform !== 'win32' && p.pid) process.kill(-p.pid, 'SIGKILL'); else p.kill('SIGKILL'); } catch { /* already gone */ } };
    const t = setTimeout(() => { timedOut = true; kill(); }, o.timeoutMs ?? 120_000);
    o.signal?.addEventListener('abort', kill, { once: true });
    p.stdout.on('data', add); p.stderr.on('data', add);
    const end = (code: number | null) => { clearTimeout(t); o.signal?.removeEventListener('abort', kill); done({ ok: code === 0, code, out: out.replace(/\x1b\[[0-9;]*m/g, ''), timedOut }); };
    p.on('error', e => { out += e.message; end(null); }); p.on('close', end);
  });
}
