import { daftarRute, AKSI, MASUKAN } from '../main.js';
import { html, raw, rp, tgl, tglJam, keInputWaktu, dariInputWaktu, bacaRupiah, angka } from '../util.js';
import { ikon, neraca, tabelSkenario, tabelAliran, catatan, kosong } from '../ui.js';
import { db, now } from '../store.js';
import { hitungAkad, ErrorAkad } from '../domain/akad.js';
import { jurnalUntuk, AKUN } from '../domain/ledger.js';
import { totp } from '../keamanan.js';
import { tarifUntukHitung, kompUntukHitung, pesanErrorAkad } from '../layanan.js';
import { WIB } from '../seed.js';

const CONTOH = hitungAkad({ julNominal: 3_000_000n });

function beranda() {
  return html`<div class="isi-publik">
    <section class="pembuka">
      <div>
        <h1>Bayar imbalan setelah pemasok halal <span class="utuh">benar-benar</span> ditemukan.</h1>
        <p class="lead">Produsen menitipkan imbalan (ju'l) di rekening escrow bank syariah mitra. Kurator mencari pemasok yang sertifikat halalnya berlaku dan sanggup memasok sesuai volume. Imbalan cair hanya bila semua kriteria lolos. Bila gagal, ju'l kembali 100%.</p>
        <div class="aksi"><a class="tombol utama-aksi" href="#/simulasi">${ikon('kalkulator')}Hitung simulasi akad</a><a class="tombol kedua" href="#/daftar">Daftar sebagai produsen atau kurator</a><a class="tombol teks" href="#/demo">Lihat Mode Demo ${ikon('panah')}</a></div>
      </div>
      <div class="slip-besar">${neraca(CONTOH, { judul: '', animasi: true, kop: ['SLIP AKAD · CONTOH', '5 ton tepung tapioka'] })}</div>
    </section>
    <section class="bagian" aria-labelledby="h-cara">
      <h2 id="h-cara">Empat langkah, satu rekening escrow</h2>
      <ol class="langkah">
        <li><b>Produsen memasang campaign</b><p>Tulis bahan, volume, dan kriteria terukur. Kalkulator mengunci ju'l dan ujrah sebelum ijab.</p></li>
        <li><b>Dana masuk escrow</b><p>Setoran ke virtual account bank syariah mitra. Campaign tayang setelah dana diterima penuh.</p></li>
        <li><b>Kurator bekerja</b><p>Satu kurator mengambil campaign, memperkenalkan pemasok, dan pemasok mengonfirmasi lewat OTP.</p></li>
        <li><b>Prestasi diverifikasi</b><p>Sertifikat dicek ke registri, volume diukur, kontrak ditandatangani. Lolos: ju'l cair. Gagal: ju'l kembali.</p></li>
      </ol>
    </section>
    <section class="bagian hasil-akad" aria-labelledby="h-hasil">
      <div><h2 id="h-hasil">Setiap hasil sudah dihitung sebelum akad</h2><p class="redup" style="max-width:56ch;margin-bottom:12px">Angka di bawah memakai ju'l Rp3.000.000 dan ujrah 5%. Kalkulator dan transaksi memakai fungsi hitung yang sama, jadi simulasi tidak pernah berbeda dari kenyataan.</p>
        <a href="#/akad">Baca dasar akad ju'alah dan wakalah bil ujrah ${ikon('panah')}</a></div>
      <div class="kartu">${tabelSkenario(CONTOH)}</div>
    </section>
  </div>`;
}

function caraKerja() {
  return html`<div class="isi-publik"><div class="baca">
    <h1>Cara kerja dan alur dana</h1>
    <p class="redup" style="margin-top:8px">Dana tidak pernah berada di rekening operasional platform. Rekening escrow dibuka atas nama campaign di bank syariah atau penyedia jasa pembayaran berizin. Platform hanya memberi instruksi.</p>
  </div>
  <div class="kartu" style="margin-top:24px"><h2>Aliran dana per tahap (contoh ju'l Rp3.000.000)</h2>${tabelAliran(CONTOH)}</div>
  <div class="grid-2" style="margin-top:16px">
    <div class="kartu"><h2>Siapa memegang apa</h2><dl class="dl">
      <dt>Ja'il (produsen)</dt><dd>Menjanjikan ju'l untuk hasil yang terukur, menyetor ju'l + ujrah, menerima atau menolak prestasi.</dd>
      <dt>Maj'ul lah (kurator)</dt><dd>Mengerjakan pencarian. Berhak atas ju'l hanya bila semua kriteria lolos.</dd>
      <dt>Wakil (platform)</dt><dd>Mengelola escrow dan verifikasi dengan ujrah 5% dari ju'l (wakalah bil ujrah).</dd>
      <dt>Bank mitra</dt><dd>Memegang dana dan menjalankan transfer atas instruksi yang tercatat di buku besar.</dd></dl></div>
    <div class="kartu"><h2>Aturan yang dijaga sistem</h2><ul class="tumpuk" style="padding-left:1.2em">
      <li>Ju'l ditetapkan sebagai nominal sebelum akad; persentase langsung diubah ke rupiah.</li>
      <li>Ujrah dibagi dua: komponen escrow menjadi hak saat tayang, komponen verifikasi saat pengajuan pertama diperiksa.</li>
      <li>Prestasi diterima otomatis 3 hari kerja setelah semua kriteria lolos, bila produsen tidak menanggapi.</li>
      <li>Setiap perpindahan dana dicatat berpasangan dan direkonsiliasi harian; selisih menghentikan pencairan.</li></ul></div>
  </div></div>`;
}

function akadPage() {
  return html`<div class="isi-publik"><article class="baca">
    <h1>Akad ju'alah dan wakalah bil ujrah</h1>
    ${catatan('tunggu', "Ringkasan untuk pengguna. Rujukan mengikat adalah teks resmi fatwa DSN-MUI dan templat akad yang disahkan DPS.", 'info')}
    <h2>Ju'alah (Fatwa DSN-MUI No. 62/DSN-MUI/XII/2007)</h2>
    <p>Ju'alah adalah janji atau komitmen (iltizam) untuk memberikan imbalan (ju'l) tertentu atas pencapaian hasil (natijah) yang ditentukan dari suatu pekerjaan. Di HalalMatch, hasilnya adalah pemasok bahan baku halal yang memenuhi kriteria terukur.</p>
    <ul><li><b>Ja'il</b>: pihak yang menjanjikan imbalan, yaitu produsen.</li><li><b>Maj'ul lah</b>: pihak yang mengerjakan, yaitu kurator.</li><li><b>Objek</b>: pekerjaan yang halal, jelas, dan hasilnya dapat diukur.</li><li><b>Ju'l</b>: imbalan yang besarnya ditentukan dan diketahui para pihak saat penawaran.</li><li><b>Shighat</b>: ijab produsen saat menyetujui akad dan qabul kurator saat mengambil campaign.</li></ul>
    <p>Imbalan tidak boleh disyaratkan dibayar di muka. Karena itu ju'l dititipkan di escrow dan baru menjadi hak kurator setelah prestasi terbukti.</p>
    <h2>Wakalah bil ujrah (Fatwa DSN-MUI No. 113/DSN-MUI/IX/2017)</h2>
    <p>Produsen mewakilkan pengelolaan escrow dan verifikasi kepada platform dengan imbalan (ujrah) yang jumlahnya jelas: 5% dari ju'l. Ujrah adalah upah atas pekerjaan yang benar-benar dilakukan, sehingga dibagi dua komponen yang masing-masing menjadi hak saat pekerjaannya selesai.</p>
    <h2>Mengapa tidak ada unsur riba, gharar, dan maisir</h2>
    <ul><li>Tidak ada bunga: dana titipan tidak diperjanjikan menghasilkan imbal hasil bagi siapa pun.</li><li>Gharar ditekan: kriteria prestasi harus terukur, nominal dikunci sebelum akad, dan semua skenario hasil ditampilkan sebelum ijab.</li><li>Bukan untung-untungan: ju'l tidak dibagi berdasarkan undian atau peringkat, hanya berdasarkan prestasi yang terverifikasi.</li></ul>
  </article></div>`;
}

const FAQ = [
  ['Mengapa ujrah tidak dikembalikan setelah campaign tayang?', "Ujrah adalah upah wakalah atas pekerjaan platform. Komponen escrow (setengah ujrah) dibayar untuk membuka VA, menahan dana, dan menayangkan campaign; pekerjaan itu sudah selesai saat tayang. Komponen verifikasi baru menjadi hak setelah pengajuan pertama diperiksa. Bila campaign batal atau gagal tanpa pernah ada pemeriksaan, komponen verifikasi dikembalikan."],
  ["Apa yang terjadi bila pemasok hanya sanggup 2 ton dari 5 ton?", "Kriteria volume tidak terpenuhi. Kurator dapat memperbaiki sebelum tenggat. Bila tetap gagal, ju'l Rp3.000.000 kembali 100% ke produsen dan platform menyimpan ujrah Rp150.000 karena pemeriksaan sudah dilakukan."],
  ['Bisakah produsen membatalkan setelah kurator mulai bekerja?', "Bisa. Kurator mendapat kompensasi kerja dari ju'l sesuai progres yang terbukti: 0% tanpa perkenalan terkonfirmasi, 10% bila pemasok mengonfirmasi perkenalan, 20% bila draf kontrak disetujui pemasok. Jumlahnya ditampilkan sebelum pembatalan dikonfirmasi."],
  ['Bagaimana bila produsen tidak menanggapi hasil?', 'Bila semua kriteria lolos, termasuk tanda tangan produsen sendiri pada kontrak, prestasi diterima otomatis setelah 3 hari kerja. Pengingat dikirim pada hari kerja ke-1 dan ke-2. Klausul ini dicentang terpisah sebelum ijab.'],
  ['Apakah pemasok perlu membuat akun?', 'Tidak. Pemasok menerima tautan undangan sekali pakai (berlaku 7 hari) dan memasukkan OTP 6 digit. Pemasok hanya melihat data yang perlu untuk konfirmasi.'],
  ['Apakah beberapa kurator bisa mengerjakan satu campaign?', 'Versi ini hanya mengenal mode eksklusif: satu kurator per campaign, agar tidak ada perlombaan yang menyerupai untung-untungan.'],
  ['Di mana dana disimpan?', 'Di rekening escrow bank syariah atau penyedia jasa pembayaran berizin. Pada prototipe ini bank berupa sandbox; mitra nyata belum ditetapkan.'],
];

function faq() {
  return html`<div class="isi-publik"><div class="baca"><h1>Pertanyaan yang sering diajukan</h1>
    ${FAQ.map(([t, j]) => html`<details class="kartu" style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">${t}</summary><p style="margin-top:10px;line-height:1.7">${j}</p></details>`)}
  </div></div>`;
}

function legal(judul, bagian) {
  return () => html`<div class="isi-publik"><article class="baca"><h1>${judul}</h1><p class="redup" style="margin-top:6px">Versi 1 · berlaku 1 Sep 2026 · dokumen prototipe, bukan dokumen hukum final</p>
    ${bagian.map(([h, p]) => html`<h2>${h}</h2><p>${p}</p>`)}</article></div>`;
}
const SYARAT = [
  ['Para pihak', "Syarat ini mengatur hubungan antara pengguna (produsen, kurator, pemasok) dan HalalMatch sebagai wakil pengelola escrow dan verifikasi."],
  ['Akad', "Setiap campaign memakai templat akad ju'alah dan wakalah bil ujrah yang disahkan DPS. Versi templat, tarif, dan kebijakan pembatalan dikunci pada saat ijab."],
  ['Dana', "Dana disimpan di rekening escrow bank mitra, bukan di rekening operasional HalalMatch. HalalMatch tidak menjanjikan imbal hasil atas dana titipan."],
  ['Larangan', 'Pengguna dilarang memalsukan identitas pemasok, memakai sertifikat milik pihak lain, atau bertransaksi di luar platform dengan pihak yang diperkenalkan dalam 90 hari (usulan, menunggu pengesahan DPS).'],
  ['Sengketa', 'Penolakan prestasi membuka mediasi 7 hari kerja, opini DPS bila perlu, lalu penyelesaian lanjutan sesuai klausul akad.'],
];
const PRIVASI = [
  ['Data yang dikumpulkan', 'Identitas akun, data badan usaha (NIB, NPWP), identitas kurator (NIK disamarkan), rekening tujuan, dan jejak transaksi.'],
  ['Dasar pemrosesan', 'Pelaksanaan akad, kewajiban hukum (anti pencucian uang, perpajakan), dan persetujuan Anda yang dicatat per versi dokumen.'],
  ['Hak Anda', 'Mengunduh data, meminta koreksi, dan meminta penghapusan, dengan pengecualian data transaksi yang wajib disimpan.'],
  ['Keamanan', 'Kata sandi di-hash, verifikasi dua langkah untuk tindakan keuangan, dan jejak audit berantai. Kebocoran data diberitahukan dalam 3×24 jam sesuai UU PDP.'],
];

function tentang() {
  return html`<div class="isi-publik"><article class="baca"><h1>Tentang prototipe ini</h1>
    <p style="margin-top:10px">Proyek Rancangan Fintech Syariah Berbasis Satu Akad, mata kuliah Teknologi Keuangan Syariah, D-IV Keuangan Syariah.</p>
    <h2>Kelompok</h2><ul><li>Al Fariz Rabani</li><li>Azhar Pratama Amarulloh</li><li>Muhammad Fakhri</li><li>Rizki Fadlillah</li></ul>
    <h2>Yang nyata dan yang sandbox</h2><p>Perhitungan akad, mesin status, dan buku besar berpasangan berjalan sungguhan dan diuji otomatis. Bank escrow, registri BPJPH, tanda tangan elektronik, email, dan aplikasi autentikator diganti sandbox di peramban ini. Semua perusahaan dan orang di dalamnya fiktif.</p>
  </article></div>`;
}

// ---------- Kalkulator simulasi (FR-009..012) ----------
const SKENARIO_JURNAL = {
  berhasil: [['DEPOSIT'], ['TAYANG'], ['AKUI_VERIFIKASI'], ['CAIRKAN_JUL']],
  gagalSetelahPengajuan: [['DEPOSIT'], ['TAYANG'], ['AKUI_VERIFIKASI'], ['KEMBALI_JUL', 'jul']],
  gagalTanpaPengajuan: [['DEPOSIT'], ['TAYANG'], ['KEMBALI_JUL', 'jul'], ['KEMBALI_VERIFIKASI']],
  batalSebelumDiambil: [['DEPOSIT'], ['TAYANG'], ['KEMBALI_JUL', 'jul'], ['KEMBALI_VERIFIKASI']],
  b1: [['DEPOSIT'], ['TAYANG'], ['KOMPENSASI', 'k1'], ['KEMBALI_JUL', 'sisa1'], ['KEMBALI_VERIFIKASI']],
  b2: [['DEPOSIT'], ['TAYANG'], ['KOMPENSASI', 'k2'], ['KEMBALI_JUL', 'sisa2'], ['KEMBALI_VERIFIKASI']],
};
const NAMA_SKENARIO = { berhasil: 'Berhasil', gagalSetelahPengajuan: 'Gagal setelah pengajuan diperiksa', gagalTanpaPengajuan: 'Gagal tanpa pengajuan', batalSebelumDiambil: 'Dibatalkan sebelum diambil', b1: 'Dibatalkan, perkenalan terkonfirmasi', b2: 'Dibatalkan, draf kontrak disetujui' };

function bacaSim(q) {
  const mode = q.mode === 'nominal' ? 'nominal' : 'persen';
  const akadAt = q.akad ? dariInputWaktu(q.akad) : WIB(2026, 10, 1, 0, 0);
  const tenggatAt = q.tenggat ? dariInputWaktu(q.tenggat) : WIB(2026, 10, 15, 23, 59);
  return { mode, jul: q.jul ?? '3000000', persen: q.persen ?? '3', estimasi: q.estimasi ?? '100000000', akadAt, tenggatAt, sk: q.sk ?? 'berhasil' };
}
function hitungSim(v) {
  const input = v.mode === 'nominal' ? { julNominal: bacaRupiah(v.jul) } : (bacaRupiah(v.estimasi) == null || !String(v.persen).trim() ? {} : { julPersenBps: Math.round(Number(String(v.persen).replace(',', '.')) * 100), estimasiNilaiKontrak: bacaRupiah(v.estimasi) });
  if (input.julNominal == null && input.julPersenBps == null) throw new ErrorAkad('INPUT_JUL_TIDAK_LENGKAP', "Isi nominal ju'l, atau persentase beserta estimasi nilai kontrak.");
  if (input.julPersenBps != null && !(input.julPersenBps > 0)) throw new ErrorAkad('INPUT_JUL_TIDAK_LENGKAP', 'Persentase harus lebih dari 0.');
  return hitungAkad({ ...input, akadAt: v.akadAt, tenggatAt: v.tenggatAt }, tarifUntukHitung(), kompUntukHitung());
}

function jurnalSkenario(a, sk) {
  const n = { jul: a.jul, k1: a.kompensasi.PERKENALAN_TERKONFIRMASI, k2: a.kompensasi.DRAF_KONTRAK_DISETUJUI, sisa1: a.jul - a.kompensasi.PERKENALAN_TERKONFIRMASI, sisa2: a.jul - a.kompensasi.DRAF_KONTRAK_DISETUJUI };
  return SKENARIO_JURNAL[sk].flatMap(([e, j]) => jurnalUntuk(e, a, j ? n[j] : undefined));
}

export function hasilSimulasi(v) {
  let a;
  try { a = hitungSim(v); } catch (e) {
    if (e instanceof ErrorAkad) return html`<div class="kartu">${catatan('gagal', pesanErrorAkad(e))}</div>`;
    throw e;
  }
  const map = { b1: 'b1', b2: 'b2' };
  const jr = jurnalSkenario(a, v.sk);
  return html`<div class="dua">
    <div class="kolom">
      <section class="kartu"><header><h2>Hasil tiap pihak per skenario</h2><span class="redup">Tarif v${a.versiTarif} · kebijakan v${a.versiKompensasi}</span></header>${tabelSkenario(a, map[v.sk] ?? v.sk)}</section>
      <section class="kartu"><h2>Aliran dana per tahap</h2>${tabelAliran(a)}</section>
      <section class="kartu"><header><h2>Jurnal skenario: ${NAMA_SKENARIO[v.sk]}</h2><span class="redup">Bukti tiap angka</span></header>
        <div class="tabel-wadah"><table><thead><tr><th>Event</th><th>Akun</th><th class="n">Debit</th><th class="n">Kredit</th></tr></thead>
        <tbody>${jr.map((j) => j.baris.map((b, i) => html`<tr>${i === 0 ? html`<td rowspan="${j.baris.length}">${j.keterangan}</td>` : ''}<td><span class="mono">${b.akun}</span> ${AKUN[b.akun]}</td><td class="n">${b.debit ? rp(b.debit) : ''}</td><td class="n">${b.kredit ? rp(b.kredit) : ''}</td></tr>`))}</tbody></table></div></section>
    </div>
    <aside><div class="kartu">${neraca(a)}</div>
      <div class="kartu"><dl class="dl"><dt>Tenggat</dt><dd>${tglJam(v.tenggatAt)}</dd><dt>Durasi</dt><dd>${Math.round((v.tenggatAt - v.akadAt) / 86_400_000)} hari</dd><dt>Kompensasi 10% / 20%</dt><dd class="mono">${rp(a.kompensasi.PERKENALAN_TERKONFIRMASI)} / ${rp(a.kompensasi.DRAF_KONTRAK_DISETUJUI)}</dd></dl></div></aside>
  </div>`;
}

function simulasi({ q }) {
  const v = bacaSim(q);
  return html`<div class="isi-publik">
    <header class="kepala"><div><h1>Kalkulator simulasi akad</h1><p class="ket">Fungsi hitung yang sama dipakai saat akad disetujui. Ubah angka dan hasil diperbarui langsung.</p></div>
      <div class="aksi"><button class="tombol kedua" data-aksi="cetak-simulasi">${ikon('dokumen')}Unduh PDF simulasi</button></div></header>
    <form class="kartu form" data-masukan="simulasi" aria-label="Parameter simulasi">
      <div class="baris-isian">
        <fieldset class="isian" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:6px">Cara menetapkan ju'l</legend>
          <div class="pilihan-seg"><label><input type="radio" name="mode" value="persen" ${v.mode === 'persen' ? 'checked' : ''}>Persen dari estimasi</label><label><input type="radio" name="mode" value="nominal" ${v.mode === 'nominal' ? 'checked' : ''}>Nominal tetap</label></div></fieldset>
        <label class="isian" data-mode="nominal" ${v.mode === 'persen' ? raw('hidden') : ''}><span>Ju'l (Rp)</span><input class="angka" name="jul" inputmode="numeric" value="${angka(v.jul)}" autocomplete="off"></label>
        <label class="isian" data-mode="persen" ${v.mode === 'nominal' ? raw('hidden') : ''}><span>Persen ju'l (%)</span><input class="angka" name="persen" inputmode="decimal" value="${v.persen}"></label>
        <label class="isian" data-mode="persen" ${v.mode === 'nominal' ? raw('hidden') : ''}><span>Estimasi nilai kontrak (Rp)</span><input class="angka" name="estimasi" inputmode="numeric" value="${angka(v.estimasi)}"></label>
      </div>
      <div class="baris-isian">
        <label class="isian"><span>Tanggal akad (WIB)</span><input type="datetime-local" name="akad" value="${keInputWaktu(v.akadAt)}"></label>
        <label class="isian"><span>Tenggat (WIB)</span><input type="datetime-local" name="tenggat" value="${keInputWaktu(v.tenggatAt)}"></label>
        <label class="isian"><span>Jurnal untuk skenario</span><select name="sk">${Object.entries(NAMA_SKENARIO).map(([k, l]) => html`<option value="${k}" ${v.sk === k ? 'selected' : ''}>${l}</option>`)}</select></label>
      </div>
      <p class="redup">Batas usulan: ju'l Rp500.000 sampai Rp500.000.000; tenggat 3 sampai 90 hari. Nilai ini menunggu pengesahan akhir DPS.</p>
    </form>
    <div id="hasil-sim" style="margin-top:16px" aria-live="polite">${hasilSimulasi(v)}</div>
  </div>`;
}

function nilaiForm(form) {
  const f = Object.fromEntries(new FormData(form));
  return { mode: f.mode, jul: f.jul, persen: f.persen, estimasi: f.estimasi, akad: f.akad, tenggat: f.tenggat, sk: f.sk };
}
MASUKAN.simulasi = (form, el) => {
  const f = nilaiForm(form);
  form.querySelectorAll('[data-mode]').forEach((x) => { x.hidden = x.dataset.mode !== f.mode; });
  if (el?.classList.contains('angka') && el.name !== 'persen') { const d = String(el.value).replace(/\D/g, ''); el.value = d ? angka(d) : ''; }
  const qs = new URLSearchParams({ mode: f.mode, jul: String(f.jul ?? '').replace(/\D/g, ''), persen: f.persen ?? '', estimasi: String(f.estimasi ?? '').replace(/\D/g, ''), akad: f.akad, tenggat: f.tenggat, sk: f.sk });
  history.replaceState(null, '', `#/simulasi?${qs}`);
  document.getElementById('hasil-sim').innerHTML = String(hasilSimulasi(bacaSim(Object.fromEntries(qs))));
};
AKSI['cetak-simulasi'] = () => { const qs = location.hash.split('?')[1] ?? ''; return { ke: `#/cetak/simulasi?${qs}` }; };

function cetakSimulasi({ q }) {
  const v = bacaSim(q);
  let a; try { a = hitungSim(v); } catch (e) { return html`<p class="galat">${e.message}</p>`; }
  return html`<div class="no-cetak" style="max-width:820px;margin:16px auto 0;display:flex;gap:8px;padding:0 16px"><a class="tombol kedua" href="#/simulasi?${raw(location.hash.split('?')[1] ?? '')}">Kembali</a><button class="tombol utama-aksi" data-aksi="cetak">${ikon('dokumen')}Cetak / simpan PDF</button></div>
  <article class="dokumen"><div class="tanda-air" aria-hidden="true">SIMULASI</div>
    <h1>Simulasi Akad Ju'alah dan Wakalah bil Ujrah</h1><p class="nomor">Dibuat ${tglJam(now())} · bukan dokumen akad</p>
    ${neraca(a, { judul: 'Neraca dana', rumus: false })}
    <h2>Hasil per skenario</h2>${tabelSkenario(a)}
    <h2>Aliran dana</h2>${tabelAliran(a)}
    <p class="redup" style="margin-top:16px">Tenggat ${tglJam(v.tenggatAt)}. Tarif versi ${a.versiTarif}, kebijakan pembatalan versi ${a.versiKompensasi}. Dokumen ini bertanda SIMULASI dan tidak mengikat.</p>
  </article>`;
}
AKSI.cetak = () => { window.print(); return { tanpaRender: true }; };

// ---------- Sandbox: kotak surat dan autentikator ----------
function kotakSurat({ q }) {
  const f = (q.ke ?? '').toLowerCase();
  const daftar = [...db.s.surat].reverse();
  return html`<div class="isi-publik">
    <header class="kepala"><div><h1>Kotak surat sandbox</h1><p class="ket">Pengganti email selama prototipe: tautan verifikasi, reset sandi, undangan pemasok, dan OTP muncul di sini.</p></div><span class="lencana-sandbox">${ikon('surat')}Sandbox · ruang ${db.ruang}</span></header>
    <form class="kartu" style="margin-bottom:16px" data-masukan="saring-surat"><label class="isian"><span>Saring alamat penerima</span><input name="ke" value="${q.ke ?? ''}" placeholder="mis. agus@sumberpati.example" autocomplete="off"></label></form>
    ${daftar.length ? html`<div class="kolom">${daftar.slice(0, 60).map((s) => html`<article class="kartu" data-surat="${s.ke}" ${f && !s.ke.includes(f) ? raw('hidden') : ''}>
      <header><h2 style="text-transform:none;letter-spacing:0;color:var(--ink);font-size:var(--t-body)">${s.subjek}</h2><span class="redup mono">${tglJam(s.at)}</span></header>
      <p class="redup">Kepada: <span class="mono">${s.ke}</span></p><p style="margin-top:6px">${s.isi}</p>
      ${s.link ? html`<p style="margin-top:10px"><a class="tombol kedua kecil" href="${s.link}">Buka tautan ${ikon('panah')}</a></p>` : ''}</article>`)}</div>`
    : html`<div class="kartu">${kosong('Belum ada surat', 'Surat muncul setelah Anda mendaftar, meminta reset sandi, atau kurator mengirim undangan.')}</div>`}
  </div>`;
}
MASUKAN['saring-surat'] = (form) => {
  const f = form.ke.value.trim().toLowerCase();
  history.replaceState(null, '', `#/kotak-surat?ke=${encodeURIComponent(f)}`);
  document.querySelectorAll('[data-surat]').forEach((a) => { a.hidden = Boolean(f) && !a.dataset.surat.includes(f); });
};

function autentikator() {
  const akun = db.s.users.filter((u) => u.totpAktif || u.totpCalon);
  return html`<div class="isi-publik">
    <header class="kepala"><div><h1>Autentikator sandbox</h1><p class="ket">Pada produksi kode ini ada di aplikasi autentikator ponsel Anda. Di prototipe, kode TOTP (RFC 6238, 30 detik) untuk akun di peramban ini ditampilkan di sini.</p></div><span class="lencana-sandbox">${ikon('jam')}Sandbox</span></header>
    <div class="kartu"><div class="tabel-wadah"><table><thead><tr><th>Akun</th><th>Peran</th><th class="n">Kode saat ini</th><th class="n">Sisa</th></tr></thead>
    <tbody>${akun.map((u) => html`<tr><td>${u.nama}<br><span class="redup mono">${u.email}</span></td><td>${u.peran}${u.totpCalon && !u.totpAktif ? ' · sedang diaktifkan' : ''}</td><td class="n" style="font-size:1.25rem;font-weight:700" data-totp="${u.totpAktif ? u.totpRahasia : u.totpCalon}" data-email="${u.email}">······</td><td class="n" data-sisa>–</td></tr>`)}</tbody></table></div></div>
  </div>`;
}
let tTotp;
async function segarkanTotp(root) {
  for (const el of root.querySelectorAll('[data-totp]')) el.textContent = await totp(el.dataset.totp, Date.now());
  const sisa = 30 - Math.floor(Date.now() / 1000) % 30;
  root.querySelectorAll('[data-sisa]').forEach((x) => { x.textContent = `${sisa} dtk`; });
}

daftarRute([
  { pola: '/', tampil: beranda, akses: 'tamu', judul: 'Beranda' },
  { pola: '/cara-kerja', tampil: caraKerja, akses: 'tamu', judul: 'Cara kerja' },
  { pola: '/akad', tampil: akadPage, akses: 'tamu', judul: 'Akad' },
  { pola: '/faq', tampil: faq, akses: 'tamu', judul: 'FAQ' },
  { pola: '/syarat-layanan', tampil: legal('Syarat layanan', SYARAT), akses: 'tamu', judul: 'Syarat layanan' },
  { pola: '/kebijakan-privasi', tampil: legal('Kebijakan privasi', PRIVASI), akses: 'tamu', judul: 'Kebijakan privasi' },
  { pola: '/tentang', tampil: tentang, akses: 'tamu', judul: 'Tentang' },
  { pola: '/simulasi', tampil: simulasi, akses: 'tamu', judul: 'Simulasi akad' },
  { pola: '/cetak/simulasi', tampil: cetakSimulasi, akses: 'tamu', rangka: 'polos', judul: 'PDF simulasi' },
  { pola: '/kotak-surat', tampil: kotakSurat, akses: 'tamu', judul: 'Kotak surat sandbox' },
  { pola: '/autentikator', tampil: autentikator, akses: 'tamu', judul: 'Autentikator sandbox', setelah: (root) => { clearInterval(tTotp); segarkanTotp(root); tTotp = setInterval(() => { if (!document.querySelector('[data-totp]')) clearInterval(tTotp); else segarkanTotp(document); }, 1000); } },
]);

export { tgl };
