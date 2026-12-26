import type { Metadata } from 'next';
import { Barlow_Condensed, Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-sans',
});

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-display',
});

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Match Centre',
  description:
    'Mobile-first real-time cricket match centre with live ball-by-ball updates, over predictions, fan chat, and grounded Q&A.',
  icons: {
    icon: [
      { url: '/brand/krikbuzz-icon.webp', type: 'image/webp' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${barlowCondensed.variable}`}
    >
      <body className="min-h-screen bg-[var(--bg-page)] font-sans text-[15px] leading-relaxed text-[var(--text-primary)] antialiased">
        {children}
      </body>
    </html>
  );
}
