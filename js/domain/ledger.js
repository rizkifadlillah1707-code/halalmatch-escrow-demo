// Aturan posting double-entry. Kontrak: domain-akad.md §5.
export const AKUN = {
  1100: 'Kas escrow (bank mitra)', 1200: 'Kas operasional', 2100: "Titipan ju'l",
  2200: 'Ujrah diterima di muka', 2300: 'Utang pencairan kurator', 2400: 'Utang pengembalian produsen',
  4100: 'Pendapatan ujrah',
};

const baris = (akun, debit, kredit) => ({ akun: String(akun), debit, kredit });

/** Hasilkan satu atau lebih jurnal untuk event. `jumlah` dipakai bila nominalnya variabel. */
export function jurnalUntuk(event, akad, jumlah) {
  const J = (ket, ...b) => ({ event, keterangan: ket, baris: b });
  switch (event) {
    case 'DEPOSIT': return [J('Setoran VA diterima penuh', baris(1100, akad.totalSetoran, 0n), baris(2100, 0n, akad.jul), baris(2200, 0n, akad.ujrah))];
    case 'TAYANG': return [J('Ujrah komponen escrow diakui saat tayang', baris(2200, akad.ujrahEscrow, 0n), baris(4100, 0n, akad.ujrahEscrow))];
    case 'AKUI_VERIFIKASI': return [J('Ujrah komponen verifikasi diakui', baris(2200, akad.ujrahVerifikasi, 0n), baris(4100, 0n, akad.ujrahVerifikasi))];
    case 'CAIRKAN_JUL': return [J("Ju'l menjadi hak kurator", baris(2100, akad.jul, 0n), baris(2300, 0n, akad.jul))];
    case 'KOMPENSASI': return [J('Kompensasi kurator atas pembatalan', baris(2100, jumlah, 0n), baris(2300, 0n, jumlah))];
    case 'KEMBALI_JUL': return [J("Ju'l dikembalikan ke produsen", baris(2100, jumlah, 0n), baris(2400, 0n, jumlah))];
    case 'KEMBALI_VERIFIKASI': return [J('Ujrah verifikasi dikembalikan', baris(2200, akad.ujrahVerifikasi, 0n), baris(2400, 0n, akad.ujrahVerifikasi))];
    case 'SAPU_UJRAH': return [J('Ujrah dipindah ke kas operasional', baris(1200, jumlah, 0n), baris(1100, 0n, jumlah))];
    case 'TRANSFER_KURATOR': return [J('Transfer ke rekening kurator berhasil', baris(2300, jumlah, 0n), baris(1100, 0n, jumlah))];
    case 'TRANSFER_PRODUSEN': return [J('Transfer pengembalian ke produsen berhasil', baris(2400, jumlah, 0n), baris(1100, 0n, jumlah))];
    default: throw new Error(`Event jurnal tidak dikenal: ${event}`);
  }
}

export function seimbang(j) {
  const d = j.baris.reduce((s, b) => s + b.debit, 0n);
  const k = j.baris.reduce((s, b) => s + b.kredit, 0n);
  return d === k && d > 0n;
}

/** Saldo normal: aset (1xxx) debit−kredit; kewajiban/pendapatan kredit−debit. */
export function saldoAkun(jurnal) {
  const s = {};
  for (const j of jurnal) for (const b of j.baris) {
    const arah = b.akun.startsWith('1') ? b.debit - b.kredit : b.kredit - b.debit;
    s[b.akun] = (s[b.akun] ?? 0n) + arah;
  }
  return s;
}
