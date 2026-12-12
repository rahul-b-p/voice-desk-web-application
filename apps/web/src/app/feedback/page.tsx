'use client';

import { Mic, Square, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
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

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function FeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [type, setType] = useState('CUSTOMER_COMPLAINT');
  const [text, setText] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (recordedPreviewUrl) {
        URL.revokeObjectURL(recordedPreviewUrl);
      }
    };
  }, [recordedPreviewUrl]);

  const clearAudio = () => {
    if (recordedPreviewUrl) {
      URL.revokeObjectURL(recordedPreviewUrl);
      setRecordedPreviewUrl(null);
    }
    setAudioFile(null);
    setRecordingSeconds(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const startRecording = async () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      clearAudio();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = MediaRecorder.isTypeSupported(preferredType)
        ? new MediaRecorder(stream, { mimeType: preferredType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const file = new File([blob], `voice-recording-${Date.now()}.${ext}`, { type: mimeType });

        setAudioFile(file);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
        setRecording(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : 'Microphone permission was denied.',
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (recording) {
      setError('Stop the active recording before submitting.');
      return;
    }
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
      clearAudio();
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
          <p className="text-sm text-slate-500">
            Record voice feedback, upload an audio file, or submit text for transcription, LLM analysis, and auto-ticketing.
          </p>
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
              <label className="block text-sm font-medium text-slate-700">
                Audio File (mp3, wav, m4a, webm)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,video/webm"
                disabled={recording}
                onChange={(e) => {
                  if (recordedPreviewUrl) {
                    URL.revokeObjectURL(recordedPreviewUrl);
                    setRecordedPreviewUrl(null);
                  }
                  setAudioFile(e.target.files?.[0] ?? null);
                }}
                className="mt-1 w-full text-sm text-slate-600"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {!recording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-sm font-medium"
                >
                  <Mic className="w-4 h-4" />
                  Record Audio
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 text-sm font-medium"
                >
                  <Square className="w-4 h-4" />
                  Stop Recording
                </button>
              )}

              {recording && (
                <span className="inline-flex items-center gap-2 text-sm font-medium text-rose-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                  Recording {formatDuration(recordingSeconds)}
                </span>
              )}

              {!recording && audioFile && !recordedPreviewUrl && (
                <span className="text-xs text-slate-600">Selected: {audioFile.name}</span>
              )}
            </div>

            {recordedPreviewUrl && (
              <div className="flex items-center gap-2">
                <audio controls src={recordedPreviewUrl} className="h-9" />
                <button
                  type="button"
                  onClick={clearAudio}
                  title="Clear recording"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-xs font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Text Feedback (optional if recording or uploading audio)
            </label>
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
            disabled={submitting || recording}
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
