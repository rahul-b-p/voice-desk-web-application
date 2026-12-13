'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MessageSquare, SearchX, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface TicketItem {
  id: string;
  title: string;
  description?: string | null;
  severity: string;
  status: string;
  sourceType: string;
  sourceId?: string;
  dueAt: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  category?: { id: string; name: string } | null;
  assignee?: { id: string; fullName: string; email: string } | null;
}

interface TicketActivityItem {
  id: string;
  action: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

interface SourceFeedback {
  id: string;
  type: string;
  status: string;
  summary: string | null;
  transcript: string | null;
  text: string | null;
  sentiment: string | null;
  urgency: number | null;
}

const SEVERITY_BADGES: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-700',
  HIGH: 'bg-orange-100 text-orange-700',
  MEDIUM: 'bg-amber-100 text-amber-700',
  LOW: 'bg-slate-100 text-slate-700',
};

export default function TicketsPage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);
  const [activity, setActivity] = useState<TicketActivityItem[]>([]);
  const [sourceFeedback, setSourceFeedback] = useState<SourceFeedback | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  const loadTickets = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());
    const qs = params.toString() ? `?${params.toString()}` : '';

    try {
      const res = await apiFetch<{ items: TicketItem[] }>(`/tickets${qs}`);
      setTickets(res.items);
      setSelectedTicket((prev) =>
        prev ? res.items.find((t) => t.id === prev.id) ?? prev : null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const openTicketDrawer = async (ticket: TicketItem) => {
    setSelectedTicket(ticket);
    setActivity([]);
    setSourceFeedback(null);
    setCommentText('');
    setDrawerLoading(true);

    try {
      const activityPromise = apiFetch<TicketActivityItem[]>(`/tickets/${ticket.id}/activity`).catch(
        () => [] as TicketActivityItem[],
      );
      const feedbackPromise =
        ticket.sourceType === 'FEEDBACK' && ticket.sourceId
          ? apiFetch<SourceFeedback>(`/feedback/${ticket.sourceId}`).catch(() => null)
          : Promise.resolve(null);

      const [activityRes, feedbackRes] = await Promise.all([activityPromise, feedbackPromise]);
      setActivity(activityRes);
      setSourceFeedback(feedbackRes);
    } finally {
      setDrawerLoading(false);
    }
  };

  const updateStatus = async (ticketId: string, status: string) => {
    try {
      await apiFetch(`/tickets/${ticketId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadTickets();
      if (selectedTicket?.id === ticketId) {
        const updatedActivity = await apiFetch<TicketActivityItem[]>(
          `/tickets/${ticketId}/activity`,
        ).catch(() => null);
        if (updatedActivity) setActivity(updatedActivity);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const submitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !commentText.trim()) return;
    setCommentSubmitting(true);
    try {
      const created = await apiFetch<TicketActivityItem>(
        `/tickets/${selectedTicket.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ comment: commentText.trim() }),
        },
      );
      setActivity((prev) => [...prev, created]);
      setCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add comment');
    } finally {
      setCommentSubmitting(false);
    }
  };

  const downloadCsv = async () => {
    try {
      const csv = await apiFetch<string>('/tickets/export/csv');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tickets.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  const hasActiveFilters = search.trim() !== '' || statusFilter !== '';

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
  };

  const formatActivityLabel = (item: TicketActivityItem) => {
    const meta = item.meta ?? {};
    if (item.action === 'STATUS_CHANGED') {
      return `Status changed from ${String(meta.previousStatus ?? '')} to ${String(meta.nextStatus ?? '')}`;
    }
    if (item.action === 'ASSIGNED') {
      return meta.assigneeId ? 'Ticket assigned' : 'Ticket unassigned';
    }
    if (item.action === 'COMMENTED') {
      return String(meta.comment ?? '');
    }
    return item.action.replace(/_/g, ' ');
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Tickets</h2>
            <p className="text-sm text-slate-500">
              Manage auto-created tickets from voice feedback and failed audit items.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Search tickets..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <button
              onClick={downloadCsv}
              className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg text-sm font-medium"
            >
              Export CSV
            </button>
          </div>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">SLA Due</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Loading tickets...
                  </td>
                </tr>
              ) : tickets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <SearchX className="w-7 h-7 text-slate-300" />
                      <p className="text-sm font-medium text-slate-700">No tickets found</p>
                      <p className="text-xs text-slate-500">
                        {hasActiveFilters
                          ? 'No tickets match your current search or status filter.'
                          : 'Tickets will appear here when created from feedback or failed audits.'}
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={clearFilters}
                          className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => openTicketDrawer(t)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-medium max-w-md truncate">{t.title}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          SEVERITY_BADGES[t.severity] ?? 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {t.severity}
                      </span>
                    </td>
                    <td className="px-4 py-3">{t.sourceType}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {t.dueAt ? new Date(t.dueAt).toLocaleString() : '-'}
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={t.status}
                        onChange={(e) => updateStatus(t.id, e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {selectedTicket && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/30"
            onClick={() => setSelectedTicket(null)}
          >
            <div
              className="w-full max-w-lg bg-white h-full p-6 overflow-y-auto shadow-xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-400">
                    Ticket Details
                  </span>
                  <h3 className="text-lg font-semibold text-slate-900 mt-0.5">
                    {selectedTicket.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  aria-label="Close ticket details"
                  className="p-1 rounded hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Status</span>
                    <div className="mt-1">
                      <select
                        value={selectedTicket.status}
                        onChange={(e) => updateStatus(selectedTicket.id, e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Severity</span>
                    <div className="mt-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          SEVERITY_BADGES[selectedTicket.severity] ?? 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {selectedTicket.severity}
                      </span>
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Source</span>
                    <p className="text-slate-800 mt-0.5">{selectedTicket.sourceType}</p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Category</span>
                    <p className="text-slate-800 mt-0.5">{selectedTicket.category?.name ?? '-'}</p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Assignee</span>
                    <p className="text-slate-800 mt-0.5">
                      {selectedTicket.assignee?.fullName ?? 'Unassigned'}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">SLA Due</span>
                    <p className="text-slate-800 mt-0.5">
                      {selectedTicket.dueAt
                        ? new Date(selectedTicket.dueAt).toLocaleString()
                        : '-'}
                    </p>
                  </div>
                </div>

                <div>
                  <span className="text-xs font-semibold uppercase text-slate-400">
                    Description
                  </span>
                  <p className="text-slate-700 whitespace-pre-wrap mt-1 bg-slate-50 rounded-lg p-3 border border-slate-200">
                    {selectedTicket.description || 'No description provided.'}
                  </p>
                </div>

                {selectedTicket.sourceType === 'FEEDBACK' && (
                  <div className="border-t border-slate-200 pt-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase text-slate-400">
                        Source Feedback
                      </span>
                      <Link
                        href="/feedback"
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        View in Feedback
                      </Link>
                    </div>
                    {drawerLoading && !sourceFeedback ? (
                      <p className="text-xs text-slate-400">Loading source feedback...</p>
                    ) : sourceFeedback ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                        <div className="flex items-center gap-3 text-xs text-slate-500">
                          <span>Type: {sourceFeedback.type}</span>
                          <span>Sentiment: {sourceFeedback.sentiment ?? '-'}</span>
                          <span>Urgency: {sourceFeedback.urgency ?? '-'}</span>
                        </div>
                        {sourceFeedback.summary && (
                          <p className="text-xs font-medium text-slate-800">
                            {sourceFeedback.summary}
                          </p>
                        )}
                        <p className="text-xs text-slate-700 whitespace-pre-wrap">
                          {sourceFeedback.transcript || sourceFeedback.text || 'Audio upload'}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">Source feedback unavailable.</p>
                    )}
                  </div>
                )}

                {selectedTicket.sourceType === 'AUDIT' && (
                  <div className="border-t border-slate-200 pt-4 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase text-slate-400">
                      Source Audit
                    </span>
                    <Link
                      href="/audits"
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      View in Audits
                    </Link>
                  </div>
                )}

                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <span className="text-xs font-semibold uppercase text-slate-400">
                    Activity & Comments
                  </span>
                  {drawerLoading && activity.length === 0 ? (
                    <p className="text-xs text-slate-400">Loading activity...</p>
                  ) : activity.length === 0 ? (
                    <p className="text-xs text-slate-400">No activity recorded yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {activity.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between text-slate-400 mb-0.5">
                            <span className="font-semibold text-slate-600">{item.action}</span>
                            <span>{new Date(item.createdAt).toLocaleString()}</span>
                          </div>
                          <p className="text-slate-700 whitespace-pre-wrap">
                            {formatActivityLabel(item)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form onSubmit={submitComment} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Add a comment..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={commentSubmitting || !commentText.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Comment
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
