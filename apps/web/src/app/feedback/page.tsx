'use client';

import { Mic, Pause, Play, RefreshCw, Square, Trash2, X } from 'lucide-react';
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
  keyPhrases?: string[] | null;
  status: string;
  createdAt: string;
}

const MAX_RECORDING_SECONDS = 300;
const ACTIVE_STATUSES = new Set(['QUEUED', 'TRANSCRIBING', 'ANALYZING']);

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function FeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [type, setType] = useState('CUSTOMER_COMPLAINT');
  const [text, setText] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedItem, setSelectedItem] = useState<FeedbackItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadFeedback = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: FeedbackItem[] }>('/feedback?limit=25');
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feedback');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  // Smart polling while any feedback item is still processing
  useEffect(() => {
    const hasPending = items.some((item) => ACTIVE_STATUSES.has(item.status));
    if (!hasPending) return;

    const id = setInterval(() => {
      void loadFeedback();
    }, 3000);
    return () => clearInterval(id);
  }, [items, loadFeedback]);

  const stopMeter = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      stopMeter();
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

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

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

      // Live audio level meter
      try {
        const ctx = new AudioContext();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const updateMeter = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
          rafRef.current = requestAnimationFrame(updateMeter);
        };
        rafRef.current = requestAnimationFrame(updateMeter);
      } catch {
        // AudioContext optional; recording still proceeds
      }

      const preferredType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';
      const recorder = MediaRecorder.isTypeSupported(preferredType)
        ? new MediaRecorder(stream, { mimeType: preferredType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        stopMeter();

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const file = new File([blob], `voice-recording-${Date.now()}.${ext}`, { type: mimeType });

        setAudioFile(file);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
        setRecording(false);
        setPaused(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setPaused(false);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => {
          if (s + 1 >= MAX_RECORDING_SECONDS) {
            stopRecording();
            return s + 1;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}. Allow microphone permissions in your browser settings.`
          : 'Microphone permission was denied.',
      );
    }
  };

  const togglePause = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state === 'recording') {
      recorder.pause();
      setPaused(true);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else if (recorder.state === 'paused') {
      recorder.resume();
      setPaused(false);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => {
          if (s + 1 >= MAX_RECORDING_SECONDS) {
            stopRecording();
            return s + 1;
          }
          return s + 1;
        });
      }, 1000);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (recording) {
      setError('Stop the active recording before submitting.');
      return;
    }
    if (!text.trim() && !audioFile) {
      setError('Provide feedback text or record/upload an audio file.');
      return;
    }

    setError(null);
    setSubmitting(true);

    const optimisticId = `temp-${Date.now()}`;
    const optimisticRow: FeedbackItem = {
      id: optimisticId,
      type,
      text: text.trim() || null,
      transcript: null,
      summary: null,
      sentiment: null,
      urgency: null,
      status: 'QUEUED',
      createdAt: new Date().toISOString(),
    };
    setItems((prev) => [optimisticRow, ...prev]);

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
      setItems((prev) => prev.filter((item) => item.id !== optimisticId));
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const retryItem = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/feedback/${id}/retry`, { method: 'POST' });
      await loadFeedback();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed');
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

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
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
                  <>
                    <button
                      type="button"
                      onClick={togglePause}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 px-3 py-2 text-sm font-medium"
                    >
                      {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      {paused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 text-sm font-medium"
                    >
                      <Square className="w-4 h-4" />
                      Stop
                    </button>
                  </>
                )}

                {recording && (
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-rose-600 ml-1">
                    <span
                      className={`w-2.5 h-2.5 rounded-full bg-rose-600 ${paused ? '' : 'animate-pulse'}`}
                    />
                    {paused ? 'Paused' : 'Recording'} {formatDuration(recordingSeconds)} / 05:00
                  </span>
                )}

                {!recording && audioFile && (
                  <span className="text-xs text-slate-600">
                    {audioFile.name} ({Math.max(1, Math.round(audioFile.size / 1024))} KB)
                  </span>
                )}
              </div>

              {recordedPreviewUrl && (
                <div className="flex items-center gap-2">
                  <audio controls src={recordedPreviewUrl} className="h-9" />
                  <button
                    type="button"
                    onClick={clearAudio}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-xs font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Discard
                  </button>
                </div>
              )}
            </div>

            {recording && (
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-75"
                  style={{ width: `${paused ? 0 : Math.max(4, audioLevel)}%` }}
                />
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

        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full min-w-[780px] table-fixed text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="w-44 px-4 py-3">Type</th>
                <th className="px-4 py-3">Summary / Input</th>
                <th className="w-28 px-4 py-3">Sentiment</th>
                <th className="w-24 px-4 py-3">Urgency</th>
                <th className="w-28 px-4 py-3">Status</th>
                <th className="w-24 px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingList ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    Loading feedback...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No feedback submitted yet. Record or write your first item above.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-medium whitespace-nowrap">{item.type}</td>
                    <td className="px-4 py-3 truncate">
                      {item.summary || item.transcript || item.text || 'Audio upload'}
                    </td>
                    <td className="px-4 py-3">{item.sentiment || '-'}</td>
                    <td className="px-4 py-3">{item.urgency ?? '-'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          item.status === 'PROCESSED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : item.status === 'FAILED'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td
                      className="px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.status === 'FAILED' && (
                        <button
                          type="button"
                          onClick={() => retryItem(item.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {selectedItem && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/30">
            <div className="w-full max-w-md bg-white h-full p-6 overflow-y-auto shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-lg font-semibold text-slate-900">Feedback Details</h3>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1 rounded hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3 text-sm">
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-400">Status</span>
                  <p className="font-medium text-slate-900">{selectedItem.status}</p>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-400">Summary</span>
                  <p className="text-slate-700">{selectedItem.summary || 'Pending analysis'}</p>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-400">Transcript / Input</span>
                  <p className="text-slate-700 whitespace-pre-wrap">
                    {selectedItem.transcript || selectedItem.text || 'Audio upload'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Sentiment</span>
                    <p className="text-slate-800">{selectedItem.sentiment || '-'}</p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase text-slate-400">Urgency</span>
                    <p className="text-slate-800">{selectedItem.urgency ?? '-'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
