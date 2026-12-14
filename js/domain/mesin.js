// Mesin status campaign. Kontrak: domain-akad.md §4.
export const STATUS = {
  DRAF: 'Draf', MENUNGGU_DANA: 'Menunggu dana', TERBUKA: 'Terbuka', DIKERJAKAN: 'Dikerjakan',
  DALAM_VERIFIKASI: 'Dalam verifikasi', MENUNGGU_KONFIRMASI: 'Menunggu konfirmasi', SENGKETA: 'Sengketa',
  SELESAI: 'Selesai', GAGAL_DIKEMBALIKAN: 'Gagal, dana kembali', DIBATALKAN: 'Dibatalkan',
};
export const STATUS_AKHIR = ['SELESAI', 'GAGAL_DIKEMBALIKAN', 'DIBATALKAN'];
export const JALUR_UTAMA = ['DRAF', 'MENUNGGU_DANA', 'TERBUKA', 'DIKERJAKAN', 'DALAM_VERIFIKASI', 'MENUNGGU_KONFIRMASI', 'SELESAI'];

export class ErrorTransisi extends Error {
  constructor(pesan) { super(pesan); this.kode = 'TRANSISI_TIDAK_SAH'; }
}

const ok = (next, efek = []) => ({ next, efek });
const tolak = (p) => new ErrorTransisi(p);

const TABEL = {
  DRAF: {
    setujuiAkad: (c) => !c.lengkap ? tolak('Data campaign belum lengkap.')
      : !c.klausulAutoAccept ? tolak('Klausul penerimaan otomatis 3 hari kerja wajib dicentang.')
      : ok('MENUNGGU_DANA', ['TERBITKAN_VA']),
  },
  MENUNGGU_DANA: {
    danaDiterimaPenuh: (c) => c.dibayar !== c.total ? tolak('Jumlah setoran tidak sama dengan total.') : ok('TERBUKA', ['POSTING:DEPOSIT', 'POSTING:TAYANG']),
    vaKedaluwarsa: () => ok('DRAF'),
  },
  TERBUKA: {
    diambil: (c) => !c.sebelumTenggat ? tolak('Tenggat sudah lewat.') : !c.dalamBatasLevel ? tolak('Batas campaign aktif untuk level kurator tercapai.')
      : !c.bukanOrgProdusen ? tolak('Kurator tidak boleh dari organisasi produsen.') : ok('DIKERJAKAN', ['CATAT_QABUL']),
    batalkan: () => ok('DIBATALKAN', ['POSTING:KEMBALI_JUL', 'POSTING:KEMBALI_VERIFIKASI']),
    tenggatLewat: () => ok('GAGAL_DIKEMBALIKAN', ['POSTING:KEMBALI_JUL', 'POSTING:KEMBALI_VERIFIKASI']),
  },
  DIKERJAKAN: {
    ajukanPrestasi: (c) => !c.sebelumTenggat ? tolak('Tenggat sudah lewat.') : ok('DALAM_VERIFIKASI', ['MULAI_PEMERIKSAAN']),
    kuratorMundur: (c) => c.sisaWaktuCukup ? ok('TERBUKA') : ok('GAGAL_DIKEMBALIKAN', ['POSTING:KEMBALI_JUL', ...(c.adaDiperiksa ? [] : ['POSTING:KEMBALI_VERIFIKASI'])]),
    batalkan: (c) => c.adaDiperiksa ? tolak('Sudah ada pengajuan yang diperiksa; ajukan sengketa.') : ok('DIBATALKAN', ['POSTING:KOMPENSASI', 'POSTING:KEMBALI_JUL', 'POSTING:KEMBALI_VERIFIKASI']),
    tenggatLewat: (c) => ok('GAGAL_DIKEMBALIKAN', ['POSTING:KEMBALI_JUL', ...(c.adaDiperiksa ? [] : ['POSTING:KEMBALI_VERIFIKASI'])]),
  },
  DALAM_VERIFIKASI: {
    verifikasiLolos: (c) => !c.semuaLolos ? tolak('Masih ada kriteria yang gagal.') : ok('MENUNGGU_KONFIRMASI', [...(c.pertama ? ['POSTING:AKUI_VERIFIKASI'] : []), 'JADWAL_AUTO_ACCEPT']),
    verifikasiGagal: (c) => c.sebelumTenggat ? ok('DIKERJAKAN', c.pertama ? ['POSTING:AKUI_VERIFIKASI'] : [])
      : ok('GAGAL_DIKEMBALIKAN', [...(c.pertama ? ['POSTING:AKUI_VERIFIKASI'] : []), 'POSTING:KEMBALI_JUL']),
  },
  MENUNGGU_KONFIRMASI: {
    diterima: (c) => !c.semuaLolos || !c.sertifikatSegar ? tolak('Kriteria atau cek ulang sertifikat belum lolos.') : ok('SELESAI', ['POSTING:CAIRKAN_JUL']),
    batasKonfirmasiLewat: (c) => !c.semuaLolos || !c.sertifikatSegar ? tolak('Penerimaan otomatis butuh semua kriteria lolos.') : ok('SELESAI', ['POSTING:CAIRKAN_JUL']),
    ditolak: (c) => !c.alasanPerKriteria ? tolak('Alasan penolakan per kriteria wajib diisi.') : ok('SENGKETA', ['BEKUKAN_TENGGAT']),
  },
  SENGKETA: {
    putusan: (c) => ['SELESAI', 'GAGAL_DIKEMBALIKAN', 'DIBATALKAN'].includes(c.keputusan)
      ? ok(c.keputusan, c.keputusan === 'SELESAI' ? ['POSTING:CAIRKAN_JUL'] : ['POSTING:KEMBALI_JUL'])
      : tolak('Keputusan sengketa tidak dikenal.'),
  },
};

export function transisi(state, event, ctx = {}) {
  const f = TABEL[state]?.[event];
  if (!f) return tolak(`Transisi ${event} tidak sah dari status ${STATUS[state] ?? state}.`);
  return f(ctx);
}

export function eventTersedia(state) {
  return Object.keys(TABEL[state] ?? {});
}
