import { FormScreen, Page } from '../ui/kit';

export default function NewRequest() {
  return (
    <Page title="New request" text={"Ask for time off."}>
      <FormScreen entity="leaveRequest" />
    </Page>
  );
}
