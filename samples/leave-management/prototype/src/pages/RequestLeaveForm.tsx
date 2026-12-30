import { FormScreen, Page } from '../ui/kit';

export default function RequestLeaveForm() {
  return (
    <Page title="Submit Leave Request" text={"Submit a new leave application against an available allowance balance."}>
      <FormScreen entity="leaveRequest" />
    </Page>
  );
}
