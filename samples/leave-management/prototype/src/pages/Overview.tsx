import { Card, EntityList, EntitySummary, Page } from '../ui/kit';
import { useSession } from '../lib/session';

export default function Overview() {
  const { user } = useSession();
  return (
    <Page title={`Hello, ${user.name.split(' ')[0]}`} text="Requests that still need a decision.">
      <EntitySummary entity="leaveRequest" />
      <Card title="Waiting for a decision"><EntityList entity="leaveRequest" filter={r => r.status === 'submitted'} /></Card>
    </Page>
  );
}
