import type { Metadata } from 'next';
import { Manrope, Space_Grotesk } from 'next/font/google';
import './globals.css';

const body = Manrope({ subsets: ['latin'], variable: '--font-body', weight: ['400', '500', '600', '700'] });
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', weight: ['500', '600', '700'] });

export const metadata: Metadata = {
  title: 'OFALLTRADZZ · The beauty record that follows you',
  description: 'Own your beauty history. Share it with the providers you choose.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
