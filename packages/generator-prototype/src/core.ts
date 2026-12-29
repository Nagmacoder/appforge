import type { AppSpec, Entity, Field } from '@appforge/spec';
import { toMeta } from '@appforge/spec';
import type { Files } from './files';
import { seedData, seedUsers, type SeedHints } from './seed';

export const pascal = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const pagePath = (screen: string) => `src/pages/${pascal(screen)}.tsx`;
const banner = '// Generated from the confirmed spec. Change the spec, not this file.\n';

const tsType = (f: Field) => {
  const t = f.type === 'number' || f.type === 'integer' ? 'number' : f.type === 'boolean' ? 'boolean' : f.type === 'enum' ? f.options!.map(o => JSON.stringify(o)).join(' | ') : 'string';
  return f.required || f.type === 'boolean' ? t : `${t} | null`;
};
export function typesFile(s: AppSpec): string {
  const one = (e: Entity) => {
    const w = s.workflows.find(x => x.entity === e.id);
    return `export interface ${pascal(e.id)} {\n  id: string;\n${e.fields.map(f => `  ${f.id}: ${tsType(f)};`).join('\n')}\n${w ? `  status: ${w.states.map(x => JSON.stringify(x.id)).join(' | ')};\n` : ''}  createdAt: string;\n  updatedAt: string;\n}\n`;
  };
  return `${banner}\n${s.entities.map(one).join('\n')}\nexport interface EntityMap {\n${s.entities.map(e => `  ${e.id}: ${pascal(e.id)};`).join('\n')}\n}\nexport type EntityId = keyof EntityMap;\n`;
}
export const metaFile = (s: AppSpec) => `${banner}import type { AppMeta } from '../lib/runtime';\n\nexport const meta: AppMeta = ${JSON.stringify(toMeta(s), null, 2)};\n`;

export function coreFiles(s: AppSpec, o: { accent: string; seed?: SeedHints }): Files {
  return {
    'src/generated/types.ts': typesFile(s),
    'src/generated/meta.ts': metaFile(s),
    'src/generated/theme.css': `:root { --accent: ${o.accent}; }\n`,
    'src/generated/screens.tsx': `${banner}import type { ComponentType } from 'react';\n${s.screens.map(x => `import ${pascal(x.id)} from '../pages/${pascal(x.id)}';`).join('\n')}\n\nexport const pages: Record<string, ComponentType> = { ${s.screens.map(x => `${x.id}: ${pascal(x.id)}`).join(', ')} };\n`,
  };
}
export const seedFile = (s: AppSpec, hints?: SeedHints): string =>
  `${banner}import type { AppUser } from '../lib/data';\nimport type { EntityMap } from './types';\n\nexport const users: AppUser[] = ${JSON.stringify(seedUsers(s), null, 2)};\n\nexport const seed: { [E in keyof EntityMap]: EntityMap[E][] } = ${JSON.stringify(seedData(s, hints), null, 2)};\n`;

/** A complete, working page for every screen type. The model improves on these where it helps. */
export function standardPage(s: AppSpec, screenId: string): string {
  const x = s.screens.find(i => i.id === screenId)!; const name = pascal(x.id);
  const title = `title=${JSON.stringify(x.name).includes('\\') ? `{${JSON.stringify(x.name)}}` : JSON.stringify(x.name)} text={${JSON.stringify(x.purpose)}}`;
  const readable = (e: string) => x.roles.every(r => s.permissions.some(p => p.role === r && p.entity === e && p.action === 'read' && p.scope !== 'none'));
  const wrap = (imports: string, body: string) => `import { ${imports} } from '../ui/kit';\n\nexport default function ${name}() {\n  return (\n    <Page ${title}>\n${body}\n    </Page>\n  );\n}\n`;
  if (x.type === 'form') return wrap('FormScreen, Page', `      <FormScreen entity="${x.entity}" />`);
  if (x.type === 'detail') return wrap('DetailScreen, Page', `      <DetailScreen entity="${x.entity}" />`);
  if (x.type === 'list') return wrap('EntityList, Page', `      <EntityList entity="${x.entity}" />`);
  const show = x.entity ? [x.entity] : [...s.entities].sort((a, b) => Number(s.workflows.some(w => w.entity === b.id)) - Number(s.workflows.some(w => w.entity === a.id))).map(e => e.id).filter(readable).slice(0, 3);
  if (!show.length) return wrap('EmptyState, Page', `      <EmptyState title="Nothing to show yet" text="Choose a section from the menu." />`);
  return wrap('EntityList, EntitySummary, Page', `${show.map(e => `      <EntitySummary entity="${e}" />`).join('\n')}\n      <EntityList entity="${show[0]}" />`);
}
