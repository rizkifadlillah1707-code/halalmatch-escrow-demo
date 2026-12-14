// Titik masuk: router hash, kerangka per area, delegasi aksi dan formulir.
import { db, muat, simpan, penggunaAktif, now } from './store.js';
import { html, raw, esc } from './util.js';
import { ikon, LOGO, toast, pitaDemo, pilihPeran } from './ui.js';
import { Galat, jalankanPenjadwal } from './layanan.js';
import { seedUtama } from './seed.js';

export const RUTE = [];
export const AKSI = {};
export const FORM = {};
export const MASUKAN = {};
export function daftarRute(list) { RUTE.push(...list); }

const NAV = {
  PRODUSEN: [['Kerja', [['#/app', 'beranda', 'Beranda'], ['#/app/campaign', 'kampanye', 'Campaign saya'], ['#/simulasi', 'kalkulator', 'Kalkulator akad'], ['#/app/transaksi', 'transaksi', 'Escrow & transaksi']]],
    ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/organisasi', 'organisasi', 'Organisasi & rekening'], ['#/app/onboarding', 'perisai', 'Verifikasi KYB'], ['#/app/akun/keamanan', 'kunci', 'Keamanan & privasi']]]],
  KURATOR: [['Kerja', [['#/app', 'beranda', 'Beranda'], ['#/app/bursa', 'bursa', 'Bursa campaign'], ['#/app/kerja', 'kerja', 'Pekerjaan saya'], ['#/app/transaksi', 'transaksi', 'Imbalan & transaksi'], ['#/simulasi', 'kalkulator', 'Kalkulator akad']]],
    ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/organisasi', 'organisasi', 'Profil & rekening'], ['#/app/onboarding', 'perisai', 'Verifikasi KYC'], ['#/app/akun/keamanan', 'kunci', 'Keamanan & privasi']]]],
  PEMASOK: [['Kerja', [['#/app', 'beranda', 'Beranda'], ['#/app/pemasok', 'pemasok', 'Perkenalan & kontrak']]],
    ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/organisasi', 'organisasi', 'Organisasi'], ['#/app/onboarding', 'perisai', 'Verifikasi KYB'], ['#/app/akun/keamanan', 'kunci', 'Keamanan & privasi']]]],
  VERIFIKATOR: [['Operasional', [['#/ops/verifikasi', 'perisai', 'Antrean verifikasi'], ['#/ops/campaign', 'kampanye', 'Semua campaign']]], ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/akun/keamanan', 'kunci', 'Keamanan']]]],
  KEUANGAN: [['Keuangan', [['#/ops/keuangan', 'buku', 'Buku besar & transfer'], ['#/ops/laporan', 'grafik', 'Laporan'], ['#/ops/campaign', 'kampanye', 'Semua campaign']]], ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/akun/keamanan', 'kunci', 'Keamanan']]]],
  ADMIN: [['Operasional', [['#/ops/campaign', 'kampanye', 'Campaign'], ['#/ops/sengketa', 'sengketa', 'Sengketa'], ['#/ops/verifikasi', 'perisai', 'Verifikasi'], ['#/ops/pengguna', 'pengguna', 'Pengguna'], ['#/ops/keuangan', 'buku', 'Keuangan']]],
    ['Tata kelola', [['#/ops/konfigurasi', 'setel', 'Konfigurasi'], ['#/ops/laporan', 'grafik', 'Laporan'], ['#/ops/audit', 'jejak', 'Jejak audit']]], ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/akun/keamanan', 'kunci', 'Keamanan']]]],
  DPS: [['Pengawasan', [['#/dps', 'perisai', 'Portal DPS'], ['#/ops/laporan', 'grafik', 'Laporan']]], ['Akun', [['#/app/notifikasi', 'lonceng', 'Notifikasi'], ['#/app/akun/keamanan', 'kunci', 'Keamanan']]]],
};
export const BERANDA_PERAN = { PRODUSEN: '#/app', KURATOR: '#/app', PEMASOK: '#/app', VERIFIKATOR: '#/ops/verifikasi', KEUANGAN: '#/ops/keuangan', ADMIN: '#/ops/campaign', DPS: '#/dps' };

function rangkaApp(u, isi, jalurAktif) {
  const belum = db.s.notifikasi.filter((n) => n.userId === u.id && !n.dibaca).length;
  const orgN = db.s.orgs.find((o) => o.id === u.orgId);
  const aktif = (href) => {
    const h = href.slice(1);
    if (h === '/app') return jalurAktif === '/app';
    return jalurAktif === h || jalurAktif.startsWith(`${h}/`);
  };
  return html`${pitaDemo()}<div class="kerangka">
    <aside class="rel" id="rel">
      <div class="atas-hp"><a class="merek" href="${BERANDA_PERAN[u.peran]}">${LOGO}<span>HalalMatch<small>Escrow ju'alah</small></span></a>
        <button class="tombol kecil menu-hp" data-aksi="menu" aria-expanded="false" aria-controls="rel">${ikon('menu')}<span class="sr">Menu</span></button></div>
      <div class="siapa"><b>${u.nama}</b><span>${pilihPeran(u)} · ${orgN?.nama ?? ''}</span></div>
      <nav aria-label="Navigasi utama">${NAV[u.peran].map(([grup, items]) => html`<h2>${grup}</h2>${items.map(([href, ik, label]) => html`<a href="${href}" ${aktif(href) ? raw('aria-current="page"') : ''}>${ikon(ik)}<span>${label}</span>${href === '#/app/notifikasi' && belum ? html`<span class="hitung" aria-label="${belum} belum dibaca">${belum}</span>` : ''}</a>`)}`)}
        <h2>Sandbox</h2><a href="#/kotak-surat">${ikon('surat')}<span>Kotak surat</span></a><a href="#/autentikator">${ikon('jam')}<span>Autentikator</span></a>
      </nav>
      <div class="bawah"><button class="tombol" data-aksi="keluar">${ikon('keluar')}Keluar</button></div>
    </aside>
    <main class="utama" id="isi" tabindex="-1">${isi}</main>
  </div>`;
}

function rangkaPublik(isi, jalurAktif) {
  const u = penggunaAktif();
  const nav = [['#/', 'Beranda'], ['#/cara-kerja', 'Cara kerja'], ['#/akad', 'Akad'], ['#/simulasi', 'Simulasi'], ['#/faq', 'FAQ'], ['#/demo', 'Mode Demo']];
  return html`${pitaDemo()}<header class="atas"><div class="dalam">
    <a class="merek" href="#/">${LOGO}<span>HalalMatch Escrow<small>Pencarian pemasok halal berbasis ju'alah</small></span></a>
    <nav aria-label="Navigasi publik">${nav.map(([h, l]) => html`<a href="${h}" ${(jalurAktif === h.slice(1) || (h === '#/' && jalurAktif === '/')) ? raw('aria-current="page"') : ''}>${l}</a>`)}</nav>
    <div class="kanan">${u ? html`<a class="tombol utama-aksi" href="${BERANDA_PERAN[u.peran]}">Buka aplikasi</a>` : html`<a class="tombol kedua" href="#/masuk">Masuk</a><a class="tombol utama-aksi" href="#/daftar">Daftar</a>`}</div>
  </div></header>
  <main id="isi" tabindex="-1">${isi}</main>
  <footer class="kaki"><div class="dalam"><span>Prototipe tugas Teknologi Keuangan Syariah. Semua data sintetis; integrasi bank, BPJPH, dan e-sign berupa sandbox.</span>
    <nav aria-label="Tautan kaki"><a href="#/syarat-layanan">Syarat layanan</a><a href="#/kebijakan-privasi">Kebijakan privasi</a><a href="#/kotak-surat">Kotak surat sandbox</a><a href="#/autentikator">Autentikator sandbox</a><a href="#/tentang">Tentang tim</a></nav></div></footer>`;
}

function cocokkan(jalurNya) {
  for (const r of RUTE) {
    const nama = [];
    const re = new RegExp(`^${r.pola.replace(/:(\w+)/g, (_, n) => { nama.push(n); return '([^/]+)'; })}$`);
    const m = jalurNya.match(re);
    if (m) return { r, p: Object.fromEntries(nama.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

let jalurSebelum = null;
export async function render() {
  const [jalurNya, qs] = (location.hash.slice(1) || '/').split('?');
  const q = Object.fromEntries(new URLSearchParams(qs ?? ''));
  const app = document.getElementById('app');
  const hit = cocokkan(jalurNya);
  const u = penggunaAktif();
  if (!hit) { app.innerHTML = String(rangkaPublik(html`<div class="isi-publik"><h1>Halaman tidak ditemukan</h1><p class="redup" style="margin-top:8px">Periksa alamatnya, atau kembali ke <a href="#/">beranda</a>.</p></div>`, jalurNya)); return; }
  const { r, p } = hit;
  if (r.akses && r.akses !== 'tamu') {
    if (!u) { location.hash = `#/masuk?lanjut=${encodeURIComponent(location.hash)}`; return; }
    if (r.akses !== 'login' && !r.akses.includes(u.peran)) {
      app.innerHTML = String(rangkaApp(u, html`<h1>Halaman tidak ditemukan</h1><p class="redup" style="margin-top:8px">Halaman ini tidak tersedia untuk peran Anda.</p>`, jalurNya));
      return;
    }
  }
  let isi;
  try { isi = await r.tampil({ p, q, u }); } catch (e) {
    console.error(e);
    isi = html`<h1>Terjadi kesalahan</h1><p class="galat" style="margin-top:12px">${e.message}</p>`;
  }
  if (isi && isi.alih) { location.hash = isi.alih; return; }
  const rangka = r.rangka ?? (r.akses && r.akses !== 'tamu' ? 'app' : 'publik');
  app.innerHTML = String(rangka === 'app' && u ? rangkaApp(u, isi, jalurNya) : rangka === 'polos' ? html`${pitaDemo()}${isi}` : rangkaPublik(isi, jalurNya));
  document.title = `${r.judul ?? 'HalalMatch Escrow'} · HalalMatch Escrow`;
  if (jalurSebelum !== jalurNya) { document.getElementById('isi')?.focus({ preventScroll: true }); window.scrollTo(0, 0); }
  jalurSebelum = jalurNya;
  r.setelah?.(app, { p, q, u });
  pasangRumus(app);
}

/** Interaksi khas: rumus di bawah Neraca dana mengikuti baris yang disorot. */
function pasangRumus(root) {
  root.querySelectorAll('[data-neraca]').forEach((n) => {
    const ket = n.querySelector('[data-ket-rumus]');
    if (!ket) return;
    const set = (e) => { const b = e.target.closest('.baris'); if (b?.dataset.rumus) ket.textContent = b.dataset.rumus; };
    n.addEventListener('mouseover', set); n.addEventListener('focusin', set);
  });
}

async function jalankan(fn, tombol, wadahGalat) {
  if (tombol) { tombol.setAttribute('aria-busy', 'true'); tombol.disabled = true; }
  if (wadahGalat) wadahGalat.textContent = '';
  try {
    const hasil = await fn();
    if (hasil?.pesan) toast(hasil.pesan);
    if (hasil?.ke) { if (location.hash === hasil.ke) await render(); else location.hash = hasil.ke; } else if (!hasil?.tanpaRender) await render();
  } catch (e) {
    if (!(e instanceof Galat)) console.error(e);
    const pesan = e instanceof Galat ? e.message : `Terjadi kesalahan tak terduga: ${e.message}`;
    if (wadahGalat && document.contains(wadahGalat)) { wadahGalat.textContent = pesan; wadahGalat.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else toast(pesan, 'gagal');
  } finally {
    if (tombol && document.contains(tombol)) { tombol.removeAttribute('aria-busy'); tombol.disabled = false; }
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-aksi]');
  if (!el) return;
  const f = AKSI[el.dataset.aksi];
  if (!f) return;
  e.preventDefault();
  jalankan(() => f(el.dataset, el), el, el.closest('form, [data-wadah]')?.querySelector('[data-galat]'));
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) { if (e.target.matches('form[data-masukan]')) e.preventDefault(); return; }
  e.preventDefault();
  const f = FORM[form.dataset.form];
  if (!f) return;
  const data = Object.fromEntries(new FormData(form));
  form.querySelectorAll('input[type=checkbox]').forEach((c) => { if (!c.checked && !(c.name in data)) data[c.name] = ''; });
  jalankan(() => f(data, form, e.submitter), e.submitter ?? form.querySelector('[type=submit]'), form.querySelector('[data-galat]'));
});

document.addEventListener('input', (e) => {
  const form = e.target.closest('[data-masukan]');
  if (form) MASUKAN[form.dataset.masukan]?.(form, e.target);
});
document.addEventListener('change', (e) => {
  const form = e.target.closest('[data-masukan]');
  if (form && (e.target.type === 'radio' || e.target.tagName === 'SELECT' || e.target.type === 'checkbox')) MASUKAN[form.dataset.masukan]?.(form, e.target);
});

AKSI.menu = (_d, el) => { const rel = document.getElementById('rel'); const buka = rel.classList.toggle('terbuka'); el.setAttribute('aria-expanded', String(buka)); return { tanpaRender: true }; };

async function mulai() {
  await import('./views/publik.js');
  await import('./views/auth.js');
  await import('./views/app.js');
  await import('./views/ops.js');
  await import('./views/demo.js');
  muat();
  if (!db.s?.disiapkan) {
    document.getElementById('app').innerHTML = String(html`<div class="auth"><div class="kartu" role="status"><h1>Menyiapkan data contoh</h1><p class="sub">Membuat akun sintetis, tarif yang disahkan DPS (simulasi), dan riwayat campaign. Hanya sekali di peramban ini.</p></div></div>`);
    if (db.ruang === 'demo') { const { seedDemo } = await import('./seed.js'); db.s = null; await seedDemo('berhasil'); }
    else { db.s = null; await seedUtama(); }
  }
  await jalankanPenjadwal();
  window.addEventListener('hashchange', render);
  window.addEventListener('storage', () => { muat(db.ruang); render(); });
  await render();
  setInterval(async () => { if (db.ruang === 'utama') { const n = db.s.notifikasi.length; await jalankanPenjadwal(); if (db.s.notifikasi.length !== n) render(); } }, 30_000);
}

window.__hm = { db, now, simpan };
mulai();
export { raw, esc };
