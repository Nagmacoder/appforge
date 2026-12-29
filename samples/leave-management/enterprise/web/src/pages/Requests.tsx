import { EntityList, Page } from '../ui/kit';

export default function Requests() {
  return (
    <Page title="Requests" text={"Every leave request you can see."}>
      <EntityList entity="leaveRequest" />
    </Page>
  );
}
