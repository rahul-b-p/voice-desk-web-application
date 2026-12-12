'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface SummaryResponse {
  kpis: {
    totalFeedback: number;
    openTickets: number;
    avgResolutionHours: number;
    auditPassRate: number;
    totalAudits: number;
  };
  ticketsBySeverity: Array<{ severity: string; count: number }>;
  topKeywords: Array<{ phrase: string; count: number }>;
}

interface TrendsResponse {
  sentimentTrend: Array<{ day: string; positive: number; neutral: number; negative: number }>;
}

interface CategoriesResponse {
  complaintsByCategory: Array<{ category: string; count: number }>;
}

interface CategoryItem {
  id: string;
  name: string;
}

export default function DashboardPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [trends, setTrends] = useState<TrendsResponse['sentimentTrend']>([]);
  const [categoryStats, setCategoryStats] = useState<CategoriesResponse['complaintsByCategory']>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    setLoading(true);
    const params = new URLSearchParams();
    if (from) params.set('from', `${from}T00:00:00.000Z`);
    if (to) params.set('to', `${to}T23:59:59.999Z`);
    if (categoryId) params.set('categoryId', categoryId);
    const qs = params.toString() ? `?${params.toString()}` : '';

    try {
      const [sumRes, trendRes, catRes] = await Promise.all([
        apiFetch<SummaryResponse>(`/analytics/summary${qs}`),
        apiFetch<TrendsResponse>(`/analytics/trends${qs}`),
        apiFetch<CategoriesResponse>(`/analytics/categories${qs}`),
      ]);
      setSummary(sumRes);
      setTrends(trendRes.sentimentTrend);
      setCategoryStats(catRes.complaintsByCategory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [from, to, categoryId]);

  useEffect(() => {
    apiFetch<CategoryItem[]>('/categories')
      .then(setCategories)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              Analytics Dashboard {loading && <span className="text-xs font-normal text-slate-400">(Updating...)</span>}
            </h2>
            <p className="text-sm text-slate-500">Real-time feedback sentiment, SLA resolution, and audit compliance</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Total Feedback" value={summary?.kpis.totalFeedback ?? 0} />
          <KpiCard label="Open Tickets" value={summary?.kpis.openTickets ?? 0} />
          <KpiCard
            label="Avg Resolution Time"
            value={`${summary?.kpis.avgResolutionHours ?? 0} hrs`}
          />
          <KpiCard label="Audit Pass Rate" value={`${summary?.kpis.auditPassRate ?? 0}%`} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <h3 className="text-sm font-semibold text-slate-800 mb-4">Sentiment Trend Over Time</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="positive" stroke="#16a34a" strokeWidth={2} />
                  <Line type="monotone" dataKey="neutral" stroke="#64748b" strokeWidth={2} />
                  <Line type="monotone" dataKey="negative" stroke="#dc2626" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <h3 className="text-sm font-semibold text-slate-800 mb-4">Feedback by Category</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryStats}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <h3 className="text-sm font-semibold text-slate-800 mb-4">Tickets by Severity</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary?.ticketsBySeverity ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="severity" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <h3 className="text-sm font-semibold text-slate-800 mb-4">Top Recurring Keywords</h3>
            <div className="flex flex-wrap gap-2">
              {(summary?.topKeywords ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">No keywords extracted yet.</p>
              ) : (
                summary?.topKeywords.map((kw) => (
                  <span
                    key={kw.phrase}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700"
                  >
                    {kw.phrase}
                    <span className="text-indigo-500">({kw.count})</span>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function KpiCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white p-5 rounded-xl border border-slate-200">
      <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mt-2">{value}</p>
    </div>
  );
}
