// Penyimpanan status prototipe di localStorage. Dua ruang terpisah: 'utama' dan 'demo'
// (Mode Demo terisolasi, FR-042). BigInt diserialisasi sebagai {$b:"..."}.
import { uid } from './util.js';
import { sha256 } from './keamanan.js';

const KUNCI = { utama: 'hm-escrow:utama:v1', demo: 'hm-escrow:demo:v1' };
const KUNCI_RUANG = 'hm-escrow:ruang';
const KUNCI_SESI = 'hm-escrow:sesi'; // sessionStorage: id sesi per ruang

const replacer = (_k, v) => (typeof v === 'bigint' ? { $b: v.toString() } : v);
const reviver = (_k, v) => (v && typeof v === 'object' && typeof v.$b === 'string' && Object.keys(v).length === 1 ? BigInt(v.$b) : v);

export const db = { ruang: 'utama', s: null, pendengar: new Set() };

export function kosong() {
  return {
    versi: 1, jam: { offset: 0, tetap: null }, users: [], sesi: [], orgs: [], campaigns: [], undangan: [],
    jurnal: [], transfer: [], notifikasi: [], surat: [], audit: [], sengketa: [], makerChecker: [],
    rekonsiliasi: [], bank: { saldo: 0n, mutasi: [] }, ulasan: [], tersimpan: {}, pesan: [],
    dps: { tarif: [], kebijakan: [], templatAkad: [], templatKriteria: [], opini: [], sampel: [] },
    libur: ['2026-12-24', '2026-12-25'], pencairanDihentikan: false, laporanPengguna: [], urutKode: 40,
  };
}

export function muat(ruang = localStorage.getItem(KUNCI_RUANG) || 'utama') {
  db.ruang = ruang === 'demo' ? 'demo' : 'utama';
  const t = localStorage.getItem(KUNCI[db.ruang]);
  db.s = t ? JSON.parse(t, reviver) : null;
  return db.s;
}

export function simpan() {
  localStorage.setItem(KUNCI[db.ruang], JSON.stringify(db.s, replacer));
  localStorage.setItem(KUNCI_RUANG, db.ruang);
  for (const f of db.pendengar) f();
}

export function gantiRuang(ruang) { localStorage.setItem(KUNCI_RUANG, ruang); return muat(ruang); }
export function hapusRuang(ruang) { localStorage.removeItem(KUNCI[ruang]); sessionStorage.removeItem(`${KUNCI_SESI}:${ruang}`); }

// ---------- Jam: nyata + offset, atau jam demo tetap yang dapat dimajukan ----------
export function now() {
  const j = db.s?.jam ?? { offset: 0, tetap: null };
  return j.tetap != null ? j.tetap : Date.now() + j.offset;
}
export function majukanJam(ms) {
  if (db.s.jam.tetap != null) db.s.jam.tetap += ms; else db.s.jam.offset += ms;
}

// ---------- Sesi ----------
export function sesiId() { return sessionStorage.getItem(`${KUNCI_SESI}:${db.ruang}`) || localStorage.getItem(`${KUNCI_SESI}:${db.ruang}`); }
export function setSesi(id, ingat) {
  sessionStorage.setItem(`${KUNCI_SESI}:${db.ruang}`, id);
  if (ingat) localStorage.setItem(`${KUNCI_SESI}:${db.ruang}`, id);
}
export function hapusSesiLokal() { sessionStorage.removeItem(`${KUNCI_SESI}:${db.ruang}`); localStorage.removeItem(`${KUNCI_SESI}:${db.ruang}`); }

export function penggunaAktif() {
  const id = sesiId();
  if (!id || !db.s) return null;
  const ses = db.s.sesi.find((x) => x.id === id && !x.dicabut);
  if (!ses) return null;
  return db.s.users.find((u) => u.id === ses.userId) ?? null;
}

// ---------- Jejak audit berantai hash (FR-041) ----------
export async function audit(aktor, aksi, objek, detail = {}) {
  const prev = db.s.audit.at(-1)?.hash ?? '0'.repeat(64);
  const e = { id: uid('au_'), at: now(), aktor: aktor ?? 'sistem', aksi, objek, detail };
  e.hash = await sha256(prev + JSON.stringify(e, replacer));
  e.prev = prev;
  db.s.audit.push(e);
}
export async function verifikasiRantaiAudit() {
  let prev = '0'.repeat(64);
  for (const e of db.s.audit) {
    const { hash, prev: p, ...isi } = e;
    if (p !== prev) return { utuh: false, id: e.id };
    if (await sha256(prev + JSON.stringify(isi, replacer)) !== hash) return { utuh: false, id: e.id };
    prev = hash;
  }
  return { utuh: true, jumlah: db.s.audit.length };
}

// ---------- Notifikasi dan kotak surat sandbox (FR-039) ----------
export function beriTahu(userIds, judul, isi, link = '', kategori = 'status') {
  for (const userId of [].concat(userIds).filter(Boolean)) {
    db.s.notifikasi.push({ id: uid('nt_'), userId, at: now(), judul, isi, link, kategori, dibaca: false });
    const u = db.s.users.find((x) => x.id === userId);
    if (u) kirimSurat(u.email, judul, isi, link);
  }
}
export function kirimSurat(ke, subjek, isi, link = '') {
  db.s.surat.push({ id: uid('sr_'), at: now(), ke, subjek, isi, link });
}

export const anggotaOrg = (orgId) => db.s.users.filter((u) => u.orgId === orgId).map((u) => u.id);
export const internal = (peran) => db.s.users.filter((u) => u.peran === peran).map((u) => u.id);
