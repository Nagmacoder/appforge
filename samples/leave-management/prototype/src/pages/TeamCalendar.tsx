import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Page, EntityList, Button, StatCard } from '../ui/kit';
import { useList } from '../lib/data';
import { Plus } from 'lucide-react';

export default function TeamCalendar() {
  const navigate = useNavigate();
  const requests = useList('leaveRequest');

  const stats = useMemo(() => {
    if (!requests.data) return { pending: 0, active: 0 };
    const filtered = requests.data.filter(r => r.status === 'submitted' || r.status === 'approved');
    return {
      pending: filtered.filter(r => r.status === 'submitted').length,
      active: filtered.filter(r => r.status === 'approved').length
    };
  }, [requests.data]);

  return (
    <Page
      title="Team Absence Calendar"
      text="View organizational leave scheduling and coverage."
      actions={
        <Button onClick={() => navigate('/requestLeaveForm')}>
          <Plus className="w-4 h-4 mr-2" /> Request Leave
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-4 mb-6">
        <StatCard label="Pending Reviews" value={stats.pending} />
        <StatCard label="Active Absences" value={stats.active} />
      </div>
      <EntityList 
        entity="leaveRequest" 
        columns={['requester', 'category', 'startDate', 'endDate', 'status']}
      />
    </Page>
  );
}
