// عرض قطاع مرسوم بالأبعاد (يعمل في الخادم والمتصفح وفي الطباعة)
import { bounds, ColoredSide, deflection, points, Segment } from "@/lib/calc";

type Props = {
  segments: Segment[];
  coloredSide?: ColoredSide;
  height?: number;
  className?: string;
  showAngles?: boolean;
};

export function profileView(segments: Segment[], extra: { x: number; y: number }[] = []) {
  const pts = points(segments);
  const b = bounds([...pts, ...extra]);
  const w = Math.max(b.maxX - b.minX, 1);
  const h = Math.max(b.maxY - b.minY, 1);
  const size = Math.max(w, h, 100);
  const pad = size * 0.25;
  return {
    pts,
    vb: { x: b.minX - pad, y: -b.maxY - pad, w: w + 2 * pad, h: h + 2 * pad },
    unit: size / 100,
  };
}

/** نقطة إزاحة عمودية على الضلع لجهة معينة */
export function offsetPoint(a: { x: number; y: number }, b: { x: number; y: number }, dist: number, side: ColoredSide) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // اليسار بالنسبة لاتجاه السير = (-dy, dx)
  const sx = side === "left" ? -dy / len : dy / len;
  const sy = side === "left" ? dx / len : -dx / len;
  return { x: (a.x + b.x) / 2 + sx * dist, y: (a.y + b.y) / 2 + sy * dist, sx, sy };
}

export default function ProfileSvg({ segments, coloredSide, height = 220, className, showAngles = true }: Props) {
  if (!segments.length) return <div className="text-sm text-slate-400">لا يوجد رسم</div>;
  const { pts, vb, unit } = profileView(segments);
  const font = unit * 6;
  const stroke = unit * 1.6;
  return (
    <svg
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      style={{ height, width: "100%" }}
      className={className}
      direction="ltr"
    >
      {coloredSide &&
        segments.map((s, i) => {
          const a = pts[i];
          const b = pts[i + 1];
          const o = offsetPoint(a, b, unit * 2.2, coloredSide);
          return (
            <line
              key={`c${i}`}
              x1={a.x + o.sx * unit * 2.2}
              y1={-(a.y + o.sy * unit * 2.2)}
              x2={b.x + o.sx * unit * 2.2}
              y2={-(b.y + o.sy * unit * 2.2)}
              stroke="#2563eb"
              strokeWidth={stroke * 0.8}
              strokeDasharray={`${unit * 3} ${unit * 2}`}
            />
          );
        })}
      <polyline
        points={pts.map((p) => `${p.x},${-p.y}`).join(" ")}
        fill="none"
        stroke="#0f172a"
        strokeWidth={stroke}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {segments.map((s, i) => {
        const a = pts[i];
        const b = pts[i + 1];
        const o = offsetPoint(a, b, unit * 7, coloredSide === "left" ? "right" : "left");
        return (
          <text key={`t${i}`} x={o.x} y={-o.y} fontSize={font} textAnchor="middle" dominantBaseline="middle" fill="#b91c1c" fontWeight={700}>
            {Math.round(s.length * 10) / 10}
          </text>
        );
      })}
      {showAngles &&
        segments.slice(1).map((s, i) => {
          const d = deflection(segments[i].angle, s.angle);
          if (Math.abs(d) < 0.01) return null;
          const p = pts[i + 1];
          return (
            <text key={`a${i}`} x={p.x + unit * 3} y={-p.y - unit * 3} fontSize={font * 0.8} fill="#15803d">
              {Math.round((180 - Math.abs(d)) * 10) / 10}°
            </text>
          );
        })}
      <circle cx={pts[0].x} cy={-pts[0].y} r={unit * 1.8} fill="#16a34a" />
    </svg>
  );
}
