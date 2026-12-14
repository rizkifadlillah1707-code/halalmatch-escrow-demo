// Utilitas tampilan: escaping, format rupiah/tanggal WIB, id.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Tagged template yang meng-escape semua interpolasi kecuali hasil html`` lain (Raw). */
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => { out += render(v) + strings[i + 1]; });
  return new Raw(out);
}
function render(v) {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function rp(n, { tanda = false } = {}) {
  const b = typeof n === 'bigint' ? n : BigInt(n ?? 0);
  const neg = b < 0n;
  const s = (neg ? -b : b).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '−' : tanda ? '+' : ''}Rp${s}`;
}
export const angka = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const W = (t) => new Date(t + 7 * 3_600_000);
const p2 = (n) => String(n).padStart(2, '0');
export function tgl(t) { if (t == null) return '–'; const d = W(t); return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
export function jam(t) { const d = W(t); return `${p2(d.getUTCHours())}.${p2(d.getUTCMinutes())}`; }
export function tglJam(t) { return t == null ? '–' : `${tgl(t)} ${jam(t)} WIB`; }
export function hariTgl(t) { return `${HARI[W(t).getUTCDay()]}, ${tglJam(t)}`; }
/** Nilai untuk <input type="datetime-local"> dalam WIB. */
export function keInputWaktu(t) { const d = W(t); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; }
export function dariInputWaktu(s) { const [a, b] = s.split('T'); const [y, m, d] = a.split('-').map(Number); const [hh, mm] = (b ?? '00:00').split(':').map(Number); return Date.UTC(y, m - 1, d, hh, mm) - 7 * 3_600_000; }

export function sisaWaktu(ms) {
  if (ms <= 0) return 'lewat';
  const h = Math.floor(ms / 86_400_000), j = Math.floor((ms % 86_400_000) / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h} hari ${j} jam` : j > 0 ? `${j} jam ${m} menit` : `${m} menit`;
}

export function uid(prefix = '') {
  const a = new Uint8Array(9); crypto.getRandomValues(a);
  return prefix + Array.from(a, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

/** Ambil BigInt dari teks rupiah bebas ("Rp3.000.000", "3000000"). */
export function bacaRupiah(s) {
  const d = String(s ?? '').replace(/[^\d]/g, '');
  return d ? BigInt(d) : null;
}
