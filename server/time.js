// Tarih yardımcıları. Tüm "gün" hesapları ailenin saat diliminde (varsayılan İstanbul) yapılır.
export const TZ = process.env.APP_TZ || 'Europe/Istanbul';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function parts(date) {
  const p = {};
  for (const x of partsFmt.formatToParts(date)) p[x.type] = x.value;
  return p;
}

/** YYYY-MM-DD (yerel gün) */
export function dayOf(date) {
  return dayFmt.format(date);
}

/** Gece yarısından beri geçen dakika (yerel) */
export function minutesOfDay(date) {
  const p = parts(date);
  return Number(p.hour) * 60 + Number(p.minute);
}

/** Yerel saat (0-23) */
export function hourOf(date) {
  return Number(parts(date).hour);
}

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Pazartesi … 6 = Pazar */
export function weekday(day) {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

export function mondayOf(day) {
  return addDays(day, -weekday(day));
}

export function dayDiff(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
}

function offsetMinutes(date) {
  const p = parts(date);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Yerel gün + saati gerçek Date'e çevirir */
export function localToDate(day, hh, mm, ss = 0) {
  const guess = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), hh, mm, ss);
  const first = guess - offsetMinutes(new Date(guess)) * 60000;
  return new Date(guess - offsetMinutes(new Date(first)) * 60000);
}
