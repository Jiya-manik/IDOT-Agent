import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  ScanEye,
  ShieldBan,
  Activity,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
} from 'recharts';
import type { DashboardAnalytics } from '@idot-agent/shared';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { EmptyState, PageLoader } from '../components/ui/EmptyState';
import { formatDuration, formatRelativeTime, PII_CATEGORY_LABELS, TASK_STATUS_META } from '../lib/utils';

export function DashboardPage() {
  const { user, health } = useAuth();
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.analytics.getDashboard();
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load analytics.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <PageLoader label="Loading privacy analytics..." />;

  const stats = [
    {
      label: 'Total Agent Tasks',
      value: data?.totalTasks ?? 0,
      sub: `${data?.completedTasks ?? 0} completed`,
      icon: Activity,
      tone: 'from-blue-600 to-indigo-600',
    },
    {
      label: 'PII Items Redacted',
      value: data?.totalPiiRedacted ?? 0,
      sub: 'Masked locally before AI',
      icon: ShieldCheck,
      tone: 'from-emerald-500 to-teal-600',
    },
    {
      label: 'Transmissions Blocked',
      value: data?.transmissionsBlocked ?? 0,
      sub: `${data?.blockedTasks ?? 0} unsafe tasks stopped`,
      icon: ShieldBan,
      tone: 'from-violet-600 to-purple-600',
    },
    {
      label: 'Avg Planning Latency',
      value: formatDuration(data?.avgTaskDurationMs),
      sub: `${data?.activeTasks ?? 0} active now`,
      icon: Clock,
      tone: 'from-slate-800 to-navy-900',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-navy-900 text-white p-6 sm:p-7 relative overflow-hidden">
        <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-violet-600/25 blur-3xl pointer-events-none" />
        <div className="absolute right-40 -bottom-24 h-64 w-64 rounded-full bg-blue-600/20 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-300">
              Privacy Command Center
            </p>
            <h2 className="text-2xl font-bold tracking-tight">
              Welcome back, {user?.name?.split(' ')[0]}
            </h2>
            <p className="text-sm text-slate-300 max-w-xl">
              Capture browser tabs locally, mask PII using OCR bounding boxes, and execute verified AI actions with full user control.
            </p>
          </div>
          <Link to="/workspace" className="shrink-0">
            <Button size="lg">
              <ScanEye className="h-4 w-4" />
              Open Agent Workspace
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Missing Config Warning */}
      {health && !health.geminiConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="h-4.5 w-4.5 h-[18px] w-[18px] text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Gemini Vision API key is not configured</p>
            <p className="mt-0.5 opacity-90">
              Local OCR, PII detection, and canvas redaction work 100% offline. To enable live AI visual reasoning, set{' '}
              <code className="font-mono font-semibold">GEMINI_API_KEY</code> in{' '}
              <code className="font-mono">apps/backend/.env</code> and restart the backend server.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map(({ label, value, sub, icon: Icon, tone }) => (
          <Card key={label} className="p-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="text-3xl font-extrabold text-slate-900 tracking-tight mt-1.5">{value}</p>
              <p className="text-xs text-slate-500 mt-1">{sub}</p>
            </div>
            <div className={`h-11 w-11 rounded-xl bg-gradient-to-br ${tone} text-white flex items-center justify-center shadow-sm shrink-0`}>
              <Icon className="h-5 w-5" />
            </div>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader
            title="7-Day Privacy & Automation Activity"
            subtitle="Tasks processed and PII regions redacted locally per day"
          />
          <div className="p-6 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.dailyActivity ?? []}>
                <defs>
                  <linearGradient id="piiGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="taskGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickFormatter={(d: string) => d.slice(5)}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="piiRedacted" name="PII Redacted" stroke="#7c3aed" strokeWidth={2.5} fill="url(#piiGrad)" />
                <Area type="monotone" dataKey="tasks" name="Tasks" stroke="#2563eb" strokeWidth={2.5} fill="url(#taskGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Redacted PII Categories" subtitle="Most frequently masked sensitive data" />
          <div className="p-6 h-72">
            {data && data.categoryBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.categoryBreakdown.slice(0, 6).map((c) => ({
                    name: PII_CATEGORY_LABELS[c.category] ?? c.category,
                    count: c.count,
                  }))}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 10.5, fill: '#334155' }} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} />
                  <Bar dataKey="count" name="Redacted" fill="#4f46e5" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 gap-2">
                <CheckCircle2 className="h-8 w-8 text-slate-300" />
                <p>No redactions recorded yet. Run your first scan in the Agent Workspace to populate metrics.</p>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Recent Tasks */}
      <Card>
        <CardHeader
          title="Recent Agent Tasks"
          subtitle="Latest browser vision sessions and privacy gate decisions"
          action={
            <Link to="/history" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
              View all history →
            </Link>
          }
        />
        {data && data.recentTasks.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="px-6 py-3">Task</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">PII Masked</th>
                  <th className="px-4 py-3">Steps</th>
                  <th className="px-6 py-3 text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentTasks.map((t) => {
                  const meta = TASK_STATUS_META[t.status] ?? TASK_STATUS_META.draft;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3.5 max-w-xs">
                        <p className="font-semibold text-slate-900 truncate">{t.title}</p>
                        <p className="text-xs text-slate-500 truncate">{t.targetUrl || t.goal}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.colorClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-700">
                        {t.redactionSummary?.totalRedacted ?? 0}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">{t.steps.length}</td>
                      <td className="px-6 py-3.5 text-right text-xs text-slate-500">
                        {formatRelativeTime(t.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<ScanEye className="h-6 w-6" />}
            title="No agent tasks yet"
            description="Capture a screenshot or load the synthetic test page inside Agent Workspace to test local OCR and PII redaction."
            action={
              <Link to="/workspace">
                <Button>Start First Privacy Scan</Button>
              </Link>
            }
          />
        )}
      </Card>
    </div>
  );
}
