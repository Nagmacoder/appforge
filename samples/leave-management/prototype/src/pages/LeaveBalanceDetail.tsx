import { DetailScreen, Page } from '../ui/kit';

export default function LeaveBalanceDetail() {
  return (
    <Page title="Leave Balance Details" text={"Inspect total allocation, remaining days, and employee assignment for a leave allowance record."}>
      <DetailScreen entity="leaveBalance" />
    </Page>
  );
}
