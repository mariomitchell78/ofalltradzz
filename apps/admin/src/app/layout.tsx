import type { Metadata } from 'next';
import { Manrope, Space_Grotesk } from 'next/font/google';
import './globals.css';

const body = Manrope({ subsets: ['latin'], variable: '--font-body', weight: ['400', '500', '600', '700'] });
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', weight: ['500', '600', '700'] });

export const metadata: Metadata = { title: 'OFALLTRADZZ Admin', robots: { index: false, follow: false } };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
