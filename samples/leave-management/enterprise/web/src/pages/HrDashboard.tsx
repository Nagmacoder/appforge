import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Plus,
  Check,
  X,
  ChevronRight
} from 'lucide-react';
import {
  Page,
  Card,
  Button,
  Badge,
  StatCard,
  EmptyState,
  Loading,
  ErrorNote,
  StatusBadge,
  formatDate,
  useToast,
  useNames
} from '../ui/kit';
import { useList, client } from '../lib/data';
import { todayISO } from '../lib/runtime';

export default function HrDashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const names = useNames('leaveRequest');
  
  const requests = useList('leaveRequest');
  const balances = useList('leaveBalance');

  const [processingId, setProcessingId] = useState<string | null>(null);

  if (requests.error) return <ErrorNote text={requests.error} />;
  if (balances.error) return <ErrorNote text={balances.error} />;
  if (requests.loading || balances.loading) return <Loading />;

  const reqData = requests.data || [];
  const balData = balances.data || [];
  const today = todayISO();

  const pendingRequests = reqData.filter((r) => r.status === 'submitted');
  const activeToday = reqData.filter((r) => r.status === 'approved' && r.startDate <= today && r.endDate >= today);
  
  const upcomingAbsences = reqData.filter((r) => {
    if (r.status !== 'approved') return false;
    if (r.startDate <= today) return false;
    const diff = (new Date(r.startDate).getTime() - new Date(today).getTime()) / (1000 * 3600 * 24);
    return diff <= 30;
  });

  const lowBalances = balData.filter((b) => b.remainingDays <= 3);

  const categories: Array<'Vacation' | 'Sick' | 'Personal' | 'Unpaid'> = ['Vacation', 'Sick', 'Personal', 'Unpaid'];
  const categoryStats = categories.map((cat) => {
    const items = balData.filter((b) => b.category === cat);
    const allocated = items.reduce((acc, curr) => acc + curr.allocatedDays, 0);
    const remaining = items.reduce((acc, curr) => acc + curr.remainingDays, 0);
    const used = Math.max(0, allocated - remaining);
    const pct = allocated > 0 ? Math.min(100, Math.round((used / allocated) * 100)) : 0;
    return { category: cat, allocated, remaining, used, pct, count: items.length };
  });

  const handleAction = async (id: string, transition: 'approve' | 'reject') => {
    setProcessingId(id);
    try {
      await client.action('leaveRequest', id, transition);
      toast(transition === 'approve' ? 'Leave request approved successfully.' : 'Leave request rejected.');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to update request status', true);
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <Page
      title="HR Operations Hub"
      text="Monitor pending leave submissions, organizational leave utilization, and operational balances."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => navigate('/teamCalendar')}>
            <Calendar className="w-4 h-4 mr-1.5 inline" /> Team Calendar
          </Button>
          <Button variant="primary" onClick={() => navigate('/newBalanceForm')}>
            <Plus className="w-4 h-4 mr-1.5 inline" /> Assign Balance
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Pending Reviews" value={pendingRequests.length} hint="Action required" />
        <StatCard label="Active Today" value={activeToday.length} hint="Currently on leave" />
        <StatCard label="Upcoming (30 Days)" value={upcomingAbsences.length} hint="Scheduled absences" />
        <StatCard label="Low Balance Alerts" value={lowBalances.length} hint="≤ 3 days remaining" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card title={`Pending Approval Queue (${pendingRequests.length})`}>
            {pendingRequests.length === 0 ? (
              <EmptyState title="All caught up!" text="There are no pending leave applications awaiting review." />
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingRequests.map((req) => (
                  <div key={req.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{names.person(req.requester) || req.requester}</span>
                        <Badge tone={req.category === 'Vacation' ? 'accent' : 'neutral'}>{req.category}</Badge>
                      </div>
                      <div className="text-sm text-slate-600">{formatDate(req.startDate)} to {formatDate(req.endDate)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" onClick={() => navigate(`/leaveRequestDetail/${req.id}`)}>Details</Button>
                      <Button variant="danger" onClick={() => handleAction(req.id, 'reject')} disabled={processingId === req.id}><X className="w-4 h-4 mr-1" /> Reject</Button>
                      <Button variant="primary" onClick={() => handleAction(req.id, 'approve')} disabled={processingId === req.id}><Check className="w-4 h-4 mr-1" /> Approve</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Active & Upcoming Absences">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">Currently Out Today</h4>
            {activeToday.length === 0 ? <p className="text-sm text-slate-500 italic">No team members are out on leave today.</p> : activeToday.map((r) => <div key={r.id} className="text-sm">{names.person(r.requester)} - {r.category}</div>)}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Allowance Consumption">
            {categoryStats.map((stat) => (
              <div key={stat.category} className="space-y-1.5 mb-4">
                <div className="flex justify-between text-xs font-medium"><span className="text-slate-800">{stat.category}</span><span>{stat.pct}%</span></div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden"><div className="h-2 bg-accent" style={{ width: `${stat.pct}%` }} /></div>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </Page>
  );
}
