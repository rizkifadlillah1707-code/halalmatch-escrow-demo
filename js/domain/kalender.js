// Hari kerja Senin–Jumat WIB (UTC+7) di luar tanggal libur 'YYYY-MM-DD'.
const WIB = 7 * 3_600_000;
const HARI = 86_400_000;

export function tanggalWIB(instant) {
  return new Date(instant + WIB).toISOString().slice(0, 10);
}

export function hariKerja(instant, libur) {
  const d = new Date(instant + WIB).getUTCDay();
  return d !== 0 && d !== 6 && !libur.has(tanggalWIB(instant));
}

export function tambahHariKerja(start, n, libur = new Set()) {
  let t = start;
  let sisa = n;
  while (sisa > 0) {
    t += HARI;
    if (hariKerja(t, libur)) sisa--;
  }
  return t;
}

/** Libur nasional 2026 yang relevan untuk demo (usulan, perlu dicek ke SKB resmi). */
export const LIBUR_2026 = new Set(['2026-12-25', '2026-12-24']);
