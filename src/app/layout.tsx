import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from '@/components/layout/AppShell';
import { FirebaseAnalytics } from '@/components/providers/FirebaseAnalytics';

export const metadata: Metadata = {
  title: {
    default: 'Chutti Master AI | Personal AI Teacher',
    template: '%s | Chutti Master AI',
  },
  description:
    'One Student. One Personal AI Teacher. Unlimited Learning. Tamil Nadu State Board Classes 1–12 & UKG.',
};

const themeInitScript = `
(function () {
  try {
    var stored = localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') {
      var meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', stored);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <FirebaseAnalytics />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
