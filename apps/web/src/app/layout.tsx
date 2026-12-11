import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VoiceDesk — Voice Feedback, AI Ticketing & Audits',
  description: 'Multi-tenant voice feedback, AI analysis, ticketing & audit platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
