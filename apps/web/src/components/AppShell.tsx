'use client';

import { Bell, CheckCheck, ClipboardCheck, LayoutDashboard, LogOut, Mic, Ticket } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch, getSession, setSession, WS_BASE_URL } from '@/lib/api';

interface NotificationItem {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/feedback', label: 'Feedback', icon: Mic },
  { href: '/tickets', label: 'Tickets', icon: Ticket },
  { href: '/audits', label: 'Audits', icon: ClipboardCheck },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: NotificationItem[]; unreadCount: number }>(
        '/notifications?limit=10',
      );
      setNotifications(res.items ?? []);
      setUnreadCount(res.unreadCount ?? 0);
    } catch {
      // Ignore transient notification fetch errors
    }
  }, []);

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    setUserEmail(session.user.email);
    setAuthChecked(true);

    void loadNotifications();

    const socket = io(`${WS_BASE_URL}/ws`, {
      auth: { token: session.accessToken },
    });

    const events = [
      'ticket.created',
      'ticket.assigned',
      'ticket.status_changed',
      'feedback.processed',
      'audit.failed_item',
    ];

    for (const evt of events) {
      socket.on(evt, (data: NotificationItem) => {
        setUnreadCount((c) => c + 1);
        const title = (data?.payload?.title as string) || evt;
        setToast(`${evt}: ${title}`);
        void loadNotifications();
        setTimeout(() => setToast(null), 5000);
      });
    }

    return () => {
      socket.disconnect();
    };
  }, [router, loadNotifications]);

  const handleMarkAllRead = async () => {
    await apiFetch('/notifications/read-all', { method: 'PATCH' }).catch(() => undefined);
    setUnreadCount(0);
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
    );
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.readAt) {
      await apiFetch(`/notifications/${item.id}/read`, { method: 'PATCH' }).catch(() => undefined);
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
    }
    setNotifOpen(false);
    if (item.payload?.ticketId) {
      router.push('/tickets');
    } else if (item.payload?.feedbackId) {
      router.push('/feedback');
    }
  };

  const handleLogout = async () => {
    const session = getSession();
    if (session?.refreshToken) {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      }).catch(() => undefined);
    }
    setSession(null);
    router.replace('/login');
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex bg-slate-50 animate-pulse">
        <div className="w-60 bg-slate-900 p-4 space-y-4">
          <div className="h-7 w-28 bg-slate-700 rounded" />
          <div className="space-y-2 pt-4">
            <div className="h-9 bg-slate-800 rounded-lg" />
            <div className="h-9 bg-slate-800 rounded-lg" />
            <div className="h-9 bg-slate-800 rounded-lg" />
            <div className="h-9 bg-slate-800 rounded-lg" />
          </div>
        </div>
        <div className="flex-1 p-6 space-y-4">
          <div className="h-8 w-48 bg-slate-200 rounded" />
          <div className="h-36 bg-slate-200 rounded-xl" />
          <div className="h-64 bg-slate-200 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50">
      <aside className="w-60 bg-slate-900 text-slate-100 flex flex-col justify-between p-4">
        <div>
          <div className="px-2 py-3 mb-6">
            <h1 className="text-xl font-bold tracking-tight text-white">VoiceDesk</h1>
            <p className="text-xs text-slate-400 truncate mt-1">{userEmail}</p>
          </div>
          <nav className="space-y-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    active ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-slate-300 hover:bg-slate-800 w-full"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-end gap-4 relative">
          <button
            type="button"
            onClick={() => {
              const next = !notifOpen;
              setNotifOpen(next);
              if (next) void loadNotifications();
            }}
            aria-expanded={notifOpen}
            className="relative flex items-center gap-2 text-sm text-slate-700 hover:text-slate-900 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition"
          >
            <Bell className="w-4 h-4" />
            <span>Notifications</span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-indigo-600 text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-6 top-12 z-40 w-80 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Recent Alerts
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleNotificationClick(n)}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition ${
                        !n.readAt ? 'bg-indigo-50/40' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">{n.type}</span>
                        {!n.readAt && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {(n.payload?.title as string) ||
                          (n.payload?.sentiment
                            ? `Sentiment: ${String(n.payload.sentiment)}`
                            : 'Open details')}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </header>

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg text-sm">
            {toast}
          </div>
        )}

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
