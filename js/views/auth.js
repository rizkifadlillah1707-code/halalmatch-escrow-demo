import { daftarRute, FORM, AKSI, MASUKAN, BERANDA_PERAN } from '../main.js';
import { html, raw, rp, tglJam } from '../util.js';
import { ikon, catatan } from '../ui.js';
import { db, penggunaAktif } from '../store.js';
import * as L from '../layanan.js';
import { AKUN_CONTOH, SANDI_CONTOH } from '../seed.js';

const lanjutKe = (q, u) => (q.lanjut && q.lanjut.startsWith('#/') ? q.lanjut : BERANDA_PERAN[u.peran]);

function masuk({ q }) {
  const u = penggunaAktif();
  if (u) return { alih: BERANDA_PERAN[u.peran] };
  return html`<div class="auth"><div>
    <div class="kartu">
      <h1>Masuk</h1><p class="sub">Belum punya akun? <a href="#/daftar">Daftar</a></p>
      <form class="form" data-form="masuk" novalidate>
        <label class="isian"><span>Email</span><input name="email" type="email" autocomplete="username" required></label>
        <label class="isian"><span>Kata sandi</span><input name="sandi" type="password" autocomplete="current-password" required></label>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><label class="cek"><input type="checkbox" name="ingat" value="1"><span>Ingat perangkat ini</span></label><a href="#/lupa-sandi">Lupa kata sandi?</a></div>
        <input type="hidden" name="lanjut" value="${q.lanjut ?? ''}">
        <p class="galat" data-galat role="alert"></p>
        <button class="tombol" type="submit">Masuk</button>
        <p class="pemisah">atau</p>
        <a class="tombol kedua" href="#/oauth-google${q.lanjut ? `?lanjut=${encodeURIComponent(q.lanjut)}` : ''}">Masuk dengan Google <span class="lencana-sandbox">sandbox</span></a>
      </form>
    </div>
    <section class="kartu akun-contoh" aria-labelledby="h-contoh"><h2 id="h-contoh">Akun contoh (sintetis)</h2>
      <p class="redup" style="margin-bottom:8px">Kata sandi semua akun: <span class="mono">${SANDI_CONTOH}</span>. Kode dua langkah ada di <a href="#/autentikator">Autentikator sandbox</a>.</p>
      <div class="tabel-wadah"><table><tbody>${AKUN_CONTOH.map((a) => html`<tr><td><button class="tombol teks kecil" data-aksi="isi-akun" data-email="${a.email}" style="padding:0">${a.email}</button></td><td class="redup">${a.ket}</td></tr>`)}</tbody></table></div>
    </section>
  </div></div>`;
}
AKSI['isi-akun'] = (d) => {
  const f = document.querySelector('form[data-form="masuk"]');
  f.email.value = d.email; f.sandi.value = SANDI_CONTOH; f.sandi.focus();
  return { tanpaRender: true };
};
FORM.masuk = async (d) => {
  const r = await L.masuk(d.email, d.sandi, d.ingat === '1');
  if (r.perlu2fa) return { ke: `#/2fa?tiket=${r.tiket}${d.lanjut ? `&lanjut=${encodeURIComponent(d.lanjut)}` : ''}` };
  return { ke: lanjutKe({ lanjut: d.lanjut }, r.user), pesan: `Selamat datang, ${r.user.nama}.` };
};

function duaLangkah({ q }) {
  return html`<div class="auth"><div class="kartu">
    <h1>Verifikasi dua langkah</h1><p class="sub">Masukkan 6 digit dari aplikasi autentikator. Untuk prototipe, buka <a href="#/autentikator" target="_blank" rel="noopener">Autentikator sandbox</a>.</p>
    <form class="form" data-form="2fa"><input type="hidden" name="tiket" value="${q.tiket ?? ''}"><input type="hidden" name="lanjut" value="${q.lanjut ?? ''}">
      <label class="isian"><span>Kode 6 digit</span><input name="kode" inputmode="numeric" autocomplete="one-time-code" pattern="\\d{6}" maxlength="6" required class="angka" style="text-align:left;letter-spacing:.3em;font-size:1.25rem"></label>
      <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Verifikasi</button></form>
  </div></div>`;
}
FORM['2fa'] = async (d) => { const u = await L.masuk2fa(d.tiket, d.kode); return { ke: lanjutKe({ lanjut: d.lanjut }, u), pesan: `Selamat datang, ${u.nama}.` }; };

function daftar() {
  return html`<div class="auth"><div class="kartu" style="width:min(520px,100%)">
    <h1>Daftar</h1><p class="sub">Sudah punya akun? <a href="#/masuk">Masuk</a></p>
    <form class="form" data-form="daftar" novalidate data-masukan="daftar">
      <fieldset class="isian" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:6px">Saya mendaftar sebagai</legend>
        <div class="pilihan-seg"><label><input type="radio" name="peran" value="PRODUSEN" checked>Produsen</label><label><input type="radio" name="peran" value="KURATOR">Kurator</label><label><input type="radio" name="peran" value="PEMASOK">Pemasok</label></div></fieldset>
      <label class="isian"><span>Nama lengkap</span><input name="nama" autocomplete="name" required></label>
      <label class="isian" data-org><span>Nama badan usaha</span><input name="namaOrg" autocomplete="organization"><small>Kurator perorangan tidak perlu mengisi.</small></label>
      <label class="isian"><span>Email kerja</span><input name="email" type="email" autocomplete="email" required></label>
      <label class="isian"><span>Kata sandi</span><input name="sandi" type="password" autocomplete="new-password" minlength="10" required aria-describedby="sandi-ket"><small id="sandi-ket">Minimal 10 karakter dan tidak termasuk sandi yang pernah bocor.</small></label>
      <label class="cek"><input type="checkbox" name="setuju" value="1"><span>Saya menyetujui <a href="#/syarat-layanan" target="_blank" rel="noopener">Syarat Layanan v1</a> dan <a href="#/kebijakan-privasi" target="_blank" rel="noopener">Kebijakan Privasi v1</a>.</span></label>
      <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Buat akun</button>
    </form></div></div>`;
}
MASUKAN.daftar = (form) => { const k = form.querySelector('input[name=peran]:checked')?.value === 'KURATOR'; form.querySelector('[data-org]').hidden = k; };
FORM.daftar = async (d) => {
  const u = await L.daftar({ ...d, setuju: d.setuju === '1' });
  return { ke: `#/terdaftar?email=${encodeURIComponent(u.email)}` };
};

function terdaftar({ q }) {
  return html`<div class="auth"><div class="kartu"><h1>Cek email Anda</h1>
    <p class="sub">Tautan verifikasi dikirim ke <span class="mono">${q.email}</span>. Pada prototipe, email masuk ke Kotak surat sandbox.</p>
    <a class="tombol" href="#/kotak-surat?ke=${encodeURIComponent(q.email ?? '')}">${ikon('surat')}Buka kotak surat sandbox</a></div></div>`;
}

async function verifikasiEmail({ p }) {
  try {
    await L.verifikasiEmail(p.token);
    return html`<div class="auth"><div class="kartu"><h1>Email terverifikasi</h1><p class="sub">Silakan masuk, lalu lengkapi verifikasi organisasi agar dapat bertransaksi.</p><a class="tombol" href="#/masuk">Masuk</a></div></div>`;
  } catch (e) {
    return html`<div class="auth"><div class="kartu"><h1>Verifikasi gagal</h1>${catatan('gagal', e.message)}<a class="tombol kedua" href="#/masuk">Ke halaman masuk</a></div></div>`;
  }
}

function lupa() {
  return html`<div class="auth"><div class="kartu"><h1>Lupa kata sandi</h1><p class="sub">Kami kirim tautan sekali pakai yang berlaku 30 menit.</p>
    <form class="form" data-form="lupa"><label class="isian"><span>Email</span><input name="email" type="email" required autocomplete="email"></label>
    <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Kirim tautan</button></form></div></div>`;
}
FORM.lupa = async (d) => { await L.lupaSandi(d.email); return { ke: `#/terkirim?email=${encodeURIComponent(d.email)}` }; };
function terkirim({ q }) {
  return html`<div class="auth"><div class="kartu"><h1>Periksa email</h1><p class="sub">Bila <span class="mono">${q.email}</span> terdaftar, tautan atur ulang sudah dikirim.</p><a class="tombol kedua" href="#/kotak-surat?ke=${encodeURIComponent(q.email ?? '')}">${ikon('surat')}Kotak surat sandbox</a></div></div>`;
}

function reset({ p }) {
  return html`<div class="auth"><div class="kartu"><h1>Atur ulang kata sandi</h1><p class="sub">Semua sesi lain akan dikeluarkan.</p>
    <form class="form" data-form="reset"><input type="hidden" name="token" value="${p.token}">
      <label class="isian"><span>Kata sandi baru</span><input name="sandi" type="password" minlength="10" required autocomplete="new-password"></label>
      <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Simpan kata sandi</button></form></div></div>`;
}
FORM.reset = async (d) => { await L.resetSandi(d.token, d.sandi); return { ke: '#/masuk', pesan: 'Kata sandi diperbarui. Silakan masuk.' }; };

function google({ q }) {
  return html`<div class="auth"><div class="kartu"><h1>Masuk dengan Google</h1><p class="sub"><span class="lencana-sandbox">Sandbox OAuth</span> Pada produksi Anda diarahkan ke halaman Google. Di prototipe, tulis alamat Google yang sudah terdaftar.</p>
    <form class="form" data-form="google"><input type="hidden" name="lanjut" value="${q.lanjut ?? ''}"><label class="isian"><span>Akun Google</span><input name="email" type="email" required autocomplete="email"></label>
    <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Lanjutkan</button></form></div></div>`;
}
FORM.google = async (d) => {
  const r = await L.masukGoogle(d.email);
  if (r.perlu2fa) return { ke: `#/2fa?tiket=${r.tiket}` };
  return { ke: lanjutKe({ lanjut: d.lanjut }, r.user) };
};

// ---------- Undangan pemasok tanpa akun (FR-028a) ----------
async function undangan({ p }) {
  let info;
  try { info = await L.bukaUndangan(p.token); } catch (e) {
    return html`<div class="auth"><div class="kartu"><h1>Undangan tidak dapat dibuka</h1>${catatan('gagal', e.message)}</div></div>`;
  }
  const { un, ringkas } = info;
  if (un.status === 'SELESAI') return html`<div class="auth"><div class="kartu"><h1>Terima kasih</h1>${catatan('ok', `Tanggapan Anda tercatat ${tglJam(un.selesaiAt)}.`, 'cek')}</div></div>`;
  const lolosOtp = Boolean(un.otpLolos);
  const k = ringkas.kontrak;
  return html`<div class="auth"><div class="kartu" style="width:min(560px,100%)">
    <h1>${un.jenis === 'PERKENALAN' ? 'Konfirmasi perkenalan' : 'Persetujuan draf kontrak'}</h1>
    <p class="sub">${ringkas.produsen} mencari <b>${ringkas.kuantitas} ${ringkas.satuan} ${ringkas.bahan}</b> lewat HalalMatch Escrow. Tautan ini hanya untuk <span class="mono">${un.tujuan}</span> dan berlaku sampai ${tglJam(un.kedaluwarsaAt)}.</p>
    ${!lolosOtp ? html`<form class="form" data-form="otp" data-wadah><input type="hidden" name="token" value="${p.token}">
        <p>Langkah 1: verifikasi bahwa Anda pemilik alamat email ini.</p>
        <button class="tombol kedua" type="button" data-aksi="kirim-otp" data-token="${p.token}">${ikon('surat')}${un.otpHash ? 'Kirim ulang kode' : 'Kirim kode OTP ke email'}</button>
        ${un.otpHash ? html`<label class="isian"><span>Kode OTP 6 digit</span><input name="kode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required style="letter-spacing:.3em;font-size:1.25rem"><small>Berlaku 10 menit, maksimal 5 percobaan. Kode ada di <a href="#/kotak-surat?ke=${encodeURIComponent(un.tujuan)}" target="_blank" rel="noopener">Kotak surat sandbox</a>.</small></label><button class="tombol" type="submit">Verifikasi kode</button>` : ''}
        <p class="galat" data-galat role="alert"></p></form>`
    : un.jenis === 'PERKENALAN' ? html`<form class="form" data-form="konfirmasi-pemasok"><input type="hidden" name="token" value="${p.token}">
        <p>Langkah 2: isi data usaha Anda. Data ini dipakai untuk memverifikasi sertifikat halal ke registri.</p>
        <div class="baris-isian"><label class="isian"><span>Nama usaha</span><input name="namaUsaha" value="${ringkas.pemasok}" required></label><label class="isian"><span>NIB (13 digit)</span><input name="nib" inputmode="numeric" maxlength="13" required></label></div>
        <div class="baris-isian"><label class="isian"><span>Penanggung jawab</span><input name="penanggungJawab" required></label><label class="isian"><span>Kapasitas pasok (${ringkas.satuan}/bulan)</span><input name="kapasitas" type="number" min="0" step="0.1" required></label></div>
        <label class="isian"><span>Nomor sertifikat halal BPJPH</span><input name="nomorSertifikat" required class="mono" placeholder="ID00410000123450826"><small>Contoh sandbox: ID00410000123450826 (berlaku), ID31110000456780222 (kedaluwarsa).</small></label>
        <p class="galat" data-galat role="alert"></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="tombol" type="submit" name="setuju" value="1">Konfirmasi perkenalan</button><button class="tombol bahaya" type="submit" name="setuju" value="0" formnovalidate>Saya tidak mengenal pihak ini</button></div></form>`
    : html`<form class="form" data-form="konfirmasi-pemasok"><input type="hidden" name="token" value="${p.token}">
        <div class="kartu" style="background:var(--ground)"><dl class="dl"><dt>Pemasok</dt><dd>${k.pemasok}</dd><dt>Volume</dt><dd>${k.volume} ${k.satuan} per bulan</dd><dt>Harga</dt><dd class="mono">${rp(k.harga)} per ${k.satuan}</dd><dt>Periode</dt><dd>${k.periode}</dd></dl></div>
        <p class="galat" data-galat role="alert"></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="tombol" type="submit" name="setuju" value="1">Setujui draf kontrak</button><button class="tombol bahaya" type="submit" name="setuju" value="0" formnovalidate>Tolak</button></div></form>`}
  </div></div>`;
}
AKSI['kirim-otp'] = async (d) => { await L.kirimOtp(d.token); return { pesan: 'Kode OTP dikirim ke email (kotak surat sandbox).' }; };
FORM.otp = async (d) => { await L.cekOtp(d.token, d.kode); return { pesan: 'Kode benar.' }; };
FORM['konfirmasi-pemasok'] = async (d, _f, tombol) => {
  const setuju = tombol?.value === '1';
  await L.konfirmasiPemasok(d.token, setuju, d);
  return { pesan: setuju ? 'Terima kasih, konfirmasi tercatat.' : 'Penolakan tercatat.' };
};

daftarRute([
  { pola: '/masuk', tampil: masuk, akses: 'tamu', judul: 'Masuk' },
  { pola: '/2fa', tampil: duaLangkah, akses: 'tamu', judul: 'Verifikasi dua langkah' },
  { pola: '/daftar', tampil: daftar, akses: 'tamu', judul: 'Daftar' },
  { pola: '/terdaftar', tampil: terdaftar, akses: 'tamu', judul: 'Cek email' },
  { pola: '/verifikasi-email/:token', tampil: verifikasiEmail, akses: 'tamu', judul: 'Verifikasi email' },
  { pola: '/lupa-sandi', tampil: lupa, akses: 'tamu', judul: 'Lupa kata sandi' },
  { pola: '/terkirim', tampil: terkirim, akses: 'tamu', judul: 'Periksa email' },
  { pola: '/reset-sandi/:token', tampil: reset, akses: 'tamu', judul: 'Atur ulang kata sandi' },
  { pola: '/oauth-google', tampil: google, akses: 'tamu', judul: 'Masuk dengan Google' },
  { pola: '/undangan/:token', tampil: undangan, akses: 'tamu', judul: 'Undangan pemasok' },
]);
export { raw, db };
