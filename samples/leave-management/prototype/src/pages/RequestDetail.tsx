import { DetailScreen, Page } from '../ui/kit';

export default function RequestDetail() {
  return (
    <Page title="Request" text={"One leave request."}>
      <DetailScreen entity="leaveRequest" />
    </Page>
  );
}
