// تصدير واستيراد رسم القطاع بصيغة DXF (أوتوكاد)
import { normAngle, points, Segment } from "./calc/geometry";

export function exportDxf(segments: Segment[]): string {
  const pts = points(segments);
  const out: string[] = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    out.push("0", "LINE", "8", "PROFILE", "10", String(a.x), "20", String(a.y), "30", "0", "11", String(b.x), "21", String(b.y), "31", "0");
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\n") + "\n";
}

type P = { x: number; y: number };

/** قراءة الخطوط من ملف DXF (LINE و LWPOLYLINE و POLYLINE) وتحويلها إلى أضلاع متصلة */
export function importDxf(text: string): { ok: true; segments: Segment[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]), lines[i + 1]]);
  const edges: [P, P][] = [];
  let i = 0;
  while (i < pairs.length) {
    const [code, val] = pairs[i];
    if (code === 0 && val === "LINE") {
      const e: Record<number, number> = {};
      i++;
      while (i < pairs.length && pairs[i][0] !== 0) {
        e[pairs[i][0]] = Number(pairs[i][1]);
        i++;
      }
      edges.push([{ x: e[10], y: e[20] }, { x: e[11], y: e[21] }]);
      continue;
    }
    if (code === 0 && (val === "LWPOLYLINE" || val === "POLYLINE")) {
      const verts: P[] = [];
      let closed = false;
      let cur: Partial<P> = {};
      i++;
      const isLw = val === "LWPOLYLINE";
      while (i < pairs.length) {
        const [c, v] = pairs[i];
        if (c === 0 && isLw) break;
        if (c === 0 && !isLw && v === "SEQEND") {
          i++;
          break;
        }
        if (c === 70 && Number(v) & 1) closed = true;
        if (c === 10) {
          if (cur.x !== undefined && cur.y !== undefined) verts.push(cur as P);
          cur = { x: Number(v) };
        }
        if (c === 20) cur.y = Number(v);
        i++;
      }
      if (cur.x !== undefined && cur.y !== undefined) verts.push(cur as P);
      for (let k = 0; k + 1 < verts.length; k++) edges.push([verts[k], verts[k + 1]]);
      if (closed && verts.length > 2) edges.push([verts[verts.length - 1], verts[0]]);
      continue;
    }
    i++;
  }
  const valid = edges.filter(([a, b]) => [a.x, a.y, b.x, b.y].every(Number.isFinite) && Math.hypot(b.x - a.x, b.y - a.y) > 1e-6);
  if (!valid.length) return { ok: false, error: "لم أجد خطوطاً في الملف" };

  // ربط الخطوط في مسار واحد يبدأ من طرف حر
  const key = (p: P) => `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
  const deg = new Map<string, number>();
  for (const [a, b] of valid) for (const p of [a, b]) deg.set(key(p), (deg.get(key(p)) ?? 0) + 1);
  const used = new Array(valid.length).fill(false);
  let start = valid[0][0];
  for (const [a, b] of valid) {
    if (deg.get(key(a)) === 1) {
      start = a;
      break;
    }
    if (deg.get(key(b)) === 1) {
      start = b;
      break;
    }
  }
  const path: P[] = [start];
  let cur = start;
  for (;;) {
    const idx = valid.findIndex((e, j) => !used[j] && (key(e[0]) === key(cur) || key(e[1]) === key(cur)));
    if (idx < 0) break;
    used[idx] = true;
    const [a, b] = valid[idx];
    cur = key(a) === key(cur) ? b : a;
    path.push(cur);
  }
  if (used.some((u) => !u)) return { ok: false, error: "الرسم يحتوي خطوطاً غير متصلة: يجب أن يكون القطاع خطاً واحداً متصلاً" };
  const segments: Segment[] = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const dx = path[k + 1].x - path[k].x;
    const dy = path[k + 1].y - path[k].y;
    segments.push({ length: Math.round(Math.hypot(dx, dy) * 10) / 10, angle: Math.round(normAngle((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10 });
  }
  return { ok: true, segments };
}
