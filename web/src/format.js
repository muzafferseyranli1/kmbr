const TZ = 'Europe/Istanbul';

/** Kuruşu "1.032,50" biçimine çevirir. sign: '+' / '−' her zaman yazılsın mı */
export function tl(kurus, { sign = false } = {}) {
  const v = Math.abs(kurus) / 100;
  const s = v.toLocaleString('tr-TR', { minimumFractionDigits: kurus % 100 ? 2 : 0, maximumFractionDigits: 2 });
  if (sign) return `${kurus < 0 ? '−' : '+'}${s}`;
  return kurus < 0 ? `−${s}` : s;
}
export const TL = (kurus, opts) => `${tl(kurus, opts)} TL`;

const DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
export const SHORT_DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

function diffDays(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
}
export function weekdayIndex(day) {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** "Bugün", "Dün", "Perşembe" ya da "28 Kasım" */
export function dayLabel(day, today) {
  const d = diffDays(day, today);
  if (d === 0) return 'Bugün';
  if (d === 1) return 'Dün';
  if (d > 1 && d < 7) return DAY_NAMES[weekdayIndex(day)];
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function shortDate(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function timeOf(iso) {
  return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
}

export function mmss(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ago(iso) {
  if (!iso) return 'hiç';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 2) return 'az önce';
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} saat önce`;
  return `${Math.round(h / 24)} gün önce`;
}

/** Tutar girişini ("12,50" ya da "12") kuruşa çevirir */
export function parseTL(text) {
  const clean = String(text ?? '').replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
  if (!clean) return 0;
  return Math.round(Number(clean) * 100) || 0;
}

export function initial(name) {
  return (name || '?').trim().charAt(0).toLocaleUpperCase('tr-TR');
}
