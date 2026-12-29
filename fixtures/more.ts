// HAND-WRITTEN specs that push the generators in different directions. Not model output.
import type { AppSpec, Field } from '@appforge/spec';

const f = (id: string, label: string, type: Field['type'], x: Partial<Field> = {}): Field => ({ id, label, type, required: true, unique: false, ...x });
const p = (role: string, entity: string, s: string): AppSpec['permissions'] => (['read', 'create', 'update', 'delete'] as const).map((action, i) => ({ role, entity, action, scope: ({ a: 'all', o: 'own', n: 'none' } as const)[s[i] as 'a'] }));
const scr = (id: string, name: string, type: AppSpec['screens'][number]['type'], entity: string | undefined, roles: string[]) => ({ id, name, purpose: `${name}.`, type, roles, ...(entity && { entity }) });
const rest = { schemaVersion: 1 as const, features: [{ id: 'main', description: 'Keeps records', acceptance: ['A record can be added'] }], assumptions: [], outOfScope: [] };

export const inventory: AppSpec = { ...rest, name: 'Stockroom', summary: 'Items, stock movements and low stock.',
  roles: [{ id: 'clerk', name: 'Clerk', description: 'Moves stock', isAdmin: false }, { id: 'owner', name: 'Owner', description: 'Runs it', isAdmin: true }],
  entities: [
    { id: 'item', name: 'Item', plural: 'Items', titleField: 'name', fields: [f('name', 'Name', 'text', { unique: true }), f('sku', 'SKU', 'text', { unique: true }), f('inStock', 'In stock', 'integer', { min: 0 }), f('reorderAt', 'Reorder at', 'integer', { min: 0, max: 500 }), f('price', 'Price', 'number', { min: 0 }), f('supplierSite', 'Supplier site', 'url', { required: false }), f('discontinued', 'Discontinued', 'boolean')] },
    { id: 'stockOut', name: 'Withdrawal', plural: 'Withdrawals', titleField: 'reference', ownerField: 'takenBy', fields: [f('reference', 'Reference', 'text'), f('takenBy', 'Taken by', 'user'), f('item', 'Item', 'ref', { ref: 'item' }), f('quantity', 'Quantity', 'integer', { min: 1 }), f('when', 'When', 'datetime')] },
  ],
  permissions: [...p('clerk', 'item', 'annn'), ...p('owner', 'item', 'aaaa'), ...p('clerk', 'stockOut', 'oooo'), ...p('owner', 'stockOut', 'aaaa')],
  workflows: [{ entity: 'stockOut', initial: 'open', editableIn: ['open'], states: [{ id: 'open', label: 'Open' }, { id: 'done', label: 'Done' }, { id: 'undone', label: 'Undone' }], transitions: [
    { id: 'complete', label: 'Complete', from: ['open'], to: 'done', roles: ['clerk', 'owner'], scope: 'all', effects: [{ ref: 'item', field: 'inStock', op: 'subtract', by: { kind: 'field', field: 'quantity' } }] },
    { id: 'undo', label: 'Undo', from: ['done'], to: 'undone', roles: ['owner'], scope: 'all', effects: [{ ref: 'item', field: 'inStock', op: 'add', by: { kind: 'field', field: 'quantity' } }] }] }],
  rules: [{ id: 'enough', entity: 'stockOut', on: ['create', 'complete'], left: { kind: 'field', field: 'quantity' }, op: 'lte', right: { kind: 'related', ref: 'item', field: 'inStock' }, message: 'There is not enough stock.' }, { id: 'live', entity: 'stockOut', on: ['create'], left: { kind: 'related', ref: 'item', field: 'discontinued' }, op: 'eq', right: { kind: 'value', value: false }, message: 'This item is discontinued.' }],
  screens: [scr('home', 'Home', 'dashboard', undefined, ['clerk', 'owner']), scr('items', 'Items', 'list', 'item', ['clerk', 'owner']), scr('withdrawals', 'Withdrawals', 'list', 'stockOut', ['clerk', 'owner']), scr('withdraw', 'Withdraw', 'form', 'stockOut', ['clerk'])] };

export const projects: AppSpec = { ...rest, name: 'Studio Work', summary: 'Clients, projects, tasks and time.',
  roles: [{ id: 'member', name: 'Member', description: 'Does the work', isAdmin: false }, { id: 'lead', name: 'Lead', description: 'Plans the work', isAdmin: true }],
  entities: [
    { id: 'timeEntry', name: 'Time entry', plural: 'Time entries', titleField: 'workedOn', ownerField: 'person', fields: [f('person', 'Person', 'user'), f('task', 'Task', 'ref', { ref: 'task' }), f('workedOn', 'Day', 'date'), f('hours', 'Hours', 'number', { min: 0.25, max: 24 }), f('note', 'Note', 'longtext', { required: false })] },
    { id: 'task', name: 'Task', plural: 'Tasks', titleField: 'title', fields: [f('title', 'Title', 'text'), f('project', 'Project', 'ref', { ref: 'project' }), f('parentTask', 'Part of', 'ref', { ref: 'task', required: false }), f('assignee', 'Assigned to', 'user', { required: false }), f('due', 'Due', 'date', { required: false }), f('priority', 'Priority', 'enum', { options: ['Low', 'Normal', 'High'] })] },
    { id: 'project', name: 'Project', plural: 'Projects', titleField: 'name', fields: [f('name', 'Name', 'text'), f('client', 'Client', 'ref', { ref: 'client' }), f('budget', 'Budget', 'number', { required: false, min: 0 })] },
    { id: 'client', name: 'Client', plural: 'Clients', titleField: 'name', fields: [f('name', 'Name', 'text', { unique: true }), f('email', 'Email', 'email', { required: false })] },
  ],
  permissions: [...p('member', 'client', 'annn'), ...p('member', 'project', 'annn'), ...p('member', 'task', 'aaan'), ...p('member', 'timeEntry', 'oooo'), ...['client', 'project', 'task', 'timeEntry'].flatMap(e => p('lead', e, 'aaaa'))],
  workflows: [{ entity: 'task', initial: 'todo', editableIn: ['todo', 'doing'], states: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'done', label: 'Done' }], transitions: [{ id: 'begin', label: 'Start', from: ['todo'], to: 'doing', roles: ['member', 'lead'], scope: 'all', effects: [] }, { id: 'finish', label: 'Finish', from: ['doing'], to: 'done', roles: ['member', 'lead'], scope: 'all', effects: [] }, { id: 'reopen', label: 'Reopen', from: ['done'], to: 'todo', roles: ['lead'], scope: 'all', effects: [] }] }],
  rules: [{ id: 'notFuture', entity: 'timeEntry', on: ['create', 'update'], left: { kind: 'field', field: 'workedOn' }, op: 'lte', right: { kind: 'today' }, message: 'Time cannot be logged for a future day.' }],
  screens: [scr('tasks', 'Tasks', 'list', 'task', ['member', 'lead']), scr('taskDetail', 'Task', 'detail', 'task', ['member', 'lead']), scr('newTask', 'New task', 'form', 'task', ['member', 'lead']), scr('projectList', 'Projects', 'list', 'project', ['member', 'lead']), scr('clients', 'Clients', 'list', 'client', ['member', 'lead']), scr('time', 'Time', 'list', 'timeEntry', ['member', 'lead'])] };

const nasty = `O'Brien "quoted" <b>\${x}</b> \\ \`tick\` --> </script> é`;
/** Awkward but allowed: SQL keywords as ids, hostile text in names, every field type, no workflow. */
export const awkward: AppSpec = { ...rest, name: `It's "odd" </script> \\`, summary: nasty,
  roles: [{ id: 'select', name: `R'ole "1"`, description: nasty, isAdmin: true }, { id: 'viewer', name: 'Viewer', description: 'Looks', isAdmin: false }],
  entities: [{ id: 'order', name: 'Order', plural: 'Orders', titleField: 'table', ownerField: 'user', fields: [f('table', `T'itle "x" {y}`, 'text'), f('user', 'User', 'user'), f('group', 'Group', 'enum', { options: [`it's`, 'a "b"', 'c\\d', '${e}'] }), f('from', 'From', 'datetime', { required: false }), f('limit', 'Limit', 'integer', { required: false, min: -5, max: 5 }), f('email', 'Email', 'email', { unique: true, required: false }), f('site', 'Site', 'url'), f('check', 'Check', 'boolean'), f('amount', 'Amount', 'number', { unique: true, min: 0 }), f('default', 'Day', 'date', { required: false }), f('longNameThatIsTwentySixCha', 'Long', 'longtext', { required: false })] }],
  permissions: [...p('select', 'order', 'aaaa'), ...p('viewer', 'order', 'aonn')], workflows: [], rules: [],
  screens: [scr('new', `N'ew "one" {z}`, 'form', 'order', ['select', 'viewer']), scr('delete', 'All </script>', 'list', 'order', ['select', 'viewer']), scr('board', 'Board', 'custom', undefined, ['select'])] };
