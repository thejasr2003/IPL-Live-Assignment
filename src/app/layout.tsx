import type { Metadata } from 'next';
import { Lato } from 'next/font/google';
import './globals.css';

const lato = Lato({ subsets: ['latin'], weight: ['400', '700', '900'], variable: '--font-lato' });

export const metadata: Metadata = {
  title: 'IPL Live',
  description: 'Follow IPL teams and get every change in real time.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={lato.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
