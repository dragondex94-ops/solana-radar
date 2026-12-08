# Solana Narrative & Launchpad Radar

**Live Solana launchpad survival analytics (Pump.fun vs Raydium vs Meteora), sector narrative rotation tracker, daily media recap generator, and on-chain Solana snapshot attestation.**

Built for the **Long Tail Hackathon: Analytics, Data & Media with CoinGecko Data**.

---

## Key Features
- **Launchpad Survival Study:** Compares live new Solana pools across Pump.fun, Raydium, and Meteora via CoinGecko's Analyst-exclusive `/onchain/pools/megafilter` endpoint, tracking liquidity survival (`>= $10K` reserve), average liquidity, and 24h volume.
- **Narrative Rotation Tracker:** Surfaces 24h market cap momentum and turnover across Solana and crypto narratives (`AI`, `AI Agents`, `DePIN`, `RWA`, `DeFi`, `Solana Meme Coins`) via `/coins/categories`.
- **Daily Media Recap & PNG Infographic:** Auto-generates a ready-to-post X market recap and exports a `1200x675` PNG chart card.
- **Solana Mainnet Snapshot Attestation:** Connects to Solflare/Phantom and anchors the daily CoinGecko market snapshot hash on-chain using the Solana Memo Program.

---

## CoinGecko API Integration
All CoinGecko requests execute server-side in `/api/radar` with `60s–120s` caching—zero API keys are exposed client-side.

## Setup & Deploy

```bash
npm install
cp .env.example .env.local
# Add COINGECKO_API_KEY and COINGECKO_TIER=pro
npm run dev
```
