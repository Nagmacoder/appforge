import { EntityList, Page } from '../ui/kit';

export default function Balances() {
  return (
    <Page title="Leave balances" text={"Days each person has left."}>
      <EntityList entity="leaveBalance" />
    </Page>
  );
}
