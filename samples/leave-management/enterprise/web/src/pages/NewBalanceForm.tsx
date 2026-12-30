import { FormScreen, Page } from '../ui/kit';

export default function NewBalanceForm() {
  return (
    <Page title="New Leave Balance" text={"Assign annual leave allowances and quotas to an employee for a specific category and year."}>
      <FormScreen entity="leaveBalance" />
    </Page>
  );
}
