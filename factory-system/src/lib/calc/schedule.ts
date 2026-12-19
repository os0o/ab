// جدولة تقديرية: ترتيب أوامر الشغل على كل ماكينة داخل ساعات الدوام

export type ShiftCalendar = { startHour: number; endHour: number; offDays: number[] /* 0=الأحد ... 5=الجمعة */ };
export const DEFAULT_CALENDAR: ShiftCalendar = { startHour: 7, endHour: 17, offDays: [5] };

export type Job = { id: number; minutes: number; notBefore?: Date };
export type Slot = { id: number; start: Date; end: Date };

function isWorkDay(d: Date, cal: ShiftCalendar) {
  return !cal.offDays.includes(d.getDay());
}

/** أقرب لحظة عمل عند t أو بعدها */
export function nextWorkTime(t: Date, cal: ShiftCalendar = DEFAULT_CALENDAR): Date {
  const d = new Date(t);
  for (let i = 0; i < 30; i++) {
    if (isWorkDay(d, cal)) {
      const start = new Date(d);
      start.setHours(cal.startHour, 0, 0, 0);
      const end = new Date(d);
      end.setHours(cal.endHour, 0, 0, 0);
      if (d < start) return start;
      if (d < end) return d;
    }
    d.setDate(d.getDate() + 1);
    d.setHours(0, 0, 0, 0);
  }
  return d;
}

/** إضافة دقائق عمل مع تخطي ما بعد الدوام والإجازات */
export function addWorkMinutes(t: Date, minutes: number, cal: ShiftCalendar = DEFAULT_CALENDAR): Date {
  let cur = nextWorkTime(t, cal);
  let left = minutes;
  while (left > 0.0001) {
    const end = new Date(cur);
    end.setHours(cal.endHour, 0, 0, 0);
    const avail = (end.getTime() - cur.getTime()) / 60000;
    if (left <= avail) return new Date(cur.getTime() + left * 60000);
    left -= avail;
    cur = nextWorkTime(new Date(end.getTime() + 1000), cal);
  }
  return cur;
}

/** جدولة أعمال ماكينة واحدة بالتتابع بدءاً من from */
export function scheduleMachine(jobs: Job[], from: Date, cal: ShiftCalendar = DEFAULT_CALENDAR): Slot[] {
  const out: Slot[] = [];
  let t = from;
  for (const j of jobs) {
    let s = nextWorkTime(j.notBefore && j.notBefore > t ? j.notBefore : t, cal);
    const e = addWorkMinutes(s, Math.max(1, j.minutes), cal);
    out.push({ id: j.id, start: s, end: e });
    t = e;
  }
  return out;
}
