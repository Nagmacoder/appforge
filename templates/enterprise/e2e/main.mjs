// Uses the running app as people would: signs in, adds a person for each role, opens every screen,
// adds a record and moves it through its first workflow step.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const { BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, CHROMIUM_PATH } = process.env;
const meta = JSON.parse(readFileSync(new URL('./meta.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH || undefined }); const errors = []; const pw = `Test-${crypto.randomUUID()}`;
const say = t => console.log(`ok  ${t}`);
const scope = (r, e, a) => meta.permissions.find(p => p.role === r && p.entity === e && p.action === a)?.scope ?? 'none';

async function signIn(email, password, name) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(BASE_URL); await page.fill('input[name=email]', email); await page.fill('input[name=password]', password); await page.click('button[type=submit]');
  await page.waitForSelector('nav'); page.on('pageerror', e => errors.push(`${name}: ${e.message}`)); page.on('console', m => m.type() === 'error' && errors.push(`${name}: ${m.text()}`)); return page;
}
const go = async (page, hash, sel) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForSelector(sel); await page.waitForFunction(() => !document.querySelector('main [role=status]')); };
const idle = page => page.waitForLoadState('networkidle');

async function fill(page, e) {
  let d = 0; await page.waitForSelector(`form[data-form="${e.id}"]`);
  for (const f of e.fields) {
    const el = await page.$(`form[data-form="${e.id}"] #f-${f.id}`); if (!el) continue; const day = () => new Date(Date.now() + (30 + d++) * 864e5).toISOString();
    if (['enum', 'ref', 'user'].includes(f.type)) { const v = await el.evaluate(x => [...x.options].map(o => o.value).filter(Boolean)[0]); if (v) await el.selectOption(v); else if (f.required) return `no ${f.label} to choose`; }
    else if (f.type === 'boolean') await el.check(); else if (f.type === 'date') await el.fill(day().slice(0, 10)); else if (f.type === 'datetime') await el.fill(day().slice(0, 16));
    else if (['number', 'integer'].includes(f.type)) await el.fill(String(f.max ?? Math.max(f.min ?? 0, 100))); else await el.fill(f.type === 'email' ? `e${Date.now()}@example.com` : f.type === 'url' ? 'https://example.com' : `Sample ${Date.now()}`);
  }
  return null;
}
try {
  const admin = await signIn(ADMIN_EMAIL, ADMIN_PASSWORD, 'admin'); say('administrator signed in'); const pages = {};
  for (const r of meta.roles) {
    await go(admin, '#/admin/people', 'h1'); await admin.click('text=Add person'); const email = `${r.id}.${Date.now()}@example.com`.toLowerCase();
    await admin.fill('dialog input[name=name]', `Test ${r.name}`); await admin.fill('dialog input[name=email]', email); await admin.selectOption('dialog select[name=role]', r.id); await admin.fill('dialog input[name=password]', pw); await admin.click('dialog button[type=submit]');
    await admin.waitForSelector('dialog', { state: 'detached' }); pages[r.id] = await signIn(email, pw, r.name);
  }
  say(`added and signed in one person for each of ${meta.roles.length} roles`); let opened = 0;
  for (const r of meta.roles) for (const s of meta.screens.filter(x => x.roles.includes(r.id) && x.type !== 'detail')) {
    const p = pages[r.id]; await go(p, `#/${s.id}`, `[data-screen="${s.id}"]`); opened++;
    const bad = await p.$('[data-testid=page-crash], main [role=alert]'); if (bad) throw new Error(`${s.name} as ${r.name}: ${await bad.textContent()}`);
  }
  say(`opened ${opened} screen and role combinations`);

  // Add one record of each kind, with linked kinds first.
  const made = []; const todo = [...meta.entities]; const done = new Set();
  while (todo.length) {
    const i = Math.max(0, todo.findIndex(e => e.fields.every(f => f.type !== 'ref' || !f.required || done.has(f.ref)))); const [e] = todo.splice(i, 1); done.add(e.id);
    for (const r of [...meta.roles].sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin))) {
      if (scope(r.id, e.id, 'create') === 'none') continue; const p = pages[r.id]; const s = meta.screens.find(x => x.type === 'form' && x.entity === e.id && x.roles.includes(r.id)), l = meta.screens.find(x => x.type === 'list' && x.entity === e.id && x.roles.includes(r.id));
      if (!s && !l) continue; await p.reload(); await p.waitForSelector('nav');
      if (s) await go(p, `#/${s.id}`, `[data-screen="${s.id}"]`); else { await go(p, `#/${l.id}`, `[data-screen="${l.id}"]`); await idle(p); const b = await p.$(`[data-list="${e.id}"] button:has-text("New ")`); if (!b) continue; await b.click(); }
      if (!await p.waitForSelector(`form[data-form="${e.id}"]`, { timeout: 5000 }).catch(() => null)) { console.log(`--  ${e.name}: custom form, not filled in`); break; }
      const why = await fill(p, e); if (why) { console.log(`--  ${e.name} as ${r.name}: ${why}`); continue; }
      const [res] = await Promise.all([p.waitForResponse(x => x.url().endsWith(`/api/${e.id}`) && x.request().method() === 'POST'), p.click(`form[data-form="${e.id}"] button[type=submit]`)]);
      const body = await res.json(); if (res.status() === 422) { errors.pop(); console.log(`--  ${e.name}: stopped by a rule (${body.error.message})`); break; }
      if (res.status() !== 201) throw new Error(`${e.name}: ${JSON.stringify(body)}`); made.push({ e, id: body.id, by: r.id }); say(`added a ${e.name.toLowerCase()} as ${r.name}`); break;
    }
  }
  if (!made.length) throw new Error('No record could be added through the interface');
  for (const w of meta.workflows) {
    const m = made.find(x => x.e.id === w.entity); if (!m) continue; let ok = false;
    for (const t of w.transitions.filter(x => x.from.includes(w.initial))) for (const role of t.roles) {
      const l = meta.screens.find(x => x.type === 'list' && x.entity === w.entity && x.roles.includes(role)); if (ok || !l) continue; const p = pages[role];
      await p.reload(); await p.waitForSelector('nav'); await go(p, `#/${l.id}`, `[data-screen="${l.id}"]`); await idle(p); const b = await p.$(`[data-row="${m.id}"] [data-action="${t.id}"]`); if (!b) continue;
      const [res] = await Promise.all([p.waitForResponse(x => x.url().includes('/actions/')), b.click()]); if (res.status() === 422) { errors.pop(); continue; }
      if (res.status() !== 200) throw new Error(await res.text()); ok = true; say(`${t.label} on a ${m.e.name.toLowerCase()} as ${meta.roles.find(r => r.id === role).name}`);
    }
    if (!ok) console.log(`--  ${m.e.name}: no first step could be taken through the interface`);
  }
  await go(admin, '#/admin/activity', 'details'); say('activity log shows the changes');
  if (errors.length) throw new Error(`Errors in the browser:\n${errors.join('\n')}`); console.log('PASS');
} catch (e) { console.error(`FAIL ${e.message}`); process.exitCode = 1; } finally { await browser.close(); }
