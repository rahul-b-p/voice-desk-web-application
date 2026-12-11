'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

interface FeedbackItem {
  id: string;
  type: string;
  text: string | null;
  transcript: string | null;
  summary: string | null;
  sentiment: string | null;
  urgency: number | null;
  status: string;
  createdAt: string;
}

export default function FeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [type, setType] = useState('CUSTOMER_COMPLAINT');
  const [text, setText] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFeedback = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: FeedbackItem[] }>('/feedback?limit=25');
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feedback');
    }
  }, []);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('type', type);
      if (text.trim()) formData.append('text', text.trim());
      if (audioFile) formData.append('audio', audioFile);

      await apiFetch('/feedback', {
        method: 'POST',
        body: formData,
      });

      setText('');
      setAudioFile(null);
      await loadFeedback();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Feedback Ingestion</h2>
          <p className="text-sm text-slate-500">Submit text or audio feedback for transcription, LLM analysis, and auto-ticketing.</p>
        </div>

        <form onSubmit={onSubmit} className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Feedback Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CUSTOMER_COMPLAINT">Customer Complaint</option>
                <option value="CUSTOMER_FEEDBACK">Customer Feedback</option>
                <option value="EMPLOYEE_REQUEST">Employee Request</option>
                <option value="SUGGESTION">Suggestion</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Audio File (mp3, wav, m4a, webm)</label>
              <input
                type="file"
                accept="audio/*,video/webm"
                onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
                className="mt-1 w-full text-sm text-slate-600"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Text Feedback (optional if uploading audio)</label>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Describe the issue or feedback..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Feedback'}
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Summary / Input</th>
                <th className="px-4 py-3">Sentiment</th>
                <th className="px-4 py-3">Urgency</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-medium">{item.type}</td>
                  <td className="px-4 py-3 max-w-md truncate">
                    {item.summary || item.transcript || item.text || 'Audio upload'}
                  </td>
                  <td className="px-4 py-3">{item.sentiment || '-'}</td>
                  <td className="px-4 py-3">{item.urgency ?? '-'}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                      {item.status}
                    </span>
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
