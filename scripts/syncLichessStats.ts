import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Chess } from 'chess.js';

interface LichessMove {
  san: string;
  white: number;
  draws: number;
  black: number;
}

interface LichessExplorerResponse {
  white: number;
  draws: number;
  black: number;
  moves: LichessMove[];
}

interface SyncedStatsFile {
  syncedAt: string;
  source: 'lichess-explorer' | 'baseline-fallback';
  ratingBand: string;
  branchShares: Record<string, number>;
  nodeReplyWeights: Record<string, Record<string, number>>;
}

const BASELINE_BRANCH_SHARES: Record<string, number> = {
  'qgd-exchange-main': 26,
  'qgd-exchange-be7': 10,
  'slav-mainline': 18,
  'semi-slav-meran': 11,
  'qga-classical': 14,
  'qga-greedy-b5': 7,
  'marshall-defense': 9,
  'albin-fianchetto': 5,
};

function normalizeFen(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

function fenAfter(moves: string[]): string {
  const chess = new Chess();
  for (const san of moves) {
    chess.move(san);
  }
  return chess.fen();
}

const BASELINE_NODE_WEIGHTS: Record<string, Record<string, number>> = {
  [normalizeFen(fenAfter(['d4', 'd5', 'c4']))]: {
    e6: 0.36,
    c6: 0.29,
    dxc4: 0.21,
    Nf6: 0.09,
    e5: 0.05,
  },
  [normalizeFen(fenAfter(['d4', 'd5', 'c4', 'e6', 'Nc3']))]: {
    Nf6: 0.72,
    Be7: 0.28,
  },
  [normalizeFen(fenAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3']))]: {
    dxc4: 0.62,
    e6: 0.38,
  },
  [normalizeFen(fenAfter(['d4', 'd5', 'c4', 'dxc4', 'Nf3']))]: {
    Nf6: 0.67,
    b5: 0.33,
  },
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function fetchExplorer(fen: string): Promise<LichessExplorerResponse | null> {
  const url = `https://explorer.lichess.ovh/lichess?variant=standard&speeds=blitz,rapid,classical&ratings=1600,1800,2000&fen=${encodeURIComponent(
    fen
  )}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as LichessExplorerResponse;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractWeights(
  data: LichessExplorerResponse | null,
  sans: string[],
  fallback: Record<string, number>
): { weights: Record<string, number>; live: boolean } {
  if (!data || !Array.isArray(data.moves) || data.moves.length === 0) {
    return { weights: { ...fallback }, live: false };
  }

  const counts: Record<string, number> = {};
  let sum = 0;
  for (const san of sans) {
    const found = data.moves.find((m) => m.san === san);
    const total = found ? found.white + found.draws + found.black : 0;
    counts[san] = total;
    sum += total;
  }

  if (sum <= 0) {
    return { weights: { ...fallback }, live: false };
  }

  const weights: Record<string, number> = {};
  for (const san of sans) {
    weights[san] = Number((counts[san] / sum).toFixed(3));
  }
  return { weights, live: true };
}

async function main() {
  const queries = [
    {
      fen: fenAfter(['d4', 'd5', 'c4']),
      sans: ['e6', 'c6', 'dxc4', 'Nf6', 'e5'],
    },
    {
      fen: fenAfter(['d4', 'd5', 'c4', 'e6', 'Nc3']),
      sans: ['Nf6', 'Be7'],
    },
    {
      fen: fenAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3']),
      sans: ['dxc4', 'e6'],
    },
    {
      fen: fenAfter(['d4', 'd5', 'c4', 'dxc4', 'Nf3']),
      sans: ['Nf6', 'b5'],
    },
  ];

  const nodeReplyWeights: Record<string, Record<string, number>> = {};
  let liveCount = 0;

  for (let i = 0; i < queries.length; i += 1) {
    const q = queries[i];
    const id = normalizeFen(q.fen);
    const data = await fetchExplorer(q.fen);
    const { weights, live } = extractWeights(
      data,
      q.sans,
      BASELINE_NODE_WEIGHTS[id]
    );
    nodeReplyWeights[id] = weights;
    if (live) liveCount += 1;

    if (i < queries.length - 1) {
      await sleep(350);
    }
  }

  const rootId = normalizeFen(queries[0].fen);
  const qgdId = normalizeFen(queries[1].fen);
  const slavId = normalizeFen(queries[2].fen);
  const qgaId = normalizeFen(queries[3].fen);

  const rootW = nodeReplyWeights[rootId];
  const qgdW = nodeReplyWeights[qgdId];
  const slavW = nodeReplyWeights[slavId];
  const qgaW = nodeReplyWeights[qgaId];

  const usedLive = liveCount === queries.length;
  const branchShares: Record<string, number> = usedLive
    ? {
        'qgd-exchange-main': Math.max(1, Math.round(rootW.e6 * qgdW.Nf6 * 100)),
        'qgd-exchange-be7': Math.max(1, Math.round(rootW.e6 * qgdW.Be7 * 100)),
        'slav-mainline': Math.max(1, Math.round(rootW.c6 * slavW.dxc4 * 100)),
        'semi-slav-meran': Math.max(1, Math.round(rootW.c6 * slavW.e6 * 100)),
        'qga-classical': Math.max(1, Math.round(rootW.dxc4 * qgaW.Nf6 * 100)),
        'qga-greedy-b5': Math.max(1, Math.round(rootW.dxc4 * qgaW.b5 * 100)),
        'marshall-defense': Math.max(1, Math.round(rootW.Nf6 * 100)),
        'albin-fianchetto': Math.max(1, Math.round(rootW.e5 * 100)),
      }
    : { ...BASELINE_BRANCH_SHARES };

  const payload: SyncedStatsFile = {
    syncedAt: new Date().toISOString(),
    source: usedLive ? 'lichess-explorer' : 'baseline-fallback',
    ratingBand: '1600-2000',
    branchShares,
    nodeReplyWeights,
  };

  const outPath = resolve(process.cwd(), 'src/data/lichessStats.json');
  await writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(
    `[sync-stats] Wrote ${outPath} (source=${payload.source}, liveEndpoints=${liveCount}/${queries.length})`
  );
}

main().catch((err) => {
  console.error('[sync-stats] Unexpected error:', err);
  process.exitCode = 1;
});
