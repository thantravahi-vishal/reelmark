/* Cloudflare's clock runs in UTC, but days and hours must be yours. The shared logic below gets this Date instead of the usual one. */
let offset = 0;
const goodZone = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return !!z; } catch (e) { return false; } };
const offsets = new Map(); // a zone's distance from UTC, looked up again every hour because of summer time
function setZone(z) {
  const hour = Math.floor(Date.now() / 36e5), had = offsets.get(z); if (had && had[0] === hour) { offset = had[1]; return; }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(hour * 36e5)).map(x => [x.type, +x.value]));
  offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - hour * 36e5; offsets.set(z, [hour, offset]);
}
class LocalDate extends Date {
  constructor(...a) { if (!a.length) super(); else if (a.length > 1) super(Date.UTC(...a) - offset); else super(typeof a[0] === 'string' ? LocalDate.parse(a[0]) : a[0]); }
  static parse(s) { return /T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s) ? Date.parse(s + 'Z') - offset : Date.parse(s); }
  there() { return new Date(this.getTime() + offset); }
  move(f) { const d = this.there(); f(d); return this.setTime(d.getTime() - offset); }
  getFullYear() { return this.there().getUTCFullYear(); } getMonth() { return this.there().getUTCMonth(); } getDate() { return this.there().getUTCDate(); } getDay() { return this.there().getUTCDay(); } getHours() { return this.there().getUTCHours(); }
  setDate(n) { return this.move(d => d.setUTCDate(n)); } setHours(...a) { return this.move(d => d.setUTCHours(...a)); }
}
