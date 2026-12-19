// خطة التشريح: توزيع عروض الشرائح المطلوبة على عرض اللفة بأقل هالك

export type StripNeed = { widthMm: number; linearM: number };
export type SlitPattern = {
  coilWidthMm: number;
  /** عروض الشرائح في هذا النمط (مكررة حسب عدد المسارات) */
  strips: number[];
  runLengthM: number;
  usedMm: number;
  wasteMm: number;
  wastePct: number;
};

export type SlitPlanOptions = { coilWidths: number[]; edgeTrimMm?: number };

export function planSlitting(needs: StripNeed[], opts: SlitPlanOptions): { patterns: SlitPattern[]; unplaceable: number[] } {
  const trim = opts.edgeTrimMm ?? 10;
  const widths = [...new Set(opts.coilWidths)].filter((w) => w > 0).sort((a, b) => b - a);
  const remaining = new Map<number, number>();
  for (const n of needs) {
    if (n.widthMm <= 0 || n.linearM <= 0) continue;
    const w = Math.round(n.widthMm * 10) / 10;
    remaining.set(w, (remaining.get(w) ?? 0) + n.linearM);
  }
  const maxUsable = (widths[0] ?? 0) - trim;
  const unplaceable = [...remaining.keys()].filter((w) => w > maxUsable);
  for (const w of unplaceable) remaining.delete(w);

  const patterns: SlitPattern[] = [];
  let guard = 0;
  while ([...remaining.values()].some((m) => m > 0.001) && guard++ < 500) {
    let best: { coil: number; lanes: Map<number, number>; used: number } | null = null;
    for (const coil of widths) {
      const lanes = fill(coil - trim, remaining);
      if (lanes.size === 0) continue;
      const used = [...lanes].reduce((a, [w, c]) => a + w * c, 0);
      const waste = (coil - used) / coil;
      if (!best || waste < (best.coil - best.used) / best.coil) best = { coil, lanes, used };
    }
    if (!best) break;
    let run = Infinity;
    for (const [w, c] of best.lanes) run = Math.min(run, (remaining.get(w) ?? 0) / c);
    for (const [w, c] of best.lanes) {
      const left = (remaining.get(w) ?? 0) - run * c;
      if (left <= 0.001) remaining.delete(w);
      else remaining.set(w, left);
    }
    const strips = [...best.lanes].flatMap(([w, c]) => Array(c).fill(w) as number[]);
    patterns.push({
      coilWidthMm: best.coil,
      strips,
      runLengthM: Math.round(run * 100) / 100,
      usedMm: Math.round(best.used * 10) / 10,
      wasteMm: Math.round((best.coil - best.used) * 10) / 10,
      wastePct: Math.round(((best.coil - best.used) / best.coil) * 1000) / 10,
    });
  }
  return { patterns, unplaceable };
}

/** ملء العرض المتاح بالشرائح من الأعرض للأضيق، دون إنتاج أكثر من المطلوب لكل عرض */
function fill(usable: number, remaining: Map<number, number>): Map<number, number> {
  const lanes = new Map<number, number>();
  let free = usable;
  const sorted = [...remaining.entries()].filter(([, m]) => m > 0.001).sort((a, b) => b[0] - a[0]);
  for (const [w] of sorted) {
    const n = Math.floor(free / w);
    if (n > 0) {
      lanes.set(w, n);
      free -= n * w;
    }
  }
  return lanes;
}
