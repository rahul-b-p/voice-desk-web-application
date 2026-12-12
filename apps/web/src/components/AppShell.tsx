'use client';

import { Bell, ClipboardCheck, LayoutDashboard, LogOut, Mic, Ticket } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch, getSession, setSession, WS_BASE_URL } from '@/lib/api';

interface NotificationItem {
  id: string;
  type: string;
  payload: Record<string, unknown>;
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
  const [toast, setToast] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    setUserEmail(session.user.email);
    setAuthChecked(true);

    apiFetch<{ unreadCount: number }>('/notifications?limit=5')
      .then((res) => setUnreadCount(res.unreadCount))
      .catch(() => undefined);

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
        setTimeout(() => setToast(null), 5000);
      });
    }

    return () => {
      socket.disconnect();
    };
  }, [router]);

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
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500">Checking session...</div>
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
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-end gap-4">
          <div className="relative flex items-center gap-2 text-sm text-slate-600">
            <Bell className="w-4 h-4" />
            <span>Notifications</span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-indigo-600 text-white">
                {unreadCount}
              </span>
            )}
          </div>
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
