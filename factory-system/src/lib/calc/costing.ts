// تكلفة الأوردر وربحيته: المادة بوزن الميزان، ساعات المكائن، النقل، والمصاريف العامة
// دوال نقية بدون قاعدة بيانات

export type CostInput = {
  /** سعر البيع قبل الضريبة */
  revenue: number;
  /** المادة: كل صرف بوزنه وتكلفة كيلو لفته */
  material: { kg: number; costPerKg: number }[];
  /** المكائن: الدقائق وتكلفة الساعة */
  machines: { name: string; minutes: number; hourlyCost: number }[];
  /** تكلفة نقل الشاحنات */
  transport: number;
  /** المصاريف العامة كنسبة من التكلفة المباشرة */
  overheadPct: number;
};

export type CostResult = {
  revenue: number;
  materialKg: number;
  material: number;
  machine: number;
  machineHours: number;
  transport: number;
  direct: number;
  overhead: number;
  total: number;
  profit: number;
  /** هامش الربح من سعر البيع % */
  marginPct: number;
  byMachine: { name: string; hours: number; cost: number }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function costOrder(c: CostInput): CostResult {
  const materialKg = c.material.reduce((a, m) => a + m.kg, 0);
  const material = c.material.reduce((a, m) => a + m.kg * m.costPerKg, 0);
  const agg = new Map<string, { hours: number; cost: number }>();
  for (const m of c.machines) {
    const e = agg.get(m.name) ?? { hours: 0, cost: 0 };
    e.hours += m.minutes / 60;
    e.cost += (m.minutes / 60) * m.hourlyCost;
    agg.set(m.name, e);
  }
  const byMachine = [...agg].map(([name, e]) => ({ name, hours: r2(e.hours), cost: r2(e.cost) })).filter((m) => m.hours > 0);
  const machine = byMachine.reduce((a, m) => a + m.cost, 0);
  const machineHours = byMachine.reduce((a, m) => a + m.hours, 0);
  const direct = material + machine + c.transport;
  const overhead = (direct * c.overheadPct) / 100;
  const total = direct + overhead;
  const profit = c.revenue - total;
  return {
    revenue: r2(c.revenue),
    materialKg: r2(materialKg),
    material: r2(material),
    machine: r2(machine),
    machineHours: r2(machineHours),
    transport: r2(c.transport),
    direct: r2(direct),
    overhead: r2(overhead),
    total: r2(total),
    profit: r2(profit),
    marginPct: c.revenue > 0 ? Math.round((profit / c.revenue) * 1000) / 10 : 0,
    byMachine,
  };
}
