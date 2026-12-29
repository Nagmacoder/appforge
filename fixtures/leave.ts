// HAND-WRITTEN test answers. This is not model output and must not be presented as such.
import type { AppSpec, Assessment } from '@appforge/spec';
import type { RawRequest } from '@appforge/llm';

export const leaveAssessment: Assessment = {
  support: 'full', supportNote: '', understanding: 'Employees ask for time off and managers approve or reject each request.',
  questions: [
    { id: 'approver', question: 'Who decides on a request?', why: 'Sets who can see and act on requests.', options: ['Any manager', 'Only HR', 'A manager, then HR'] },
    { id: 'cancel', question: 'Can employees cancel a request after sending it?', why: 'Adds or removes a step.', options: ['Yes, until it is decided', 'No'] },
    { id: 'types', question: 'Which kinds of leave do you track?', why: 'Sets the choices on the form.', options: ['Annual, sick and unpaid', 'Annual only'] },
  ],
};
const perm = (role: string, entity: string, scopes: string): AppSpec['permissions'] =>
  (['read', 'create', 'update', 'delete'] as const).map((action, i) => ({ role, entity, action, scope: ({ a: 'all', o: 'own', n: 'none' } as const)[scopes[i] as 'a'] }));

export const leaveSpec: AppSpec = {
  schemaVersion: 1, name: 'Leave Desk', summary: 'Employees request time off. Managers approve or reject requests. An administrator manages people.',
  roles: [
    { id: 'employee', name: 'Employee', description: 'Requests leave and follows their own requests.', isAdmin: false },
    { id: 'manager', name: 'Manager', description: 'Reviews requests from other people.', isAdmin: false },
    { id: 'admin', name: 'Administrator', description: 'Manages people and sees everything.', isAdmin: true },
  ],
  entities: [{
    id: 'leaveRequest', name: 'Leave request', plural: 'Leave requests', ownerField: 'employee', titleField: 'leaveType',
    fields: [
      { id: 'employee', label: 'Employee', type: 'user', required: true, unique: false },
      { id: 'leaveType', label: 'Type of leave', type: 'enum', required: true, unique: false, options: ['Annual', 'Sick', 'Unpaid'] },
      { id: 'startDate', label: 'First day', type: 'date', required: true, unique: false },
      { id: 'endDate', label: 'Last day', type: 'date', required: true, unique: false },
      { id: 'reason', label: 'Reason', type: 'longtext', required: false, unique: false },
    ],
  }],
  permissions: [...perm('employee', 'leaveRequest', 'oooo'), ...perm('manager', 'leaveRequest', 'aooo'), ...perm('admin', 'leaveRequest', 'aaaa')],
  workflows: [{
    entity: 'leaveRequest', initial: 'submitted', editableIn: ['submitted'],
    states: [{ id: 'submitted', label: 'Waiting' }, { id: 'approved', label: 'Approved' }, { id: 'rejected', label: 'Rejected' }, { id: 'cancelled', label: 'Cancelled' }],
    transitions: [
      { id: 'approve', label: 'Approve', from: ['submitted'], to: 'approved', roles: ['manager', 'admin'], scope: 'notOwn', effects: [] },
      { id: 'reject', label: 'Reject', from: ['submitted'], to: 'rejected', roles: ['manager', 'admin'], scope: 'notOwn', effects: [] },
      { id: 'cancel', label: 'Cancel', from: ['submitted'], to: 'cancelled', roles: ['employee', 'manager'], scope: 'own', effects: [] },
    ],
  }],
  rules: [{ id: 'datesInOrder', entity: 'leaveRequest', on: ['create', 'update'], left: { kind: 'field', field: 'endDate' }, op: 'gte', right: { kind: 'field', field: 'startDate' }, message: 'The last day cannot be before the first day.' }],
  screens: [
    { id: 'overview', name: 'Overview', purpose: 'What is waiting and what was decided.', type: 'dashboard', entity: 'leaveRequest', roles: ['employee', 'manager', 'admin'] },
    { id: 'requests', name: 'Requests', purpose: 'Every leave request you can see.', type: 'list', entity: 'leaveRequest', roles: ['employee', 'manager', 'admin'] },
    { id: 'newRequest', name: 'New request', purpose: 'Ask for time off.', type: 'form', entity: 'leaveRequest', roles: ['employee', 'manager'] },
    { id: 'requestDetail', name: 'Request', purpose: 'One leave request.', type: 'detail', entity: 'leaveRequest', roles: ['employee', 'manager', 'admin'] },
  ],
  features: [
    { id: 'request', description: 'Employees can request leave', acceptance: ['An employee can send a request with a type, first day and last day', 'A last day before the first day is refused'] },
    { id: 'decide', description: 'Managers can approve or reject', acceptance: ['A manager can approve a waiting request', 'A manager cannot approve their own request'] },
  ],
  assumptions: ['Any manager can decide on any request except their own.', 'Weekends and public holidays count as leave days.'],
  outOfScope: ['Email notifications', 'Checking for overlapping requests'],
};

/** The demo follow-up: "Add a leave balance for each employee, and stop requests that exceed it." */
export const balanceSpec: AppSpec = (() => {
  const s = structuredClone(leaveSpec); const days = { kind: 'days', from: 'startDate', to: 'endDate' } as const;
  s.entities.unshift({
    id: 'leaveBalance', name: 'Leave balance', plural: 'Leave balances', ownerField: 'person', titleField: 'person',
    fields: [{ id: 'person', label: 'Employee', type: 'user', required: true, unique: true }, { id: 'daysLeft', label: 'Days left', type: 'number', required: true, unique: false, min: 0, max: 365 }],
  });
  s.entities[1]!.fields.splice(1, 0, { id: 'balance', label: 'Leave balance', type: 'ref', ref: 'leaveBalance', required: true, unique: false });
  s.permissions.push(...perm('employee', 'leaveBalance', 'onnn'), ...perm('manager', 'leaveBalance', 'annn'), ...perm('admin', 'leaveBalance', 'aaaa'));
  s.workflows[0]!.transitions[0]!.effects = [{ ref: 'balance', field: 'daysLeft', op: 'subtract', by: days }];
  s.rules.push({ id: 'withinBalance', entity: 'leaveRequest', on: ['create', 'update', 'approve'], left: days, op: 'lte', right: { kind: 'related', ref: 'balance', field: 'daysLeft' }, message: 'This request is longer than the days left.' });
  s.screens.push({ id: 'balances', name: 'Leave balances', purpose: 'Days each person has left.', type: 'list', entity: 'leaveBalance', roles: ['employee', 'manager', 'admin'] });
  s.features.push({ id: 'balance', description: 'Each employee has a leave balance', acceptance: ['A request longer than the days left is refused', 'Approving a request reduces the days left'] });
  s.assumptions.push('An administrator sets each starting balance.');
  return s;
})();

export const overviewPage = `import { Card, EntityList, EntitySummary, Page } from '../ui/kit';
import { useSession } from '../lib/session';

export default function Overview() {
  const { user } = useSession();
  return (
    <Page title={\`Hello, \${user.name.split(' ')[0]}\`} text="Requests that still need a decision.">
      <EntitySummary entity="leaveRequest" />
      <Card title="Waiting for a decision"><EntityList entity="leaveRequest" filter={r => r.status === 'submitted'} /></Card>
    </Page>
  );
}
`;

export function scriptedAnswer(r: RawRequest): unknown {
  const text = r.turns[0]!.content;
  switch (r.task) {
    case 'assess': return leaveAssessment;
    case 'draft spec': return leaveSpec;
    case 'plan files': return { accent: '#0f766e', custom: [{ screen: 'overview', brief: 'Greeting and waiting requests.' }], seed: [{ entity: 'leaveRequest', records: [{ leaveType: 'Annual', reason: 'Family visit' }, { leaveType: 'Sick', reason: 'Recovering from flu' }, { leaveType: 'Annual', reason: 'Moving house' }] }] };
    case 'write page': return { code: overviewPage };
    case 'repair page': return { code: overviewPage };
    case 'edit page': return { code: text.slice(text.indexOf('Current file:\n') + 14, text.lastIndexOf('\n\nGive your answer')).replace('Waiting for a decision', 'Needs your attention') };
    case 'plan change': {
      const spec = JSON.parse(text.slice(text.indexOf('Current spec:\n') + 14, text.indexOf('\n\n'))) as AppSpec; const ask = text.slice(text.indexOf('<request>'));
      if (/balance/i.test(ask)) return { kind: 'structural', reply: 'I will add a leave balance for each person and refuse requests that are longer than it.', spec: balanceSpec, accent: null, edits: [] };
      if (/purple|heading|colou?r/i.test(ask)) return { kind: 'visual', reply: 'I will change the colour and rename the card on the overview.', spec: null, accent: '#6d28d9', edits: [{ screen: 'overview', instruction: 'Rename the card to "Needs your attention".' }] };
      if (/remove.*reason/i.test(ask)) { const s = structuredClone(spec); const e = s.entities.find(x => x.id === 'leaveRequest')!; e.fields = e.fields.filter(f => f.id !== 'reason'); return { kind: 'structural', reply: 'I will remove the reason field.', spec: s, accent: null, edits: [] }; }
      const s = structuredClone(spec); s.entities.find(x => x.id === 'leaveRequest')!.fields.push({ id: 'halfDay', label: 'Half day', type: 'boolean', required: false, unique: false });
      return { kind: 'structural', reply: 'I will add a half day tick box.', spec: s, accent: null, edits: [] };
    }
    default: throw new Error(`No scripted answer for ${r.task}`);
  }
}
