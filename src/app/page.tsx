'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import type { LaunchpadStat, NarrativeItem, RadarPoolRow } from '@/lib/coingecko';

interface SolanaProvider {
  publicKey?: { toString(): string };
  connect: () => Promise<{ publicKey?: { toString(): string } } | boolean | void>;
  disconnect?: () => Promise<void>;
  signAndSendTransaction: (tx: Transaction) => Promise<{ signature: string }>;
}

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

function formatCompact(n: number): string {
  if (!n || Number.isNaN(n)) return '$0';
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPrice(n: number): string {
  if (!n || Number.isNaN(n)) return '$0.00';
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.001) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(7)}`;
}

export default function RadarDashboard() {
  const [launchpads, setLaunchpads] = useState<LaunchpadStat[]>([]);
  const [narratives, setNarratives] = useState<NarrativeItem[]>([]);
  const [pools, setPools] = useState<RadarPoolRow[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [dexFilter, setDexFilter] = useState<'ALL' | 'Pump.fun' | 'Raydium' | 'Meteora'>('ALL');
  const [minLiq, setMinLiq] = useState<number>(0);

  const [walletAddr, setWalletAddr] = useState<string | null>(null);
  const [anchorLoading, setAnchorLoading] = useState(false);
  const [anchorSig, setAnchorSig] = useState<string | null>(null);
  const [copiedThread, setCopiedThread] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/radar');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Failed to load CoinGecko analytics');
      setLaunchpads(json.launchpads || []);
      setNarratives(json.narratives || []);
      setPools(json.pools || []);
      setGeneratedAt(json.generatedAt || new Date().toISOString());
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getProvider = (): SolanaProvider | null => {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
      solana?: SolanaProvider;
      solflare?: SolanaProvider;
      phantom?: { solana?: SolanaProvider };
    };
    return w.phantom?.solana || w.solflare || w.solana || null;
  };

  const handleWallet = async () => {
    const provider = getProvider();
    if (!provider) {
      setErrorMsg('Install Solflare or Phantom extension to anchor daily snapshots on Solana.');
      return;
    }
    if (walletAddr) {
      await provider.disconnect?.().catch(() => {});
      setWalletAddr(null);
      return;
    }
    try {
      const res = await provider.connect();
      const pk =
        typeof res === 'object' && res !== null && res.publicKey
          ? res.publicKey
          : provider.publicKey;
      if (!pk) throw new Error('Wallet public key unavailable');
      setWalletAddr(pk.toString());
      setErrorMsg(null);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const filteredPools = useMemo(() => {
    return pools
      .filter((p) => {
        if (dexFilter !== 'ALL' && !p.dexName.toLowerCase().includes(dexFilter.toLowerCase().replace('.fun', ''))) {
          return false;
        }
        return p.liquidityUsd >= minLiq;
      })
      .slice(0, 15);
  }, [pools, dexFilter, minLiq]);

  const topLaunchpad = useMemo(() => {
    if (launchpads.length === 0) return null;
    return launchpads.slice().sort((a, b) => b.survivalRatePct - a.survivalRatePct)[0];
  }, [launchpads]);

  const totalLaunchpadVol = useMemo(
    () => launchpads.reduce((sum, lp) => sum + lp.totalVolume24hUsd, 0),
    [launchpads],
  );

  const topNarrative = narratives[0];
  const topMover = useMemo(() => {
    if (pools.length === 0) return null;
    return pools.slice().sort((a, b) => b.change24hPct - a.change24hPct)[0];
  }, [pools]);

  const dailyThread = useMemo(() => {
    const pump = launchpads.find((l) => l.id === 'pump-fun');
    const ray = launchpads.find((l) => l.id === 'raydium');
    const met = launchpads.find((l) => l.id === 'meteora');
    return [
      `Solana Daily Radar (Powered by CoinGecko) 📊`,
      ``,
      `1/ Launchpad Survival (Pools >= $10K Liq):`,
      pump ? `• Pump.fun: ${pump.survivalRatePct}% (${pump.survived10kCount}/${pump.sampleSize}) | Avg Liq ${formatCompact(pump.avgLiquidityUsd)}` : '',
      ray ? `• Raydium: ${ray.survivalRatePct}% (${ray.survived10kCount}/${ray.sampleSize}) | Avg Liq ${formatCompact(ray.avgLiquidityUsd)}` : '',
      met ? `• Meteora: ${met.survivalRatePct}% (${met.survived10kCount}/${met.sampleSize}) | Avg Liq ${formatCompact(met.avgLiquidityUsd)}` : '',
      ``,
      `2/ Leading Narrative Rotation (24h):`,
      topNarrative
        ? `• ${topNarrative.name}: ${topNarrative.change24hPct >= 0 ? '+' : ''}${topNarrative.change24hPct.toFixed(2)}% (Vol ${formatCompact(topNarrative.volume24hUsd)})`
        : '',
      topMover
        ? `• Top Trending Pool: $${topMover.symbol} (${topMover.change24hPct >= 0 ? '+' : ''}${topMover.change24hPct.toFixed(1)}%, Liq ${formatCompact(topMover.liquidityUsd)})`
        : '',
      ``,
      `Live Dashboard: https://radar.seekerclub.app`,
    ]
      .filter(Boolean)
      .join('\n');
  }, [launchpads, topNarrative, topMover]);

  const handleAnchorOnSolana = async () => {
    if (!walletAddr) {
      await handleWallet();
      return;
    }
    const provider = getProvider();
    if (!provider) return;
    setAnchorLoading(true);
    setAnchorSig(null);
    setErrorMsg(null);
    try {
      const conn = new Connection('https://api.mainnet-beta.solana.com', 'confirmed');
      const payer = new PublicKey(walletAddr);
      const summaryMemo = `SolanaRadar|${generatedAt.slice(0, 16)}|TopSector:${topNarrative?.id || 'solana'}|Pools:${pools.length}|CoinGecko`;
      const memoBytes = new TextEncoder().encode(summaryMemo);
      const ix = new TransactionInstruction({
        keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
        programId: MEMO_PROGRAM_ID,
        data: memoBytes as unknown as Buffer,
      });
      const tx = new Transaction().add(ix);
      const bhRes = await fetch('/api/blockhash'); const { blockhash } = await bhRes.json();
      tx.recentBlockhash = blockhash;
      tx.feePayer = payer;
      const { signature } = await provider.signAndSendTransaction(tx);
      setAnchorSig(signature);
    } catch (e) {
      setErrorMsg(`Anchor cancelled / error: ${(e as Error).message}`);
    } finally {
      setAnchorLoading(false);
    }
  };

  const downloadInfographic = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#07070a';
    ctx.fillRect(0, 0, 1200, 675);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 1152, 627);

    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('SOLANA NARRATIVE & LAUNCHPAD RADAR  |  POWERED BY COINGECKO', 60, 82);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText('Launchpad Survival Study (Live)', 60, 152);

    let y = 230;
    launchpads.forEach((lp) => {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(60, y, 520, 96);
      ctx.fillStyle = '#fafafa';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(lp.name, 84, y + 40);
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(`${lp.survivalRatePct}% Survival`, 340, y + 44);
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '20px sans-serif';
      ctx.fillText(`Avg Liq: ${formatCompact(lp.avgLiquidityUsd)}  |  24h Vol: ${formatCompact(lp.totalVolume24hUsd)}`, 84, y + 76);
      y += 118;
    });

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('Top Narrative Rotation (24h)', 640, 225);

    let ny = 270;
    narratives.slice(0, 5).forEach((n) => {
      ctx.fillStyle = '#e4e4e7';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(n.name.slice(0, 26), 640, ny);
      ctx.fillStyle = n.change24hPct >= 0 ? '#10b981' : '#f43f5e';
      ctx.fillText(`${n.change24hPct >= 0 ? '+' : ''}${n.change24hPct.toFixed(2)}%`, 1010, ny);
      ny += 56;
    });

    ctx.fillStyle = '#71717a';
    ctx.font = '20px sans-serif';
    ctx.fillText(`Snapshot: ${generatedAt.slice(0, 19).replace('T', ' ')} UTC  |  radar.seekerclub.app`, 60, 622);

    const a = document.createElement('a');
    a.download = 'solana-radar-daily.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  return (
    <div className="min-h-screen radar-bg px-4 sm:px-6 py-5">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <header className="radar-panel rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 flex items-center justify-center font-black text-zinc-950 text-xl shadow-lg shadow-amber-500/20">
              R
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-black tracking-tight bg-gradient-to-r from-white via-zinc-100 to-amber-200 bg-clip-text text-transparent">
                  Solana Narrative &amp; Launchpad Radar
                </h1>
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-400/15 text-amber-300 border border-amber-400/30">
                  Analytics &amp; Media
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Live Launchpad Survival, Sector Rotation &amp; Media Recap • Powered by CoinGecko
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
            >
              {loading ? 'Refreshing...' : 'Refresh Feed ↻'}
            </button>
            <button
              type="button"
              onClick={handleWallet}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition ${
                walletAddr
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-400 text-zinc-950 border-amber-300 hover:bg-amber-300 shadow-lg shadow-amber-500/15'
              }`}
            >
              {walletAddr ? `${walletAddr.slice(0, 4)}...${walletAddr.slice(-4)}` : 'Connect Wallet'}
            </button>
          </div>
        </header>

        {/* Executive KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="radar-panel rounded-2xl p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Top Survival DEX</div>
            <div className="text-xl font-black text-emerald-400 mt-1">
              {topLaunchpad ? `${topLaunchpad.name} (${topLaunchpad.survivalRatePct}%)` : 'Loading...'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">Pools holding &gt;= $10K liquidity</div>
          </div>

          <div className="radar-panel rounded-2xl p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Leading Narrative</div>
            <div className="text-xl font-black text-sky-300 mt-1 truncate">
              {topNarrative ? topNarrative.name : 'Loading...'}
            </div>
            <div className="text-[11px] text-emerald-400 font-bold mt-0.5">
              {topNarrative
                ? `${topNarrative.change24hPct >= 0 ? '+' : ''}${topNarrative.change24hPct.toFixed(2)}% (24H)`
                : ''}
            </div>
          </div>

          <div className="radar-panel rounded-2xl p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Launchpad 24H Vol</div>
            <div className="text-xl font-black text-amber-300 mt-1">
              {formatCompact(totalLaunchpadVol)}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">Across Pump.fun, Raydium &amp; Meteora</div>
          </div>

          <div className="radar-panel rounded-2xl p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Top Trending Mover</div>
            <div className="text-xl font-black text-white mt-1">
              {topMover ? `$${topMover.symbol}` : 'Loading...'}
            </div>
            <div className="text-[11px] text-emerald-400 font-bold mt-0.5">
              {topMover
                ? `${topMover.change24hPct >= 0 ? '+' : ''}${topMover.change24hPct.toFixed(1)}% • Liq ${formatCompact(topMover.liquidityUsd)}`
                : ''}
            </div>
          </div>
        </section>

        {errorMsg ? (
          <div className="rounded-xl p-3 bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        ) : null}

        {/* Row 1: Launchpad Survival Study */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
              1. Launchpad Survival Study (CoinGecko Megafilter)
            </h2>
            <span className="text-xs text-zinc-400">Threshold: Pool Reserve &gt;= $10K USD</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {launchpads.map((lp) => (
              <div key={lp.id} className="radar-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-black text-white">{lp.name}</span>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-zinc-800/90 text-zinc-300 border border-zinc-700/60">
                    {lp.survived10kCount}/{lp.sampleSize} survived
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-black text-emerald-400">{lp.survivalRatePct}%</span>
                  <span className="text-xs text-zinc-400">liquidity survival</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 via-teal-400 to-emerald-400 transition-all duration-500"
                    style={{ width: `${lp.survivalRatePct}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-zinc-400 pt-1">
                  <span>Avg Liq: <strong className="text-zinc-200">{formatCompact(lp.avgLiquidityUsd)}</strong></span>
                  <span>24h Vol: <strong className="text-sky-300">{formatCompact(lp.totalVolume24hUsd)}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Row 2: Narrative Rotation + Daily Recap */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 radar-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-sky-300">
                2. Narrative &amp; Sector Rotation (24H)
              </h2>
              <span className="text-xs text-zinc-400">CoinGecko Categories API</span>
            </div>

            <div className="space-y-2.5">
              {narratives.map((n) => {
                const pos = n.change24hPct >= 0;
                const barWidth = Math.min(100, Math.max(8, Math.abs(n.change24hPct) * 8));
                return (
                  <div key={n.id} className="rounded-xl bg-zinc-950/75 border border-zinc-800/90 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">{n.name}</span>
                      <div className="flex items-center gap-3 font-mono">
                        <span className="text-zinc-400">MCap {formatCompact(n.marketCapUsd)}</span>
                        <span className={`font-extrabold ${pos ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {pos ? '+' : ''}{n.change24hPct.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full ${pos ? 'bg-gradient-to-r from-sky-400 to-emerald-400' : 'bg-rose-400'}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Media & On-Chain Verification Panel */}
          <div className="lg:col-span-5 radar-panel rounded-2xl p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
                  3. Daily Recap &amp; On-Chain Proof
                </h2>
                <span className="text-[11px] text-zinc-400">Media Export</span>
              </div>

              <pre className="rounded-xl bg-zinc-950 border border-zinc-800 p-3.5 text-xs text-zinc-200 font-mono whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                {dailyThread}
              </pre>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(dailyThread).catch(() => {});
                    setCopiedThread(true);
                    setTimeout(() => setCopiedThread(false), 1800);
                  }}
                  className="py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-xs transition"
                >
                  {copiedThread ? 'Copied Recap!' : 'Copy X Recap'}
                </button>
                <button
                  type="button"
                  onClick={downloadInfographic}
                  className="py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-extrabold text-xs transition"
                >
                  Export PNG Chart
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-3.5 space-y-2">
              <div className="text-xs font-bold text-zinc-300">Solana Mainnet Attestation</div>
              <p className="text-[11px] text-zinc-400">
                Anchor today&apos;s CoinGecko market snapshot hash onto Solana Mainnet via Memo Program:
              </p>
              <button
                type="button"
                disabled={anchorLoading}
                onClick={handleAnchorOnSolana}
                className="w-full py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-extrabold text-xs transition"
              >
                {anchorLoading
                  ? 'Confirm in Wallet...'
                  : walletAddr
                    ? 'Anchor Snapshot on Solana Mainnet →'
                    : 'Connect Wallet to Anchor'}
              </button>
              {anchorSig ? (
                <a
                  href={`https://solscan.io/tx/${anchorSig}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-center text-xs font-bold text-amber-300 hover:underline pt-1"
                >
                  Verified on Solscan ({anchorSig.slice(0, 8)}...) →
                </a>
              ) : null}
            </div>
          </div>
        </section>

        {/* Row 3: Live Solana Pool Screener Table */}
        <section className="radar-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
              4. Live Solana Pool Screener
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(['ALL', 'Pump.fun', 'Raydium', 'Meteora'] as const).map((dex) => (
                <button
                  key={dex}
                  type="button"
                  onClick={() => setDexFilter(dex)}
                  className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                    dexFilter === dex
                      ? 'bg-amber-400 text-zinc-950 border-amber-300'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-700'
                  }`}
                >
                  {dex}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setMinLiq((v) => (v === 0 ? 10_000 : 0))}
                className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                  minLiq > 0
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-700'
                }`}
              >
                {minLiq > 0 ? 'Liq >= $10K ✓' : 'Filter: Liq >= $10K'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-400 border-b border-zinc-800 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 pr-4">Token</th>
                  <th className="py-2.5 pr-4">Launchpad / DEX</th>
                  <th className="py-2.5 pr-4">Price</th>
                  <th className="py-2.5 pr-4">24H Chg</th>
                  <th className="py-2.5 pr-4">Liquidity</th>
                  <th className="py-2.5 pr-4">24H Vol</th>
                  <th className="py-2.5 pr-4">1H Buys/Sells</th>
                  <th className="py-2.5">Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {filteredPools.map((p, idx) => (
                  <tr key={`${p.poolAddress}-${idx}`} className="hover:bg-zinc-900/50">
                    <td className="py-2.5 pr-4 font-extrabold text-white">
                      {p.symbol}{' '}
                      <span className="text-zinc-500 font-normal">{p.name.slice(0, 18)}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-amber-300 font-semibold">{p.dexName}</td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-200">{formatPrice(p.priceUsd)}</td>
                    <td className={`py-2.5 pr-4 font-bold ${p.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {p.change24hPct >= 0 ? '+' : ''}{p.change24hPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-200">{formatCompact(p.liquidityUsd)}</td>
                    <td className="py-2.5 pr-4 font-mono text-sky-300">{formatCompact(p.volume24hUsd)}</td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-300">
                      <span className="text-emerald-400">{p.buys1h}</span> / <span className="text-rose-400">{p.sells1h}</span>
                    </td>
                    <td className="py-2.5 text-zinc-400">{p.ageLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="text-center text-xs text-zinc-500 pt-2">
          Solana Narrative &amp; Launchpad Radar • Powered by CoinGecko Analyst API
        </footer>
      </div>
    </div>
  );
}
