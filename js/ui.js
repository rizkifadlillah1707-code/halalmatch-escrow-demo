// Komponen tampilan bersama: ikon, kerangka, Neraca dana, jalur akad, lencana.
import { html, raw, rp, tglJam, esc } from './util.js';
import { STATUS, JALUR_UTAMA } from './domain/mesin.js';
import { db, now, penggunaAktif } from './store.js';

const P = {
  beranda: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  kampanye: '<path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5z"/><path d="M4 7.5 12 11l8-3.5M12 11v9"/>',
  kalkulator: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M14 11h2M8 15h2M14 15h2M8 18.5h2M14 18.5h2"/>',
  neraca: '<path d="M12 4v16M6 20h12M5 8h14"/><path d="M5 8 2.5 14h5zM19 8l-2.5 6h5z"/><path d="M2.5 14a2.5 2 0 0 0 5 0M16.5 14a2.5 2 0 0 0 5 0"/>',
  bursa: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  kerja: '<rect x="3.5" y="7" width="17" height="12.5" rx="1.5"/><path d="M9 7V5h6v2M3.5 12.5h17"/>',
  pemasok: '<path d="M3 19.5V9l6 3.5V9l6 3.5V5h6v14.5z"/><path d="M7 16h2M12 16h2M17 16h1"/>',
  transaksi: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  sengketa: '<path d="M12 3.5 21 19.5H3z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  lonceng: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  organisasi: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.3"/><path d="M15.5 14.4A4.5 4.5 0 0 1 21 19"/>',
  perisai: '<path d="M12 3.5 19 6v5.5c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  keluar: '<path d="M14 4.5H5.5v15H14M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5"/>',
  cek: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  silang: '<path d="M6 6l12 12M18 6 6 18"/>',
  jam: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  dokumen: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5M9 12.5h7M9 16h7"/>',
  buku: '<path d="M4.5 5.5h6a2 2 0 0 1 2 2v12a1.5 1.5 0 0 0-1.5-1.5h-6.5z"/><path d="M19.5 5.5h-6a2 2 0 0 0-1 .3M19.5 5.5V18H13"/>',
  grafik: '<path d="M4 20V4M4 20h16"/><path d="m7.5 15 4-4.5 3 2.5 5-6"/>',
  setel: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"/>',
  pengguna: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  jejak: '<path d="M5 4.5h14v15H5z"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.7v.2"/>',
  surat: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="m4 6.5 8 6.5 8-6.5"/>',
  kunci: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  panah: '<path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  putar: '<path d="M4.5 12a7.5 7.5 0 0 1 13-5.1L20 9.5M20 4.5v5h-5M19.5 12a7.5 7.5 0 0 1-13 5.1L4 14.5M4 19.5v-5h5"/>',
  bintang: '<path d="m12 3.8 2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.5l-5.1 2.7L8 13.6 3.8 9.7l5.7-.7z"/>',
};
export const ikon = (n, label) => raw(`<svg class="ikon" viewBox="0 0 24 24" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${P[n] ?? ''}</svg>`);

export const LOGO = raw(`<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#f0b323"/><path d="M16 7v18M9 25h14M8 11h16" stroke="#1e3440" stroke-width="2.2" stroke-linecap="round"/><path d="M8 11l-3 7h6zM24 11l-3 7h6z" fill="#1e3440"/></svg>`);

export const status = (s) => html`<span class="status st-${s}">${STATUS[s] ?? s}</span>`;

export function catatan(jenis, isi, namaIkon = 'info') {
  return html`<div class="catatan ${jenis}" role="${jenis === 'gagal' ? 'alert' : 'status'}">${ikon(namaIkon)}<div>${isi}</div></div>`;
}

export function kosong(judul, isi, aksi = '') { return html`<div class="kosong"><b>${judul}</b>${isi}${aksi ? html`<div style="margin-top:12px">${aksi}</div>` : ''}</div>`; }

/** Neraca dana: Bruto − Tara = Neto, dengan balok proporsional. */
export function neraca(a, { judul = 'Neraca dana', animasi = false, rumus = true, kop = null } = {}) {
  const pct = (x) => (Number(x) / Number(a.totalSetoran) * 100).toFixed(2);
  return html`<div class="slip" data-neraca>
    ${kop ? html`<div class="kop"><span>${kop[0]}</span><span>${kop[1]}</span></div>` : ''}
    ${judul ? html`<h2 class="label" style="margin-bottom:10px">${judul}</h2>` : ''}
    <div class="baris" tabindex="0" data-seg="tot" data-rumus="Ju'l + ujrah yang disetor produsen ke VA escrow"><span class="nama">Bruto setoran</span><span class="titik"></span><span class="nilai">${rp(a.totalSetoran)}</span></div>
    <div class="baris" tabindex="0" data-seg="ujr" data-rumus="Ujrah = ju'l × 5% dibulatkan setengah ke atas (wakalah bil ujrah)"><span class="nama">Tara ujrah</span><span class="titik"></span><span class="nilai">${rp(-a.ujrah)}</span></div>
    <div class="baris" tabindex="0" data-seg="esc" data-rumus="Komponen escrow = ujrah − komponen verifikasi; hak platform saat campaign tayang" style="padding-left:18px"><span class="tanda seg-esc"></span><span class="nama redup">komponen escrow</span><span class="titik"></span><span class="nilai redup">${rp(a.ujrahEscrow)}</span></div>
    <div class="baris" tabindex="0" data-seg="ver" data-rumus="Komponen verifikasi = ⌊ujrah ÷ 2⌋; hak platform saat pengajuan pertama diperiksa, kembali bila tidak pernah ada" style="padding-left:18px"><span class="tanda seg-ver"></span><span class="nama redup">komponen verifikasi</span><span class="titik"></span><span class="nilai redup">${rp(a.ujrahVerifikasi)}</span></div>
    <div class="baris neto" tabindex="0" data-seg="jul" data-rumus="Ju'l (imbalan ju'alah) dibayar ke kurator hanya setelah semua kriteria prestasi lolos"><span class="tanda seg-jul"></span><span class="nama">Neto ju'l</span><span class="titik"></span><span class="nilai">${rp(a.jul)}</span></div>
    <div class="balok ${animasi ? 'animasi' : ''}" aria-hidden="true"><i data-seg="jul" class="seg-jul" style="width:${pct(a.jul)}%"></i><i data-seg="esc" class="seg-esc" style="width:${pct(a.ujrahEscrow)}%"></i><i data-seg="ver" class="seg-ver" style="width:${pct(a.ujrahVerifikasi)}%"></i></div>
    <div class="legenda"><span><i class="seg-jul"></i>Ju'l tertahan</span><span><i class="seg-esc"></i>Ujrah escrow</span><span><i class="seg-ver"></i>Ujrah verifikasi</span></div>
    ${rumus ? html`<p class="ket-rumus" data-ket-rumus aria-live="polite">Arahkan atau fokus ke baris untuk melihat rumusnya.</p>` : ''}
  </div>`;
}

/** Tabel alokasi per skenario (FR-009). */
export function tabelSkenario(a, sorot) {
  const s = a.skenario;
  const rows = [
    ['berhasil', 'Berhasil: prestasi diterima', s.berhasil],
    ['gagalSetelahPengajuan', 'Gagal setelah pengajuan diperiksa', s.gagalSetelahPengajuan],
    ['gagalTanpaPengajuan', 'Gagal tanpa pengajuan', s.gagalTanpaPengajuan],
    ['batalSebelumDiambil', 'Dibatalkan sebelum diambil', s.batalSebelumDiambil],
    ['b0', 'Dibatalkan setelah diambil, tanpa perkenalan', s.batalSetelahDiambil.TANPA_PERKENALAN],
    ['b1', 'Dibatalkan setelah perkenalan terkonfirmasi (10%)', s.batalSetelahDiambil.PERKENALAN_TERKONFIRMASI],
    ['b2', 'Dibatalkan setelah draf kontrak disetujui (20%)', s.batalSetelahDiambil.DRAF_KONTRAK_DISETUJUI],
  ];
  return html`<div class="tabel-wadah"><table class="skenario">
    <thead><tr><th>Skenario</th><th class="n">Kurator</th><th class="n">Platform</th><th class="n">Kembali ke produsen</th><th class="n">Biaya bersih produsen</th></tr></thead>
    <tbody>${rows.map(([k, l, x]) => html`<tr ${sorot === k ? raw('style="background:var(--kuning-bg)"') : ''}><td>${l}</td><td class="n">${rp(x.kurator)}</td><td class="n">${rp(x.platform)}</td><td class="n">${rp(x.kembaliKeProdusen)}</td><td class="n">${rp(x.biayaBersihProdusen)}</td></tr>`)}</tbody>
  </table></div>`;
}

export function tabelAliran(a) {
  return html`<div class="tabel-wadah"><table>
    <thead><tr><th>Tahap</th><th>Akad</th><th>Dari</th><th>Ke</th><th class="n">Jumlah</th></tr></thead>
    <tbody>${a.aliranDana.map((x) => html`<tr><td>${x.tahap}</td><td>${x.akad}</td><td>${x.dari}</td><td>${x.ke}</td><td class="n">${rp(x.jumlah)}</td></tr>`)}</tbody>
  </table></div>`;
}

export function jalur(c) {
  const gagal = ['GAGAL_DIKEMBALIKAN', 'DIBATALKAN'].includes(c.status);
  const sengketa = c.status === 'SENGKETA';
  const sampai = gagal || sengketa ? JALUR_UTAMA.indexOf(c.riwayat.filter((r) => JALUR_UTAMA.includes(r.dari)).at(-1)?.dari ?? 'DRAF') : JALUR_UTAMA.indexOf(c.status);
  return html`<ol class="jalur" aria-label="Jalur akad">${JALUR_UTAMA.map((s, i) => {
    const k = i < sampai || (c.status === 'SELESAI' && i === sampai) ? 'lewat' : i === sampai ? (gagal || sengketa ? 'gagal' : 'kini') : '';
    return html`<li class="${k}" ${k === 'kini' ? raw('aria-current="step"') : ''}>${STATUS[s]}</li>`;
  })}</ol>
  ${gagal || sengketa ? html`<p class="cabang">${status(c.status)} <span>dari tahap ${STATUS[JALUR_UTAMA[sampai]]}</span></p>` : ''}`;
}

export function kepala(judul, { ket, kode, aksi } = {}) {
  return html`<header class="kepala"><div><h1>${judul}${kode ? html` <span class="kode">${kode}</span>` : ''}</h1>${ket ? html`<p class="ket">${ket}</p>` : ''}</div>${aksi ? html`<div class="aksi">${aksi}</div>` : ''}</header>`;
}

export function toast(pesan, jenis = '') {
  let w = document.querySelector('.toast-wadah');
  if (!w) { w = document.createElement('div'); w.className = 'toast-wadah'; w.setAttribute('role', 'status'); w.setAttribute('aria-live', 'polite'); document.body.append(w); }
  const t = document.createElement('div'); t.className = `toast ${jenis}`; t.textContent = pesan; w.append(t);
  setTimeout(() => t.remove(), 4200);
}

export function pitaDemo() {
  if (db.ruang !== 'demo') return '';
  const u = penggunaAktif();
  return html`<div class="pita-demo" role="region" aria-label="Kontrol Mode Demo">
    <span>DEMO · data sintetis, uang tidak nyata</span>
    <span class="jam" aria-live="polite">${tglJam(now())}</span>
    <div class="isi">
      <span class="redup" style="color:var(--ink)">${u ? `Masuk sebagai ${u.nama}` : 'Belum masuk'}</span>
      <button class="tombol kedua kecil" data-aksi="majukan" data-ms="3600000">+1 jam</button>
      <button class="tombol kedua kecil" data-aksi="majukan" data-ms="86400000">+1 hari</button>
      <button class="tombol kedua kecil" data-aksi="majukan-tenggat">Ke lewat tenggat</button>
      <a class="tombol kedua kecil" href="#/demo">Panduan &amp; peran</a>
      <button class="tombol kecil" data-aksi="keluar-demo">Keluar demo</button>
    </div>
  </div>`;
}

export const pilihPeran = (u) => ({ PRODUSEN: 'Produsen', KURATOR: 'Kurator', PEMASOK: 'Pemasok', VERIFIKATOR: 'Verifikator', KEUANGAN: 'Keuangan', ADMIN: 'Admin', DPS: 'DPS' }[u?.peran] ?? '');
