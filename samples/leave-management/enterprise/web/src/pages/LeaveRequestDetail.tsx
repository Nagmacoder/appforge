import { DetailScreen, Page } from '../ui/kit';

export default function LeaveRequestDetail() {
  return (
    <Page title="Leave Request Details" text={"Review request dates, notes, and approval status, and trigger approval or cancellation transitions."}>
      <DetailScreen entity="leaveRequest" />
    </Page>
  );
}
