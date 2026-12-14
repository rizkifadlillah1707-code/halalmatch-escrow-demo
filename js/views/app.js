import { daftarRute, FORM, AKSI, MASUKAN } from '../main.js';
import { html, raw, rp, tgl, tglJam, hariTgl, sisaWaktu, keInputWaktu, dariInputWaktu, bacaRupiah, angka } from '../util.js';
import { ikon, neraca, tabelSkenario, jalur, kepala, status, catatan, kosong, toast } from '../ui.js';
import { db, now, simpan, penggunaAktif } from '../store.js';
import { STATUS, STATUS_AKHIR } from '../domain/mesin.js';
import { saldoAkun, AKUN } from '../domain/ledger.js';
import { ErrorAkad } from '../domain/akad.js';
import * as L from '../layanan.js';

const P = 'PRODUSEN', K = 'KURATOR', S = 'PEMASOK';
const orgDari = (u) => L.cariOrg(u.orgId);
const AKTIF = ['MENUNGGU_DANA', 'TERBUKA', 'DIKERJAKAN', 'DALAM_VERIFIKASI', 'MENUNGGU_KONFIRMASI'];
const TINGKAT_LABEL = { TANPA_PERKENALAN: 'Belum ada perkenalan terkonfirmasi (0%)', PERKENALAN_TERKONFIRMASI: 'Perkenalan dikonfirmasi pemasok (10%)', DRAF_KONTRAK_DISETUJUI: 'Draf kontrak disetujui pemasok (20%)' };

const bintangRating = (n) => html`<span class="bintang" role="img" aria-label="Nilai ${n} dari 5">${Array.from({ length: 5 }, (_, i) => raw(`<span class="${i < n ? 'isi' : ''}">${ikon('bintang')}</span>`))}</span>`;

export function danaCampaign(c) {
  const s = saldoAkun(db.s.jurnal.filter((j) => j.campaignId === c.id));
  const tf = db.s.transfer.filter((t) => t.campaignId === c.id);
  const sum = (jenis, st = 'BERHASIL') => tf.filter((t) => t.jenis === jenis && t.status === st).reduce((a, t) => a + t.jumlah, 0n);
  return { terkunci: s['1100'] ?? 0n, dicairkan: sum('PENCAIRAN'), dikembalikan: sum('PENGEMBALIAN'), ujrah: s['4100'] ?? 0n, tertunda: tf.filter((t) => t.status !== 'BERHASIL') };
}

function kartuDana(c) {
  if (!c.akad) return '';
  const d = danaCampaign(c);
  return html`<section class="kartu"><h2>Dana escrow</h2>
    <div class="slip">
      <div class="baris"><span class="nama">Terkunci di bank mitra</span><span class="titik"></span><span class="nilai">${rp(d.terkunci)}</span></div>
      <div class="baris"><span class="nama">Dicairkan ke kurator</span><span class="titik"></span><span class="nilai">${rp(d.dicairkan)}</span></div>
      <div class="baris"><span class="nama">Dikembalikan ke produsen</span><span class="titik"></span><span class="nilai">${rp(d.dikembalikan)}</span></div>
      <div class="baris"><span class="nama">Ujrah diakui platform</span><span class="titik"></span><span class="nilai">${rp(d.ujrah)}</span></div>
    </div>
    ${d.tertunda.length ? catatan('tunggu', html`${d.tertunda.length} transfer belum berhasil: ${d.tertunda.map((t) => `${t.jenis.toLowerCase()} ${rp(t.jumlah)} (${t.status.toLowerCase()})`).join(', ')}. Tim keuangan menindaklanjuti.`, 'jam') : ''}
    ${c.va && c.status === 'MENUNGGU_DANA' ? html`<dl class="dl" style="margin-top:12px"><dt>VA</dt><dd class="mono">${c.va.nomor}</dd><dt>Bank</dt><dd>${c.va.bank}</dd><dt>Batas bayar</dt><dd>${tglJam(c.va.kedaluwarsaAt)}</dd></dl>` : ''}
  </section>`;
}

function kartuTenggat(c) {
  if (!c.tenggatAt) return '';
  const t = L.tenggatEfektif(c);
  const aktif = ['TERBUKA', 'DIKERJAKAN', 'DALAM_VERIFIKASI'].includes(c.status);
  return html`<section class="kartu"><h2>Tenggat</h2><p class="mono" style="font-size:1.125rem;font-weight:700">${tglJam(t)}</p>
    ${aktif ? html`<p class="redup">Sisa ${sisaWaktu(t - now())}</p>` : ''}${c.jeda ? html`<p class="status tunggu" style="margin-top:6px">Dihentikan sementara karena sengketa</p>` : ''}
    ${c.totalJeda ? html`<p class="redup">Diperpanjang ${sisaWaktu(c.totalJeda)} karena sengketa.</p>` : ''}</section>`;
}

function tiketCampaign(c, href) {
  const o = L.cariOrg(c.produsenOrgId);
  return html`<a class="tiket" href="${href}"><div><div class="judul">${c.judul ?? 'Draf tanpa judul'}</div>
    <div class="meta"><span class="mono">${c.kode}</span>${status(c.status)}<span>${o?.nama}</span>${c.tenggatAt ? html`<span class="ikon-teks">${ikon('jam')}Tenggat ${tglJam(L.tenggatEfektif(c))}</span>` : ''}</div></div>
    <div class="uang">${c.akad ? rp(c.akad.jul) : '–'}<small>${c.akad ? "ju'l terkunci" : 'belum diakadkan'}</small></div></a>`;
}

const bannerKyb = (u) => {
  const o = orgDari(u);
  if (!o || o.kyb.status === 'TERVERIFIKASI') return '';
  const teks = { BELUM: 'Lengkapi verifikasi organisasi agar dapat membuat atau mengambil campaign.', DITINJAU: 'Pengajuan verifikasi sedang ditinjau tim HalalMatch (target 2 hari kerja).', DITOLAK: `Verifikasi ditolak: ${o.kyb.catatan}. Perbaiki lalu ajukan ulang.`, DIBEKUKAN: 'Organisasi dibekukan.' }[o.kyb.status];
  return catatan(o.kyb.status === 'DITOLAK' ? 'gagal' : 'tunggu', html`${teks} <a href="#/app/onboarding">Buka verifikasi</a>`, 'perisai');
};

// ================= Beranda per peran (US6) =================
function beranda({ u }) {
  if (u.peran === K) return berandaKurator(u);
  if (u.peran === S) return berandaPemasok(u);
  const cs = db.s.campaigns.filter((c) => c.produsenOrgId === u.orgId);
  const tindakan = [];
  for (const c of cs) {
    if (c.status === 'MENUNGGU_KONFIRMASI') tindakan.push([c, `Tinjau prestasi. Diterima otomatis ${tglJam(c.pengajuan.at(-1).autoAcceptAt)}.`, `#/app/campaign/${c.id}/prestasi`, 'utama-aksi']);
    if (c.status === 'MENUNGGU_DANA') tindakan.push([c, `Bayar ${rp(c.akad.totalSetoran)} ke VA sebelum ${tglJam(c.va.kedaluwarsaAt)}.`, `#/app/campaign/${c.id}`, '']);
    if (c.kontrak && !c.kontrak.ttdProdusenAt && c.status === 'DIKERJAKAN') tindakan.push([c, 'Tanda tangani draf kontrak pasokan.', `#/app/campaign/${c.id}`, '']);
    if (c.status === 'DRAF') tindakan.push([c, `Draf langkah ${c.langkah ?? 1} dari 5 belum selesai.`, `#/app/campaign/baru?id=${c.id}`, 'kedua']);
    if (c.status === 'SENGKETA') tindakan.push([c, 'Sengketa sedang berjalan.', `#/app/sengketa/${c.sengketaId}`, 'kedua']);
  }
  const dana = cs.filter((c) => c.akad).map(danaCampaign);
  const jml = (k) => dana.reduce((a, d) => a + d[k], 0n);
  return html`${kepala(`Selamat datang, ${u.nama.split(' ')[0]}`, { ket: orgDari(u).nama, aksi: html`<a class="tombol utama-aksi" href="#/app/campaign/baru">${ikon('kampanye')}Buat campaign</a>` })}
    ${bannerKyb(u)}
    <dl class="ringkas" style="margin-bottom:20px"><div><dt>Terkunci di escrow</dt><dd>${rp(jml('terkunci'))}</dd></div><div><dt>Dicairkan ke kurator</dt><dd>${rp(jml('dicairkan'))}</dd></div><div><dt>Dikembalikan ke Anda</dt><dd>${rp(jml('dikembalikan'))}</dd></div><div><dt>Campaign aktif</dt><dd>${cs.filter((c) => AKTIF.includes(c.status)).length}</dd></div></dl>
    <div class="grid-2">
      <section class="kartu"><h2>Perlu tindakan Anda</h2>${tindakan.length ? html`<ul class="waktu">${tindakan.map(([c, t, href, kelas]) => html`<li><time>${c.kode}</time><div><b>${c.judul ?? 'Draf'}</b><p class="redup">${t}</p><a class="tombol kecil ${kelas || 'kedua'}" style="margin-top:6px" href="${href}">Buka</a></div></li>`)}</ul>` : kosong('Tidak ada yang menunggu', 'Semua campaign berjalan tanpa perlu tindakan.')}</section>
      <section class="kartu"><header><h2>Campaign terbaru</h2><a href="#/app/campaign">Semua</a></header>${cs.length ? [...cs].reverse().slice(0, 4).map((c) => tiketCampaign(c, c.status === 'DRAF' ? `#/app/campaign/baru?id=${c.id}` : `#/app/campaign/${c.id}`)) : kosong('Belum ada campaign', 'Mulai dengan kalkulator, lalu pasang campaign pertama.', html`<a class="tombol" href="#/app/campaign/baru">Buat campaign</a>`)}</section>
    </div>`;
}

function berandaKurator(u) {
  const o = orgDari(u);
  const aktif = db.s.campaigns.filter((c) => c.kuratorId === u.id && !STATUS_AKHIR.includes(c.status));
  const terbuka = db.s.campaigns.filter((c) => c.status === 'TERBUKA').sort((a, b) => Number(b.akad.jul - a.akad.jul)).slice(0, 3);
  const diterima = db.s.transfer.filter((t) => t.orgId === u.orgId && t.status === 'BERHASIL').reduce((a, t) => a + t.jumlah, 0n);
  return html`${kepala(`Selamat datang, ${u.nama.split(' ')[0]}`, { ket: `Kurator ${o.level} · batas ${L.BATAS_LEVEL[o.level]} campaign aktif`, aksi: html`<a class="tombol utama-aksi" href="#/app/bursa">${ikon('bursa')}Cari di Bursa</a>` })}
    ${bannerKyb(u)}
    <dl class="ringkas" style="margin-bottom:20px"><div><dt>Campaign aktif</dt><dd>${aktif.length} / ${L.BATAS_LEVEL[o.level]}</dd></div><div><dt>Imbalan diterima</dt><dd>${rp(diterima)}</dd></div><div><dt>Penilaian</dt><dd>${o.ratingCount ? `${o.rating} / 5 (${o.ratingCount})` : 'belum ada'}</dd></div><div><dt>Level</dt><dd>${o.level}</dd></div></dl>
    <div class="grid-2"><section class="kartu"><header><h2>Pekerjaan berjalan</h2><a href="#/app/kerja">Semua</a></header>${aktif.length ? aktif.map((c) => tiketCampaign(c, `#/app/kerja/${c.id}`)) : kosong('Belum ada pekerjaan', 'Ambil campaign di Bursa untuk mulai.')}</section>
    <section class="kartu"><header><h2>Imbalan tertinggi di Bursa</h2><a href="#/app/bursa">Bursa</a></header>${terbuka.length ? terbuka.map((c) => tiketCampaign(c, `#/app/bursa/${c.id}`)) : kosong('Bursa sedang kosong', 'Campaign baru muncul setelah dana produsen diterima penuh.')}</section></div>`;
}

function berandaPemasok(u) {
  const pk = semuaPerkenalanUntuk(u.email);
  return html`${kepala(`Selamat datang, ${u.nama.split(' ')[0]}`, { ket: orgDari(u).nama })}
    ${catatan('info', 'Sebagai pemasok, Anda tidak membayar apa pun. Konfirmasi perkenalan dan kontrak dilakukan lewat tautan undangan + OTP.')}
    <section class="kartu"><header><h2>Perkenalan dan kontrak untuk Anda</h2><a href="#/app/pemasok">Semua</a></header>${pk.length ? tabelPerkenalan(pk) : kosong('Belum ada perkenalan', 'Kurator akan mengirim undangan ke email usaha Anda.')}</section>`;
}

function semuaPerkenalanUntuk(email) {
  return db.s.campaigns.flatMap((c) => c.perkenalan.filter((p) => p.kontak === email).map((p) => ({ c, p, un: db.s.undangan.filter((x) => x.perkenalanId === p.id) })));
}
function tabelPerkenalan(list) {
  return html`<div class="tabel-wadah"><table><thead><tr><th>Produsen &amp; bahan</th><th>Perkenalan</th><th>Kontrak</th><th>Sertifikat</th></tr></thead><tbody>${list.map(({ c, p }) => html`<tr>
    <td><b>${L.cariOrg(c.produsenOrgId).nama}</b><br><span class="redup">${c.kuantitas} ${c.satuan} ${c.bahan}</span></td>
    <td><span class="status ${p.status === 'DIKONFIRMASI' ? 'ok' : p.status.startsWith('DITOLAK') ? 'gagal' : 'tunggu'}">${p.status.replace(/_/g, ' ').toLowerCase()}</span></td>
    <td>${c.kontrak?.perkenalanId === p.id ? c.kontrak.status.replace(/_/g, ' ').toLowerCase() : '–'}</td>
    <td>${p.sertifikat ? html`<span class="mono">${p.sertifikat.nomor}</span><br><span class="redup">${p.sertifikat.status.toLowerCase()}${p.sertifikat.berlakuSampai ? ` · s.d. ${tgl(p.sertifikat.berlakuSampai)}` : ''}</span>` : '–'}</td></tr>`)}</tbody></table></div>`;
}

function pemasokHal({ u }) {
  const pk = semuaPerkenalanUntuk(u.email);
  const seg = pk.filter(({ p }) => p.sertifikat?.berlakuSampai && p.sertifikat.berlakuSampai - now() < 180 * 86_400_000);
  return html`${kepala('Perkenalan dan kontrak', { ket: 'Semua undangan yang dikirim ke email Anda' })}
    ${seg.map(({ p }) => catatan('tunggu', `Sertifikat ${p.sertifikat.nomor} berakhir ${tgl(p.sertifikat.berlakuSampai)}. Perpanjang sebelum masa berlaku habis agar perkenalan baru tidak tertolak.`, 'jam'))}
    <section class="kartu">${pk.length ? tabelPerkenalan(pk) : kosong('Belum ada perkenalan', 'Undangan masuk ke email Anda. Pada prototipe, lihat Kotak surat sandbox.', html`<a class="tombol kedua" href="#/kotak-surat?ke=${encodeURIComponent(u.email)}">Kotak surat</a>`)}</section>`;
}

// ================= Onboarding KYB/KYC (FR-007) =================
function onboarding({ u }) {
  const o = orgDari(u);
  const st = o.kyb.status;
  const langkah = [['Email', u.emailTerverifikasi], [o.perorangan ? 'Identitas (KYC)' : 'Badan usaha (KYB)', st === 'TERVERIFIKASI'], ['Rekening tujuan', Boolean(o.rekening)], ['Verifikasi dua langkah', u.totpAktif]];
  return html`${kepala('Verifikasi akun', { ket: `${o.nama} · status ${st.toLowerCase()}` })}
    <ol class="wizard-langkah">${langkah.map(([l, ok], i) => html`<li class="${ok ? 'lewat' : langkah.findIndex((x) => !x[1]) === i ? 'kini' : ''}">${ok ? ikon('cek') : ''}<span>${l}</span></li>`)}</ol>
    <div class="dua"><div class="kolom">
      ${st === 'TERVERIFIKASI' ? catatan('ok', 'Organisasi terverifikasi. Anda dapat bertransaksi.', 'cek')
      : st === 'DITINJAU' ? catatan('tunggu', `Diajukan ${tglJam(o.kyb.diajukanAt)}. Tim verifikasi meninjau dalam 2 hari kerja.`, 'jam')
      : html`${st === 'DITOLAK' ? catatan('gagal', `Ditolak: ${o.kyb.catatan}`) : ''}
      <form class="kartu form" data-form="kyb"><h2>${o.perorangan ? 'Identitas kurator (KYC)' : 'Data badan usaha (KYB)'}</h2>
        ${o.perorangan ? html`<div class="baris-isian"><label class="isian"><span>Nama sesuai KTP</span><input name="namaLengkap" value="${u.nama}" required></label><label class="isian"><span>NIK (16 digit)</span><input name="nik" inputmode="numeric" maxlength="16" required></label></div>
          <div class="baris-isian"><label class="isian"><span>NPWP (opsional)</span><input name="npwp"></label><label class="isian"><span>Swafoto dengan KTP</span><input name="swafoto" type="file" accept="image/*" required></label></div>`
        : html`<label class="isian"><span>Nama badan usaha</span><input name="namaUsaha" value="${o.nama}" required></label>
          <div class="baris-isian"><label class="isian"><span>NIB (13 digit)</span><input name="nib" inputmode="numeric" maxlength="13" required></label><label class="isian"><span>NPWP badan</span><input name="npwp" required></label></div>
          <div class="baris-isian"><label class="isian"><span>Penanggung jawab</span><input name="penanggungJawab" value="${u.nama}" required></label><label class="isian"><span>Akta atau izin usaha (PDF)</span><input name="dokumen" type="file" accept=".pdf,image/*" required></label></div>`}
        <p class="redup">Berkas tidak diunggah ke server pada prototipe; hanya nama berkas yang dicatat. NIK disimpan tersamar.</p>
        <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Ajukan verifikasi</button></form>`}
    </div><aside>
      <section class="kartu"><h2>Rekening tujuan</h2>${o.rekening ? html`<p><b>${o.rekening.bank}</b> <span class="mono">••${o.rekening.nomor.slice(-4)}</span></p><p class="redup">a.n. ${o.rekening.nama}</p>` : html`<p class="redup">Belum diatur.</p>`}<a class="tombol kedua kecil" style="margin-top:10px" href="#/app/organisasi">Atur rekening</a></section>
      <section class="kartu"><h2>Verifikasi dua langkah</h2><p class="redup">${u.totpAktif ? 'Aktif.' : 'Wajib untuk menyetujui akad, mengubah rekening, dan membatalkan campaign.'}</p>${u.totpAktif ? '' : html`<a class="tombol kedua kecil" style="margin-top:10px" href="#/app/akun/keamanan">Aktifkan</a>`}</section>
    </aside></div>`;
}
FORM.kyb = async (d, form) => {
  const files = {}; form.querySelectorAll('input[type=file]').forEach((f) => { files[f.name] = f.files[0]?.name ?? ''; });
  await L.ajukanKyb({ ...d, ...files });
  return { pesan: 'Pengajuan verifikasi terkirim.' };
};

// ================= Daftar campaign produsen =================
const GRUP = { semua: ['Semua', () => true], draf: ['Draf', (c) => c.status === 'DRAF'], aktif: ['Aktif', (c) => AKTIF.includes(c.status)], sengketa: ['Sengketa', (c) => c.status === 'SENGKETA'], selesai: ['Selesai', (c) => c.status === 'SELESAI'], berakhir: ['Gagal & batal', (c) => ['GAGAL_DIKEMBALIKAN', 'DIBATALKAN'].includes(c.status)] };
function daftarCampaign({ u, q }) {
  const cs = db.s.campaigns.filter((c) => c.produsenOrgId === u.orgId).reverse();
  const tab = GRUP[q.tab] ? q.tab : 'semua';
  const isi = cs.filter(GRUP[tab][1]);
  return html`${kepala('Campaign saya', { aksi: html`<a class="tombol utama-aksi" href="#/app/campaign/baru">${ikon('kampanye')}Buat campaign</a>` })}
    ${bannerKyb(u)}
    <nav class="tab" aria-label="Saring status">${Object.entries(GRUP).map(([k, [l, f]]) => html`<a href="#/app/campaign?tab=${k}" ${k === tab ? raw('aria-current="true"') : ''}>${l}<span class="angka">${cs.filter(f).length}</span></a>`)}</nav>
    ${isi.length ? isi.map((c) => tiketCampaign(c, c.status === 'DRAF' ? `#/app/campaign/baru?id=${c.id}` : `#/app/campaign/${c.id}`)) : html`<div class="kartu">${kosong(`Tidak ada campaign ${GRUP[tab][0].toLowerCase()}`, tab === 'semua' ? 'Buat campaign pertama Anda.' : 'Coba tab lain.')}</div>`}`;
}

// ================= Wizard 5 langkah (FR-013..016) =================
const LANGKAH = ['Bahan', 'Kriteria prestasi', "Imbalan & tenggat", 'Tinjau', 'Ijab akad'];
function wizard({ u, q }) {
  const o = orgDari(u);
  if (o.kyb.status !== 'TERVERIFIKASI') return html`${kepala('Buat campaign')}${bannerKyb(u)}`;
  const c = q.id ? L.cariCampaign(q.id) : null;
  if (q.id && (!c || c.produsenOrgId !== u.orgId)) return html`${kepala('Draf tidak ditemukan')}`;
  if (c && c.status !== 'DRAF') return { alih: `#/app/campaign/${c.id}` };
  const n = Math.max(1, Math.min(Number(q.langkah ?? c?.langkah ?? 1), c ? Math.min(c.langkah ?? 1, 5) : 1));
  const v = c ?? {};
  const isiLangkah = [langkah1, langkah2, langkah3, langkah4, langkah5][n - 1](v, u);
  return html`${kepala(c?.judul ?? 'Campaign baru', { kode: c?.kode, ket: 'Draf tersimpan otomatis setiap Anda mengetik.', aksi: c ? html`<button class="tombol bahaya kecil" data-aksi="hapus-draf" data-id="${c.id}">Hapus draf</button>` : '' })}
    <ol class="wizard-langkah">${LANGKAH.map((l, i) => html`<li class="${i + 1 < n ? 'lewat' : i + 1 === n ? 'kini' : ''}" ${i + 1 === n ? raw('aria-current="step"') : ''}>${i + 1}. <span>${l}</span></li>`)}</ol>
    <form class="form" data-form="wizard" data-masukan="wizard" data-id="${c?.id ?? ''}" data-langkah="${n}" novalidate>${isiLangkah}
      <p class="galat" data-galat role="alert"></p>
      <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;align-items:center">
        <div>${n > 1 ? html`<a class="tombol kedua" href="#/app/campaign/baru?id=${c.id}&langkah=${n - 1}">Kembali</a>` : ''}</div>
        <span class="simpan-otomatis" data-simpan aria-live="polite">${c?.diubahAt ? `Tersimpan ${tglJam(c.diubahAt)}` : ''}</span>
        <button class="tombol ${n === 5 ? 'utama-aksi' : ''}" type="submit">${n === 5 ? 'Setujui akad dan terbitkan VA' : 'Simpan dan lanjut'}</button>
      </div></form>`;
}

function langkah1(v) {
  return html`<section class="kartu form"><h2>Bahan yang dicari</h2>
    <label class="isian"><span>Judul campaign</span><input name="judul" value="${v.judul ?? ''}" required maxlength="90" placeholder="5 ton tepung tapioka bersertifikat halal"></label>
    <div class="baris-isian"><label class="isian"><span>Nama bahan</span><input name="bahan" value="${v.bahan ?? ''}" required placeholder="tepung tapioka"></label>
      <label class="isian"><span>Kategori</span><select name="kategori" required>${Object.keys(L.KATEGORI).map((k) => html`<option ${v.kategori === k ? 'selected' : ''}>${k}</option>`)}</select></label></div>
    <div class="baris-isian"><label class="isian"><span>Volume per bulan</span><input name="kuantitas" type="number" min="0.1" step="0.1" value="${v.kuantitas ?? ''}" required></label>
      <label class="isian"><span>Satuan</span><select name="satuan">${['ton', 'kg', 'liter'].map((s) => html`<option ${(v.satuan ?? 'ton') === s ? 'selected' : ''}>${s}</option>`)}</select></label>
      <label class="isian"><span>Lokasi pemasok yang diterima</span><input name="lokasi" value="${v.lokasi ?? ''}" placeholder="Jawa Barat atau Lampung"></label></div>
    <label class="isian"><span>Deskripsi untuk kurator</span><textarea name="deskripsi" rows="4" maxlength="800">${v.deskripsi ?? ''}</textarea></label></section>`;
}
function langkah2(v) {
  const kr = v.kriteria ?? [];
  return html`<section class="kartu"><h2>Kriteria prestasi terukur</h2>
    <p class="redup" style="margin-bottom:12px">Dari templat kategori <b>${v.kategori}</b> versi ${db.s.dps.templatKriteria.find((t) => t.status === 'AKTIF')?.versi} (disahkan DPS). Setiap kriteria punya ukuran objektif; ju'l hanya cair bila semuanya lolos.</p>
    <div class="tabel-wadah"><table><thead><tr><th>#</th><th>Kriteria</th><th>Cara mengukur</th></tr></thead><tbody>${kr.map((k, i) => html`<tr><td class="mono">${i + 1}</td><td>${k.label}</td><td class="redup">${{ SERTIFIKAT: 'Registri BPJPH: status aktif, masa berlaku, cakupan produk', VOLUME: `Kapasitas dinyatakan pemasok ≥ ${k.nilai} ${k.satuan}`, KONFIRMASI: 'Pemasok memasukkan OTP dari tautan undangan', KONTRAK: 'Persetujuan pemasok + tanda tangan elektronik produsen' }[k.jenis]}</td></tr>`)}</tbody></table></div>
    <label class="cek" style="margin-top:14px"><input type="checkbox" name="setujuKriteria" value="1" ${v.setujuKriteria ? 'checked' : ''}><span>Kriteria ini sudah menggambarkan hasil yang saya butuhkan.</span></label></section>`;
}
function hitungWizard(v) {
  try { return { a: L.hitungUntukCampaign(v) }; } catch (e) { if (e instanceof ErrorAkad) return { galat: L.pesanErrorAkad(e) }; return { galat: e.message }; }
}
function langkah3(v) {
  const mode = v.julMode ?? 'persen';
  const tenggat = v.tenggatAt ?? now() + 14 * 86_400_000;
  return html`<div class="dua"><section class="kartu form"><h2>Imbalan dan tenggat</h2>
    <fieldset class="isian" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:6px">Cara menetapkan ju'l</legend><div class="pilihan-seg"><label><input type="radio" name="julMode" value="persen" ${mode === 'persen' ? 'checked' : ''}>Persen dari estimasi kontrak</label><label><input type="radio" name="julMode" value="nominal" ${mode === 'nominal' ? 'checked' : ''}>Nominal tetap</label></div></fieldset>
    <div class="baris-isian" data-mode="persen" ${mode !== 'persen' ? raw('hidden') : ''}><label class="isian"><span>Persen ju'l (%)</span><input name="julPersen" class="angka" inputmode="decimal" value="${v.julPersen ?? 3}"></label><label class="isian"><span>Estimasi nilai kontrak setahun (Rp)</span><input name="estimasiNilai" class="angka" inputmode="numeric" value="${angka(v.estimasiNilai ?? 100000000)}"></label></div>
    <div class="baris-isian" data-mode="nominal" ${mode !== 'nominal' ? raw('hidden') : ''}><label class="isian"><span>Ju'l (Rp)</span><input name="julNominal" class="angka" inputmode="numeric" value="${angka(v.julNominal ?? 3000000)}"></label></div>
    <p class="redup">Persentase langsung dikunci menjadi nominal saat ijab. Akad tidak bergantung pada nilai kontrak akhir.</p>
    <label class="isian"><span>Tenggat (WIB)</span><input type="datetime-local" name="tenggat" value="${keInputWaktu(tenggat)}" required><small>Minimal 3 hari, maksimal 90 hari dari sekarang (${tglJam(now())}).</small></label></section>
    <aside><div class="kartu" data-neraca-wizard>${neracaWizard({ ...v, julMode: mode, tenggatAt: tenggat })}</div></aside></div>`;
}
function neracaWizard(v) { const r = hitungWizard(v); return r.galat ? catatan('gagal', r.galat) : neraca(r.a); }
function langkah4(v) {
  const r = hitungWizard(v);
  if (r.galat) return catatan('gagal', html`${r.galat} <a href="#/app/campaign/baru?id=${v.id}&langkah=3">Ubah imbalan</a>`);
  return html`<div class="dua"><div class="kolom">
    <section class="kartu"><h2>Ringkasan</h2><dl class="dl"><dt>Bahan</dt><dd>${v.kuantitas} ${v.satuan} ${v.bahan} per bulan · ${v.kategori}</dd><dt>Lokasi</dt><dd>${v.lokasi || 'Tidak dibatasi'}</dd><dt>Tenggat</dt><dd>${tglJam(v.tenggatAt)}</dd><dt>Kriteria</dt><dd>${v.kriteria.length} kriteria terukur</dd><dt>Mode</dt><dd>Eksklusif: satu kurator</dd></dl></section>
    <section class="kartu"><h2>Hasil setiap kemungkinan</h2>${tabelSkenario(r.a)}</section></div>
    <aside><div class="kartu">${neraca(r.a)}</div></aside></div>`;
}
function langkah5(v, u) {
  const r = hitungWizard(v);
  if (r.galat) return catatan('gagal', r.galat);
  const bisa = ['PEMILIK', 'ADMIN'].includes(u.orgRole);
  return html`<div class="dua"><section class="kartu form"><h2>Ijab akad</h2>
    ${!bisa ? catatan('gagal', 'Hanya Pemilik atau Admin organisasi yang dapat menyetujui akad. Minta mereka melanjutkan draf ini.') : ''}
    <div class="baca" style="background:var(--ground);padding:14px 16px;border-radius:var(--r)"><p>Saya, <b>${u.nama}</b>, atas nama <b>${orgDari(u).nama}</b>, menjanjikan imbalan (ju'l) sebesar <b class="mono">${rp(r.a.jul)}</b> kepada kurator yang berhasil memenuhi seluruh kriteria prestasi campaign ini sebelum <b>${tglJam(v.tenggatAt)}</b>, dan mewakilkan pengelolaan escrow dan verifikasi kepada HalalMatch dengan ujrah <b class="mono">${rp(r.a.ujrah)}</b>.</p></div>
    <label class="cek"><input type="checkbox" name="klausul" value="1"><span><b>Klausul penerimaan otomatis.</b> Bila semua kriteria dinyatakan lolos, termasuk tanda tangan saya sendiri pada kontrak pasokan, dan saya tidak menerima atau menolak dengan alasan dalam 3 hari kerja, prestasi dianggap diterima dan ju'l dicairkan.</span></label>
    <label class="cek"><input type="checkbox" name="pernyataan" value="1"><span>Saya menyetujui akad ju'alah dan wakalah bil ujrah sesuai templat v${db.s.dps.templatAkad.find((t) => t.status === 'AKTIF')?.versi}, tarif v${r.a.versiTarif}, dan kebijakan pembatalan v${r.a.versiKompensasi}.</span></label>
    <label class="isian"><span>Kode verifikasi dua langkah</span><input name="kode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required style="max-width:200px;letter-spacing:.2em"><small>Dari aplikasi autentikator (<a href="#/autentikator" target="_blank" rel="noopener">sandbox</a>).</small></label>
    </section><aside><div class="kartu">${neraca(r.a, { judul: 'Yang akan Anda setor' })}</div></aside></div>`;
}

function dataLangkah(n, d) {
  if (n === 1) return { judul: d.judul?.trim(), bahan: d.bahan?.trim().toLowerCase(), kategori: d.kategori, kuantitas: Number(d.kuantitas) || null, satuan: d.satuan, lokasi: d.lokasi?.trim(), deskripsi: d.deskripsi?.trim() };
  if (n === 2) return { setujuKriteria: d.setujuKriteria === '1' };
  if (n === 3) return { julMode: d.julMode, julPersen: d.julPersen ? Number(String(d.julPersen).replace(',', '.')) : null, estimasiNilai: bacaRupiah(d.estimasiNilai), julNominal: bacaRupiah(d.julNominal), tenggatAt: d.tenggat ? dariInputWaktu(d.tenggat) : null };
  return {};
}
let tSimpan;
MASUKAN.wizard = (form, el) => {
  const n = Number(form.dataset.langkah);
  if (el?.classList.contains('angka') && el.name !== 'julPersen') { const x = String(el.value).replace(/\D/g, ''); el.value = x ? angka(x) : ''; }
  const d = Object.fromEntries(new FormData(form));
  if (n === 3) {
    form.querySelectorAll('[data-mode]').forEach((x) => { x.hidden = x.dataset.mode !== d.julMode; });
    const w = form.querySelector('[data-neraca-wizard]');
    if (w) w.innerHTML = String(neracaWizard({ ...L.cariCampaign(form.dataset.id), ...dataLangkah(3, d) }));
  }
  if (n > 3) return;
  clearTimeout(tSimpan);
  tSimpan = setTimeout(async () => {
    try {
      const c = await L.simpanDraf(form.dataset.id || null, dataLangkah(n, d), n);
      if (!form.dataset.id) { form.dataset.id = c.id; history.replaceState(null, '', `#/app/campaign/baru?id=${c.id}&langkah=${n}`); }
      const s = form.querySelector('[data-simpan]'); if (s) s.textContent = `Tersimpan otomatis ${tglJam(now()).replace(' WIB', '')}`;
    } catch (e) { /* abaikan saat mengetik */ }
  }, 700);
};
FORM.wizard = async (d, form) => {
  clearTimeout(tSimpan);
  const n = Number(form.dataset.langkah);
  const id = form.dataset.id || null;
  if (n === 1) {
    if (!d.judul?.trim() || !d.bahan?.trim() || !(Number(d.kuantitas) > 0)) throw new L.Galat('Isi judul, nama bahan, dan volume lebih dari 0.');
  }
  if (n === 2 && d.setujuKriteria !== '1') throw new L.Galat('Centang konfirmasi kriteria untuk melanjutkan.');
  if (n === 3) { const r = hitungWizard({ ...L.cariCampaign(id), ...dataLangkah(3, d) }); if (r.galat) throw new L.Galat(r.galat); }
  if (n === 5) {
    await L.setujuiAkad(id, { klausul: d.klausul === '1', pernyataan: d.pernyataan === '1', kode: d.kode });
    return { ke: `#/app/campaign/${id}`, pesan: 'Akad disetujui. Silakan bayar ke VA escrow.' };
  }
  const c = await L.simpanDraf(id, dataLangkah(n, d), n + 1);
  return { ke: `#/app/campaign/baru?id=${c.id}&langkah=${n + 1}` };
};
AKSI['hapus-draf'] = async (d) => { await L.batalkanCampaign(d.id); return { ke: '#/app/campaign', pesan: 'Draf dihapus.' }; };

// ================= Detail campaign (produsen) =================
function langkahKini(c, u) {
  switch (c.status) {
    case 'MENUNGGU_DANA': return catatan('tunggu', html`Setor <b class="mono">${rp(c.akad.totalSetoran)}</b> ke VA <b class="mono">${c.va.nomor}</b> (${c.va.bank}) sebelum ${tglJam(c.va.kedaluwarsaAt)}. Campaign tayang otomatis setelah dana diterima penuh.
      <div style="margin-top:10px"><button class="tombol utama-aksi kecil" data-aksi="bayar-va" data-id="${c.id}">Bayar lewat bank sandbox</button></div>`, 'jam');
    case 'TERBUKA': return catatan('info', 'Campaign tayang di Bursa. Menunggu kurator mengambil.', 'bursa');
    case 'DIKERJAKAN': return catatan('info', html`${L.cariUser(c.kuratorId)?.nama} sedang mencari pemasok. ${c.kontrak && !c.kontrak.ttdProdusenAt ? html`<b>Draf kontrak menunggu tanda tangan Anda.</b>` : ''}`, 'kerja');
    case 'DALAM_VERIFIKASI': return catatan('tunggu', 'Prestasi diajukan. Ada kriteria yang menunggu verifikasi manual tim HalalMatch.', 'jam');
    case 'MENUNGGU_KONFIRMASI': return catatan('tunggu', html`Semua kriteria lolos. Terima atau tolak sebelum <b>${hariTgl(c.pengajuan.at(-1).autoAcceptAt)}</b>; setelah itu diterima otomatis. <a class="tombol utama-aksi kecil" style="margin-left:8px" href="#/app/campaign/${c.id}/prestasi">Tinjau prestasi</a>`, 'jam');
    case 'SENGKETA': return catatan('gagal', html`Sengketa berjalan. Dana terkunci dan tenggat berhenti. <a href="#/app/sengketa/${c.sengketaId}">Lihat sengketa</a>`, 'sengketa');
    case 'SELESAI': return catatan('ok', html`Selesai ${tglJam(c.selesaiAt)}. Ju'l ${rp(c.akad.jul)} dicairkan ke kurator.`, 'cek');
    case 'GAGAL_DIKEMBALIKAN': return catatan('gagal', html`Berakhir tanpa prestasi. Dana dikembalikan ke rekening Anda: ${rp(danaCampaign(c).dikembalikan)}.`, 'putar');
    case 'DIBATALKAN': return catatan('', html`<span class="cap-batal">BATAL</span> ${c.kompensasi ? `Kompensasi kurator ${rp(c.kompensasi.jumlah)}; ` : ''}dikembalikan ${rp(danaCampaign(c).dikembalikan)}.`, 'silang');
    default: return '';
  }
}

function tabelKriteria(c) {
  const hasil = c.pengajuan.at(-1)?.hasil ?? L.evaluasiKriteria(c);
  return html`<div class="tabel-wadah"><table><thead><tr><th>Kriteria</th><th>Bukti</th><th>Hasil</th></tr></thead><tbody>${hasil.map((k) => html`<tr>
    <td>${k.label}${k.terukur ? html`<div class="ukur" role="img" aria-label="${k.terukur.nilai} dari target ${k.terukur.target} ${k.satuan}"><i style="width:${Math.min(100, (k.terukur.nilai / k.terukur.target) * 100)}%;background:${k.terukur.nilai >= k.terukur.target ? 'var(--hijau)' : 'var(--merah)'}"></i><u style="left:${Math.min(100, (k.terukur.target / Math.max(k.terukur.nilai, k.terukur.target)) * 100)}%"></u></div>` : ''}</td>
    <td class="redup">${k.bukti}</td><td><span class="status ${k.hasil === 'LOLOS' ? 'ok' : k.hasil === 'GAGAL' ? 'gagal' : 'tunggu'}">${k.hasil.toLowerCase()}</span></td></tr>`)}</tbody></table></div>`;
}

function blokKontrak(c, u) {
  if (!c.kontrak) return '';
  const k = c.kontrak;
  const produsen = u.orgId === c.produsenOrgId;
  return html`<section class="kartu"><header><h2>Kontrak pasokan</h2><span class="status ${k.ttdProdusenAt && k.disetujuiPemasokAt ? 'ok' : 'tunggu'}">${k.ttdProdusenAt && k.disetujuiPemasokAt ? 'lengkap' : 'menunggu'}</span></header>
    <dl class="dl"><dt>Pemasok</dt><dd>${k.pemasok}</dd><dt>Volume</dt><dd>${k.volume} ${k.satuan}/bulan · ${k.periode}</dd><dt>Harga</dt><dd class="mono">${rp(k.harga)} per ${k.satuan}</dd>
      <dt>Persetujuan pemasok</dt><dd>${k.disetujuiPemasokAt ? tglJam(k.disetujuiPemasokAt) : k.status === 'DITOLAK_PEMASOK' ? 'Ditolak' : 'Menunggu'}</dd><dt>Tanda tangan produsen</dt><dd>${k.ttdProdusenAt ? `${tglJam(k.ttdProdusenAt)} · ${k.ttdProdusenOleh}` : 'Belum'}</dd></dl>
    ${produsen && !k.ttdProdusenAt && ['DIKERJAKAN', 'DALAM_VERIFIKASI'].includes(c.status) ? html`<form class="form" data-form="ttd-kontrak" style="margin-top:14px"><input type="hidden" name="id" value="${c.id}">
      <label class="isian"><span>Kode verifikasi dua langkah</span><input name="kode" inputmode="numeric" maxlength="6" required style="max-width:200px"></label>
      <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Tanda tangani (e-sign sandbox)</button></form>` : ''}
  </section>`;
}
FORM['ttd-kontrak'] = async (d) => { await L.tandatanganiKontrak(d.id, d.kode); return { pesan: 'Kontrak ditandatangani.' }; };

function blokPesan(c, u) {
  return html`<section class="kartu"><h2>Ruang kerja: pesan</h2>
    ${c.pesan.length ? html`<ul class="waktu">${c.pesan.map((m) => html`<li><time>${tglJam(m.at)}</time><div><b>${m.nama}</b><p>${m.teks}</p>${m.berkas ? html`<p class="redup">${ikon('dokumen')} ${m.berkas}</p>` : ''}</div></li>`)}</ul>` : html`<p class="redup">Belum ada pesan. Pesan tersimpan sebagai bukti bila terjadi sengketa.</p>`}
    ${!STATUS_AKHIR.includes(c.status) && c.kuratorId ? html`<form class="form" data-form="pesan" style="margin-top:12px"><input type="hidden" name="id" value="${c.id}"><label class="isian"><span class="sr">Pesan</span><textarea name="teks" rows="2" placeholder="Tulis pesan"></textarea></label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="file" name="berkas" style="max-width:280px"><button class="tombol kedua" type="submit">Kirim</button></div><p class="galat" data-galat role="alert"></p></form>` : ''}</section>`;
}
FORM.pesan = async (d, form) => { await L.kirimPesan(d.id, d.teks, form.berkas.files[0]?.name); return {}; };

function blokRiwayat(c) {
  return html`<section class="kartu"><h2>Riwayat status</h2><ul class="waktu">${[...c.riwayat].reverse().map((r) => html`<li><time>${tglJam(r.at)}</time><div>${status(r.ke)} <span class="redup">${r.catatan || ''}</span></div></li>`)}</ul></section>`;
}
function blokDokumen(c) {
  return html`<section class="kartu"><h2>Dokumen</h2>${c.dokumen.length ? html`<ul class="waktu">${c.dokumen.map((d) => html`<li><time>${tgl(d.at)}</time><div>${d.jenis} <span class="mono redup">${d.nomor}</span> ${d.jenis.startsWith('Dokumen akad') ? html`<a href="#/cetak/akad/${c.id}">Unduh PDF</a>` : ''}</div></li>`)}</ul>` : html`<p class="redup">Dokumen akad terbit setelah ijab.</p>`}</section>`;
}
function blokUlasan(c, u) {
  if (!STATUS_AKHIR.includes(c.status) || !c.kuratorId) return '';
  const sudah = db.s.ulasan.find((x) => x.campaignId === c.id && x.dariUser === u.id);
  const semua = db.s.ulasan.filter((x) => x.campaignId === c.id);
  return html`<section class="kartu"><h2>Ulasan dua arah</h2>
    ${semua.map((x) => html`<p><b>${x.namaDari}</b> ${bintangRating(x.rating)} <span class="redup">${x.konteks}</span><br>${x.teks}</p>`)}
    ${sudah ? '' : html`<form class="form" data-form="ulasan" style="margin-top:10px"><input type="hidden" name="id" value="${c.id}">
      <fieldset class="isian" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:6px">Nilai</legend><div class="pilihan-seg">${[1, 2, 3, 4, 5].map((n) => html`<label><input type="radio" name="rating" value="${n}" ${n === 5 ? 'checked' : ''}>${n}</label>`)}</div></fieldset>
      <label class="isian"><span>Ulasan</span><textarea name="teks" rows="2"></textarea></label><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Kirim ulasan</button></form>`}</section>`;
}
FORM.ulasan = async (d) => { await L.beriUlasan(d.id, d.rating, d.teks); return { pesan: 'Terima kasih atas ulasan Anda.' }; };

function detailCampaign({ p, u }) {
  const c = L.cariCampaign(p.id);
  if (!c || c.produsenOrgId !== u.orgId) return html`${kepala('Campaign tidak ditemukan')}<p class="redup">Campaign ini tidak ada atau bukan milik organisasi Anda.</p>`;
  if (c.status === 'DRAF') return { alih: `#/app/campaign/baru?id=${c.id}` };
  const bolehBatal = ['TERBUKA', 'DIKERJAKAN'].includes(c.status) && !c.pertamaDiperiksa;
  return html`${kepala(c.judul, { kode: c.kode, ket: html`${status(c.status)} · ${c.kuantitas} ${c.satuan} ${c.bahan} · ${c.kategori}`,
    aksi: html`<span class="lencana-sandbox">Bank syariah sandbox</span><a class="tombol kedua" href="#/cetak/akad/${c.id}">${ikon('dokumen')}Dokumen akad</a>${bolehBatal ? html`<a class="tombol bahaya" href="#/app/campaign/${c.id}/batal">Batalkan</a>` : ''}${c.status === 'MENUNGGU_KONFIRMASI' ? html`<a class="tombol utama-aksi" href="#/app/campaign/${c.id}/prestasi">Tinjau prestasi</a>` : ''}` })}
    <div class="dua"><div class="kolom">
      <section class="kartu"><h2>Jalur akad</h2>${jalur(c)}<div style="margin-top:14px">${langkahKini(c, u)}</div></section>
      ${c.kuratorId ? html`<section class="kartu"><header><h2>Kriteria prestasi</h2><span class="redup">${c.pengajuan.length ? `Pengajuan ke-${c.pengajuan.length}, ${tglJam(c.pengajuan.at(-1).at)}` : 'Pratinjau dari data saat ini'}</span></header>${tabelKriteria(c)}</section>` : ''}
      ${blokKontrak(c, u)}
      ${c.kuratorId ? blokPesan(c, u) : ''}
      ${blokUlasan(c, u)}
      ${blokRiwayat(c)}
    </div><aside>
      <div class="kartu">${neraca(c.akad)}</div>
      ${kartuDana(c)}${kartuTenggat(c)}
      ${c.kuratorId ? html`<section class="kartu"><h2>Kurator</h2><p><b>${L.cariUser(c.kuratorId)?.nama}</b> · ${L.cariOrg(c.kuratorOrgId)?.level}</p><p class="redup">Qabul ${tglJam(c.qabul?.at)}</p></section>` : ''}
      ${blokDokumen(c)}
    </aside></div>`;
}
AKSI['bayar-va'] = async (d) => { const c = L.cariCampaign(d.id); await L.setoranVA(d.id, c.akad.totalSetoran); return { pesan: 'Bank sandbox: dana diterima. Campaign tayang.' }; };

function prestasi({ p, u }) {
  const c = L.cariCampaign(p.id);
  if (!c || c.produsenOrgId !== u.orgId) return html`${kepala('Tidak ditemukan')}`;
  if (c.status !== 'MENUNGGU_KONFIRMASI') return { alih: `#/app/campaign/${c.id}` };
  const pj = c.pengajuan.at(-1);
  return html`${kepala('Tinjau prestasi', { kode: c.kode, ket: c.judul })}
    ${catatan('tunggu', html`Batas tanggapan: <b>${hariTgl(pj.autoAcceptAt)}</b>. Pengingat dikirim ${pj.pengingat.map((x) => tgl(x)).join(' dan ')}. Tanpa tanggapan, prestasi diterima otomatis sesuai klausul yang Anda centang saat ijab.`, 'jam')}
    <div class="dua"><div class="kolom">
      <section class="kartu"><h2>Hasil pemeriksaan per kriteria</h2>${tabelKriteria(c)}</section>
      <form class="kartu form" data-form="putus-prestasi"><input type="hidden" name="id" value="${c.id}"><h2>Keputusan</h2>
        <p>Bila Anda menolak, sebutkan kriteria yang menurut Anda tidak terpenuhi. Penolakan membuka sengketa: dana tetap terkunci dan tenggat berhenti.</p>
        ${c.kriteria.map((k) => html`<label class="isian"><span>${k.label}</span><input name="alasan_${k.id}" placeholder="Alasan bila tidak terpenuhi (kosongkan bila terpenuhi)"></label>`)}
        <p class="galat" data-galat role="alert"></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="tombol utama-aksi" type="submit" name="putusan" value="terima">Terima dan cairkan ${rp(c.akad.jul)}</button><button class="tombol bahaya" type="submit" name="putusan" value="tolak">Tolak dan buka sengketa</button></div>
      </form></div>
      <aside><div class="kartu">${neraca(c.akad, { judul: 'Bila diterima' })}</div></aside></div>`;
}
FORM['putus-prestasi'] = async (d, _f, tombol) => {
  if (tombol?.value === 'terima') { await L.terimaPrestasi(d.id); return { ke: `#/app/campaign/${d.id}`, pesan: "Prestasi diterima. Ju'l dicairkan ke kurator." }; }
  const alasan = Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('alasan_')).map(([k, v]) => [k.slice(7), v]));
  await L.tolakPrestasi(d.id, alasan);
  return { ke: `#/app/sengketa/${L.cariCampaign(d.id).sengketaId}`, pesan: 'Sengketa dibuka.' };
};

function batal({ p, u }) {
  const c = L.cariCampaign(p.id);
  if (!c || c.produsenOrgId !== u.orgId) return html`${kepala('Tidak ditemukan')}`;
  if (!['TERBUKA', 'DIKERJAKAN'].includes(c.status)) return { alih: `#/app/campaign/${c.id}` };
  const { tingkat, alokasi } = L.pratinjauBatal(c);
  return html`${kepala('Batalkan campaign', { kode: c.kode, ket: c.judul })}
    <div class="dua"><div class="kolom"><section class="kartu"><h2>Pratinjau pembatalan</h2>
      <dl class="dl"><dt>Tahap</dt><dd>${STATUS[c.status]}</dd>${tingkat ? html`<dt>Progres kurator</dt><dd>${TINGKAT_LABEL[tingkat]}</dd>` : ''}</dl>
      <div class="slip" style="margin-top:14px">
        <div class="baris"><span class="nama">Kompensasi kerja kurator</span><span class="titik"></span><span class="nilai">${rp(alokasi.kurator)}</span></div>
        <div class="baris"><span class="nama">Ujrah escrow (sudah menjadi hak platform)</span><span class="titik"></span><span class="nilai">${rp(alokasi.platform)}</span></div>
        <div class="baris neto"><span class="nama">Kembali ke rekening Anda</span><span class="titik"></span><span class="nilai">${rp(alokasi.kembaliKeProdusen)}</span></div>
      </div>
      <p class="redup" style="margin-top:10px">Kebijakan pembatalan v${c.akad.versiKompensasi} (disahkan DPS): 0% tanpa perkenalan terkonfirmasi, 10% bila pemasok mengonfirmasi perkenalan, 20% bila draf kontrak disetujui pemasok. Dibulatkan ke bawah.</p></section>
      <form class="kartu form" data-form="batal"><input type="hidden" name="id" value="${c.id}"><label class="isian"><span>Kode verifikasi dua langkah</span><input name="kode" inputmode="numeric" maxlength="6" required style="max-width:200px"></label>
        <p class="galat" data-galat role="alert"></p><div style="display:flex;gap:8px"><a class="tombol kedua" href="#/app/campaign/${c.id}">Jangan batalkan</a><button class="tombol bahaya" type="submit">Batalkan campaign</button></div></form></div>
    <aside><div class="kartu">${neraca(c.akad)}</div></aside></div>`;
}
FORM.batal = async (d) => { await L.batalkanCampaign(d.id, d.kode); return { ke: `#/app/campaign/${d.id}`, pesan: 'Campaign dibatalkan. Dana dikembalikan.' }; };

// ================= Bursa dan pekerjaan kurator (FR-027..031) =================
function bursa({ u, q }) {
  const fav = db.s.tersimpan[u.id] ?? [];
  let cs = db.s.campaigns.filter((c) => c.status === 'TERBUKA');
  if (q.kategori) cs = cs.filter((c) => c.kategori === q.kategori);
  if (q.min) cs = cs.filter((c) => c.akad.jul >= BigInt(q.min));
  if (q.cari) cs = cs.filter((c) => `${c.judul} ${c.lokasi} ${c.bahan}`.toLowerCase().includes(q.cari.toLowerCase()));
  if (q.simpan === '1') cs = cs.filter((c) => fav.includes(c.id));
  cs.sort(q.urut === 'tenggat' ? (a, b) => a.tenggatAt - b.tenggatAt : (a, b) => Number(b.akad.jul - a.akad.jul));
  return html`${kepala('Bursa campaign', { ket: 'Hanya campaign yang dananya sudah diterima penuh di escrow.' })}
    ${bannerKyb(u)}
    <form class="kartu" data-form="saring-bursa" style="margin-bottom:16px"><div class="form"><div class="baris-isian">
      <label class="isian"><span>Cari</span><input name="cari" value="${q.cari ?? ''}" placeholder="bahan atau lokasi"></label>
      <label class="isian"><span>Kategori</span><select name="kategori"><option value="">Semua</option>${Object.keys(L.KATEGORI).map((k) => html`<option ${q.kategori === k ? 'selected' : ''}>${k}</option>`)}</select></label>
      <label class="isian"><span>Ju'l minimal</span><select name="min"><option value="">Berapa saja</option>${[1_000_000, 2_000_000, 3_000_000].map((n) => html`<option value="${n}" ${q.min === String(n) ? 'selected' : ''}>${rp(n)}</option>`)}</select></label>
      <label class="isian"><span>Urutkan</span><select name="urut"><option value="jul">Imbalan terbesar</option><option value="tenggat" ${q.urut === 'tenggat' ? 'selected' : ''}>Tenggat terdekat</option></select></label></div>
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><label class="cek"><input type="checkbox" name="simpan" value="1" ${q.simpan === '1' ? 'checked' : ''}><span>Hanya yang disimpan</span></label><button class="tombol kedua kecil" type="submit">Terapkan</button></div></div></form>
    ${cs.length ? cs.map((c) => html`<div class="tiket"><div><a class="judul" href="#/app/bursa/${c.id}">${c.judul}</a>
        <div class="meta"><span class="mono">${c.kode}</span><span>${L.cariOrg(c.produsenOrgId).nama}</span><span>${c.lokasi || 'Lokasi bebas'}</span><span>Sisa ${sisaWaktu(L.tenggatEfektif(c) - now())}</span></div></div>
      <div class="uang">${rp(c.akad.jul)}<small>Imbalan terkunci di escrow</small><button class="tombol teks kecil" data-aksi="simpan-fav" data-id="${c.id}" aria-pressed="${fav.includes(c.id)}">${fav.includes(c.id) ? 'Tersimpan' : 'Simpan'}</button></div></div>`)
    : html`<div class="kartu">${kosong('Tidak ada campaign yang cocok', 'Ubah saringan atau periksa lagi nanti.')}</div>`}`;
}
FORM['saring-bursa'] = (d) => ({ ke: `#/app/bursa?${new URLSearchParams(Object.entries(d).filter(([, v]) => v))}` });
AKSI['simpan-fav'] = async (d) => { await L.simpanFavorit(d.id); return {}; };

function bursaDetail({ p, u }) {
  const c = L.cariCampaign(p.id);
  if (!c || !c.akad) return html`${kepala('Tidak ditemukan')}`;
  if (c.kuratorId === u.id) return { alih: `#/app/kerja/${c.id}` };
  if (c.status !== 'TERBUKA') return html`${kepala(c.judul, { kode: c.kode })}${catatan('tunggu', 'Campaign ini sudah tidak tersedia di Bursa.')}`;
  const o = orgDari(u);
  return html`${kepala(c.judul, { kode: c.kode, ket: html`${L.cariOrg(c.produsenOrgId).nama} · ${c.kuantitas} ${c.satuan} ${c.bahan}` })}
    <div class="dua"><div class="kolom">
      <section class="kartu"><h2>Deskripsi</h2><p>${c.deskripsi || '–'}</p><dl class="dl" style="margin-top:12px"><dt>Lokasi</dt><dd>${c.lokasi || 'Tidak dibatasi'}</dd><dt>Tenggat</dt><dd>${tglJam(c.tenggatAt)} (sisa ${sisaWaktu(c.tenggatAt - now())})</dd><dt>Mode</dt><dd>Eksklusif: hanya Anda yang mengerjakan setelah mengambil</dd></dl></section>
      <section class="kartu"><h2>Kriteria prestasi</h2><ol style="padding-left:1.2em" class="tumpuk">${c.kriteria.map((k) => html`<li>${k.label}</li>`)}</ol></section>
      <form class="kartu form" data-form="ambil"><input type="hidden" name="id" value="${c.id}"><h2>Qabul</h2>
        <label class="cek"><input type="checkbox" name="qabul" value="1"><span>Saya menerima tawaran ju'alah ini. Saya memahami ju'l hanya menjadi hak saya bila semua kriteria lolos sebelum tenggat, dan kompensasi pembatalan mengikuti progres yang terbukti.</span></label>
        <p class="redup">Campaign aktif Anda: ${L.aktifKurator(u.id)} dari ${L.BATAS_LEVEL[o.level]} (level ${o.level}).</p>
        <p class="galat" data-galat role="alert"></p><button class="tombol utama-aksi" type="submit">Ambil campaign</button></form>
    </div><aside><div class="kartu">${neraca(c.akad, { judul: 'Imbalan terkunci' })}</div></aside></div>`;
}
FORM.ambil = async (d) => { if (d.qabul !== '1') throw new L.Galat('Centang pernyataan qabul.'); await L.ambilCampaign(d.id); return { ke: `#/app/kerja/${d.id}`, pesan: 'Campaign diambil. Selamat bekerja.' }; };

function kerja({ u }) {
  const o = orgDari(u);
  const cs = db.s.campaigns.filter((c) => c.kuratorId === u.id || (c.kuratorOrgId === u.orgId)).reverse();
  const aktif = cs.filter((c) => !STATUS_AKHIR.includes(c.status));
  return html`${kepala('Pekerjaan saya', { ket: `Aktif ${aktif.length} dari ${L.BATAS_LEVEL[o.level]} (level ${o.level})` })}
    <section class="kartu"><h2>Berjalan</h2>${aktif.length ? aktif.map((c) => tiketCampaign(c, `#/app/kerja/${c.id}`)) : kosong('Tidak ada pekerjaan berjalan', 'Ambil campaign di Bursa.', html`<a class="tombol" href="#/app/bursa">Ke Bursa</a>`)}</section>
    <section class="kartu"><h2>Riwayat</h2>${cs.filter((c) => STATUS_AKHIR.includes(c.status)).map((c) => tiketCampaign(c, `#/app/kerja/${c.id}`))}</section>`;
}

function kerjaDetail({ p, u }) {
  const c = L.cariCampaign(p.id);
  if (!c || c.kuratorOrgId !== u.orgId) return html`${kepala('Tidak ditemukan')}<p class="redup">Campaign ini bukan pekerjaan Anda.</p>`;
  const bisa = c.status === 'DIKERJAKAN';
  const ev = L.evaluasiKriteria(c);
  const siap = ev.every((x) => x.hasil === 'LOLOS');
  const pkOk = c.perkenalan.filter((x) => x.status === 'DIKONFIRMASI');
  return html`${kepala(c.judul, { kode: c.kode, ket: html`${status(c.status)} · ${L.cariOrg(c.produsenOrgId).nama}`, aksi: bisa ? html`<button class="tombol bahaya" data-aksi="mundur" data-id="${c.id}">Mundur</button>` : '' })}
    <div class="dua"><div class="kolom">
      <section class="kartu"><h2>Jalur akad</h2>${jalur(c)}</section>
      ${c.status === 'DIKERJAKAN' && c.pertamaDiperiksa ? catatan('gagal', html`Pengajuan terakhir belum memenuhi: ${c.pengajuan.at(-1).hasil.filter((x) => x.hasil !== 'LOLOS').map((x) => x.label).join('; ')}. Perbaiki lalu ajukan ulang sebelum tenggat.`) : ''}
      <section class="kartu"><header><h2>Perkenalan pemasok</h2><span class="redup">Tercatat berstempel waktu</span></header>
        ${c.perkenalan.length ? html`<div class="tabel-wadah"><table><thead><tr><th>Pemasok</th><th>Status</th><th>Sertifikat</th><th class="n">Kapasitas</th></tr></thead><tbody>${c.perkenalan.map((x) => html`<tr><td><b>${x.namaPemasok}</b><br><span class="redup mono">${x.kontak}</span><br><span class="redup">${tglJam(x.at)}</span></td>
          <td><span class="status ${x.status === 'DIKONFIRMASI' ? 'ok' : x.status.startsWith('DITOLAK') ? 'gagal' : 'tunggu'}">${x.status.replace(/_/g, ' ').toLowerCase()}</span></td>
          <td>${x.sertifikat ? html`<span class="mono">${x.sertifikat.nomor}</span><br><span class="redup">${x.sertifikat.status.toLowerCase()} · ${x.sertifikat.sumber}</span>` : '–'}</td><td class="n">${x.data ? `${x.data.kapasitas} ${c.satuan}` : '–'}</td></tr>`)}</tbody></table></div>` : html`<p class="redup">Belum ada perkenalan.</p>`}
        ${bisa ? html`<form class="form" data-form="perkenalan" style="margin-top:14px"><input type="hidden" name="id" value="${c.id}"><div class="baris-isian">
          <label class="isian"><span>Nama usaha pemasok</span><input name="namaPemasok" required></label><label class="isian"><span>Email pemasok</span><input name="kontak" type="email" required></label></div>
          <label class="isian"><span>Catatan (opsional)</span><input name="catatan"></label><p class="redup">Pemasok menerima tautan undangan sekali pakai (7 hari) dan memasukkan OTP. Anda tidak boleh mengisi konfirmasi atas nama pemasok.</p>
          <p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Kirim undangan perkenalan</button></form>` : ''}</section>
      ${blokKontrak(c, u)}
      ${bisa && pkOk.length && (!c.kontrak || c.kontrak.status === 'DITOLAK_PEMASOK') ? html`<form class="kartu form" data-form="draf-kontrak"><input type="hidden" name="id" value="${c.id}"><h2>Draf kontrak pasokan</h2>
        <div class="baris-isian"><label class="isian"><span>Pemasok</span><select name="perkenalanId">${pkOk.map((x) => html`<option value="${x.id}">${x.namaPemasok}</option>`)}</select></label>
          <label class="isian"><span>Volume per bulan (${c.satuan})</span><input name="volume" type="number" min="0.1" step="0.1" value="${c.kuantitas}" required></label>
          <label class="isian"><span>Harga per ${c.satuan} (Rp)</span><input name="harga" type="number" min="1" required></label>
          <label class="isian"><span>Periode</span><input name="periode" value="12 bulan"></label></div>
        <p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Kirim draf ke pemasok dan produsen</button></form>` : ''}
      <section class="kartu"><header><h2>Pemeriksaan kriteria</h2><span class="redup">Pratinjau sebelum diajukan</span></header>${tabelKriteria({ ...c, pengajuan: c.status === 'DIKERJAKAN' ? [] : c.pengajuan })}
        ${bisa ? html`<div style="margin-top:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap" data-wadah><button class="tombol ${siap ? 'utama-aksi' : 'kedua'}" data-aksi="ajukan" data-id="${c.id}">Ajukan prestasi</button><span class="redup">${siap ? 'Semua kriteria lolos pratinjau.' : 'Anda tetap bisa mengajukan; kriteria yang gagal akan dicatat.'}</span><p class="galat" data-galat role="alert"></p></div>` : ''}</section>
      ${blokPesan(c, u)}${blokUlasan(c, u)}
    </div><aside><div class="kartu">${neraca(c.akad, { judul: 'Imbalan Anda' })}</div>${kartuTenggat(c)}
      ${c.status === 'DIKERJAKAN' ? html`<section class="kartu"><h2>Bila produsen membatalkan</h2><p>Kompensasi Anda saat ini: <b class="mono">${rp(L.pratinjauBatal(c).alokasi.kurator)}</b></p><p class="redup">${TINGKAT_LABEL[L.tingkatProgres(c)]}</p></section>` : ''}
    </aside></div>`;
}
FORM.perkenalan = async (d) => { await L.tambahPerkenalan(d.id, d); return { pesan: 'Undangan dikirim ke pemasok.' }; };
FORM['draf-kontrak'] = async (d) => { await L.buatDrafKontrak(d.id, d); return { pesan: 'Draf kontrak dikirim.' }; };
AKSI.ajukan = async (d) => { await L.ajukanPrestasi(d.id); return { pesan: 'Prestasi diajukan dan diperiksa.' }; };
AKSI.mundur = async (d) => { await L.kuratorMundur(d.id); return { ke: '#/app/kerja', pesan: 'Anda mengundurkan diri dari campaign.' }; };

// ================= Transaksi (FR-026) =================
function transaksi({ u }) {
  const cs = db.s.campaigns.filter((c) => c.produsenOrgId === u.orgId || c.kuratorOrgId === u.orgId).map((c) => c.id);
  const tf = db.s.transfer.filter((t) => t.orgId === u.orgId).reverse();
  const masuk = db.s.bank.mutasi.filter((m) => m.jenis === 'MASUK' && cs.includes(m.campaignId) && u.peran === P).reverse();
  return html`${kepala(u.peran === K ? 'Imbalan dan transaksi' : 'Escrow dan transaksi')}
    <section class="kartu"><h2>Transfer ke rekening Anda</h2>${tf.length ? html`<div class="tabel-wadah"><table><thead><tr><th>Waktu</th><th>Campaign</th><th>Jenis</th><th>Status</th><th class="n">Jumlah</th><th></th></tr></thead><tbody>${tf.map((t) => html`<tr><td class="mono">${tglJam(t.at)}</td><td class="mono">${t.kode}</td><td>${t.jenis === 'PENCAIRAN' ? (u.peran === K ? "Ju'l / kompensasi" : 'Pencairan') : 'Pengembalian'}</td><td><span class="status ${t.status === 'BERHASIL' ? 'ok' : t.status === 'GAGAL' ? 'gagal' : 'tunggu'}">${t.status.toLowerCase()}</span></td><td class="n">${rp(t.jumlah)}</td><td>${t.status === 'BERHASIL' ? html`<a href="#/cetak/bukti/${t.id}">Bukti PDF</a>` : ''}</td></tr>`)}</tbody></table></div>` : kosong('Belum ada transfer', 'Pencairan dan pengembalian muncul di sini.')}</section>
    ${u.peran === P ? html`<section class="kartu"><h2>Setoran ke escrow</h2>${masuk.length ? html`<div class="tabel-wadah"><table><thead><tr><th>Waktu</th><th>Keterangan</th><th class="n">Jumlah</th></tr></thead><tbody>${masuk.map((m) => html`<tr><td class="mono">${tglJam(m.at)}</td><td>${m.ket}</td><td class="n">${rp(m.jumlah)}</td></tr>`)}</tbody></table></div>` : kosong('Belum ada setoran', '')}</section>` : ''}`;
}

// ================= Sengketa (FR-033, FR-034) =================
function sengketa({ p, u }) {
  const s = db.s.sengketa.find((x) => x.id === p.id);
  const c = s && L.cariCampaign(s.campaignId);
  const pihak = c && (c.produsenOrgId === u.orgId || c.kuratorId === u.id || ['ADMIN', 'DPS'].includes(u.peran));
  if (!pihak) return html`${kepala('Sengketa tidak ditemukan')}`;
  return html`${kepala(`Sengketa ${c.kode}`, { ket: html`${c.judul} · tahap ${s.tahap.replace('_', ' ').toLowerCase()}` })}
    <div class="dua"><div class="kolom">
      <section class="kartu"><h2>Alasan penolakan produsen</h2><ul class="tumpuk" style="padding-left:1.2em">${s.alasan.map((a) => html`<li><b>${c.kriteria.find((k) => k.id === a.kriteriaId)?.label}</b>: ${a.alasan}</li>`)}</ul></section>
      ${s.opiniDps ? html`<section class="kartu"><h2>Opini DPS</h2><p>${s.opiniDps.isi}</p><p class="redup">${s.opiniDps.oleh} · ${tglJam(s.opiniDps.at)}</p></section>` : ''}
      ${s.keputusan ? catatan(s.keputusan.hasil === 'SELESAI' ? 'ok' : 'gagal', html`<b>Putusan: ${STATUS[s.keputusan.hasil]}</b>. ${s.keputusan.catatan} (${s.keputusan.oleh}, ${tglJam(s.keputusan.at)})`) : ''}
      <section class="kartu"><h2>Kronologi</h2><ul class="waktu">${s.kronologi.map((k) => html`<li><time>${tglJam(k.at)}</time><div><b>${k.oleh}</b><p>${k.isi}</p></div></li>`)}</ul>
        ${!s.keputusan ? html`<form class="form" data-form="kronologi" style="margin-top:12px"><input type="hidden" name="id" value="${s.id}"><label class="isian"><span>Tambah keterangan atau bukti</span><textarea name="isi" rows="2"></textarea></label><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Kirim</button></form>` : ''}</section>
      ${u.peran === 'ADMIN' && !s.keputusan ? html`<form class="kartu form" data-form="putus-sengketa"><input type="hidden" name="id" value="${s.id}"><h2>Putusan mediator</h2>
        <label class="isian"><span>Hasil</span><select name="keputusan"><option value="SELESAI">Prestasi diterima: cairkan ju'l</option><option value="GAGAL_DIKEMBALIKAN">Prestasi tidak terpenuhi: ju'l kembali</option></select></label>
        <label class="isian"><span>Dasar putusan</span><textarea name="catatan" rows="3" required></textarea></label><p class="galat" data-galat role="alert"></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="tombol" type="submit">Tetapkan putusan</button>${s.tahap === 'MEDIASI' && !s.opiniDps ? html`<button class="tombol kedua" type="button" data-aksi="minta-dps" data-id="${s.id}">Minta opini DPS</button>` : ''}</div></form>` : ''}
      ${u.peran === 'DPS' && s.tahap === 'OPINI_DPS' ? html`<form class="kartu form" data-form="opini-sengketa"><input type="hidden" name="id" value="${s.id}"><h2>Opini DPS</h2><label class="isian"><span>Opini</span><textarea name="isi" rows="4" required></textarea></label><p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Terbitkan opini</button></form>` : ''}
    </div><aside><section class="kartu"><h2>Status dana</h2><p>Dana <b>terkunci</b> selama sengketa: <span class="mono">${rp(danaCampaign(c).terkunci)}</span>.</p><p class="redup" style="margin-top:6px">Batas mediasi: ${tglJam(s.mediasiSampai)} (7 hari kerja).</p></section>${kartuTenggat(c)}<section class="kartu"><h2>Kriteria</h2>${tabelKriteria(c)}</section></aside></div>`;
}
FORM.kronologi = async (d) => { await L.tambahKronologi(d.id, d.isi); return {}; };
FORM['putus-sengketa'] = async (d) => { await L.putusSengketa(d.id, d.keputusan, d.catatan); return { pesan: 'Putusan ditetapkan dan dana diproses.' }; };
FORM['opini-sengketa'] = async (d) => { await L.opiniDpsSengketa(d.id, d.isi); return { pesan: 'Opini terbit.' }; };
AKSI['minta-dps'] = async (d) => { await L.mintaOpiniDps(d.id); return { pesan: 'Diteruskan ke DPS.' }; };

// ================= Notifikasi (FR-039) =================
function notifikasi({ u }) {
  const ns = db.s.notifikasi.filter((n) => n.userId === u.id).reverse();
  const pref = u.prefNotif ?? { email: true, pengingat: true };
  return html`${kepala('Notifikasi', { aksi: ns.some((n) => !n.dibaca) ? html`<button class="tombol kedua" data-aksi="baca-semua">Tandai semua dibaca</button>` : '' })}
    <div class="dua"><section class="kartu">${ns.length ? html`<ul class="waktu">${ns.map((n) => html`<li><time>${tglJam(n.at)}</time><div><b>${n.dibaca ? '' : html`<span class="status tunggu" style="margin-right:6px">baru</span>`}${n.judul}</b><p class="redup">${n.isi}</p>${n.link ? html`<a href="${n.link}" data-aksi="buka-notif" data-id="${n.id}" data-link="${n.link}">Buka</a>` : ''}</div></li>`)}</ul>` : kosong('Belum ada notifikasi', 'Perubahan status, dana, dan pengingat tenggat muncul di sini.')}</section>
    <aside><form class="kartu form" data-form="pref-notif"><h2>Preferensi</h2><label class="cek"><input type="checkbox" name="email" value="1" ${pref.email ? 'checked' : ''}><span>Kirim juga lewat email</span></label><label class="cek"><input type="checkbox" name="pengingat" value="1" ${pref.pengingat ? 'checked' : ''}><span>Pengingat tenggat H-3 dan H-1</span></label><p class="redup">Notifikasi dana dan keamanan selalu dikirim.</p><button class="tombol kedua kecil" type="submit">Simpan</button></form></aside></div>`;
}
AKSI['baca-semua'] = () => { const u = penggunaAktif(); db.s.notifikasi.filter((n) => n.userId === u.id).forEach((n) => { n.dibaca = true; }); simpan(); return {}; };
AKSI['buka-notif'] = (d) => { const n = db.s.notifikasi.find((x) => x.id === d.id); if (n) { n.dibaca = true; simpan(); } return { ke: d.link }; };
FORM['pref-notif'] = (d) => { const u = penggunaAktif(); u.prefNotif = { email: d.email === '1', pengingat: d.pengingat === '1' }; simpan(); return { pesan: 'Preferensi disimpan.' }; };

// ================= Organisasi & rekening (FR-006) =================
function organisasi({ u }) {
  const o = orgDari(u);
  const anggota = db.s.users.filter((x) => x.orgId === o.id);
  const ul = db.s.ulasan.filter((x) => x.untukOrg === o.id).reverse();
  return html`${kepala(o.perorangan ? 'Profil dan rekening' : 'Organisasi', { ket: html`${o.nama} · verifikasi ${o.kyb.status.toLowerCase()}${o.level ? ` · Kurator ${o.level}` : ''}` })}
    <div class="dua"><div class="kolom">
      ${!o.perorangan ? html`<section class="kartu"><h2>Anggota</h2><div class="tabel-wadah"><table><thead><tr><th>Nama</th><th>Email</th><th>Peran</th></tr></thead><tbody>${anggota.map((a) => html`<tr><td>${a.nama}</td><td class="mono">${a.email}</td><td>${a.orgRole.toLowerCase()}</td></tr>`)}${o.undanganAnggota.filter((x) => !x.dipakai).map((x) => html`<tr><td class="redup">Diundang</td><td class="mono">${x.email}</td><td>${x.peran.toLowerCase()}</td></tr>`)}</tbody></table></div>
        ${['PEMILIK', 'ADMIN'].includes(u.orgRole) ? html`<form class="form" data-form="undang" style="margin-top:14px"><div class="baris-isian"><label class="isian"><span>Email anggota</span><input name="email" type="email" required></label><label class="isian"><span>Peran</span><select name="peran"><option value="STAF">Staf (tidak bisa menyetujui akad)</option><option value="ADMIN">Admin</option></select></label></div><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Undang</button></form>` : ''}</section>` : ''}
      ${o.jenis === 'KURATOR' ? html`<section class="kartu"><header><h2>Reputasi</h2><span class="mono">${o.ratingCount ? `${o.rating} / 5 dari ${o.ratingCount} ulasan` : 'belum ada ulasan'}</span></header>
        <p class="redup">Level menentukan batas campaign aktif: L1 = 2, L2 = 5, L3 = 10. Naik ke L2 setelah 3 campaign selesai dengan rata-rata ≥ 4; L3 setelah 10 dengan rata-rata ≥ 4,5.</p>
        ${ul.map((x) => html`<p style="margin-top:10px">${bintangRating(x.rating)} <b>${x.namaDari}</b> <span class="redup">${x.kode} · ${x.konteks}</span><br>${x.teks}</p>`)}</section>` : ''}
    </div><aside>
      <form class="kartu form" data-form="rekening"><h2>Rekening tujuan</h2>
        ${o.rekening ? html`<p><b>${o.rekening.bank}</b> <span class="mono">••${o.rekening.nomor.slice(-4)}</span> · a.n. ${o.rekening.nama}</p>` : html`<p class="redup">Belum diatur. Pencairan dan pengembalian dikirim ke rekening ini.</p>`}
        <label class="isian"><span>Bank</span><select name="bank">${['BSI', 'Bank Muamalat', 'BCA Syariah', 'BRI Syariah (BSI)', 'Bank Mega Syariah', 'CIMB Niaga Syariah'].map((b) => html`<option>${b}</option>`)}</select></label>
        <label class="isian"><span>Nomor rekening</span><input name="nomor" inputmode="numeric" required></label><label class="isian"><span>Nama pemilik</span><input name="nama" value="${o.nama}"></label>
        <label class="isian"><span>Kode verifikasi dua langkah</span><input name="kode" inputmode="numeric" maxlength="6" required></label>
        <p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Simpan rekening</button></form>
    </aside></div>`;
}
FORM.undang = async (d) => { await L.undangAnggota(d.email, d.peran); return { pesan: 'Undangan dikirim.' }; };
FORM.rekening = async (d) => { await L.simpanRekening(d, d.kode); return { pesan: 'Rekening disimpan.' }; };

// ================= Keamanan & privasi (FR-003..005, FR-040) =================
function keamanan({ u }) {
  const sesi = db.s.sesi.filter((s) => s.userId === u.id && !s.dicabut).reverse();
  const kini = sessionStorage.getItem(`hm-escrow:sesi:${db.ruang}`) || localStorage.getItem(`hm-escrow:sesi:${db.ruang}`);
  return html`${kepala('Keamanan dan privasi')}
    <div class="grid-2">
      <section class="kartu"><h2>Verifikasi dua langkah</h2>${u.totpAktif ? catatan('ok', 'Aktif. Dibutuhkan untuk menyetujui akad, mengubah rekening, membatalkan, dan persetujuan internal.', 'perisai')
        : u.totpCalon ? html`<form class="form" data-form="aktif-2fa"><p>Masukkan kunci berikut ke aplikasi autentikator (Google Authenticator, Aegis, dll.), lalu tulis kode 6 digit.</p><p class="mono" style="font-size:1.05rem;word-break:break-all;background:var(--ground);padding:10px;border-radius:var(--r)">${u.totpCalon.match(/.{1,4}/g).join(' ')}</p>
          <p class="redup">URI: <span class="mono" style="word-break:break-all">otpauth://totp/HalalMatch:${u.email}?secret=${u.totpCalon}&amp;issuer=HalalMatch</span></p>
          <label class="isian"><span>Kode 6 digit</span><input name="kode" inputmode="numeric" maxlength="6" required style="max-width:200px"></label><p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Aktifkan</button></form>`
        : html`<p class="redup">Belum aktif.</p><button class="tombol" style="margin-top:10px" data-aksi="siapkan-2fa">Siapkan verifikasi dua langkah</button>`}</section>
      <form class="kartu form" data-form="ganti-sandi"><h2>Kata sandi</h2><label class="isian"><span>Kata sandi lama</span><input type="password" name="lama" autocomplete="current-password" required></label><label class="isian"><span>Kata sandi baru</span><input type="password" name="baru" autocomplete="new-password" minlength="10" required></label><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Ganti kata sandi</button></form>
      <section class="kartu"><h2>Sesi aktif</h2><div class="tabel-wadah"><table><thead><tr><th>Perangkat</th><th>Masuk</th><th></th></tr></thead><tbody>${sesi.map((s) => html`<tr><td>${s.perangkat}${s.id === kini ? html` <span class="status ok">sesi ini</span>` : ''}</td><td class="mono">${tglJam(s.dibuatAt)}</td><td>${s.id === kini ? '' : html`<button class="tombol teks kecil" data-aksi="cabut-sesi" data-id="${s.id}">Cabut</button>`}</td></tr>`)}</tbody></table></div></section>
      <section class="kartu"><h2>Data pribadi</h2><ul class="waktu">${u.persetujuan.map((x) => html`<li><time>${tgl(x.at)}</time><div>Menyetujui ${x.dok.replace('-', ' ')} versi ${x.versi}</div></li>`)}</ul>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="tombol kedua" data-aksi="unduh-data">Unduh data saya (JSON)</button>${u.permintaanHapus ? html`<span class="status tunggu">Permintaan hapus diajukan ${tgl(u.permintaanHapus)}</span>` : html`<button class="tombol bahaya" data-aksi="hapus-data">Minta penghapusan data</button>`}</div>
        <p class="redup" style="margin-top:8px">Data transaksi dan audit tetap disimpan sesuai kewajiban retensi.</p></section>
    </div>`;
}
AKSI['siapkan-2fa'] = () => { L.siapkan2fa(); return {}; };
FORM['aktif-2fa'] = async (d) => { await L.aktifkan2fa(d.kode); return { pesan: 'Verifikasi dua langkah aktif.' }; };
FORM['ganti-sandi'] = async (d) => { await L.gantiSandi(d.lama, d.baru); return { pesan: 'Kata sandi diganti.' }; };
AKSI['cabut-sesi'] = async (d) => { await L.cabutSesi(d.id); return { pesan: 'Sesi dicabut.' }; };
AKSI['unduh-data'] = () => {
  const b = new Blob([L.eksporDataSaya()], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'data-saya-halalmatch.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return { tanpaRender: true };
};
AKSI['hapus-data'] = async () => { await L.mintaHapusData(); return { pesan: 'Permintaan penghapusan dikirim ke tim kepatuhan.' }; };

// ================= Dokumen cetak (FR-016, FR-026) =================
function cetakAkad({ p, u }) {
  const c = L.cariCampaign(p.id);
  const boleh = c && (c.produsenOrgId === u.orgId || c.kuratorOrgId === u.orgId || ['ADMIN', 'DPS', 'VERIFIKATOR', 'KEUANGAN'].includes(u.peran));
  if (!boleh || !c.ijab) return html`<p class="galat" style="margin:24px">Dokumen tidak tersedia.</p>`;
  const o = L.cariOrg(c.produsenOrgId); const a = c.akad;
  return html`<div class="no-cetak" style="max-width:820px;margin:16px auto 0;display:flex;gap:8px;padding:0 16px"><a class="tombol kedua" href="#/app/campaign/${c.id}" data-aksi="kembali">Kembali</a><button class="tombol utama-aksi" data-aksi="cetak">${ikon('dokumen')}Cetak / simpan PDF</button></div>
  <article class="dokumen"><h1>Akad Ju'alah dan Wakalah bil Ujrah</h1><p class="nomor">${c.ijab.nomorDokumen} · templat v${c.ijab.versiTemplat} · tarif v${c.ijab.versiTarif} · kebijakan v${c.ijab.versiKompensasi}</p>
    <h2>Para pihak</h2><p><b>Ja'il</b>: ${o.nama}, diwakili ${c.ijab.nama}. <b>Wakil</b>: HalalMatch Escrow. <b>Maj'ul lah</b>: kurator yang melakukan qabul${c.qabul ? `, yaitu ${L.cariUser(c.qabul.userId)?.nama} pada ${tglJam(c.qabul.at)}` : ' (belum ada)'}.</p>
    <h2>Objek ju'alah</h2><p>Menemukan pemasok ${c.kuantitas} ${c.satuan} ${c.bahan} per bulan (${c.kategori}) yang memenuhi seluruh kriteria berikut sebelum ${tglJam(c.tenggatAt)}:</p><ol>${c.kriteria.map((k) => html`<li>${k.label}</li>`)}</ol>
    <h2>Imbalan dan ujrah</h2>${neraca(a, { judul: '', rumus: false })}
    <h2>Ketentuan</h2><ol><li>Ju'l dititipkan di rekening escrow bank mitra dan hanya menjadi hak kurator setelah semua kriteria terverifikasi dan diterima.</li>
      <li>Penerimaan otomatis: bila semua kriteria lolos, termasuk tanda tangan Ja'il pada kontrak pasokan, dan Ja'il tidak menanggapi dalam 3 hari kerja, prestasi dianggap diterima.</li>
      <li>Bila tenggat lewat tanpa prestasi, ju'l kembali 100% kepada Ja'il. Komponen verifikasi ujrah kembali bila belum pernah ada pengajuan yang diperiksa.</li>
      <li>Pembatalan setelah diambil: kompensasi kerja kurator 0%, 10%, atau 20% dari ju'l sesuai progres terbukti.</li>
      <li>Penolakan prestasi membuka mediasi 7 hari kerja dan opini DPS; dana terkunci dan tenggat berhenti selama sengketa.</li></ol>
    <h2>Hasil per skenario</h2>${tabelSkenario(a)}
    <h2>Ijab</h2><p>Disetujui ${c.ijab.nama} pada ${tglJam(c.ijab.at)} dari alamat ${c.ijab.ip}, dengan klausul penerimaan otomatis dicentang terpisah.</p>
  </article>`;
}
AKSI.kembali = () => { history.back(); return { tanpaRender: true }; };

function cetakBukti({ p, u }) {
  const t = db.s.transfer.find((x) => x.id === p.id);
  if (!t || (t.orgId !== u.orgId && !['KEUANGAN', 'ADMIN'].includes(u.peran))) return html`<p class="galat" style="margin:24px">Bukti tidak tersedia.</p>`;
  return html`<div class="no-cetak" style="max-width:820px;margin:16px auto 0;display:flex;gap:8px;padding:0 16px"><button class="tombol kedua" data-aksi="kembali">Kembali</button><button class="tombol utama-aksi" data-aksi="cetak">Cetak / simpan PDF</button></div>
  <article class="dokumen"><h1>Bukti transfer</h1><p class="nomor">${t.id} · ${t.kunci}</p>
    <div class="slip"><div class="baris"><span class="nama">Jenis</span><span class="titik"></span><span class="nilai">${t.jenis}</span></div><div class="baris"><span class="nama">Campaign</span><span class="titik"></span><span class="nilai">${t.kode}</span></div><div class="baris"><span class="nama">Tujuan</span><span class="titik"></span><span class="nilai">${t.tujuan}</span></div><div class="baris"><span class="nama">Waktu</span><span class="titik"></span><span class="nilai">${tglJam(t.selesaiAt)}</span></div><div class="baris neto"><span class="nama">Jumlah</span><span class="titik"></span><span class="nilai">${rp(t.jumlah)}</span></div></div>
    <p class="redup" style="margin-top:16px">Diterbitkan oleh bank syariah mitra (sandbox) atas instruksi HalalMatch Escrow.</p></article>`;
}

daftarRute([
  { pola: '/app', tampil: beranda, akses: [P, K, S], judul: 'Beranda' },
  { pola: '/app/onboarding', tampil: onboarding, akses: [P, K, S], judul: 'Verifikasi akun' },
  { pola: '/app/campaign', tampil: daftarCampaign, akses: [P], judul: 'Campaign saya' },
  { pola: '/app/campaign/baru', tampil: wizard, akses: [P], judul: 'Buat campaign' },
  { pola: '/app/campaign/:id', tampil: detailCampaign, akses: [P], judul: 'Detail campaign' },
  { pola: '/app/campaign/:id/prestasi', tampil: prestasi, akses: [P], judul: 'Tinjau prestasi' },
  { pola: '/app/campaign/:id/batal', tampil: batal, akses: [P], judul: 'Batalkan campaign' },
  { pola: '/app/bursa', tampil: bursa, akses: [K], judul: 'Bursa' },
  { pola: '/app/bursa/:id', tampil: bursaDetail, akses: [K], judul: 'Detail bursa' },
  { pola: '/app/kerja', tampil: kerja, akses: [K], judul: 'Pekerjaan saya' },
  { pola: '/app/kerja/:id', tampil: kerjaDetail, akses: [K], judul: 'Ruang kerja' },
  { pola: '/app/pemasok', tampil: pemasokHal, akses: [S], judul: 'Perkenalan & kontrak' },
  { pola: '/app/transaksi', tampil: transaksi, akses: [P, K], judul: 'Transaksi' },
  { pola: '/app/sengketa/:id', tampil: sengketa, akses: [P, K, 'ADMIN', 'DPS'], judul: 'Sengketa' },
  { pola: '/app/notifikasi', tampil: notifikasi, akses: 'login', judul: 'Notifikasi' },
  { pola: '/app/organisasi', tampil: organisasi, akses: [P, K, S], judul: 'Organisasi' },
  { pola: '/app/akun/keamanan', tampil: keamanan, akses: 'login', judul: 'Keamanan' },
  { pola: '/cetak/akad/:id', tampil: cetakAkad, akses: 'login', rangka: 'polos', judul: 'Dokumen akad' },
  { pola: '/cetak/bukti/:id', tampil: cetakBukti, akses: 'login', rangka: 'polos', judul: 'Bukti transfer' },
]);

export { kartuDana, tabelKriteria, tiketCampaign };
