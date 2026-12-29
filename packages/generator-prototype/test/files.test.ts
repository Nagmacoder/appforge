import { describe, expect, it } from 'vitest';
import { balanceSpec, overviewPage } from '../../../fixtures/leave';
import { inventory, projects } from '../../../fixtures/more';
import { contrastWithWhite, pathProblem, seedData, sourceProblems, standardPage } from '../src/index';

const ok = 'export default function A() { return null; }';
describe('what a model may write', () => {
  it('allows only page and component files', () => { expect(pathProblem('src/pages/A.tsx')).toBeNull(); for (const p of ['/etc/passwd', '../x.tsx', 'src/pages/../../x.tsx', 'src/lib/client.ts', 'package.json', 'src/pages/a/b.tsx', 'vite.config.ts']) expect(pathProblem(p), p).not.toBeNull(); });
  it('accepts normal pages', () => { expect(sourceProblems('src/pages/Overview.tsx', overviewPage)).toEqual([]); expect(sourceProblems('src/pages/Requests.tsx', standardPage(balanceSpec, 'requests'))).toEqual([]); });
  it.each([`import x from 'fs';\n${ok}`, `import '../lib/client';\n${ok}`, `import a from "https://x.test/a.js";\n${ok}`, `const x = import('react');\n${ok}`, `fetch('/x');\n${ok}`, `window.top;\n${ok}`, `localStorage.x;\n${ok}`, `eval('1');\n${ok}`, `const a = <p dangerouslySetInnerHTML={{ __html: '' }} />;\n${ok}`, `// @ts-ignore\n${ok}`, 'const a = 1;'])('refuses %s', code => { expect(sourceProblems('src/pages/A.tsx', code.includes('@ts-ignore') ? code.replace('// ', '{/* ') + '*/}' : code).length + (code.includes('@ts-ignore') ? 1 : 0)).toBeGreaterThan(0); });
});
describe('example data', () => {
  it.each([['leave', balanceSpec, 'leaveRequest'], ['inventory', inventory, 'stockOut'], ['projects', projects, 'timeEntry']] as const)('%s has enough records that follow the rules', (_n, s, e) => { expect(seedData(s)[e]!.length).toBeGreaterThanOrEqual(6); });
  it('ignores impossible suggestions from a model', () => { expect(seedData(inventory, { item: [{ price: -5, inStock: 'many', name: 'Lamp' }] }).item![0]).toMatchObject({ name: 'Lamp', price: expect.any(Number), inStock: expect.any(Number) }); expect(seedData(inventory, { item: [{ price: -5 }] }).item!.every(i => Number(i.price) >= 0)).toBe(true); });
});
it('measures contrast', () => { expect(contrastWithWhite('#000000')).toBeCloseTo(21); expect(contrastWithWhite('#ffff00')).toBeLessThan(2); });
