import { describe, expect, it } from "vitest";
import { addWorkMinutes, nextWorkTime, oee, priceOrder, scheduleMachine } from "./index";
import { exportDxf, importDxf } from "../dxf";

describe("oee", () => {
  it("multiplies availability, performance and quality", () => {
    const r = oee({ plannedMin: 480, downtimeMin: 48, totalUnits: 400, goodUnits: 380, idealMinPerUnit: 1 });
    expect(r.availability).toBe(90);
    expect(r.performance).toBeCloseTo(92.6, 1);
    expect(r.quality).toBe(95);
    expect(r.oee).toBeCloseTo(79.2, 1);
  });
});

describe("schedule", () => {
  const cal = { startHour: 7, endHour: 17, offDays: [5] };
  it("skips after-hours and Friday", () => {
    // Thursday 2026-12-17 16:00 + 120 min → Saturday 08:00 (Friday off)
    const t = new Date(2026, 11, 17, 16, 0);
    const e = addWorkMinutes(t, 120, cal);
    expect(e.getDay()).toBe(6);
    expect(e.getHours()).toBe(8);
    expect(nextWorkTime(new Date(2026, 11, 19, 5, 0), cal).getHours()).toBe(7);
  });
  it("chains jobs", () => {
    const s = scheduleMachine([{ id: 1, minutes: 60 }, { id: 2, minutes: 30 }], new Date(2026, 11, 19, 8, 0), cal);
    expect(s[1].start.getTime()).toBe(s[0].end.getTime());
    expect(s[1].end.getHours()).toBe(9);
    expect(s[1].end.getMinutes()).toBe(30);
  });
});

describe("quote", () => {
  it("prices material, labour and VAT", () => {
    const q = priceOrder(
      [{ type: "BRAKE", title: "x", materialName: "م", lengthMm: 2000, quantity: 10, weightKg: 100, bends: 2 }],
      { materialPerKg: { م: 5 }, bendPerMeter: 1, purlinPerMeter: 0, corrugatedPerM2: 0, slittingPerKg: 0.1, vatPct: 15 },
    );
    // material 500, labour 2*20*1 + 10 = 50
    expect(q.subtotal).toBe(550);
    expect(q.vat).toBe(82.5);
    expect(q.total).toBe(632.5);
  });
});

describe("dxf", () => {
  it("round-trips a profile", () => {
    const segs = [
      { length: 30, angle: 270 },
      { length: 150, angle: 0 },
      { length: 30, angle: 90 },
    ];
    const r = importDxf(exportDxf(segs));
    expect(r.ok && r.segments).toEqual(segs);
  });
  it("reads LWPOLYLINE and reversed LINE order", () => {
    const lw = ["0", "SECTION", "2", "ENTITIES", "0", "LWPOLYLINE", "90", "3", "70", "0", "10", "0", "20", "0", "10", "100", "20", "0", "10", "100", "20", "50", "0", "ENDSEC", "0", "EOF"].join("\n");
    const r = importDxf(lw);
    expect(r.ok && r.segments.map((s) => s.length)).toEqual([100, 50]);
  });
  it("rejects disconnected drawings", () => {
    const t = ["0", "LINE", "10", "0", "20", "0", "11", "10", "21", "0", "0", "LINE", "10", "50", "20", "50", "11", "60", "21", "50", "0", "EOF"].join("\n");
    expect(importDxf(t).ok).toBe(false);
  });
});
