// Kriptografi sisi peramban untuk prototipe: hash sandi PBKDF2 dan TOTP RFC 6238.
// Produksi memakai Argon2id di server (plan.md); ini hanya agar sandi tidak tersimpan polos.
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function hashSandi(sandi, saltHex) {
  const salt = saltHex ?? hex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(sandi), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 120_000 }, key, 256);
  return { salt, hash: hex(bits) };
}

export async function cocokSandi(sandi, salt, hash) {
  const r = await hashSandi(sandi, salt);
  let beda = 0;
  for (let i = 0; i < hash.length; i++) beda |= r.hash.charCodeAt(i) ^ hash.charCodeAt(i);
  return beda === 0 && r.hash.length === hash.length;
}

/** Daftar kecil sandi bocor umum (produksi: cek k-anonymity ke layanan breach). */
const BOCOR = new Set(['password123', '1234567890', 'qwertyuiop', 'password1234', 'indonesia123', 'bismillah123', 'admin12345', '12345678910', 'iloveyou123', 'katasandi123']);
export function cekKebijakanSandi(s) {
  if (s.length < 10) return 'Kata sandi minimal 10 karakter.';
  if (BOCOR.has(s.toLowerCase())) return 'Kata sandi ini ada di daftar sandi yang pernah bocor. Pilih yang lain.';
  return null;
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function rahasiaBaru() {
  const a = crypto.getRandomValues(new Uint8Array(20));
  let bits = '', out = '';
  for (const b of a) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32ke(s) {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}

export async function totp(rahasia, waktuMs, langkah = 30) {
  const ctr = Math.floor(waktuMs / 1000 / langkah);
  const msg = new ArrayBuffer(8);
  new DataView(msg).setUint32(4, ctr >>> 0);
  new DataView(msg).setUint32(0, Math.floor(ctr / 2 ** 32));
  const key = await crypto.subtle.importKey('raw', b32ke(rahasia), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = sig[19] & 0xf;
  const code = ((sig[o] & 0x7f) << 24 | sig[o + 1] << 16 | sig[o + 2] << 8 | sig[o + 3]) % 1_000_000;
  return String(code).padStart(6, '0');
}

/** Terima kode dalam jendela ±1 langkah. Memakai jam asli, bukan jam demo. */
export async function cekTotp(rahasia, kode) {
  const now = Date.now();
  for (const d of [0, -30_000, 30_000]) if (await totp(rahasia, now + d) === String(kode).trim()) return true;
  return false;
}

export async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }

export function otp6() {
  const a = crypto.getRandomValues(new Uint32Array(1));
  return String(a[0] % 1_000_000).padStart(6, '0');
}
