import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkRemote, commitAll, pushProject } from '../src/index';

it('accepts only plain https repository addresses', () => { expect(checkRemote('https://github.com/a/b.git')).toBe('https://github.com/a/b.git'); for (const u of ['http://x.test/a', 'file:///etc', 'ssh://git@x/a', 'https://u:p@x.test/a', 'ext::sh -c id', '--upload-pack=x', 'https://x.test/a?b=c']) expect(() => checkRemote(u), u).toThrow(); });
it('never leaves the token behind when a push fails', async () => {
  const d = await mkdtemp(join(tmpdir(), 'appforge-push-')); const token = 'secret-token-123456';
  try { await writeFile(join(d, 'a'), 'a'); await commitAll(d, 'x'); const e = await pushProject(d, 'https://127.0.0.1:9/a.git', token).catch(x => String(x)); expect(e).toMatch(/push failed/); expect(e).not.toContain(token); expect(e).not.toContain(Buffer.from(`x-access-token:${token}`).toString('base64')); expect(await readFile(join(d, '.git/config'), 'utf8')).not.toContain('secret'); } finally { await rm(d, { recursive: true, force: true }); }
});
