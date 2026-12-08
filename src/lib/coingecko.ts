export interface LaunchpadStat {
  id: string;
  name: string;
  sampleSize: number;
  survived10kCount: number;
  survivalRatePct: number;
  avgLiquidityUsd: number;
  totalVolume24hUsd: number;
}

export interface NarrativeItem {
  id: string;
  name: string;
  marketCapUsd: number;
  change24hPct: number;
  volume24hUsd: number;
  turnoverRatioPct: number;
}

export interface RadarPoolRow {
  poolAddress: string;
  tokenAddress: string;
  symbol: string;
  name: string;
  dexName: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  change24hPct: number;
  buys1h: number;
  sells1h: number;
  ageLabel: string;
  survived: boolean;
}

function getBaseConfig() {
  const apiKey = process.env.COINGECKO_API_KEY || '';
  const tier = (process.env.COINGECKO_TIER || 'pro').toLowerCase();
  const isPro = tier === 'pro' || tier === 'analyst';
  const baseUrl = isPro
    ? 'https://pro-api.coingecko.com/api/v3'
    : 'https://api.coingecko.com/api/v3';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) {
    headers[isPro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = apiKey;
  }
  return { baseUrl, headers };
}

export async function cgFetch(path: string, revalidate = 60) {
  const { baseUrl, headers } = getBaseConfig();
  const res = await fetch(`${baseUrl}${path}`, {
    headers,
    next: { revalidate },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`CoinGecko API ${res.status}: ${text.slice(0, 140)}`);
  }
  return res.json();
}

function formatAge(createdAt?: string | null): string {
  if (!createdAt) return 'New';
  const ms = Date.now() - new Date(createdAt).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'New';
  const hrs = Math.floor(ms / 3_600_000);
  const days = Math.floor(hrs / 24);
  if (days >= 1) return `${days}d`;
  return `${Math.max(1, hrs)}h`;
}

interface RawPool {
  id: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    reserve_in_usd?: string;
    volume_usd?: { h24?: string };
    price_change_percentage?: { h24?: string };
    pool_created_at?: string;
    transactions?: { h1?: { buys?: number; sells?: number } };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

interface RawIncluded {
  id: string;
  attributes?: {
    address?: string;
    symbol?: string;
    name?: string;
  };
}

function parsePools(data: RawPool[], included: RawIncluded[], fallbackDex: string): RadarPoolRow[] {
  return data.map((p) => {
    const a = p.attributes || {};
    const baseId = p.relationships?.base_token?.data?.id || '';
    const dexId = p.relationships?.dex?.data?.id || '';
    const baseObj = included.find((x) => x.id === baseId)?.attributes;
    const dexObj = included.find((x) => x.id === dexId)?.attributes;
    const liq = Number(a.reserve_in_usd || 0);
    const vol = Number(a.volume_usd?.h24 || 0);
    return {
      poolAddress: String(a.address || ''),
      tokenAddress: String(baseObj?.address || baseId.replace('solana_', '')),
      symbol: String(baseObj?.symbol || (a.name || 'TKN').split('/')[0]).trim().toUpperCase(),
      name: String(baseObj?.name || a.name || 'Solana Pool'),
      dexName: String(dexObj?.name || fallbackDex),
      priceUsd: Number(a.base_token_price_usd || 0),
      liquidityUsd: liq,
      volume24hUsd: vol,
      change24hPct: Number(a.price_change_percentage?.h24 || 0),
      buys1h: Number(a.transactions?.h1?.buys || 0),
      sells1h: Number(a.transactions?.h1?.sells || 0),
      ageLabel: formatAge(a.pool_created_at),
      survived: liq >= 10_000,
    };
  });
}

function computeLaunchpadStat(id: string, name: string, rows: RadarPoolRow[]): LaunchpadStat {
  const sampleSize = rows.length;
  const survived10kCount = rows.filter((r) => r.survived).length;
  const survivalRatePct = sampleSize > 0 ? Math.round((survived10kCount / sampleSize) * 100) : 0;
  const avgLiquidityUsd =
    sampleSize > 0 ? rows.reduce((s, r) => s + r.liquidityUsd, 0) / sampleSize : 0;
  const totalVolume24hUsd = rows.reduce((s, r) => s + r.volume24hUsd, 0);
  return {
    id,
    name,
    sampleSize,
    survived10kCount,
    survivalRatePct,
    avgLiquidityUsd,
    totalVolume24hUsd,
  };
}

const TARGET_CATEGORIES = new Set([
  'solana-ecosystem',
  'solana-meme-coins',
  'artificial-intelligence',
  'ai-agents',
  'depin',
  'decentralized-finance-defi',
  'real-world-assets-rwa',
  'gaming',
  'pump-fun',
  'liquid-staking-tokens',
]);

export async function getRadarSnapshot() {
  const [pumpRes, rayRes, metRes, trendRes, catRes] = await Promise.allSettled([
    cgFetch(
      '/onchain/pools/megafilter?page=1&networks=solana&dexes=pump-fun&sort=pool_created_at_desc&include=base_token,dex',
      60,
    ),
    cgFetch(
      '/onchain/pools/megafilter?page=1&networks=solana&dexes=raydium&sort=pool_created_at_desc&include=base_token,dex',
      60,
    ),
    cgFetch(
      '/onchain/pools/megafilter?page=1&networks=solana&dexes=meteora&sort=pool_created_at_desc&include=base_token,dex',
      60,
    ),
    cgFetch(
      '/onchain/networks/solana/trending_pools?include=base_token,dex&duration=24h&page=1',
      60,
    ),
    cgFetch('/coins/categories?order=market_cap_desc', 120),
  ]);

  const pumpRows =
    pumpRes.status === 'fulfilled'
      ? parsePools(pumpRes.value?.data || [], pumpRes.value?.included || [], 'Pump.fun')
      : [];
  const rayRows =
    rayRes.status === 'fulfilled'
      ? parsePools(rayRes.value?.data || [], rayRes.value?.included || [], 'Raydium')
      : [];
  const metRows =
    metRes.status === 'fulfilled'
      ? parsePools(metRes.value?.data || [], metRes.value?.included || [], 'Meteora')
      : [];
  const trendRows =
    trendRes.status === 'fulfilled'
      ? parsePools(trendRes.value?.data || [], trendRes.value?.included || [], 'Solana DEX')
      : [];

  const launchpads: LaunchpadStat[] = [
    computeLaunchpadStat('pump-fun', 'Pump.fun', pumpRows),
    computeLaunchpadStat('raydium', 'Raydium', rayRows),
    computeLaunchpadStat('meteora', 'Meteora', metRows),
  ];

  const allCategories: Array<{
    id?: string;
    name?: string;
    market_cap?: number;
    market_cap_change_24h?: number;
    volume_24h?: number;
  }> = catRes.status === 'fulfilled' && Array.isArray(catRes.value) ? catRes.value : [];

  const narratives: NarrativeItem[] = allCategories
    .filter((c) => c.id && TARGET_CATEGORIES.has(c.id))
    .map((c) => {
      const mcap = Number(c.market_cap || 0);
      const vol = Number(c.volume_24h || 0);
      return {
        id: String(c.id),
        name: String(c.name || c.id),
        marketCapUsd: mcap,
        change24hPct: Number(c.market_cap_change_24h || 0),
        volume24hUsd: vol,
        turnoverRatioPct: mcap > 0 ? Number(((vol / mcap) * 100).toFixed(2)) : 0,
      };
    })
    .sort((a, b) => b.change24hPct - a.change24hPct);

  const combinedPools = [...trendRows, ...pumpRows.slice(0, 8), ...rayRows.slice(0, 8), ...metRows.slice(0, 8)];

  return {
    generatedAt: new Date().toISOString(),
    launchpads,
    narratives,
    pools: combinedPools,
    attribution: 'Powered by CoinGecko',
  };
}
