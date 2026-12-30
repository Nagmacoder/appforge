import { EntityList, Page } from '../ui/kit';

export default function LeaveBalancesList() {
  return (
    <Page title="Leave Allowances" text={"View leave allowances and remaining day balances (employees see their own, HR views all)."}>
      <EntityList entity="leaveBalance" />
    </Page>
  );
}
