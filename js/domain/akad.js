// Kalkulator akad ju'alah + wakalah bil ujrah. Murni: tanpa I/O, tanpa jam sistem.
// Kontrak: specs/001-halalmatch-escrow-core/contracts/domain-akad.md §2.
// Rupiah selalu BigInt (bilangan bulat).

export const TINGKAT = ['TANPA_PERKENALAN', 'PERKENALAN_TERKONFIRMASI', 'DRAF_KONTRAK_DISETUJUI'];

/** Nilai usulan; semuanya menunggu persetujuan DPS. */
export const TARIF_USULAN = Object.freeze({
  versi: 1, ujrahBps: 500, porsiVerifikasiBps: 5000,
  minJul: 500_000n, maxJul: 500_000_000n, minTenggatHari: 3, maxTenggatHari: 90,
});
export const KOMPENSASI_USULAN = Object.freeze({
  versi: 1, tingkat: Object.freeze({ TANPA_PERKENALAN: 0, PERKENALAN_TERKONFIRMASI: 1000, DRAF_KONTRAK_DISETUJUI: 2000 }),
});

export class ErrorAkad extends Error {
  constructor(kode, pesan, batas) { super(pesan); this.kode = kode; this.batas = batas; }
}

const HARI = 86_400_000;

export function roundHalfUp(pembilang, penyebut) {
  const q = pembilang / penyebut, r = pembilang % penyebut;
  return r * 2n >= penyebut ? q + 1n : q;
}

function alokasi(total, kurator, platform, kembali) {
  return { kurator, platform, kembaliKeProdusen: kembali, biayaBersihProdusen: total - kembali };
}

export function hitungJul(input) {
  if (input.julNominal != null) return BigInt(input.julNominal);
  if (input.julPersenBps != null && input.estimasiNilaiKontrak != null) {
    return roundHalfUp(BigInt(input.estimasiNilaiKontrak) * BigInt(input.julPersenBps), 10_000n);
  }
  throw new ErrorAkad('INPUT_JUL_TIDAK_LENGKAP', "Isi nominal ju'l, atau persentase beserta estimasi nilai kontrak.");
}

export function hitungAkad(input, tarif = TARIF_USULAN, komp = KOMPENSASI_USULAN) {
  const jul = hitungJul(input);
  if (jul < tarif.minJul) throw new ErrorAkad('JUL_DI_BAWAH_MIN', "Ju'l di bawah batas minimum.", tarif.minJul);
  if (jul > tarif.maxJul) throw new ErrorAkad('JUL_DI_ATAS_MAX', "Ju'l di atas batas maksimum.", tarif.maxJul);
  if (input.akadAt != null && input.tenggatAt != null) {
    const hari = (input.tenggatAt - input.akadAt) / HARI;
    if (hari < tarif.minTenggatHari) throw new ErrorAkad('TENGGAT_TERLALU_DEKAT', 'Tenggat terlalu dekat dengan tanggal akad.', tarif.minTenggatHari);
    if (hari > tarif.maxTenggatHari) throw new ErrorAkad('TENGGAT_TERLALU_JAUH', 'Tenggat terlalu jauh dari tanggal akad.', tarif.maxTenggatHari);
  }
  const ujrah = roundHalfUp(jul * BigInt(tarif.ujrahBps), 10_000n);
  const ujrahVerifikasi = ujrah * BigInt(tarif.porsiVerifikasiBps) / 10_000n;
  const ujrahEscrow = ujrah - ujrahVerifikasi;
  const total = jul + ujrah;
  const kompensasi = Object.fromEntries(TINGKAT.map((t) => [t, jul * BigInt(komp.tingkat[t]) / 10_000n]));

  const batalSetelahDiambil = Object.fromEntries(TINGKAT.map((t) => [t,
    alokasi(total, kompensasi[t], ujrahEscrow, jul - kompensasi[t] + ujrahVerifikasi)]));

  return {
    jul, ujrah, ujrahEscrow, ujrahVerifikasi, totalSetoran: total, kompensasi,
    skenario: {
      berhasil: alokasi(total, jul, ujrah, 0n),
      gagalSetelahPengajuan: alokasi(total, 0n, ujrah, jul),
      gagalTanpaPengajuan: alokasi(total, 0n, ujrahEscrow, jul + ujrahVerifikasi),
      batalSebelumDiambil: alokasi(total, 0n, ujrahEscrow, jul + ujrahVerifikasi),
      batalSetelahDiambil,
    },
    aliranDana: [
      { tahap: 'Setoran', akad: "Ju'alah + wakalah bil ujrah", dari: 'Produsen', ke: 'Rekening escrow bank mitra', jumlah: total },
      { tahap: 'Campaign tayang', akad: 'Wakalah bil ujrah', dari: 'Titipan ujrah', ke: 'Pendapatan platform', jumlah: ujrahEscrow },
      { tahap: 'Pengajuan pertama diperiksa', akad: 'Wakalah bil ujrah', dari: 'Titipan ujrah', ke: 'Pendapatan platform', jumlah: ujrahVerifikasi },
      { tahap: 'Prestasi diterima', akad: "Ju'alah", dari: "Titipan ju'l", ke: 'Kurator', jumlah: jul },
    ],
    versiTarif: tarif.versi, versiKompensasi: komp.versi,
  };
}
