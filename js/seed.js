// Data awal sintetis. Semua nama, perusahaan, dan email (.example) adalah fiktif.
import { db, kosong, simpan, setSesi, hapusSesiLokal } from './store.js';
import { hashSandi, rahasiaBaru, totp } from './keamanan.js';
import * as L from './layanan.js';
import { uid } from './util.js';

export const SANDI_CONTOH = 'HalalMatch#2026';
export const WIB = (y, m, d, hh = 0, mm = 0) => Date.UTC(y, m - 1, d, hh, mm) - 7 * 3_600_000;

export const AKUN_CONTOH = [
  { email: 'rina@berkahrasa.example', nama: 'Rina Kartika', peran: 'PRODUSEN', org: 'prod1', orgRole: 'PEMILIK', ket: 'Pemilik, PT Berkah Rasa Nusantara' },
  { email: 'budi@kurator.example', nama: 'Budi Santoso', peran: 'KURATOR', org: 'kur1', orgRole: 'PEMILIK', ket: 'Kurator L2' },
  { email: 'dewi@kurator.example', nama: 'Dewi Lestari', peran: 'KURATOR', org: 'kur2', orgRole: 'PEMILIK', ket: 'Kurator L1' },
  { email: 'agus@sumberpati.example', nama: 'Agus Pranoto', peran: 'PEMASOK', org: 'pem1', orgRole: 'PEMILIK', ket: 'Pemasok, CV Sumber Pati Lampung' },
  { email: 'nadia@halalmatch.example', nama: 'Nadia Putri', peran: 'VERIFIKATOR', org: 'hm', orgRole: 'STAF', ket: 'Verifikator' },
  { email: 'hendra@halalmatch.example', nama: 'Hendra Wijaya', peran: 'KEUANGAN', org: 'hm', orgRole: 'STAF', ket: 'Keuangan (maker)' },
  { email: 'maya@halalmatch.example', nama: 'Maya Sari', peran: 'KEUANGAN', org: 'hm', orgRole: 'STAF', ket: 'Keuangan (checker)' },
  { email: 'fajar@halalmatch.example', nama: 'Fajar Nugroho', peran: 'ADMIN', org: 'hm', orgRole: 'STAF', ket: 'Admin operasional' },
  { email: 'hasan@dps.example', nama: 'Hasan Basri', peran: 'DPS', org: 'hm', orgRole: 'STAF', ket: 'Anggota DPS' },
];

async function dasar(jamTetap) {
  db.s = kosong();
  db.s.jam.tetap = jamTetap;
  const disahkan = { oleh: 'Hasan Basri (DPS)', at: WIB(2026, 9, 1, 10), nomor: 'SK-DPS/1/2026', catatan: 'Pengesahan simulasi untuk prototipe; nilai final menunggu rapat DPS.' };
  db.s.dps.tarif.push({ versi: 1, ujrahBps: 500, porsiVerifikasiBps: 5000, minJul: 500_000n, maxJul: 500_000_000n, minTenggatHari: 3, maxTenggatHari: 90, status: 'AKTIF', disahkan });
  db.s.dps.kebijakan.push({ versi: 1, tingkat: { TANPA_PERKENALAN: 0, PERKENALAN_TERKONFIRMASI: 1000, DRAF_KONTRAK_DISETUJUI: 2000 }, status: 'AKTIF', disahkan });
  db.s.dps.templatAkad.push({ versi: 1, judul: "Akad Ju'alah dan Wakalah bil Ujrah HalalMatch", status: 'AKTIF', disahkan });
  db.s.dps.templatKriteria.push({ versi: 1, judul: 'Templat kriteria: Pati & tepung, Daging & unggas, Perisa & pewarna', status: 'AKTIF', disahkan });
  db.s.dps.templatKriteria.push({ versi: 2, judul: 'Templat kriteria: Gelatin & kolagen (tambah uji asal hewan)', status: 'MENUNGGU_DPS', disahkan: null, diusulkanAt: WIB(2026, 9, 28, 9) });

  const orgs = {
    prod1: { nama: 'PT Berkah Rasa Nusantara', jenis: 'PRODUSEN', kyb: { status: 'TERVERIFIKASI', data: { nib: '9120001234567', npwp: '01.234.567.8-901.000', penanggungJawab: 'Rina Kartika', dokumen: 'akta-pendirian.pdf' } }, rekening: { bank: 'BSI', nomor: '7123456789', nama: 'PT Berkah Rasa Nusantara', terverifikasi: true } },
    kur1: { nama: 'Budi Santoso', jenis: 'KURATOR', perorangan: true, level: 'L2', levelMin: 'L2', suksesAwal: 4, ulasanAwal: 0, kyb: { status: 'TERVERIFIKASI', data: { nik: '3171********0007', namaLengkap: 'Budi Santoso', swafoto: 'swafoto.jpg' } }, rekening: { bank: 'Bank Muamalat', nomor: '3300112233', nama: 'Budi Santoso', terverifikasi: true } },
    kur2: { nama: 'Dewi Lestari', jenis: 'KURATOR', perorangan: true, level: 'L1', kyb: { status: 'TERVERIFIKASI', data: { nik: '3273********0011', namaLengkap: 'Dewi Lestari', swafoto: 'swafoto.jpg' } }, rekening: { bank: 'BSI', nomor: '7200998877', nama: 'Dewi Lestari', terverifikasi: true } },
    pem1: { nama: 'CV Sumber Pati Lampung', jenis: 'PEMASOK', kyb: { status: 'TERVERIFIKASI', data: { nib: '8120009876543' } }, rekening: null },
    hm: { nama: 'HalalMatch (internal)', jenis: 'INTERNAL', kyb: { status: 'TERVERIFIKASI', data: {} } },
  };
  const idOrg = {};
  for (const [k, o] of Object.entries(orgs)) { idOrg[k] = `org_${k}`; db.s.orgs.push({ id: idOrg[k], undanganAnggota: [], rating: 0, ratingCount: 0, ...o }); }
  const { salt, hash } = await hashSandi(SANDI_CONTOH);
  for (const a of AKUN_CONTOH) {
    db.s.users.push({ id: `usr_${a.email.split('@')[0]}`, nama: a.nama, email: a.email, salt, hash, peran: a.peran, orgId: idOrg[a.org], orgRole: a.orgRole,
      emailTerverifikasi: true, totpAktif: a.peran !== 'PEMASOK', totpRahasia: a.peran !== 'PEMASOK' ? rahasiaBaru() : null, gagalLogin: 0, terkunciSampai: 0,
      dibuatAt: WIB(2026, 9, 1), persetujuan: [{ dok: 'syarat-layanan', versi: 1, at: WIB(2026, 9, 1) }, { dok: 'kebijakan-privasi', versi: 1, at: WIB(2026, 9, 1) }], tokens: [], sintetis: true });
  }
  return idOrg;
}

/** Jalankan aksi layanan sebagai pengguna contoh, termasuk kode 2FA. */
export async function sebagai(email, fn) {
  const u = db.s.users.find((x) => x.email === email);
  const sid = uid('ses_seed_');
  db.s.sesi.push({ id: sid, userId: u.id, perangkat: 'Penyiapan data', dibuatAt: db.s.jam.tetap ?? Date.now(), terakhir: 0, dicabut: false });
  setSesi(sid, false);
  try {
    const kode = u.totpRahasia ? await totp(u.totpRahasia, Date.now()) : null;
    return await fn(kode);
  } finally {
    const s = db.s.sesi.find((x) => x.id === sid); s.dicabut = true;
    db.s.sesi = db.s.sesi.filter((x) => x.id !== sid);
    hapusSesiLokal();
  }
}
const set = (t) => { db.s.jam.tetap = t; };

async function campaignBaru(email, data, tAkad) {
  set(tAkad);
  return sebagai(email, async (kode) => {
    const c = await L.simpanDraf(null, data, 5);
    await L.setujuiAkad(c.id, { klausul: true, pernyataan: true, kode });
    return c;
  });
}

async function jalurPemasok(c, kapasitas, sertifikat, tKonfirmasi) {
  set(tKonfirmasi);
  const p = await sebagai('budi@kurator.example', () => L.tambahPerkenalan(c.id, { namaPemasok: 'CV Sumber Pati Lampung', kontak: 'agus@sumberpati.example' }));
  const un = db.s.undangan.at(-1);
  un.otpLolos = db.s.jam.tetap; // OTP diverifikasi di luar layar saat penyiapan data
  const token = db.s.surat.at(-1).link.split('/').pop();
  await L.konfirmasiPemasok(token, true, { nib: '8120009876543', namaUsaha: 'CV Sumber Pati Lampung', penanggungJawab: 'Agus Pranoto', kapasitas, nomorSertifikat: sertifikat });
  return p;
}

async function jalurKontrak(c, p, tKontrak) {
  set(tKontrak);
  await sebagai('budi@kurator.example', () => L.buatDrafKontrak(c.id, { perkenalanId: p.id, volume: c.kuantitas, harga: 10_000_000, periode: '2 bulan' }));
  const token = db.s.surat.filter((s) => s.link.startsWith('#/undangan/')).at(-1).link.split('/').pop();
  db.s.undangan.at(-1).otpLolos = db.s.jam.tetap;
  await L.konfirmasiPemasok(token, true);
  await sebagai('rina@berkahrasa.example', (kode) => L.tandatanganiKontrak(c.id, kode));
}

export const TAPIOKA = (tenggat) => ({
  judul: '5 ton tepung tapioka bersertifikat halal', bahan: 'tepung tapioka', kategori: 'Pati & tepung', kuantitas: 5, satuan: 'ton', lokasi: 'Jawa Barat atau Lampung',
  deskripsi: 'Mencari pemasok tepung tapioka food grade bersertifikat halal BPJPH untuk produksi kerupuk dan bakso, pasokan rutin 5 ton per bulan untuk kontrak awal 2 bulan (estimasi nilai Rp100 juta).',
  julMode: 'persen', julPersen: 3, estimasiNilai: 100_000_000n, tenggatAt: tenggat,
});

export async function seedUtama() {
  await dasar(WIB(2026, 9, 1, 9));
  // Riwayat: satu selesai, satu gagal (laporan), satu dibatalkan, satu terbuka.
  const c1 = await campaignBaru('rina@berkahrasa.example', { ...TAPIOKA(WIB(2026, 9, 25, 23, 59)), judul: '3 ton pati singkong bersertifikat halal', bahan: 'pati singkong', kuantitas: 3, julMode: 'nominal', julNominal: 2_000_000n }, WIB(2026, 9, 2, 9));
  set(WIB(2026, 9, 2, 10)); await L.setoranVA(c1.id, c1.akad.totalSetoran, 'mut_seed_1');
  set(WIB(2026, 9, 3, 9)); await sebagai('budi@kurator.example', () => L.ambilCampaign(c1.id));
  const p1 = await jalurPemasok(c1, 4, 'ID00410000123450826', WIB(2026, 9, 8, 13));
  await jalurKontrak(c1, p1, WIB(2026, 9, 10, 10));
  set(WIB(2026, 9, 11, 9)); await sebagai('budi@kurator.example', () => L.ajukanPrestasi(c1.id, 'Semua dokumen terlampir.'));
  set(WIB(2026, 9, 11, 15)); await sebagai('rina@berkahrasa.example', () => L.terimaPrestasi(c1.id));
  set(WIB(2026, 9, 12, 9)); await sebagai('rina@berkahrasa.example', () => L.beriUlasan(c1.id, 5, 'Pemasok cepat ditemukan, dokumen lengkap.'));
  await sebagai('budi@kurator.example', () => L.beriUlasan(c1.id, 5, 'Kriteria jelas dan konfirmasi cepat.'));

  const c2 = await campaignBaru('rina@berkahrasa.example', TAPIOKA(WIB(2026, 10, 15, 23, 59)), WIB(2026, 10, 1, 9));
  set(WIB(2026, 10, 1, 10)); await L.setoranVA(c2.id, c2.akad.totalSetoran, 'mut_seed_2');
  set(WIB(2026, 10, 2, 9)); await sebagai('budi@kurator.example', () => L.ambilCampaign(c2.id));
  await jalurPemasok(c2, 2, 'ID00410000123450826', WIB(2026, 10, 8, 13));
  set(WIB(2026, 10, 9, 9)); await sebagai('budi@kurator.example', () => L.ajukanPrestasi(c2.id, 'Pemasok hanya sanggup 2 ton.'));
  set(WIB(2026, 10, 16, 0, 5)); await L.jalankanPenjadwal();

  const c3 = await campaignBaru('rina@berkahrasa.example', { ...TAPIOKA(WIB(2026, 11, 20, 23, 59)), judul: '800 kg gelatin sapi halal', bahan: 'gelatin sapi', kategori: 'Gelatin & kolagen', kuantitas: 800, satuan: 'kg', julMode: 'nominal', julNominal: 2_400_000n }, WIB(2026, 11, 2, 9));
  set(WIB(2026, 11, 2, 11)); await L.setoranVA(c3.id, c3.akad.totalSetoran, 'mut_seed_3');
  set(WIB(2026, 11, 3, 9)); await sebagai('dewi@kurator.example', () => L.ambilCampaign(c3.id));
  await sebagai('dewi@kurator.example', () => L.tambahPerkenalan(c3.id, { namaPemasok: 'PT Gelatindo Halal', kontak: 'sales@gelatindo.example' }));
  set(WIB(2026, 11, 5, 14)); await sebagai('rina@berkahrasa.example', (kode) => L.batalkanCampaign(c3.id, kode));

  const c4 = await campaignBaru('rina@berkahrasa.example', { ...TAPIOKA(WIB(2027, 1, 31, 23, 59)), judul: '200 liter perisa vanila halal', bahan: 'perisa vanila', kategori: 'Perisa & pewarna', kuantitas: 200, satuan: 'liter', julMode: 'nominal', julNominal: 1_500_000n }, WIB(2026, 12, 10, 9));
  set(WIB(2026, 12, 10, 10)); await L.setoranVA(c4.id, c4.akad.totalSetoran, 'mut_seed_4');

  set(WIB(2026, 12, 14, 8)); await L.rekonsiliasi('sistem');
  db.s.notifikasi = db.s.notifikasi.filter((n) => n.at > WIB(2026, 12, 1)); // kotak masuk tidak penuh riwayat
  db.s.jam.tetap = null; // ruang utama memakai jam nyata
  db.s.disiapkan = true;
  simpan();
}

export async function seedDemo(skenario) {
  await dasar(WIB(2026, 10, 1, 8));
  db.s.demo = { skenario, mulai: WIB(2026, 10, 1, 8), langkah: 0 };
  if (skenario !== 'nol') {
    const c = await campaignBaru('rina@berkahrasa.example', TAPIOKA(WIB(2026, 10, 15, 23, 59)), WIB(2026, 10, 1, 8));
    set(WIB(2026, 10, 1, 8, 20)); await L.setoranVA(c.id, c.akad.totalSetoran, 'mut_demo_1');
    db.s.demo.campaignId = c.id;
  }
  db.s.notifikasi = db.s.notifikasi.filter((n) => !n.judul.startsWith('Campaign baru'));
  db.s.disiapkan = true;
  simpan();
}
