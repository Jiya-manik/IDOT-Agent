import { useCallback, useEffect, useState } from 'react';
import { Search, Trash2, Eye, Ban, History } from 'lucide-react';
import type { TaskDTO } from '@idot-agent/shared';
import { api } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { EmptyState, PageLoader } from '../components/ui/EmptyState';
import { formatDuration, formatRelativeTime, TASK_STATUS_META } from '../lib/utils';

export function TaskHistoryPage() {
  const { pushToast } = useToast();
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedTask, setSelectedTask] = useState<TaskDTO | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.tasks.list({
        page,
        limit: 12,
        status: statusFilter,
        search: search.trim() || undefined,
      });
      setTasks(res.tasks);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      pushToast('error', 'Failed to load history', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search, pushToast]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const openDetail = async (taskId: string) => {
    try {
      const res = await api.tasks.getById(taskId);
      setSelectedTask(res.task);
    } catch (err) {
      pushToast('error', 'Could not load task', err instanceof Error ? err.message : undefined);
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await api.tasks.cancel(id);
      pushToast('success', 'Task cancelled');
      await loadTasks();
      if (selectedTask?.id === id) setSelectedTask(null);
    } catch (err) {
      pushToast('error', 'Cancel failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.tasks.delete(id);
      pushToast('success', 'Task deleted');
      await loadTasks();
      if (selectedTask?.id === id) setSelectedTask(null);
    } catch (err) {
      pushToast('error', 'Delete failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <Card className="p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by task title, goal, or page URL..."
            className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="awaiting_approval">Awaiting Approval</option>
          <option value="awaiting_action_approval">Confirm Action</option>
          <option value="blocked">Blocked (Safety)</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </Card>

      {/* Table */}
      <Card>
        {loading ? (
          <PageLoader label="Fetching task history..." />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" />}
            title="No matching tasks found"
            description="Adjust your search filter or create a new privacy-preserving vision task."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    <th className="px-6 py-3.5">Task / Goal</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">PII Masked</th>
                    <th className="px-4 py-3.5">Model</th>
                    <th className="px-4 py-3.5">Latency</th>
                    <th className="px-4 py-3.5">When</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((t) => {
                    const meta = TASK_STATUS_META[t.status] ?? TASK_STATUS_META.draft;
                    const canCancel = ['draft', 'awaiting_approval', 'planning', 'awaiting_action_approval', 'executing'].includes(t.status);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-4 max-w-xs">
                          <p className="font-semibold text-slate-900 truncate">{t.title}</p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">{t.goal}</p>
                        </td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.colorClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <Badge variant="violet">{t.redactionSummary?.totalRedacted ?? 0} masked</Badge>
                        </td>
                        <td className="px-4 py-4 text-xs font-mono text-slate-600">{t.aiModel ?? 'local'}</td>
                        <td className="px-4 py-4 text-xs text-slate-600">{formatDuration(t.durationMs)}</td>
                        <td className="px-4 py-4 text-xs text-slate-500">{formatRelativeTime(t.createdAt)}</td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => void openDetail(t.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                              title="Inspect task"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            {canCancel && (
                              <button
                                onClick={() => void handleCancel(t.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                                title="Cancel task"
                              >
                                <Ban className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              onClick={() => void handleDelete(t.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                              title="Delete task"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 text-xs text-slate-600">
                <span>Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Task Detail Modal */}
      <Modal
        open={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        title={selectedTask?.title ?? 'Task Detail'}
        subtitle={selectedTask?.targetUrl || 'Local screenshot inspection'}
        maxWidth="max-w-2xl"
      >
        {selectedTask && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
              <p><strong className="text-slate-700">Goal:</strong> {selectedTask.goal}</p>
              <p><strong className="text-slate-700">AI Transmission Approved:</strong> {selectedTask.aiTransmissionApproved ? 'Yes' : 'No'}</p>
              <p><strong className="text-slate-700">Redacted Regions:</strong> {selectedTask.redactionSummary.totalRedacted} / {selectedTask.redactionSummary.totalDetected}</p>
              {selectedTask.aiSummary && <p><strong className="text-slate-700">Summary:</strong> {selectedTask.aiSummary}</p>}
              {selectedTask.explanation && <p><strong className="text-slate-700">Reasoning:</strong> {selectedTask.explanation}</p>}
              {selectedTask.error && <p className="text-rose-700 font-medium">Error: {selectedTask.error}</p>}
            </div>

            {selectedTask.detectedRisks.length > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 space-y-1">
                <p className="font-semibold">Detected Risks & Guardrails</p>
                {selectedTask.detectedRisks.map((r, i) => (
                  <p key={i}>• {r}</p>
                ))}
              </div>
            )}

            {selectedTask.redactedImageDataUrl && (
              <div>
                <p className="font-semibold text-slate-700 mb-1.5">Stored Redacted Screenshot</p>
                <img src={selectedTask.redactedImageDataUrl} alt="Redacted" className="rounded-xl border border-slate-200 w-full" />
              </div>
            )}

            {selectedTask.steps.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-slate-700">Execution Steps ({selectedTask.steps.length})</p>
                {selectedTask.steps.map((s) => (
                  <div key={s.stepNumber} className="rounded-lg border border-slate-200 p-3 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-slate-900">Step {s.stepNumber}: {s.title}</span>
                      <Badge variant={s.status === 'blocked' ? 'rose' : s.status === 'completed' ? 'emerald' : 'neutral'}>{s.status}</Badge>
                    </div>
                    <p className="text-slate-600">{s.action.explanation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
