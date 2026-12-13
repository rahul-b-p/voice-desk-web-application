'use client';

import { Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface ChecklistField {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
}

interface ChecklistTemplate {
  id: string;
  name: string;
  version: number;
  schemaJson: ChecklistField[];
}

interface AuditRecord {
  id: string;
  score: number;
  submittedAt: string;
  template?: { name: string; version: number };
}

export default function AuditsPage() {
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [showBuilder, setShowBuilder] = useState(false);
  const [newName, setNewName] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [tplRes, auditRes] = await Promise.all([
        apiFetch<ChecklistTemplate[]>('/checklists'),
        apiFetch<{ items: AuditRecord[] }>('/audits?limit=20'),
      ]);
      setTemplates(tplRes);
      setAudits(auditRes.items);
      if (tplRes.length > 0 && !selectedTemplateId) {
        setSelectedTemplateId(tplRes[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audits');
    } finally {
      setLoading(false);
    }
  }, [selectedTemplateId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId);

  const createTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newQuestion.trim()) {
      setError('Enter both a template name and at least one audit question.');
      return;
    }
    setError(null);
    setCreatingTemplate(true);
    try {
      const created = await apiFetch<ChecklistTemplate>('/checklists', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          fields: [
            {
              id: 'item_1',
              label: newQuestion.trim(),
              type: 'yes_no',
              required: true,
              expectedBoolean: true,
            },
            {
              id: 'rating_1',
              label: 'Overall Quality Rating (1-5)',
              type: 'rating',
              required: true,
              minRatingPass: 3,
            },
          ],
        }),
      });
      setNewName('');
      setNewQuestion('');
      setShowBuilder(false);
      setTemplates((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
      setSelectedTemplateId(created.id);
      setMessage(`Created checklist template "${created.name}".`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create checklist template');
    } finally {
      setCreatingTemplate(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTemplate) return;
    setError(null);
    setMessage(null);

    try {
      const answers = activeTemplate.schemaJson.map((f) => ({
        fieldId: f.id,
        value: values[f.id] ?? (f.type === 'yes_no' ? true : ''),
      }));

      const res = await apiFetch<{
        audit: { score: number };
        createdTicketIds: string[];
      }>('/audits', {
        method: 'POST',
        body: JSON.stringify({ templateId: activeTemplate.id, answers }),
      });

      setMessage(
        `Audit submitted! Score: ${res.audit.score}% (${res.createdTicketIds.length} corrective ticket(s) created).`,
      );
      setValues({});
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audit submission failed');
    }
  };

  const downloadCsv = async () => {
    const csv = await apiFetch<string>('/audits/export/csv');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audits.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Checklists & Audits</h2>
            <p className="text-sm text-slate-500">
              Run versioned compliance audits and automatically generate corrective tickets.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder((v) => !v)}
              className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              New Template
            </button>
            <button
              type="button"
              onClick={downloadCsv}
              className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg text-sm font-medium"
            >
              Export CSV
            </button>
          </div>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
        {message && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm">{message}</div>}

        {showBuilder && (
          <form onSubmit={createTemplate} className="bg-white p-5 rounded-xl border border-indigo-200 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Create Checklist Template</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Template name (e.g. Support Call QA)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Primary Yes/No compliance question"
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={creatingTemplate}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-1.5 rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {creatingTemplate ? 'Creating...' : 'Save Template'}
              </button>
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-600"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          {templates.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-slate-700">Checklist Template</label>
              <select
                value={selectedTemplateId}
                onChange={(e) => {
                  setSelectedTemplateId(e.target.value);
                  setValues({});
                }}
                className="mt-1 w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (v{t.version})
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 py-2 animate-pulse">
              <div className="h-4 w-40 rounded bg-slate-200" />
              <div className="h-9 w-full max-w-md rounded-lg bg-slate-100" />
              <div className="h-20 w-full rounded-lg bg-slate-100" />
            </div>
          ) : activeTemplate ? (
            <form onSubmit={onSubmit} className="space-y-4">
              {activeTemplate.schemaJson.map((field) => (
                <div key={field.id} className="border-t border-slate-100 pt-3">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {field.label} {field.required && <span className="text-red-500">*</span>}
                  </label>
                  {field.type === 'yes_no' ? (
                    <select
                      value={String(values[field.id] ?? 'true')}
                      onChange={(e) =>
                        setValues((v) => ({ ...v, [field.id]: e.target.value === 'true' }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    >
                      <option value="true">Yes (Compliant)</option>
                      <option value="false">No (Non-Compliant)</option>
                    </select>
                  ) : field.type === 'rating' || field.type === 'number' ? (
                    <input
                      type="number"
                      min={1}
                      max={5}
                      required={field.required}
                      value={String(values[field.id] ?? '')}
                      onChange={(e) => setValues((v) => ({ ...v, [field.id]: Number(e.target.value) }))}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm w-32"
                    />
                  ) : (
                    <input
                      type="text"
                      required={field.required}
                      value={String(values[field.id] ?? '')}
                      onChange={(e) => setValues((v) => ({ ...v, [field.id]: e.target.value }))}
                      className="w-full max-w-lg rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  )}
                </div>
              ))}
              <button
                type="submit"
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
              >
                Submit Audit
              </button>
            </form>
          ) : (
            <div className="py-4 text-center space-y-3">
              <p className="text-sm text-slate-500">
                No active checklist templates found for this tenant.
              </p>
              <button
                type="button"
                onClick={() => setShowBuilder(true)}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                Create First Checklist Template
              </button>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Template</th>
                <th className="px-4 py-3">Version</th>
                <th className="px-4 py-3">Compliance Score</th>
                <th className="px-4 py-3">Submitted At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-medium">{a.template?.name ?? a.id}</td>
                  <td className="px-4 py-3">v{a.template?.version ?? 1}</td>
                  <td className="px-4 py-3 font-semibold">{a.score}%</td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(a.submittedAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
