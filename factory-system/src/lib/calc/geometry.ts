// هندسة القطاعات: كل ضلع له طول (مم) واتجاه مطلق بالدرجات
// 0 = يمين، 90 = أعلى، 180 = يسار، 270 = أسفل (عكس عقارب الساعة)

export type Segment = { length: number; angle: number };
export type Point = { x: number; y: number };
export type ColoredSide = "left" | "right";

export function normAngle(a: number): number {
  const r = ((a % 360) + 360) % 360;
  return Math.round(r * 1000) / 1000;
}

/** الانحراف بين اتجاهين بالدرجات في المدى (-180, 180] */
export function deflection(from: number, to: number): number {
  let d = normAngle(to) - normAngle(from);
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return Math.round(d * 1000) / 1000;
}

export function points(segments: Segment[], start: Point = { x: 0, y: 0 }): Point[] {
  const pts: Point[] = [{ ...start }];
  let { x, y } = start;
  for (const s of segments) {
    const r = (s.angle * Math.PI) / 180;
    x += s.length * Math.cos(r);
    y += s.length * Math.sin(r);
    pts.push({ x: round(x), y: round(y) });
  }
  return pts;
}

/** زوايا الثني (الانحراف) بين كل ضلعين متتاليين، مع إسقاط الأضلاع المستقيمة على نفس الاتجاه */
export function bendAngles(segments: Segment[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < segments.length; i++) {
    const d = deflection(segments[i - 1].angle, segments[i].angle);
    if (Math.abs(d) > 0.01) out.push(d);
  }
  return out;
}

export function bounds(pts: Point[]) {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

export function snapAngle(angle: number, step = 15): number {
  return normAngle(Math.round(angle / step) * step);
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}
