import { NextResponse } from 'next/server';
export async function GET() {
  const r = await fetch('https://api.mainnet-beta.solana.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] }), cache: 'no-store' });
  const j = await r.json();
  return NextResponse.json({ blockhash: j?.result?.value?.blockhash });
}
