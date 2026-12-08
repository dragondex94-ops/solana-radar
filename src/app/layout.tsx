import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Solana Radar — Launchpad Survival & Narrative Rotation Analytics',
  description:
    'Live Solana launchpad survival rates (Pump.fun, Raydium, Meteora), sector narrative rotation, and daily market recaps powered by CoinGecko Analyst API.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="min-h-screen antialiased font-sans selection:bg-amber-400 selection:text-zinc-950">
        {children}
      </body>
    </html>
  );
}
