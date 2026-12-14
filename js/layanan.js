// Layanan aplikasi: semua perubahan status lewat sini, memakai paket domain yang sama dengan
// kalkulator (FR-010: simulasi = transaksi). Setiap aksi mencatat audit dan menyimpan.
import { db, now, simpan, audit, beriTahu, kirimSurat, anggotaOrg, internal, setSesi, hapusSesiLokal, sesiId, penggunaAktif } from './store.js';
import { hashSandi, cocokSandi, cekKebijakanSandi, cekTotp, rahasiaBaru, otp6, sha256 } from './keamanan.js';
import { hitungAkad, TINGKAT, ErrorAkad } from './domain/akad.js';
import { transisi, ErrorTransisi, STATUS_AKHIR } from './domain/mesin.js';
import { jurnalUntuk, saldoAkun } from './domain/ledger.js';
import { tambahHariKerja } from './domain/kalender.js';
import { uid, rp, tgl, tglJam } from './util.js';

export class Galat extends Error {}
const JAM = 3_600_000, HARI = 86_400_000;
export const BATAS_LEVEL = { L1: 2, L2: 5, L3: 10 };
export const MIN_SISA_MUNDUR_HARI = 3; // usulan: sisa waktu minimum agar campaign dibuka ulang
const user = (id) => db.s.users.find((u) => u.id === id);
const org = (id) => db.s.orgs.find((o) => o.id === id);
export const cariCampaign = (id) => db.s.campaigns.find((c) => c.id === id);
const libur = () => new Set(db.s.libur);

function wajibLogin() { const u = penggunaAktif(); if (!u) throw new Galat('Sesi berakhir. Silakan masuk lagi.'); return u; }
function wajibPeran(...peran) { const u = wajibLogin(); if (!peran.includes(u.peran)) throw new Galat('Anda tidak berwenang untuk tindakan ini.'); return u; }
function wajibOrgTerverifikasi(u) { const o = org(u.orgId); if (o?.kyb.status !== 'TERVERIFIKASI') throw new Galat('Verifikasi organisasi (KYB/KYC) harus selesai lebih dulu.'); return o; }
function wajibPemilikAdmin(u) { if (!['PEMILIK', 'ADMIN'].includes(u.orgRole)) throw new Galat('Hanya Pemilik atau Admin organisasi yang boleh melakukan ini.'); }
async function stepUp(u, kode) {
  if (!u.totpAktif) throw new Galat('Aktifkan verifikasi dua langkah di Akun › Keamanan sebelum tindakan keuangan.');
  if (!(await cekTotp(u.totpRahasia, kode ?? ''))) throw new Galat('Kode verifikasi dua langkah salah atau kedaluwarsa.');
}
const tarifAktif = () => db.s.dps.tarif.find((t) => t.status === 'AKTIF');
const kompAktif = () => db.s.dps.kebijakan.find((t) => t.status === 'AKTIF');
export function tarifUntukHitung() { const t = tarifAktif(); return { ...t, minJul: BigInt(t.minJul), maxJul: BigInt(t.maxJul) }; }
export function kompUntukHitung() { return kompAktif(); }

// ============ Autentikasi (FR-001..005) ============
export async function daftar({ nama, email, sandi, peran, namaOrg, setuju }) {
  email = String(email).trim().toLowerCase();
  if (!nama?.trim() || !email.includes('@')) throw new Galat('Isi nama dan email yang valid.');
  if (!['PRODUSEN', 'KURATOR', 'PEMASOK'].includes(peran)) throw new Galat('Pilih peran: Produsen, Kurator, atau Pemasok.');
  if (!setuju) throw new Galat('Anda perlu menyetujui Syarat Layanan dan Kebijakan Privasi.');
  const p = cekKebijakanSandi(sandi); if (p) throw new Galat(p);
  if (db.s.users.some((u) => u.email === email)) throw new Galat('Email ini sudah terdaftar. Coba masuk atau atur ulang sandi.');
  const undangan = db.s.orgs.flatMap((o) => (o.undanganAnggota ?? []).filter((x) => x.email === email && !x.dipakai).map((x) => ({ o, x })))[0];
  let o;
  if (undangan) { o = undangan.o; undangan.x.dipakai = true; }
  else {
    o = { id: uid('org_'), nama: (peran === 'KURATOR' ? nama : namaOrg)?.trim() || nama.trim(), jenis: peran, perorangan: peran === 'KURATOR',
      kyb: { status: 'BELUM', data: {}, catatan: '' }, rekening: null, level: peran === 'KURATOR' ? 'L1' : null, undanganAnggota: [] };
    db.s.orgs.push(o);
  }
  const { salt, hash } = await hashSandi(sandi);
  const u = { id: uid('usr_'), nama: nama.trim(), email, salt, hash, peran: undangan ? o.jenis : peran, orgId: o.id, orgRole: undangan ? undangan.x.peran : 'PEMILIK',
    emailTerverifikasi: false, totpAktif: false, totpRahasia: null, gagalLogin: 0, terkunciSampai: 0, dibuatAt: now(),
    persetujuan: [{ dok: 'syarat-layanan', versi: 1, at: now() }, { dok: 'kebijakan-privasi', versi: 1, at: now() }], tokens: [] };
  const token = uid('ve_');
  u.tokens.push({ jenis: 'VERIFIKASI_EMAIL', hash: await sha256(token), kedaluwarsa: now() + 24 * JAM });
  db.s.users.push(u);
  kirimSurat(email, 'Verifikasi email HalalMatch Escrow', `Halo ${u.nama}, buka tautan ini untuk memverifikasi email Anda. Berlaku 24 jam.`, `#/verifikasi-email/${token}`);
  await audit(u.id, 'DAFTAR', `user:${u.id}`, { peran: u.peran });
  simpan();
  return u;
}

async function pakaiToken(jenis, token) {
  const h = await sha256(token);
  for (const u of db.s.users) {
    const t = u.tokens?.find((x) => x.jenis === jenis && x.hash === h && !x.dipakai);
    if (t) { if (t.kedaluwarsa < now()) throw new Galat('Tautan sudah kedaluwarsa. Minta tautan baru.'); t.dipakai = true; return u; }
  }
  throw new Galat('Tautan tidak valid atau sudah dipakai.');
}

export async function verifikasiEmail(token) {
  // Idempoten: membuka ulang tautan yang sudah dipakai oleh akun yang sudah terverifikasi tetap menampilkan sukses.
  const h = await sha256(token);
  const sudah = db.s.users.find((x) => x.emailTerverifikasi && x.tokens?.some((t) => t.jenis === 'VERIFIKASI_EMAIL' && t.hash === h && t.dipakai));
  if (sudah) return sudah;
  const u = await pakaiToken('VERIFIKASI_EMAIL', token);
  u.emailTerverifikasi = true;
  await audit(u.id, 'VERIFIKASI_EMAIL', `user:${u.id}`);
  simpan();
  return u;
}

function bukaSesi(u, ingat, perangkat) {
  const s = { id: uid('ses_'), userId: u.id, perangkat: perangkat ?? navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 80), dibuatAt: now(), terakhir: now(), dicabut: false, ip: '127.0.0.1' };
  db.s.sesi.push(s);
  setSesi(s.id, ingat);
  return s;
}

export async function masuk(email, sandi, ingat = false) {
  email = String(email).trim().toLowerCase();
  const u = db.s.users.find((x) => x.email === email);
  if (u && u.terkunciSampai > now()) throw new Galat(`Akun dikunci sementara karena 5 kali gagal masuk. Coba lagi pukul ${tglJam(u.terkunciSampai)}.`);
  if (!u || !(await cocokSandi(sandi, u.salt, u.hash))) {
    if (u) {
      u.gagalLogin += 1;
      if (u.gagalLogin >= 5) { u.terkunciSampai = now() + 15 * 60_000; u.gagalLogin = 0; await audit(u.id, 'AKUN_TERKUNCI', `user:${u.id}`); }
      simpan();
    }
    throw new Galat('Email atau kata sandi salah.');
  }
  if (u.dibekukan) throw new Galat('Akun ini dibekukan. Hubungi tim kepatuhan HalalMatch.');
  if (!u.emailTerverifikasi) throw new Galat('Email belum diverifikasi. Buka tautan di Kotak surat sandbox.');
  u.gagalLogin = 0;
  if (u.totpAktif) { const tiket = uid('tk_'); u.tiket2fa = { id: tiket, ingat, kedaluwarsa: now() + 5 * 60_000 }; simpan(); return { perlu2fa: true, tiket }; }
  bukaSesi(u, ingat);
  await audit(u.id, 'MASUK', `user:${u.id}`);
  simpan();
  return { user: u };
}

export async function masuk2fa(tiket, kode) {
  const u = db.s.users.find((x) => x.tiket2fa?.id === tiket);
  if (!u || u.tiket2fa.kedaluwarsa < now()) throw new Galat('Langkah masuk kedaluwarsa. Ulangi dari awal.');
  if (!(await cekTotp(u.totpRahasia, kode))) throw new Galat('Kode verifikasi dua langkah salah.');
  const ingat = u.tiket2fa.ingat; delete u.tiket2fa;
  bukaSesi(u, ingat);
  await audit(u.id, 'MASUK_2FA', `user:${u.id}`);
  simpan();
  return u;
}

export async function masukGoogle(email, nama) {
  email = String(email).trim().toLowerCase();
  if (!/@gmail\.com$|@[\w.-]+\.\w+$/.test(email)) throw new Galat('Alamat Google tidak valid.');
  let u = db.s.users.find((x) => x.email === email);
  if (!u) throw new Galat('Belum ada akun dengan email Google ini. Daftar dulu, lalu hubungkan Google.');
  if (u.totpAktif) { const tiket = uid('tk_'); u.tiket2fa = { id: tiket, ingat: false, kedaluwarsa: now() + 5 * 60_000 }; simpan(); return { perlu2fa: true, tiket }; }
  u.emailTerverifikasi = true;
  bukaSesi(u, false, 'Google OAuth (sandbox)');
  await audit(u.id, 'MASUK_GOOGLE', `user:${u.id}`);
  simpan();
  return { user: u };
}

export async function keluar() {
  const id = sesiId();
  const s = db.s?.sesi.find((x) => x.id === id);
  if (s) { s.dicabut = true; await audit(s.userId, 'KELUAR', `sesi:${s.id}`); simpan(); }
  hapusSesiLokal();
}

export async function cabutSesi(id) {
  const u = wajibLogin();
  const s = db.s.sesi.find((x) => x.id === id && x.userId === u.id);
  if (!s) throw new Galat('Sesi tidak ditemukan.');
  s.dicabut = true;
  await audit(u.id, 'CABUT_SESI', `sesi:${id}`);
  simpan();
}

export async function lupaSandi(email) {
  const u = db.s.users.find((x) => x.email === String(email).trim().toLowerCase());
  if (u) {
    const token = uid('rs_');
    u.tokens.push({ jenis: 'RESET_SANDI', hash: await sha256(token), kedaluwarsa: now() + 30 * 60_000 });
    kirimSurat(u.email, 'Atur ulang kata sandi', 'Tautan sekali pakai ini berlaku 30 menit.', `#/reset-sandi/${token}`);
    await audit(u.id, 'MINTA_RESET_SANDI', `user:${u.id}`);
    simpan();
  }
}

export async function resetSandi(token, sandi) {
  const p = cekKebijakanSandi(sandi); if (p) throw new Galat(p);
  const u = await pakaiToken('RESET_SANDI', token);
  Object.assign(u, await hashSandi(sandi), { gagalLogin: 0, terkunciSampai: 0 });
  db.s.sesi.filter((s) => s.userId === u.id).forEach((s) => { s.dicabut = true; });
  await audit(u.id, 'RESET_SANDI', `user:${u.id}`);
  simpan();
}

export function siapkan2fa() { const u = wajibLogin(); u.totpCalon = rahasiaBaru(); simpan(); return u.totpCalon; }
export async function aktifkan2fa(kode) {
  const u = wajibLogin();
  if (!u.totpCalon || !(await cekTotp(u.totpCalon, kode))) throw new Galat('Kode tidak cocok. Pastikan jam ponsel sesuai dan coba kode terbaru.');
  u.totpRahasia = u.totpCalon; u.totpAktif = true; delete u.totpCalon;
  await audit(u.id, 'AKTIFKAN_2FA', `user:${u.id}`);
  simpan();
}

export async function gantiSandi(lama, baru) {
  const u = wajibLogin();
  if (!(await cocokSandi(lama, u.salt, u.hash))) throw new Galat('Kata sandi lama salah.');
  const p = cekKebijakanSandi(baru); if (p) throw new Galat(p);
  Object.assign(u, await hashSandi(baru));
  await audit(u.id, 'GANTI_SANDI', `user:${u.id}`);
  simpan();
}

// ============ Organisasi, KYB/KYC, rekening (FR-006, FR-007) ============
export async function ajukanKyb(data) {
  const u = wajibLogin(); wajibPemilikAdmin(u);
  const o = org(u.orgId);
  if (o.kyb.status === 'TERVERIFIKASI') throw new Galat('Organisasi sudah terverifikasi.');
  const wajib = o.perorangan ? ['nik', 'namaLengkap', 'swafoto'] : ['nib', 'npwp', 'penanggungJawab', 'dokumen'];
  for (const k of wajib) if (!String(data[k] ?? '').trim()) throw new Galat('Lengkapi semua isian wajib sebelum mengajukan.');
  if (data.nib && !/^\d{13}$/.test(data.nib)) throw new Galat('NIB harus 13 digit angka.');
  if (data.nik && !/^\d{16}$/.test(data.nik)) throw new Galat('NIK harus 16 digit angka.');
  o.kyb = { status: 'DITINJAU', data: { ...data, nik: data.nik ? `${data.nik.slice(0, 4)}********${data.nik.slice(-4)}` : undefined }, diajukanAt: now(), catatan: '' };
  if (data.namaUsaha) o.nama = data.namaUsaha;
  beriTahu(internal('VERIFIKATOR'), 'KYB/KYC baru menunggu tinjauan', `${o.nama} mengajukan verifikasi.`, '#/ops/verifikasi', 'tindakan');
  await audit(u.id, 'AJUKAN_KYB', `org:${o.id}`);
  simpan();
}

export async function putuskanKyb(orgId, setuju, catatan = '') {
  const u = wajibPeran('VERIFIKATOR', 'ADMIN');
  const o = org(orgId);
  if (o.kyb.status !== 'DITINJAU') throw new Galat('Pengajuan ini tidak sedang ditinjau.');
  if (!setuju && !catatan.trim()) throw new Galat('Tulis alasan penolakan agar pemohon bisa memperbaiki.');
  o.kyb.status = setuju ? 'TERVERIFIKASI' : 'DITOLAK'; o.kyb.catatan = catatan; o.kyb.diputusAt = now(); o.kyb.oleh = u.id;
  beriTahu(anggotaOrg(o.id), setuju ? 'Organisasi terverifikasi' : 'Verifikasi ditolak', setuju ? 'Anda sekarang dapat bertransaksi.' : `Alasan: ${catatan}`, '#/app/onboarding');
  await audit(u.id, setuju ? 'KYB_DISETUJUI' : 'KYB_DITOLAK', `org:${o.id}`, { catatan });
  simpan();
}

export async function simpanRekening({ bank, nomor, nama }, kode) {
  const u = wajibLogin(); wajibPemilikAdmin(u);
  await stepUp(u, kode);
  if (!bank || !/^\d{8,16}$/.test(String(nomor))) throw new Galat('Isi bank dan nomor rekening 8–16 digit.');
  const o = org(u.orgId);
  o.rekening = { bank, nomor: String(nomor), nama: nama || o.nama, terverifikasi: true, diubahAt: now() };
  beriTahu(anggotaOrg(o.id), 'Rekening tujuan diubah', `${bank} ••${String(nomor).slice(-4)}. Bila bukan Anda, segera hubungi kami.`, '#/app/organisasi', 'keamanan');
  await audit(u.id, 'UBAH_REKENING', `org:${o.id}`, { bank, akhir: String(nomor).slice(-4) });
  simpan();
}

export async function undangAnggota(email, peran) {
  const u = wajibLogin(); wajibPemilikAdmin(u);
  if (!['ADMIN', 'STAF'].includes(peran)) throw new Galat('Peran anggota: Admin atau Staf.');
  email = String(email).trim().toLowerCase();
  if (!email.includes('@')) throw new Galat('Email tidak valid.');
  const o = org(u.orgId);
  o.undanganAnggota.push({ email, peran, at: now(), dipakai: false });
  kirimSurat(email, `Undangan bergabung dengan ${o.nama}`, `Anda diundang sebagai ${peran}. Daftar dengan email ini untuk bergabung.`, '#/daftar');
  await audit(u.id, 'UNDANG_ANGGOTA', `org:${o.id}`, { email, peran });
  simpan();
}

// ============ Campaign: wizard, akad, VA (FR-013..020) ============
export const KATEGORI = {
  'Pati & tepung': { satuan: 'ton', kriteria: ['Sertifikat halal BPJPH pemasok berlaku dan mencakup produk', 'Kapasitas pasok memenuhi volume target', 'Pemasok mengonfirmasi perkenalan lewat OTP', 'Draf kontrak pasokan disetujui pemasok dan ditandatangani produsen'] },
  'Gelatin & kolagen': { satuan: 'kg', kriteria: ['Sertifikat halal BPJPH pemasok berlaku dan mencakup produk', 'Kapasitas pasok memenuhi volume target', 'Pemasok mengonfirmasi perkenalan lewat OTP', 'Draf kontrak pasokan disetujui pemasok dan ditandatangani produsen'] },
  'Perisa & pewarna': { satuan: 'liter', kriteria: ['Sertifikat halal BPJPH pemasok berlaku dan mencakup produk', 'Kapasitas pasok memenuhi volume target', 'Pemasok mengonfirmasi perkenalan lewat OTP', 'Draf kontrak pasokan disetujui pemasok dan ditandatangani produsen'] },
  'Daging & unggas': { satuan: 'ton', kriteria: ['Sertifikat halal BPJPH pemasok berlaku dan mencakup produk', 'Kapasitas pasok memenuhi volume target', 'Pemasok mengonfirmasi perkenalan lewat OTP', 'Draf kontrak pasokan disetujui pemasok dan ditandatangani produsen'] },
};
const JENIS_KRITERIA = ['SERTIFIKAT', 'VOLUME', 'KONFIRMASI', 'KONTRAK'];

export function kriteriaDariTemplat(kategori, kuantitas, satuan) {
  return KATEGORI[kategori].kriteria.map((label, i) => ({ id: `k${i + 1}`, jenis: JENIS_KRITERIA[i], label: i === 1 ? `Kapasitas pasok ≥ ${kuantitas} ${satuan} per bulan` : label, nilai: i === 1 ? Number(kuantitas) : null, satuan }));
}

export async function simpanDraf(id, data, langkah) {
  const u = wajibPeran('PRODUSEN'); wajibOrgTerverifikasi(u);
  let c = id && cariCampaign(id);
  if (c && (c.produsenOrgId !== u.orgId || c.status !== 'DRAF')) throw new Galat('Draf tidak dapat diubah.');
  if (!c) {
    db.s.urutKode += 1;
    c = { id: uid('cmp_'), kode: `HM-2026-${String(db.s.urutKode).padStart(4, '0')}`, status: 'DRAF', produsenOrgId: u.orgId, dibuatOleh: u.id, dibuatAt: now(),
      riwayat: [], perkenalan: [], kontrak: null, pengajuan: [], pesan: [], dokumen: [], pertamaDiperiksa: false, jeda: null, totalJeda: 0 };
    db.s.campaigns.push(c);
    await audit(u.id, 'BUAT_DRAF', `campaign:${c.id}`);
  }
  Object.assign(c, data, { langkah: Math.max(c.langkah ?? 1, langkah ?? 1), diubahAt: now() });
  if (data.kategori && data.kuantitas) c.kriteria = kriteriaDariTemplat(c.kategori, c.kuantitas, c.satuan ?? KATEGORI[c.kategori].satuan);
  simpan();
  return c;
}

export function hitungUntukCampaign(c, waktu = now()) {
  const input = c.julMode === 'persen'
    ? { julPersenBps: Math.round(Number(c.julPersen) * 100), estimasiNilaiKontrak: BigInt(c.estimasiNilai ?? 0) }
    : { julNominal: BigInt(c.julNominal ?? 0) };
  return hitungAkad({ ...input, akadAt: waktu, tenggatAt: c.tenggatAt }, tarifUntukHitung(), kompUntukHitung());
}

function pindah(c, event, ctx, aktor, catatan = '') {
  const r = transisi(c.status, event, ctx);
  if (r instanceof ErrorTransisi) throw new Galat(r.message);
  c.riwayat.push({ at: now(), dari: c.status, ke: r.next, event, oleh: aktor ?? 'sistem', catatan });
  c.status = r.next;
  return r.efek;
}

async function posting(c, event, jumlah) {
  for (const j of jurnalUntuk(event, c.akad, jumlah)) {
    db.s.jurnal.push({ id: uid('jr_'), at: now(), campaignId: c.id, kode: c.kode, ...j });
  }
}

export async function setujuiAkad(id, { klausul, pernyataan, kode }) {
  const u = wajibPeran('PRODUSEN'); wajibOrgTerverifikasi(u); wajibPemilikAdmin(u);
  const c = cariCampaign(id);
  if (!c || c.produsenOrgId !== u.orgId) throw new Galat('Campaign tidak ditemukan.');
  if (!pernyataan) throw new Galat('Centang pernyataan ijab untuk menyetujui akad.');
  await stepUp(u, kode);
  let akad;
  try { akad = hitungUntukCampaign(c); } catch (e) { if (e instanceof ErrorAkad) throw new Galat(pesanErrorAkad(e)); throw e; }
  const lengkap = Boolean(c.judul && c.kategori && c.kuantitas && c.tenggatAt && c.kriteria?.length);
  const efek = pindah(c, 'setujuiAkad', { lengkap, klausulAutoAccept: Boolean(klausul) }, u.id);
  c.akad = akad;
  c.akadAt = now();
  c.ijab = { userId: u.id, nama: u.nama, at: now(), ip: '127.0.0.1', versiTemplat: db.s.dps.templatAkad.find((t) => t.status === 'AKTIF')?.versi ?? 1,
    versiTarif: akad.versiTarif, versiKompensasi: akad.versiKompensasi, klausulAutoAccept: true, nomorDokumen: `AKD/${c.kode}/${tgl(now()).replace(/ /g, '')}` };
  if (efek.includes('TERBITKAN_VA')) c.va = { bank: 'Bank Syariah Mitra (sandbox)', nomor: `8808${String(Math.floor(Math.random() * 1e12)).padStart(12, '0')}`, jumlah: akad.totalSetoran, kedaluwarsaAt: now() + 24 * JAM, dibayar: 0n };
  c.dokumen.push({ id: uid('dok_'), jenis: 'Dokumen akad', nomor: c.ijab.nomorDokumen, at: now() });
  beriTahu(anggotaOrg(c.produsenOrgId), 'Akad disetujui, menunggu setoran', `Bayar ${rp(akad.totalSetoran)} ke VA ${c.va.nomor} sebelum ${tglJam(c.va.kedaluwarsaAt)}.`, `#/app/campaign/${c.id}`, 'dana');
  await audit(u.id, 'IJAB_AKAD', `campaign:${c.id}`, { total: akad.totalSetoran, versiTarif: akad.versiTarif });
  simpan();
}

export function pesanErrorAkad(e) {
  switch (e.kode) {
    case 'JUL_DI_BAWAH_MIN': return `Imbalan (ju'l) minimal ${rp(e.batas)}.`;
    case 'JUL_DI_ATAS_MAX': return `Imbalan (ju'l) maksimal ${rp(e.batas)}.`;
    case 'TENGGAT_TERLALU_DEKAT': return `Tenggat minimal ${e.batas} hari setelah akad.`;
    case 'TENGGAT_TERLALU_JAUH': return `Tenggat maksimal ${e.batas} hari setelah akad.`;
    default: return e.message;
  }
}

/** Webhook bank sandbox: setoran VA. Idempoten per id mutasi. */
export async function setoranVA(id, jumlah, idMutasi = uid('mut_')) {
  const c = cariCampaign(id);
  if (!c?.va) throw new Galat('VA tidak ditemukan.');
  if (db.s.bank.mutasi.some((m) => m.id === idMutasi)) return; // idempoten
  if (c.status !== 'MENUNGGU_DANA') throw new Galat('Campaign tidak menunggu dana.');
  if (c.va.kedaluwarsaAt < now()) throw new Galat('VA sudah kedaluwarsa. Terbitkan ulang dari halaman campaign.');
  db.s.bank.mutasi.push({ id: idMutasi, at: now(), jenis: 'MASUK', jumlah, campaignId: c.id, ket: `Setoran VA ${c.va.nomor}` });
  db.s.bank.saldo += jumlah;
  c.va.dibayar += jumlah;
  if (c.va.dibayar === c.akad.totalSetoran) {
    const efek = pindah(c, 'danaDiterimaPenuh', { dibayar: c.va.dibayar, total: c.akad.totalSetoran }, 'bank-sandbox');
    if (efek.includes('POSTING:DEPOSIT')) await posting(c, 'DEPOSIT');
    if (efek.includes('POSTING:TAYANG')) await posting(c, 'TAYANG');
    c.tayangAt = now();
    beriTahu(anggotaOrg(c.produsenOrgId), 'Dana diterima, campaign tayang', `${rp(c.akad.totalSetoran)} tertahan di rekening escrow bank mitra.`, `#/app/campaign/${c.id}`, 'dana');
    beriTahu(db.s.users.filter((x) => x.peran === 'KURATOR').map((x) => x.id), 'Campaign baru di Bursa', `${c.judul}: imbalan ${rp(c.akad.jul)} terkunci.`, `#/app/bursa`);
    await audit('bank-sandbox', 'DANA_DITERIMA', `campaign:${c.id}`, { jumlah });
  } else if (c.va.dibayar > c.akad.totalSetoran) {
    await audit('bank-sandbox', 'SETORAN_LEBIH', `campaign:${c.id}`, { jumlah });
  }
  simpan();
}

export async function terbitkanUlangVA(id) {
  const u = wajibPeran('PRODUSEN');
  const c = cariCampaign(id);
  if (!c || c.produsenOrgId !== u.orgId || c.status !== 'DRAF' || !c.va) throw new Galat('VA tidak dapat diterbitkan ulang.');
  c.va = null;
  simpan();
}

// ============ Kurator (FR-027, FR-028) ============
export function aktifKurator(userId) { return db.s.campaigns.filter((c) => c.kuratorId === userId && ['DIKERJAKAN', 'DALAM_VERIFIKASI', 'MENUNGGU_KONFIRMASI', 'SENGKETA'].includes(c.status)).length; }

export async function simpanFavorit(id) {
  const u = wajibPeran('KURATOR');
  const k = db.s.tersimpan[u.id] ?? (db.s.tersimpan[u.id] = []);
  const i = k.indexOf(id); if (i >= 0) k.splice(i, 1); else k.push(id);
  simpan();
}

export async function ambilCampaign(id) {
  const u = wajibPeran('KURATOR'); const o = wajibOrgTerverifikasi(u);
  const c = cariCampaign(id);
  if (!c) throw new Galat('Campaign tidak ditemukan.');
  if (c.status !== 'TERBUKA') throw new Galat('Campaign sudah diambil kurator lain atau tidak lagi terbuka.');
  const batas = BATAS_LEVEL[o.level ?? 'L1'];
  const efek = pindah(c, 'diambil', { sebelumTenggat: now() < tenggatEfektif(c), dalamBatasLevel: aktifKurator(u.id) < batas, bukanOrgProdusen: u.orgId !== c.produsenOrgId }, u.id);
  c.kuratorId = u.id; c.kuratorOrgId = u.orgId; c.diambilAt = now();
  if (efek.includes('CATAT_QABUL')) c.qabul = { userId: u.id, at: now(), pernyataan: "Saya menerima tawaran ju'alah ini dan syarat prestasinya." };
  beriTahu(anggotaOrg(c.produsenOrgId), 'Campaign diambil kurator', `${u.nama} (Kurator ${o.level}) mulai mengerjakan ${c.kode}.`, `#/app/campaign/${c.id}`);
  await audit(u.id, 'QABUL_AMBIL', `campaign:${c.id}`);
  simpan();
}

export function tenggatEfektif(c) { return c.tenggatAt + (c.totalJeda ?? 0) + (c.jeda ? now() - c.jeda : 0); }

export async function tambahPerkenalan(id, data) {
  const u = wajibPeran('KURATOR');
  const c = cariCampaign(id);
  if (!c || c.kuratorId !== u.id || c.status !== 'DIKERJAKAN') throw new Galat('Perkenalan hanya bisa ditambah saat campaign Anda dikerjakan.');
  const kontak = String(data.kontak ?? '').trim().toLowerCase();
  if (!data.namaPemasok?.trim() || !kontak.includes('@')) throw new Galat('Isi nama pemasok dan email kontaknya.');
  const p = { id: uid('pk_'), namaPemasok: data.namaPemasok.trim(), kontak, catatan: data.catatan ?? '', at: now(), status: 'MENUNGGU_KONFIRMASI', data: null };
  c.perkenalan.push(p);
  await buatUndangan(c, p, 'PERKENALAN');
  await audit(u.id, 'TAMBAH_PERKENALAN', `campaign:${c.id}`, { pemasok: p.namaPemasok });
  simpan();
  return p;
}

async function buatUndangan(c, p, jenis) {
  const token = uid('inv_') + uid();
  db.s.undangan.push({ id: uid('un_'), tokenHash: await sha256(token), campaignId: c.id, perkenalanId: p.id, jenis, tujuan: p.kontak, status: 'TERKIRIM',
    kedaluwarsaAt: now() + 7 * HARI, otpHash: null, otpAt: 0, percobaan: 0, dibuatAt: now() });
  const o = org(c.produsenOrgId);
  kirimSurat(p.kontak, jenis === 'PERKENALAN' ? `Konfirmasi perkenalan dari HalalMatch: ${o.nama}` : `Persetujuan draf kontrak pasokan: ${o.nama}`,
    `${o.nama} mencari ${c.kuantitas} ${c.satuan} ${c.bahan ?? c.judul}. Tautan berlaku 7 hari dan hanya untuk alamat ini.`, `#/undangan/${token}`);
}

export async function bukaUndangan(token) {
  const h = await sha256(token);
  const un = db.s.undangan.find((x) => x.tokenHash === h);
  if (!un) throw new Galat('Tautan undangan tidak valid.');
  if (un.kedaluwarsaAt < now() && un.status !== 'SELESAI') { un.status = 'KEDALUWARSA'; simpan(); throw new Galat('Tautan undangan sudah kedaluwarsa (lebih dari 7 hari). Minta kurator mengirim ulang.'); }
  const c = cariCampaign(un.campaignId);
  const p = c.perkenalan.find((x) => x.id === un.perkenalanId);
  // Pemasok hanya melihat data minimum (FR-028a).
  return { un, ringkas: { bahan: c.bahan ?? c.judul, kuantitas: c.kuantitas, satuan: c.satuan, produsen: org(c.produsenOrgId).nama, kontrak: un.jenis === 'KONTRAK' ? c.kontrak : null, pemasok: p.namaPemasok } };
}

export async function kirimOtp(token) {
  const { un } = await bukaUndangan(token);
  if (un.status === 'SELESAI') throw new Galat('Undangan ini sudah dipakai.');
  if (un.percobaan >= 5) throw new Galat('Terlalu banyak percobaan OTP. Undangan dikunci; minta kurator mengirim ulang.');
  const otp = otp6();
  un.otpHash = await sha256(otp); un.otpAt = now();
  kirimSurat(un.tujuan, 'Kode OTP HalalMatch', `Kode Anda ${otp}. Berlaku 10 menit. Jangan berikan kepada siapa pun, termasuk kurator.`);
  simpan();
}

export async function cekOtp(token, kode) {
  const { un } = await bukaUndangan(token);
  if (un.percobaan >= 5) throw new Galat('Terlalu banyak percobaan OTP. Undangan dikunci.');
  if (!un.otpHash || now() - un.otpAt > 10 * 60_000) throw new Galat('OTP kedaluwarsa. Kirim ulang kode.');
  if ((await sha256(String(kode).trim())) !== un.otpHash) { un.percobaan += 1; simpan(); throw new Galat(`OTP salah. Sisa percobaan ${5 - un.percobaan}.`); }
  un.otpLolos = now(); simpan();
  return true;
}

export async function konfirmasiPemasok(token, setuju, data = {}) {
  const { un } = await bukaUndangan(token);
  if (!un.otpLolos || now() - un.otpLolos > 30 * 60_000) throw new Galat('Verifikasi OTP dulu.');
  if (un.status === 'SELESAI') throw new Galat('Undangan ini sudah dipakai.');
  const c = cariCampaign(un.campaignId);
  const p = c.perkenalan.find((x) => x.id === un.perkenalanId);
  const kurator = user(c.kuratorId);
  if (un.jenis === 'PERKENALAN') {
    if (setuju) {
      for (const k of ['nib', 'namaUsaha', 'penanggungJawab', 'kapasitas', 'nomorSertifikat']) if (!String(data[k] ?? '').trim()) throw new Galat('Lengkapi data usaha dan nomor sertifikat halal.');
      if (!/^\d{13}$/.test(data.nib)) throw new Galat('NIB harus 13 digit angka.');
      const curang = un.tujuan === kurator?.email || data.penanggungJawab.trim().toLowerCase() === kurator?.nama.toLowerCase();
      if (curang) {
        p.status = 'DITOLAK_SISTEM'; un.status = 'SELESAI';
        db.s.laporanPengguna.push({ id: uid('ff_'), jenis: 'FRAUD_FLAG', at: now(), campaignId: c.id, userId: c.kuratorId, ket: 'Identitas pemasok cocok dengan kurator.' });
        beriTahu(internal('VERIFIKATOR'), 'FraudFlag: identitas pemasok = kurator', c.kode, '#/ops/verifikasi', 'tindakan');
        await audit('pemasok', 'FRAUD_FLAG', `campaign:${c.id}`);
        simpan();
        throw new Galat('Konfirmasi ditolak: identitas pemasok sama dengan kurator. Kasus ini diteruskan ke tim kepatuhan.');
      }
      p.data = { ...data, kapasitas: Number(data.kapasitas) };
      p.status = 'DIKONFIRMASI'; p.dikonfirmasiAt = now();
      p.sertifikat = validasiSertifikat(data.nomorSertifikat, c);
      if (p.sertifikat.status === 'MANUAL') beriTahu(internal('VERIFIKATOR'), 'Sertifikat perlu dicek manual', `${data.nomorSertifikat} (${c.kode})`, '#/ops/verifikasi', 'tindakan');
    } else { p.status = 'DITOLAK_PEMASOK'; }
  } else {
    if (!c.kontrak) throw new Galat('Draf kontrak tidak ditemukan.');
    c.kontrak.disetujuiPemasokAt = setuju ? now() : null; c.kontrak.status = setuju ? 'DISETUJUI_PEMASOK' : 'DITOLAK_PEMASOK';
  }
  un.status = 'SELESAI'; un.selesaiAt = now(); un.kanal = 'email'; un.ip = '127.0.0.1';
  beriTahu([c.kuratorId], setuju ? 'Pemasok mengonfirmasi' : 'Pemasok menolak', `${p.namaPemasok} · ${un.jenis === 'PERKENALAN' ? 'perkenalan' : 'draf kontrak'}`, `#/app/kerja/${c.id}`);
  await audit(`pemasok:${un.tujuan}`, setuju ? `PEMASOK_SETUJU_${un.jenis}` : `PEMASOK_TOLAK_${un.jenis}`, `campaign:${c.id}`, { kanal: 'email', ip: '127.0.0.1' });
  simpan();
}

/** Registri halal sandbox (pengganti API BPJPH). */
export const REGISTRI_HALAL = {
  ID00410000123450826: { pemilik: 'CV Sumber Pati Lampung', produk: ['tepung tapioka', 'pati singkong'], berlakuSampai: Date.UTC(2028, 2, 3) },
  ID31110000456780222: { pemilik: 'UD Tapioka Jaya', produk: ['tepung tapioka'], berlakuSampai: Date.UTC(2026, 7, 20) },
  ID00210000998870524: { pemilik: 'PT Gelatindo Halal', produk: ['gelatin sapi'], berlakuSampai: Date.UTC(2027, 10, 30) },
};
export function validasiSertifikat(nomor, c) {
  const r = REGISTRI_HALAL[String(nomor).trim().toUpperCase()];
  if (!r) return { nomor, status: 'MANUAL', sumber: 'Antrean verifikasi manual', at: now() };
  const berlaku = r.berlakuSampai > now();
  const bahan = (c.bahan ?? c.judul).toLowerCase();
  const cakup = r.produk.some((x) => bahan.includes(x) || x.includes(bahan));
  return { nomor, status: berlaku && cakup ? 'BERLAKU' : !berlaku ? 'KEDALUWARSA' : 'TIDAK_MENCAKUP', pemilik: r.pemilik, berlakuSampai: r.berlakuSampai, sumber: 'Registri BPJPH (sandbox)', at: now() };
}

export async function putuskanSertifikatManual(campaignId, perkenalanId, valid, catatan) {
  const u = wajibPeran('VERIFIKATOR');
  const c = cariCampaign(campaignId); const p = c.perkenalan.find((x) => x.id === perkenalanId);
  p.sertifikat = { ...p.sertifikat, status: valid ? 'BERLAKU' : 'TIDAK_VALID', sumber: `Verifikasi manual oleh ${u.nama}`, catatan, at: now() };
  await audit(u.id, 'SERTIFIKAT_MANUAL', `campaign:${c.id}`, { valid });
  if (c.status === 'DALAM_VERIFIKASI') await periksaPengajuan(c, u.id);
  simpan();
}

export async function buatDrafKontrak(id, data) {
  const u = wajibPeran('KURATOR');
  const c = cariCampaign(id);
  if (!c || c.kuratorId !== u.id || c.status !== 'DIKERJAKAN') throw new Galat('Draf kontrak hanya bisa dibuat saat campaign Anda dikerjakan.');
  const p = c.perkenalan.find((x) => x.id === data.perkenalanId && x.status === 'DIKONFIRMASI');
  if (!p) throw new Galat('Pilih pemasok yang sudah mengonfirmasi perkenalan.');
  if (!(Number(data.volume) > 0) || !(Number(data.harga) > 0)) throw new Galat('Isi volume dan harga per satuan.');
  c.kontrak = { perkenalanId: p.id, pemasok: p.namaPemasok, volume: Number(data.volume), satuan: c.satuan, harga: BigInt(Math.round(Number(data.harga))), periode: data.periode || '12 bulan',
    status: 'MENUNGGU_PEMASOK', dibuatAt: now(), ttdProdusenAt: null, disetujuiPemasokAt: null };
  await buatUndangan(c, p, 'KONTRAK');
  beriTahu(anggotaOrg(c.produsenOrgId), 'Draf kontrak pasokan perlu tanda tangan Anda', `${p.namaPemasok}, ${data.volume} ${c.satuan}`, `#/app/campaign/${c.id}`, 'tindakan');
  await audit(u.id, 'BUAT_DRAF_KONTRAK', `campaign:${c.id}`);
  simpan();
}

export async function tandatanganiKontrak(id, kode) {
  const u = wajibPeran('PRODUSEN'); wajibPemilikAdmin(u);
  const c = cariCampaign(id);
  if (!c || c.produsenOrgId !== u.orgId || !c.kontrak) throw new Galat('Kontrak tidak ditemukan.');
  await stepUp(u, kode);
  c.kontrak.ttdProdusenAt = now(); c.kontrak.ttdProdusenOleh = u.nama;
  c.dokumen.push({ id: uid('dok_'), jenis: 'Kontrak pasokan (e-sign sandbox)', nomor: `KTR/${c.kode}`, at: now() });
  beriTahu([c.kuratorId], 'Produsen menandatangani kontrak', c.kode, `#/app/kerja/${c.id}`);
  await audit(u.id, 'TTD_KONTRAK_PRODUSEN', `campaign:${c.id}`);
  simpan();
}

// ============ Prestasi dan verifikasi (FR-022, FR-029) ============
export function evaluasiKriteria(c) {
  const p = c.perkenalan.find((x) => x.id === c.kontrak?.perkenalanId) ?? c.perkenalan.find((x) => x.status === 'DIKONFIRMASI');
  return c.kriteria.map((k) => {
    switch (k.jenis) {
      case 'SERTIFIKAT': {
        const s = p?.sertifikat;
        if (!s) return { ...k, hasil: 'GAGAL', bukti: 'Belum ada sertifikat pemasok.' };
        if (s.status === 'MANUAL') return { ...k, hasil: 'MENUNGGU', bukti: `${s.nomor}: menunggu verifikasi manual` };
        return { ...k, hasil: s.status === 'BERLAKU' ? 'LOLOS' : 'GAGAL', bukti: `${s.nomor} · ${s.status === 'BERLAKU' ? `berlaku s.d. ${tgl(s.berlakuSampai)}` : s.status === 'KEDALUWARSA' ? `kedaluwarsa ${tgl(s.berlakuSampai)}` : s.status.replace('_', ' ').toLowerCase()} · ${s.sumber}` };
      }
      case 'VOLUME': {
        const kap = p?.data?.kapasitas ?? 0;
        return { ...k, hasil: kap >= k.nilai ? 'LOLOS' : 'GAGAL', bukti: `Kapasitas dinyatakan pemasok ${kap} ${k.satuan}/bulan, target ${k.nilai}`, terukur: { nilai: kap, target: k.nilai } };
      }
      case 'KONFIRMASI':
        return { ...k, hasil: p?.status === 'DIKONFIRMASI' ? 'LOLOS' : 'GAGAL', bukti: p?.dikonfirmasiAt ? `Dikonfirmasi ${tglJam(p.dikonfirmasiAt)} lewat OTP email` : 'Belum dikonfirmasi pemasok' };
      case 'KONTRAK': {
        const kt = c.kontrak;
        const ok = kt?.disetujuiPemasokAt && kt?.ttdProdusenAt;
        return { ...k, hasil: ok ? 'LOLOS' : 'GAGAL', bukti: !kt ? 'Belum ada draf kontrak' : `Pemasok: ${kt.disetujuiPemasokAt ? 'setuju' : 'belum'} · Tanda tangan produsen: ${kt.ttdProdusenAt ? 'ada' : 'belum'}` };
      }
      default: return { ...k, hasil: 'MENUNGGU', bukti: '' };
    }
  });
}

export async function ajukanPrestasi(id, catatan = '') {
  const u = wajibPeran('KURATOR');
  const c = cariCampaign(id);
  if (!c || c.kuratorId !== u.id) throw new Galat('Campaign tidak ditemukan.');
  pindah(c, 'ajukanPrestasi', { sebelumTenggat: now() <= tenggatEfektif(c) }, u.id);
  c.pengajuan.push({ id: uid('pj_'), at: now(), oleh: u.id, catatan, hasil: null, diperiksaAt: null });
  beriTahu(anggotaOrg(c.produsenOrgId), 'Prestasi diajukan', `${u.nama} mengajukan bukti untuk ${c.kode}. Sistem sedang memeriksa.`, `#/app/campaign/${c.id}`);
  await audit(u.id, 'AJUKAN_PRESTASI', `campaign:${c.id}`);
  await periksaPengajuan(c, 'sistem');
  simpan();
}

async function periksaPengajuan(c, oleh) {
  const pj = c.pengajuan.at(-1);
  const hasil = evaluasiKriteria(c);
  pj.hasil = hasil;
  if (hasil.some((h) => h.hasil === 'MENUNGGU')) { pj.menungguManual = true; return; }
  pj.diperiksaAt = now(); pj.diperiksaOleh = oleh;
  const pertama = !c.pertamaDiperiksa;
  const semuaLolos = hasil.every((h) => h.hasil === 'LOLOS');
  const efek = pindah(c, semuaLolos ? 'verifikasiLolos' : 'verifikasiGagal', { semuaLolos, pertama, sebelumTenggat: now() <= tenggatEfektif(c) }, oleh,
    semuaLolos ? 'Semua kriteria lolos' : `Gagal: ${hasil.filter((h) => h.hasil !== 'LOLOS').map((h) => h.label).join('; ')}`);
  c.pertamaDiperiksa = true;
  if (efek.includes('POSTING:AKUI_VERIFIKASI')) await posting(c, 'AKUI_VERIFIKASI');
  if (efek.includes('JADWAL_AUTO_ACCEPT')) {
    pj.autoAcceptAt = tambahHariKerja(now(), 3, libur());
    pj.pengingat = [tambahHariKerja(now(), 1, libur()), tambahHariKerja(now(), 2, libur())];
    beriTahu(anggotaOrg(c.produsenOrgId), 'Semua kriteria lolos: mohon konfirmasi', `Bila tidak ada tanggapan, prestasi diterima otomatis pada ${tglJam(pj.autoAcceptAt)} sesuai klausul akad.`, `#/app/campaign/${c.id}/prestasi`, 'tindakan');
    beriTahu([c.kuratorId], 'Semua kriteria lolos', `Menunggu konfirmasi produsen, paling lambat ${tglJam(pj.autoAcceptAt)}.`, `#/app/kerja/${c.id}`);
  } else if (c.status === 'DIKERJAKAN') {
    beriTahu([c.kuratorId], 'Ada kriteria yang belum terpenuhi', 'Perbaiki lalu ajukan ulang sebelum tenggat.', `#/app/kerja/${c.id}`, 'tindakan');
    beriTahu(anggotaOrg(c.produsenOrgId), 'Pengajuan belum memenuhi kriteria', 'Kurator masih bisa memperbaiki sebelum tenggat.', `#/app/campaign/${c.id}`);
  }
  if (efek.includes('POSTING:KEMBALI_JUL')) await selesaikanGagal(c, true);
  await audit(oleh, semuaLolos ? 'VERIFIKASI_LOLOS' : 'VERIFIKASI_GAGAL', `campaign:${c.id}`);
}

export async function terimaPrestasi(id, otomatis = false) {
  const c = cariCampaign(id);
  let aktor = 'sistem';
  if (!otomatis) { const u = wajibPeran('PRODUSEN'); if (c?.produsenOrgId !== u.orgId) throw new Galat('Campaign tidak ditemukan.'); aktor = u.id; }
  const sertifikatSegar = evaluasiKriteria(c).every((h) => h.hasil === 'LOLOS');
  pindah(c, otomatis ? 'batasKonfirmasiLewat' : 'diterima', { semuaLolos: sertifikatSegar, sertifikatSegar }, aktor, otomatis ? 'Diterima otomatis setelah 3 hari kerja' : 'Diterima produsen');
  await posting(c, 'CAIRKAN_JUL');
  c.selesaiAt = now();
  await prosesTransfer(c, 'PENCAIRAN', c.kuratorOrgId, c.akad.jul);
  await sapuUjrah(c, c.akad.ujrah);
  beriTahu([c.kuratorId], "Ju'l dicairkan", `${rp(c.akad.jul)} untuk ${c.kode}.`, `#/app/kerja/${c.id}`, 'dana');
  beriTahu(anggotaOrg(c.produsenOrgId), 'Campaign selesai', `Prestasi ${otomatis ? 'diterima otomatis' : 'diterima'}. Beri ulasan untuk kurator.`, `#/app/campaign/${c.id}`);
  await audit(aktor, otomatis ? 'AUTO_ACCEPT' : 'TERIMA_PRESTASI', `campaign:${c.id}`);
  simpan();
}

export async function tolakPrestasi(id, alasan) {
  const u = wajibPeran('PRODUSEN');
  const c = cariCampaign(id);
  if (!c || c.produsenOrgId !== u.orgId) throw new Galat('Campaign tidak ditemukan.');
  const isi = Object.entries(alasan ?? {}).filter(([, v]) => String(v).trim());
  pindah(c, 'ditolak', { alasanPerKriteria: isi.length > 0 }, u.id);
  c.jeda = now();
  const s = { id: uid('sg_'), campaignId: c.id, dibukaOleh: u.id, at: now(), alasan: isi.map(([k, v]) => ({ kriteriaId: k, alasan: v })), tahap: 'MEDIASI',
    mediasiSampai: tambahHariKerja(now(), 7, libur()), kronologi: [{ at: now(), oleh: u.nama, isi: 'Produsen menolak prestasi dan membuka sengketa.' }], keputusan: null };
  db.s.sengketa.push(s);
  c.sengketaId = s.id;
  beriTahu([c.kuratorId, ...internal('ADMIN')], 'Sengketa dibuka', `${c.kode}: dana terkunci dan tenggat dihentikan sementara.`, `#/app/sengketa/${s.id}`, 'tindakan');
  await audit(u.id, 'BUKA_SENGKETA', `campaign:${c.id}`, { alasan: s.alasan.length });
  simpan();
}

export async function tambahKronologi(sengketaId, isi) {
  const u = wajibLogin();
  const s = db.s.sengketa.find((x) => x.id === sengketaId);
  if (!s || !String(isi).trim()) throw new Galat('Tulis keterangan.');
  s.kronologi.push({ at: now(), oleh: u.nama, isi: String(isi).trim() });
  await audit(u.id, 'KRONOLOGI_SENGKETA', `sengketa:${s.id}`);
  simpan();
}

export async function mintaOpiniDps(sengketaId) {
  const u = wajibPeran('ADMIN');
  const s = db.s.sengketa.find((x) => x.id === sengketaId);
  s.tahap = 'OPINI_DPS';
  s.kronologi.push({ at: now(), oleh: u.nama, isi: 'Mediasi belum mencapai kesepakatan; diteruskan untuk opini DPS.' });
  beriTahu(internal('DPS'), 'Permintaan opini sengketa', cariCampaign(s.campaignId).kode, '#/dps', 'tindakan');
  await audit(u.id, 'MINTA_OPINI_DPS', `sengketa:${s.id}`);
  simpan();
}

export async function opiniDpsSengketa(sengketaId, isi) {
  const u = wajibPeran('DPS');
  const s = db.s.sengketa.find((x) => x.id === sengketaId);
  if (!String(isi).trim()) throw new Galat('Tulis opini.');
  s.opiniDps = { at: now(), oleh: u.nama, isi };
  s.tahap = 'MEDIASI';
  s.kronologi.push({ at: now(), oleh: `DPS · ${u.nama}`, isi });
  beriTahu(internal('ADMIN'), 'Opini DPS terbit', cariCampaign(s.campaignId).kode, '#/ops/sengketa');
  await audit(u.id, 'OPINI_DPS_SENGKETA', `sengketa:${s.id}`);
  simpan();
}

export async function putusSengketa(sengketaId, keputusan, catatan) {
  const u = wajibPeran('ADMIN');
  const s = db.s.sengketa.find((x) => x.id === sengketaId);
  const c = cariCampaign(s.campaignId);
  if (!String(catatan ?? '').trim()) throw new Galat('Tulis dasar putusan.');
  c.totalJeda = (c.totalJeda ?? 0) + (now() - c.jeda); c.jeda = null;
  pindah(c, 'putusan', { keputusan }, u.id, catatan);
  s.keputusan = { at: now(), oleh: u.nama, hasil: keputusan, catatan }; s.tahap = 'DIPUTUS';
  s.kronologi.push({ at: now(), oleh: u.nama, isi: `Putusan: ${keputusan}. ${catatan}` });
  if (keputusan === 'SELESAI') {
    await posting(c, 'CAIRKAN_JUL'); await prosesTransfer(c, 'PENCAIRAN', c.kuratorOrgId, c.akad.jul); await sapuUjrah(c, c.akad.ujrah);
  } else await selesaikanGagal(c, true);
  beriTahu([c.kuratorId, ...anggotaOrg(c.produsenOrgId)], 'Sengketa diputus', `${c.kode}: ${keputusan}.`, `#/app/sengketa/${s.id}`);
  await audit(u.id, 'PUTUS_SENGKETA', `sengketa:${s.id}`, { keputusan });
  simpan();
}

// ============ Pembatalan dan gagal (FR-023, FR-032, FR-032a) ============
export function tingkatProgres(c) {
  if (c.kontrak?.disetujuiPemasokAt) return 'DRAF_KONTRAK_DISETUJUI';
  if (c.perkenalan.some((p) => p.status === 'DIKONFIRMASI')) return 'PERKENALAN_TERKONFIRMASI';
  return 'TANPA_PERKENALAN';
}

export function pratinjauBatal(c) {
  const a = c.akad;
  if (c.status === 'TERBUKA') return { tingkat: null, alokasi: a.skenario.batalSebelumDiambil };
  const t = tingkatProgres(c);
  return { tingkat: t, alokasi: a.skenario.batalSetelahDiambil[t] };
}

export async function batalkanCampaign(id, kode) {
  const u = wajibPeran('PRODUSEN'); wajibPemilikAdmin(u);
  const c = cariCampaign(id);
  if (!c || c.produsenOrgId !== u.orgId) throw new Galat('Campaign tidak ditemukan.');
  if (c.status === 'DRAF' || c.status === 'MENUNGGU_DANA') {
    if (c.status === 'MENUNGGU_DANA' && c.va?.dibayar > 0n) throw new Galat('Setoran sebagian sudah masuk; hubungi tim keuangan.');
    c.riwayat.push({ at: now(), dari: c.status, ke: 'DIBATALKAN', event: 'hapusDraf', oleh: u.id }); c.status = 'DIBATALKAN';
    await audit(u.id, 'BATALKAN_DRAF', `campaign:${c.id}`); simpan(); return;
  }
  await stepUp(u, kode);
  const { tingkat, alokasi } = pratinjauBatal(c);
  const efek = pindah(c, 'batalkan', { adaDiperiksa: c.pertamaDiperiksa }, u.id, tingkat ? `Tingkat progres: ${tingkat}` : 'Sebelum diambil');
  if (efek.includes('POSTING:KOMPENSASI') && alokasi.kurator > 0n) {
    await posting(c, 'KOMPENSASI', alokasi.kurator);
    await prosesTransfer(c, 'PENCAIRAN', c.kuratorOrgId, alokasi.kurator);
  }
  c.kompensasi = { tingkat, jumlah: alokasi.kurator };
  await posting(c, 'KEMBALI_JUL', c.akad.jul - alokasi.kurator);
  await posting(c, 'KEMBALI_VERIFIKASI');
  await prosesTransfer(c, 'PENGEMBALIAN', c.produsenOrgId, alokasi.kembaliKeProdusen);
  await sapuUjrah(c, alokasi.platform);
  c.selesaiAt = now();
  if (c.kuratorId) beriTahu([c.kuratorId], 'Produsen membatalkan campaign', `Kompensasi Anda ${rp(alokasi.kurator)} (${tingkat}).`, `#/app/kerja/${c.id}`, 'dana');
  beriTahu(anggotaOrg(c.produsenOrgId), 'Campaign dibatalkan', `${rp(alokasi.kembaliKeProdusen)} dikembalikan ke rekening Anda.`, `#/app/campaign/${c.id}`, 'dana');
  await audit(u.id, 'BATALKAN_CAMPAIGN', `campaign:${c.id}`, { tingkat, kembali: alokasi.kembaliKeProdusen });
  simpan();
}

export async function kuratorMundur(id) {
  const u = wajibPeran('KURATOR');
  const c = cariCampaign(id);
  if (!c || c.kuratorId !== u.id) throw new Galat('Campaign tidak ditemukan.');
  const cukup = tenggatEfektif(c) - now() >= MIN_SISA_MUNDUR_HARI * HARI;
  const efek = pindah(c, 'kuratorMundur', { sisaWaktuCukup: cukup, adaDiperiksa: c.pertamaDiperiksa }, u.id);
  const kuratorLama = c.kuratorId;
  if (c.status === 'TERBUKA') { c.kuratorId = null; c.kuratorOrgId = null; c.perkenalan = []; c.kontrak = null; }
  if (efek.includes('POSTING:KEMBALI_JUL')) await selesaikanGagal(c, c.pertamaDiperiksa);
  beriTahu(anggotaOrg(c.produsenOrgId), 'Kurator mengundurkan diri', cukup ? 'Campaign dibuka kembali di Bursa.' : 'Sisa waktu tidak cukup; dana dikembalikan.', `#/app/campaign/${c.id}`);
  await audit(kuratorLama, 'KURATOR_MUNDUR', `campaign:${c.id}`);
  simpan();
}

/** Gagal: ju'l kembali 100%; komponen verifikasi kembali bila belum ada pengajuan diperiksa. */
async function selesaikanGagal(c, adaDiperiksa) {
  await posting(c, 'KEMBALI_JUL', c.akad.jul);
  let kembali = c.akad.jul, platform = c.akad.ujrah;
  if (!adaDiperiksa) { await posting(c, 'KEMBALI_VERIFIKASI'); kembali += c.akad.ujrahVerifikasi; platform = c.akad.ujrahEscrow; }
  await prosesTransfer(c, 'PENGEMBALIAN', c.produsenOrgId, kembali);
  await sapuUjrah(c, platform);
  c.selesaiAt = now();
  beriTahu(anggotaOrg(c.produsenOrgId), "Ju'l dikembalikan 100%", `${rp(kembali)} dikembalikan untuk ${c.kode}.`, `#/app/campaign/${c.id}`, 'dana');
  if (c.kuratorId) beriTahu([c.kuratorId], 'Campaign berakhir gagal', `${c.kode}: tenggat atau kriteria tidak terpenuhi.`, `#/app/kerja/${c.id}`);
}

async function sapuUjrah(c, jumlah) {
  if (jumlah <= 0n) return;
  await posting(c, 'SAPU_UJRAH', jumlah);
  db.s.bank.mutasi.push({ id: uid('mut_'), at: now(), jenis: 'KELUAR', jumlah, campaignId: c.id, ket: 'Pemindahan ujrah ke kas operasional' });
  db.s.bank.saldo -= jumlah;
}

// ============ Transfer idempoten (FR-024, FR-025) ============
async function prosesTransfer(c, jenis, orgId, jumlah, kunci = `${c.id}:${jenis}:${orgId}`) {
  if (jumlah <= 0n) return;
  const ada = db.s.transfer.find((t) => t.kunci === kunci && t.status !== 'GAGAL');
  if (ada) return ada; // idempoten
  const t = { id: uid('tf_'), kunci, campaignId: c.id, kode: c.kode, jenis, orgId, jumlah, status: 'DIPROSES', at: now(), riwayat: [{ at: now(), status: 'DIPROSES' }] };
  db.s.transfer.push(t);
  await coba(t);
  return t;
}

async function coba(t) {
  if (db.s.pencairanDihentikan) { t.catatan = 'Ditahan: rekonsiliasi menemukan selisih.'; return; }
  const o = org(t.orgId);
  if (db.s.simulasiTransferGagal || !o?.rekening) {
    t.status = 'GAGAL'; t.catatan = !o?.rekening ? 'Rekening tujuan belum diatur.' : 'Bank menolak (simulasi).';
    t.riwayat.push({ at: now(), status: 'GAGAL', catatan: t.catatan });
    beriTahu(internal('KEUANGAN'), 'Transfer gagal', `${t.kode} · ${rp(t.jumlah)} · ${t.catatan}`, '#/ops/keuangan', 'tindakan');
    return;
  }
  t.status = 'BERHASIL'; t.selesaiAt = now(); t.riwayat.push({ at: now(), status: 'BERHASIL' });
  t.tujuan = `${o.rekening.bank} ••${o.rekening.nomor.slice(-4)}`;
  const c = cariCampaign(t.campaignId);
  await posting(c, t.jenis === 'PENCAIRAN' ? 'TRANSFER_KURATOR' : 'TRANSFER_PRODUSEN', t.jumlah);
  db.s.bank.mutasi.push({ id: uid('mut_'), at: now(), jenis: 'KELUAR', jumlah: t.jumlah, campaignId: t.campaignId, ket: `${t.jenis === 'PENCAIRAN' ? 'Pencairan' : 'Pengembalian'} ke ${t.tujuan}` });
  db.s.bank.saldo -= t.jumlah;
}

export async function ulangiTransfer(id) {
  const u = wajibPeran('KEUANGAN');
  const t = db.s.transfer.find((x) => x.id === id);
  if (!t || !['GAGAL', 'DIPROSES'].includes(t.status)) throw new Galat('Transfer ini tidak perlu diulang.');
  t.status = 'DIPROSES'; t.riwayat.push({ at: now(), status: 'DIPROSES', catatan: `Diulang oleh ${u.nama}` });
  await coba(t);
  await audit(u.id, 'ULANGI_TRANSFER', `transfer:${t.id}`, { status: t.status });
  simpan();
}

export async function setSimulasiTransferGagal(nilai) { const u = wajibPeran('KEUANGAN', 'ADMIN'); db.s.simulasiTransferGagal = nilai; await audit(u.id, 'SIMULASI_TRANSFER_GAGAL', 'sistem', { nilai }); simpan(); }

export function saldoLedger() { return saldoAkun(db.s.jurnal); }

export async function rekonsiliasi(oleh = 'sistem') {
  const s = saldoLedger();
  const ledger = s['1100'] ?? 0n;
  const bank = db.s.bank.saldo;
  const r = { id: uid('rk_'), at: now(), saldoLedger: ledger, saldoBank: bank, selisih: bank - ledger, status: bank === ledger ? 'COCOK' : 'SELISIH', oleh };
  db.s.rekonsiliasi.push(r);
  if (r.status === 'SELISIH' && !db.s.pencairanDihentikan) {
    db.s.pencairanDihentikan = true;
    beriTahu([...internal('KEUANGAN'), ...internal('ADMIN')], 'Rekonsiliasi selisih: pencairan otomatis dihentikan', `Selisih ${rp(r.selisih)}.`, '#/ops/keuangan', 'tindakan');
  }
  await audit(oleh, 'REKONSILIASI', 'bank-escrow', { status: r.status, selisih: r.selisih });
  simpan();
  return r;
}

export async function suntikSelisih() {
  const u = wajibPeran('KEUANGAN');
  db.s.bank.mutasi.push({ id: uid('mut_'), at: now(), jenis: 'KELUAR', jumlah: 25_000n, ket: 'Biaya administrasi bank tak terduga (simulasi)' });
  db.s.bank.saldo -= 25_000n;
  await audit(u.id, 'SIMULASI_SELISIH', 'bank-escrow');
  simpan();
}

// ============ Maker-checker (FR-036) ============
export const JENIS_MC = { LANJUTKAN_PENCAIRAN: 'Lanjutkan pencairan otomatis', KOREKSI_JURNAL: 'Koreksi jurnal', BEKUKAN_AKUN: 'Bekukan akun', USUL_TARIF: 'Usulkan perubahan tarif ke DPS', PENCAIRAN_MANUAL: 'Pencairan manual' };

export async function ajukanMC(jenis, payload, alasan) {
  const u = wajibPeran('KEUANGAN', 'ADMIN');
  if (!String(alasan ?? '').trim()) throw new Galat('Tulis alasan pengajuan.');
  const r = { id: uid('mc_'), jenis, payload, alasan, diajukanOleh: u.id, namaPengaju: u.nama, at: now(), status: 'MENUNGGU' };
  db.s.makerChecker.push(r);
  beriTahu([...internal('KEUANGAN'), ...internal('ADMIN')].filter((x) => x !== u.id), 'Persetujuan dua orang diperlukan', JENIS_MC[jenis], '#/ops/keuangan', 'tindakan');
  await audit(u.id, 'AJUKAN_MC', `mc:${r.id}`, { jenis });
  simpan();
}

export async function putuskanMC(id, setuju, kode) {
  const u = wajibPeran('KEUANGAN', 'ADMIN');
  const r = db.s.makerChecker.find((x) => x.id === id);
  if (!r || r.status !== 'MENUNGGU') throw new Galat('Pengajuan tidak ditemukan.');
  if (r.diajukanOleh === u.id) throw new Galat('Pengaju tidak boleh menyetujui pengajuannya sendiri.');
  await stepUp(u, kode);
  r.status = setuju ? 'DISETUJUI' : 'DITOLAK'; r.diputusOleh = u.id; r.namaPemutus = u.nama; r.diputusAt = now();
  if (setuju) {
    if (r.jenis === 'LANJUTKAN_PENCAIRAN') {
      db.s.pencairanDihentikan = false;
      for (const t of db.s.transfer.filter((x) => x.status === 'DIPROSES')) await coba(t);
    } else if (r.jenis === 'BEKUKAN_AKUN') {
      const target = user(r.payload.userId); if (target) target.dibekukan = true;
      db.s.sesi.filter((s) => s.userId === r.payload.userId).forEach((s) => { s.dicabut = true; });
    } else if (r.jenis === 'KOREKSI_JURNAL') {
      const j = r.payload;
      db.s.jurnal.push({ id: uid('jr_'), at: now(), campaignId: null, kode: 'KOREKSI', event: 'KOREKSI', keterangan: j.keterangan,
        baris: [{ akun: j.debit, debit: BigInt(j.jumlah), kredit: 0n }, { akun: j.kredit, debit: 0n, kredit: BigInt(j.jumlah) }] });
    } else if (r.jenis === 'USUL_TARIF') {
      const v = Math.max(...db.s.dps.tarif.map((t) => t.versi)) + 1;
      db.s.dps.tarif.push({ ...tarifAktif(), versi: v, ujrahBps: Number(r.payload.ujrahBps), status: 'MENUNGGU_DPS', diusulkanAt: now(), disahkan: null });
      beriTahu(internal('DPS'), 'Usulan tarif menunggu pengesahan', `Ujrah ${Number(r.payload.ujrahBps) / 100}% (versi ${v}).`, '#/dps', 'tindakan');
    }
  }
  await audit(u.id, setuju ? 'SETUJUI_MC' : 'TOLAK_MC', `mc:${r.id}`, { jenis: r.jenis });
  simpan();
}

// ============ DPS (FR-037) ============
export async function sahkanDps(koleksi, versi, setuju, catatan) {
  const u = wajibPeran('DPS');
  const daftar = db.s.dps[koleksi];
  const item = daftar.find((x) => x.versi === versi && x.status === 'MENUNGGU_DPS');
  if (!item) throw new Galat('Tidak ada usulan yang menunggu.');
  if (!setuju && !String(catatan).trim()) throw new Galat('Tulis catatan penolakan.');
  if (setuju) daftar.filter((x) => x.status === 'AKTIF').forEach((x) => { x.status = 'DIGANTI'; });
  item.status = setuju ? 'AKTIF' : 'DITOLAK_DPS';
  item.disahkan = { oleh: u.nama, at: now(), catatan, nomor: `SK-DPS/${versi}/${new Date(now()).getUTCFullYear()}` };
  beriTahu([...internal('ADMIN')], setuju ? 'DPS mengesahkan usulan' : 'DPS menolak usulan', `${koleksi} versi ${versi}`, '#/ops/konfigurasi');
  await audit(u.id, setuju ? 'DPS_SAHKAN' : 'DPS_TOLAK', `${koleksi}:${versi}`, { catatan });
  simpan();
}

export async function ambilSampel(n = 3) {
  const u = wajibPeran('DPS');
  const kandidat = db.s.campaigns.filter((c) => c.akad);
  const pilih = [...kandidat].sort(() => Math.random() - 0.5).slice(0, n).map((c) => c.id);
  db.s.dps.sampel.push({ id: uid('smp_'), at: now(), oleh: u.nama, campaignIds: pilih });
  await audit(u.id, 'DPS_SAMPEL', 'dps', { jumlah: pilih.length });
  simpan();
}

export async function terbitkanOpini(judul, isi, sampelId) {
  const u = wajibPeran('DPS');
  if (!judul?.trim() || !isi?.trim()) throw new Galat('Isi judul dan isi opini.');
  db.s.dps.opini.push({ id: uid('op_'), at: now(), oleh: u.nama, judul, isi, sampelId, nomor: `OP-DPS/${db.s.dps.opini.length + 1}/${new Date(now()).getUTCFullYear()}` });
  await audit(u.id, 'DPS_OPINI', 'dps', { judul });
  simpan();
}

// ============ Pesan ruang kerja (FR-031) ============
export async function kirimPesan(id, teks, berkas) {
  const u = wajibLogin();
  const c = cariCampaign(id);
  const pihak = c && (c.produsenOrgId === u.orgId || c.kuratorId === u.id);
  if (!pihak) throw new Galat('Anda bukan pihak campaign ini.');
  if (!String(teks).trim() && !berkas) throw new Galat('Tulis pesan atau lampirkan berkas.');
  c.pesan.push({ id: uid('ps_'), at: now(), dari: u.id, nama: u.nama, teks: String(teks).trim(), berkas: berkas || null });
  const tujuan = c.produsenOrgId === u.orgId ? [c.kuratorId] : anggotaOrg(c.produsenOrgId);
  beriTahu(tujuan, `Pesan baru · ${c.kode}`, String(teks).slice(0, 80), c.produsenOrgId === u.orgId ? `#/app/kerja/${c.id}` : `#/app/campaign/${c.id}`, 'pesan');
  await audit(u.id, 'KIRIM_PESAN', `campaign:${c.id}`);
  simpan();
}

// ============ Ulasan dan level (FR-044) ============
export async function beriUlasan(id, rating, teks) {
  const u = wajibLogin();
  const c = cariCampaign(id);
  if (!c || !STATUS_AKHIR.includes(c.status) || !c.kuratorId) throw new Galat('Ulasan hanya setelah campaign berakhir.');
  const dariProdusen = c.produsenOrgId === u.orgId;
  if (!dariProdusen && c.kuratorId !== u.id) throw new Galat('Anda bukan pihak campaign ini.');
  if (db.s.ulasan.some((x) => x.campaignId === id && x.dariUser === u.id)) throw new Galat('Anda sudah memberi ulasan.');
  const r = Number(rating); if (!(r >= 1 && r <= 5)) throw new Galat('Pilih nilai 1 sampai 5.');
  const untukOrg = dariProdusen ? c.kuratorOrgId : c.produsenOrgId;
  db.s.ulasan.push({ id: uid('ul_'), campaignId: id, kode: c.kode, dariUser: u.id, namaDari: u.nama, untukOrg, rating: r, teks: String(teks ?? '').trim(), at: now(), konteks: c.status === 'SELESAI' ? 'Selesai' : 'Berakhir tanpa pencairan' });
  hitungLevel(untukOrg);
  await audit(u.id, 'ULASAN', `campaign:${id}`, { rating: r });
  simpan();
}

export function hitungLevel(orgId) {
  const o = org(orgId); if (!o || o.jenis !== 'KURATOR') return;
  const ul = db.s.ulasan.filter((x) => x.untukOrg === orgId);
  const rata = ul.length ? ul.reduce((s, x) => s + x.rating, 0) / ul.length : 0;
  const sukses = db.s.campaigns.filter((c) => c.kuratorOrgId === orgId && c.status === 'SELESAI').length + (o.suksesAwal ?? 0);
  o.rating = Math.round(rata * 10) / 10; o.ratingCount = ul.length + (o.ulasanAwal ?? 0);
  o.level = sukses >= 10 && rata >= 4.5 ? 'L3' : sukses >= 3 && rata >= 4 ? 'L2' : o.levelMin ?? 'L1';
}

export async function laporkanPengguna(targetUserId, alasan) {
  const u = wajibLogin();
  if (!String(alasan).trim()) throw new Galat('Tulis alasan laporan.');
  db.s.laporanPengguna.push({ id: uid('lp_'), jenis: 'LAPORAN', at: now(), dari: u.id, userId: targetUserId, ket: alasan });
  beriTahu(internal('ADMIN'), 'Laporan pengguna baru', alasan.slice(0, 80), '#/ops/pengguna', 'tindakan');
  await audit(u.id, 'LAPOR_PENGGUNA', `user:${targetUserId}`);
  simpan();
}

// ============ Privasi (FR-040) ============
export function eksporDataSaya() {
  const u = wajibLogin();
  const { hash, salt, totpRahasia, totpCalon, tokens, ...profil } = u;
  return JSON.stringify({ profil, organisasi: org(u.orgId), sesi: db.s.sesi.filter((s) => s.userId === u.id), notifikasi: db.s.notifikasi.filter((n) => n.userId === u.id) },
    (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
}
export async function mintaHapusData() {
  const u = wajibLogin();
  u.permintaanHapus = now();
  beriTahu(internal('ADMIN'), 'Permintaan penghapusan data', `${u.nama}. Data transaksi disimpan sesuai kewajiban retensi.`, '#/ops/pengguna', 'tindakan');
  await audit(u.id, 'MINTA_HAPUS_DATA', `user:${u.id}`);
  simpan();
}

// ============ Penjadwal: tenggat, VA, auto-accept, pengingat ============
export async function jalankanPenjadwal() {
  if (!db.s) return;
  let ubah = false;
  const t = now();
  for (const c of db.s.campaigns) {
    if (c.status === 'MENUNGGU_DANA' && c.va && c.va.kedaluwarsaAt < t && c.va.dibayar === 0n) {
      pindah(c, 'vaKedaluwarsa', {}, 'sistem', 'VA kedaluwarsa 24 jam'); ubah = true;
      beriTahu(anggotaOrg(c.produsenOrgId), 'VA kedaluwarsa', `${c.kode} kembali ke Draf. Setujui ulang untuk VA baru.`, `#/app/campaign/${c.id}`);
    }
    if (['TERBUKA', 'DIKERJAKAN'].includes(c.status)) {
      const sisa = tenggatEfektif(c) - t;
      c.pengingatTenggat ??= [];
      for (const [h, label] of [[3, 'H-3'], [1, 'H-1']]) {
        if (sisa <= h * HARI && sisa > 0 && !c.pengingatTenggat.includes(label)) {
          c.pengingatTenggat.push(label); ubah = true;
          beriTahu([c.kuratorId, ...anggotaOrg(c.produsenOrgId)].filter(Boolean), `Pengingat tenggat ${label}`, `${c.kode} berakhir ${tglJam(tenggatEfektif(c))}.`, `#/app/campaign/${c.id}`, 'pengingat');
        }
      }
      if (sisa < 0) {
        const efek = pindah(c, 'tenggatLewat', { adaDiperiksa: c.pertamaDiperiksa }, 'sistem', 'Tenggat lewat tanpa pengajuan yang diproses');
        if (efek.includes('POSTING:KEMBALI_JUL')) await selesaikanGagal(c, c.pertamaDiperiksa);
        await audit('sistem', 'TENGGAT_LEWAT', `campaign:${c.id}`); ubah = true;
      }
    }
    if (c.status === 'MENUNGGU_KONFIRMASI') {
      const pj = c.pengajuan.at(-1);
      pj.pengingatTerkirim ??= 0;
      while (pj.pengingatTerkirim < 2 && pj.pengingat[pj.pengingatTerkirim] <= t) {
        pj.pengingatTerkirim += 1; ubah = true;
        beriTahu(anggotaOrg(c.produsenOrgId), `Pengingat hari kerja ke-${pj.pengingatTerkirim}: konfirmasi prestasi`, `Diterima otomatis ${tglJam(pj.autoAcceptAt)} bila tidak ditanggapi.`, `#/app/campaign/${c.id}/prestasi`, 'pengingat');
      }
      if (pj.autoAcceptAt <= t) {
        try { await terimaPrestasi(c.id, true); } catch (e) {
          if (!pj.autoGagalDicatat) { pj.autoGagalDicatat = true; beriTahu(internal('VERIFIKATOR'), 'Penerimaan otomatis tertahan', `${c.kode}: ${e.message}`, '#/ops/campaign', 'tindakan'); }
        }
        ubah = true;
      }
    }
  }
  for (const s of db.s.sengketa) {
    if (s.tahap === 'MEDIASI' && s.mediasiSampai < t && !s.eskalasiOtomatis) {
      s.eskalasiOtomatis = true; s.kronologi.push({ at: t, oleh: 'sistem', isi: 'Batas mediasi 7 hari kerja lewat; perlu putusan atau opini DPS.' }); ubah = true;
      beriTahu(internal('ADMIN'), 'Batas mediasi lewat', cariCampaign(s.campaignId).kode, '#/ops/sengketa', 'tindakan');
    }
  }
  // Rekonsiliasi harian: sekali per tanggal WIB.
  const hariIni = new Date(t + 7 * JAM).toISOString().slice(0, 10);
  if (db.s.rekonHarianTerakhir !== hariIni && db.s.jurnal.length) { db.s.rekonHarianTerakhir = hariIni; await rekonsiliasi('sistem'); ubah = true; }
  if (ubah) simpan();
}

export { TINGKAT, org as cariOrg, user as cariUser, tarifAktif, kompAktif };
