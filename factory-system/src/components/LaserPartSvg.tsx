// رسم قطعة الليزر بالمقاسات مع توزيع الثقوب
import type { LaserPart } from "@/lib/calc";

/** مواقع الثقوب: على محيط داخلي بمسافة ثابتة من الحافة */
export function holePositions(p: LaserPart, L: number): [number, number][] {
  const n = Math.max(0, Math.round(p.holes || 0));
  if (!n) return [];
  const W = p.widthMm;
  const e = Math.max(p.holeDiaMm * 1.5, 25);
  if (p.shape === "CIRCLE") {
    const r = (W / 2 + (p.innerDiaMm ?? 0) / 2) / 2 || W / 3;
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      return [W / 2 + r * Math.cos(a), W / 2 + r * Math.sin(a)];
    });
  }
  if (p.shape === "GUSSET") {
    // على خط موازٍ للوتر في منتصف المثلث
    return Array.from({ length: n }, (_, i) => {
      const t = 0.2 + (0.6 * (i + 1)) / (n + 1);
      return [W * 0.5 * t, L * 0.5 * (1 - t)];
    });
  }
  if (n === 1) return [[W / 2, L / 2]];
  if (n === 2) return [[W / 2, e], [W / 2, L - e]];
  if (n === 3) return [[e, e], [W - e, e], [W / 2, L - e]];
  // توزيع على محيط المستطيل (زوايا أولاً)
  const pts: [number, number][] = [[e, e], [W - e, e], [W - e, L - e], [e, L - e]];
  const extra = n - 4;
  for (let i = 0; i < extra; i++) {
    const side = i % 2;
    const k = Math.floor(i / 2) + 1;
    const per = Math.ceil(extra / 2);
    const t = k / (per + 1);
    pts.push(side === 0 ? [e + (W - 2 * e) * t, e] : [e + (W - 2 * e) * t, L - e]);
  }
  return pts.slice(0, n);
}

export default function LaserPartSvg({ part, lengthMm, height = 200 }: { part: LaserPart; lengthMm: number; height?: number }) {
  const W = Math.max(1, part.widthMm || 0);
  const L = part.shape === "CIRCLE" ? W : Math.max(1, lengthMm || 0);
  const pad = Math.max(W, L) * 0.16;
  const holes = holePositions(part, L);
  const s = Math.max(0, part.snipMm ?? 0);
  const stroke = Math.max(W, L) / 160;
  const font = Math.max(W, L) / 14;
  return (
    <svg viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${L + 2 * pad}`} style={{ height }} className="w-full" direction="ltr">
      {part.shape === "CIRCLE" ? (
        <>
          <circle cx={W / 2} cy={W / 2} r={W / 2} fill="#e0e7ff" stroke="#1e3a8a" strokeWidth={stroke} />
          {(part.innerDiaMm ?? 0) > 0 && <circle cx={W / 2} cy={W / 2} r={(part.innerDiaMm ?? 0) / 2} fill="#fff" stroke="#1e3a8a" strokeWidth={stroke} />}
        </>
      ) : part.shape === "GUSSET" ? (
        <path d={`M0 ${L} L0 ${s} L${s} 0 L${W} 0 Z`} transform={`translate(0 0)`} fill="#e0e7ff" stroke="#1e3a8a" strokeWidth={stroke} />
      ) : (
        <rect x={0} y={0} width={W} height={L} fill="#e0e7ff" stroke="#1e3a8a" strokeWidth={stroke} />
      )}
      {holes.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={part.holeDiaMm / 2} fill="#fff" stroke="#dc2626" strokeWidth={stroke} />
      ))}
      <text x={W / 2} y={-pad / 3} fontSize={font} textAnchor="middle" fill="#b91c1c">
        {part.shape === "CIRCLE" ? `Ø${W}` : W}
      </text>
      {part.shape !== "CIRCLE" && (
        <text x={-pad / 3} y={L / 2} fontSize={font} textAnchor="middle" fill="#b91c1c" transform={`rotate(-90 ${-pad / 3} ${L / 2})`}>
          {L}
        </text>
      )}
    </svg>
  );
}
