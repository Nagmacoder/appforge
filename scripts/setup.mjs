// Installs what generated apps need, and a browser for the automatic checks. Safe to run again.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)); const win = process.platform === 'win32';
// pnpm hands its own settings to programs it starts, and recent npm versions refuse some of them.
// Keep only what a company network may need. npm still reads your own .npmrc.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^p?npm_config_/i.test(k) || /^npm_config_(registry|proxy|https?_proxy|noproxy|ca|cafile|strict_ssl)$/i.test(k)));
const run = (cmd, args, cwd = root) => { console.log(`\n> ${cmd} ${args.join(' ')}  (${cwd.slice(root.length) || '.'})`); const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: win, env: cmd === 'npm' ? env : process.env }); if (r.status !== 0) { console.error(`\nSetup stopped: "${cmd} ${args.join(' ')}" failed.`); process.exit(1); } };
if (Number(process.versions.node.split('.')[0]) < 22) { console.error('Node 22 or later is needed.'); process.exit(1); }
for (const t of ['web', 'enterprise/api', 'enterprise/e2e']) run('npm', ['ci', '--no-fund', '--no-audit'], `${root}templates/${t}`);
if (!process.env.APPFORGE_CHROMIUM_PATH) run('pnpm', ['exec', 'playwright', 'install', 'chromium']);
if (!existsSync(`${root}.env`)) { copyFileSync(`${root}.env.example`, `${root}.env`); console.log('\nCreated .env. Add your ANTHROPIC_API_KEY to it.'); }
console.log('\nSetup finished. Start with: pnpm start');
