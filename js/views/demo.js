// Mode Demo (FR-042): ruang data terpisah, jam virtual, peran tanpa sandi, skenario laporan.
import { daftarRute, AKSI, render, BERANDA_PERAN } from '../main.js';
import { html, raw, rp, tglJam } from '../util.js';
import { ikon, neraca, catatan, status, toast } from '../ui.js';
import { db, now, simpan, muat, gantiRuang, hapusRuang, majukanJam, setSesi, penggunaAktif } from '../store.js';
import { uid } from '../util.js';
import * as L from '../layanan.js';
import { seedDemo, seedUtama, sebagai, WIB, AKUN_CONTOH } from '../seed.js';

const set = (t) => { if (t > db.s.jam.tetap) db.s.jam.tetap = t; };
const c0 = () => L.cariCampaign(db.s.demo?.campaignId);
const pemasokTerakhir = (c) => c.perkenalan.at(-1);
async function konfirmasiOtp(data) {
  const link = db.s.surat.filter((s) => s.link?.startsWith('#/undangan/')).at(-1).link;
  const token = link.split('/').pop();
  await L.kirimOtp(token);
  const otp = db.s.surat.at(-1).isi.match(/\d{6}/)[0];
  await L.cekOtp(token, otp);
  await L.konfirmasiPemasok(token, true, data);
}

const LANGKAH = {
  berhasil: [
    { siapa: 'Kurator', judul: 'Budi Santoso mengambil campaign (qabul)', waktu: WIB(2026, 10, 2, 9), selesai: (c) => Boolean(c.kuratorId), jalan: (c) => sebagai('budi@kurator.example', () => L.ambilCampaign(c.id)) },
    { siapa: 'Kurator', judul: 'Memperkenalkan CV Sumber Pati Lampung; undangan + OTP terkirim', waktu: WIB(2026, 10, 7, 10), selesai: (c) => c.perkenalan.length > 0, jalan: (c) => sebagai('budi@kurator.example', () => L.tambahPerkenalan(c.id, { namaPemasok: 'CV Sumber Pati Lampung', kontak: 'agus@sumberpati.example' })) },
    { siapa: 'Pemasok', judul: 'Pemasok memasukkan OTP: kapasitas 6 ton, sertifikat ID00410000123450826', waktu: WIB(2026, 10, 8, 13), selesai: (c) => pemasokTerakhir(c)?.status === 'DIKONFIRMASI', jalan: () => konfirmasiOtp({ nib: '8120009876543', namaUsaha: 'CV Sumber Pati Lampung', penanggungJawab: 'Agus Pranoto', kapasitas: 6, nomorSertifikat: 'ID00410000123450826' }) },
    { siapa: 'Kurator + Pemasok', judul: 'Draf kontrak 5 ton/bulan dikirim dan disetujui pemasok', waktu: WIB(2026, 10, 10, 10), selesai: (c) => Boolean(c.kontrak?.disetujuiPemasokAt), jalan: async (c) => { await sebagai('budi@kurator.example', () => L.buatDrafKontrak(c.id, { perkenalanId: pemasokTerakhir(c).id, volume: 5, harga: 10_000_000, periode: '2 bulan' })); await konfirmasiOtp(); } },
    { siapa: 'Produsen', judul: 'Rina Kartika menandatangani kontrak (e-sign sandbox)', waktu: WIB(2026, 10, 12, 9), selesai: (c) => Boolean(c.kontrak?.ttdProdusenAt), jalan: (c) => sebagai('rina@berkahrasa.example', (k) => L.tandatanganiKontrak(c.id, k)) },
    { siapa: 'Kurator', judul: 'Mengajukan prestasi; semua kriteria lolos, batas konfirmasi Senin 19 Okt', waktu: WIB(2026, 10, 14, 17), selesai: (c) => c.pengajuan.length > 0, jalan: (c) => sebagai('budi@kurator.example', () => L.ajukanPrestasi(c.id)) },
    { siapa: 'Produsen', judul: "Produsen menerima: ju'l Rp3.000.000 cair ke kurator", waktu: WIB(2026, 10, 15, 10), selesai: (c) => c.status === 'SELESAI', jalan: (c) => sebagai('rina@berkahrasa.example', () => L.terimaPrestasi(c.id)) },
  ],
  gagal: [
    { siapa: 'Kurator', judul: 'Budi Santoso mengambil campaign (qabul)', waktu: WIB(2026, 10, 2, 9), selesai: (c) => Boolean(c.kuratorId), jalan: (c) => sebagai('budi@kurator.example', () => L.ambilCampaign(c.id)) },
    { siapa: 'Kurator', judul: 'Memperkenalkan UD Tapioka Jaya', waktu: WIB(2026, 10, 7, 10), selesai: (c) => c.perkenalan.length > 0, jalan: (c) => sebagai('budi@kurator.example', () => L.tambahPerkenalan(c.id, { namaPemasok: 'UD Tapioka Jaya', kontak: 'jual@tapiokajaya.example' })) },
    { siapa: 'Pemasok', judul: 'Pemasok mengonfirmasi: hanya sanggup 2 ton/bulan', waktu: WIB(2026, 10, 8, 13), selesai: (c) => pemasokTerakhir(c)?.status === 'DIKONFIRMASI', jalan: () => konfirmasiOtp({ nib: '8120001112223', namaUsaha: 'UD Tapioka Jaya', penanggungJawab: 'Slamet Riyadi', kapasitas: 2, nomorSertifikat: 'ID00410000123450826' }) },
    { siapa: 'Kurator', judul: 'Mengajukan prestasi; kriteria volume gagal, kembali ke Dikerjakan', waktu: WIB(2026, 10, 9, 9), selesai: (c) => c.pengajuan.length > 0, jalan: (c) => sebagai('budi@kurator.example', () => L.ajukanPrestasi(c.id)) },
    { siapa: 'Sistem', judul: "Tenggat 15 Okt 23.59 lewat: ju'l Rp3.000.000 kembali 100%, platform Rp150.000", waktu: WIB(2026, 10, 16, 0, 5), selesai: (c) => c.status === 'GAGAL_DIKEMBALIKAN', jalan: () => L.jalankanPenjadwal() },
  ],
};
LANGKAH.nol = [];

async function jalankanLangkah(i) {
  const c = c0(); const l = LANGKAH[db.s.demo.skenario][i];
  set(l.waktu);
  await l.jalan(c);
  await L.jalankanPenjadwal();
  simpan();
}

function demoPage() {
  const aktif = db.ruang === 'demo';
  const sk = db.s.demo?.skenario;
  const c = aktif ? c0() : null;
  const langkah = aktif ? LANGKAH[sk] ?? [] : [];
  const berikut = c ? langkah.findIndex((l) => !l.selesai(c)) : -1;
  const u = penggunaAktif();
  return html`<div class="isi-publik">
    <header class="kepala"><div><h1>Mode Demo</h1><p class="ket">Ruang data terpisah dengan jam virtual mulai 1 Okt 2026. Pilih skenario dari laporan, lalu jalankan langkahnya satu per satu, atau masuk sebagai peran mana pun dan klik sendiri.</p></div>
      ${aktif ? html`<div class="aksi"><button class="tombol kedua" data-aksi="mulai-demo" data-skenario="${sk}">${ikon('putar')}Ulangi skenario</button></div>` : ''}</header>
    <section class="grid-3" aria-label="Pilih skenario">
      ${[['berhasil', 'Skenario berhasil', "Pemasok sanggup 6 ton dengan sertifikat berlaku. Ju'l Rp3.000.000 cair ke kurator, platform Rp150.000."],
        ['gagal', 'Skenario gagal', "Pemasok hanya 2 ton. Kriteria volume gagal, tenggat lewat, ju'l kembali 100% dan platform menyimpan Rp150.000."],
        ['nol', 'Mulai dari nol', 'Belum ada campaign. Masuk sebagai produsen dan pasang campaign lewat wizard 5 langkah.']].map(([k, j, t]) => html`<article class="kartu" style="${sk === k && aktif ? 'outline:3px solid var(--kuning)' : ''}"><h2 style="text-transform:none;letter-spacing:0;color:var(--ink);font-size:1rem">${j}</h2><p class="redup" style="margin:6px 0 14px">${t}</p><button class="tombol ${sk === k && aktif ? 'kedua' : ''}" data-aksi="mulai-demo" data-skenario="${k}">${sk === k && aktif ? 'Mulai ulang' : 'Mulai skenario'}</button></article>`)}
    </section>
    ${aktif ? html`<div class="dua" style="margin-top:20px"><div class="kolom">
      ${c ? html`<section class="kartu"><header><h2>Langkah skenario</h2>${berikut >= 0 ? html`<button class="tombol utama-aksi" data-aksi="putar-demo">${ikon('panah')}Putar semua langkah</button>` : ''}</header>
        <ol class="waktu">${langkah.map((l, i) => { const ok = l.selesai(c); return html`<li><time>${tglJam(l.waktu)}</time><div><span class="status ${ok ? 'ok' : i === berikut ? 'tunggu' : ''}">${ok ? 'selesai' : i === berikut ? 'berikutnya' : 'menunggu'}</span> <b>${l.siapa}</b><p>${l.judul}</p>${i === berikut ? html`<button class="tombol kecil" style="margin-top:6px" data-aksi="langkah-demo" data-i="${i}">Jalankan langkah ini</button>` : ''}</div></li>`; })}</ol>
        ${berikut < 0 ? catatan(c.status === 'SELESAI' ? 'ok' : 'gagal', html`Skenario selesai: ${status(c.status)}. Lihat jurnal di <a href="#/ops/campaign/${c.id}" data-aksi="peran-demo" data-email="hendra@halalmatch.example" data-ke="#/ops/campaign/${c.id}">panel keuangan</a>.`) : ''}
        ${sk === 'berhasil' && berikut === 6 ? html`<p class="redup" style="margin-top:10px">Alternatif: jangan terima, tekan "+1 hari" beberapa kali sampai lewat Senin 19 Okt 17.00 WIB; prestasi diterima otomatis.</p>` : ''}</section>`
      : html`<section class="kartu"><h2>Panduan mulai dari nol</h2><ol class="tumpuk" style="padding-left:1.2em"><li>Masuk sebagai Produsen (Rina), buka Campaign saya, lalu Buat campaign.</li><li>Isi 5 langkah. Kode 2FA ada di Autentikator sandbox.</li><li>Bayar VA lewat bank sandbox.</li><li>Masuk sebagai Kurator (Budi), ambil di Bursa, kirim undangan pemasok.</li><li>Buka undangan dari Kotak surat, masukkan OTP sebagai pemasok.</li></ol></section>`}
    </div><aside>
      <section class="kartu"><h2>Masuk sebagai</h2><p class="redup" style="margin-bottom:10px">Hanya di Mode Demo; tanpa kata sandi.${u ? html` Sekarang: <b>${u.nama}</b>.` : ''}</p>
        <div style="display:grid;gap:6px">${AKUN_CONTOH.map((a) => html`<button class="tombol ${u?.email === a.email ? '' : 'kedua'} kecil" style="justify-content:space-between" data-aksi="peran-demo" data-email="${a.email}"><span>${a.nama}</span><span class="redup" style="${u?.email === a.email ? 'color:#fff' : ''}">${a.ket}</span></button>`)}</div></section>
      ${c ? html`<div class="kartu">${neraca(c.akad, { judul: `Neraca ${c.kode}` })}</div>` : ''}
    </aside></div>` : catatan('info', 'Anda di ruang utama. Memulai skenario akan memindahkan Anda ke ruang demo; data ruang utama tidak tersentuh.')}
  </div>`;
}

AKSI['mulai-demo'] = async (d) => {
  hapusRuang('demo'); gantiRuang('demo'); db.s = null;
  await seedDemo(d.skenario);
  return { ke: '#/demo', pesan: 'Mode Demo dimulai.' };
};
AKSI['keluar-demo'] = async () => {
  gantiRuang('utama');
  if (!db.s?.disiapkan) { db.s = null; await seedUtama(); }
  return { ke: '#/', pesan: 'Kembali ke ruang utama.' };
};
AKSI['peran-demo'] = (d) => {
  if (db.ruang !== 'demo') throw new L.Galat('Masuk tanpa sandi hanya tersedia di Mode Demo.');
  const u = db.s.users.find((x) => x.email === d.email);
  const s = { id: uid('ses_'), userId: u.id, perangkat: 'Mode Demo', dibuatAt: now(), terakhir: now(), dicabut: false };
  db.s.sesi.push(s); setSesi(s.id, false); simpan();
  return { ke: d.ke || BERANDA_PERAN[u.peran], pesan: `Masuk sebagai ${u.nama}.` };
};
AKSI.majukan = async (d) => { majukanJam(Number(d.ms)); await L.jalankanPenjadwal(); simpan(); return { pesan: `Jam demo: ${tglJam(now())}` }; };
AKSI['majukan-tenggat'] = async () => {
  const aktif = db.s.campaigns.filter((c) => ['TERBUKA', 'DIKERJAKAN', 'MENUNGGU_KONFIRMASI'].includes(c.status));
  const target = aktif.map((c) => (c.status === 'MENUNGGU_KONFIRMASI' ? c.pengajuan.at(-1).autoAcceptAt : L.tenggatEfektif(c))).sort((a, b) => a - b)[0];
  if (!target) throw new L.Galat('Tidak ada tenggat atau batas konfirmasi yang berjalan.');
  db.s.jam.tetap = Math.max(now(), target + 60_000);
  await L.jalankanPenjadwal(); simpan();
  return { pesan: `Jam demo dimajukan ke ${tglJam(now())}.` };
};
AKSI['langkah-demo'] = async (d) => { await jalankanLangkah(Number(d.i)); return { pesan: 'Langkah dijalankan.' }; };
AKSI['putar-demo'] = async () => {
  const langkah = LANGKAH[db.s.demo.skenario];
  for (let i = 0; i < langkah.length; i++) {
    if (langkah[i].selesai(c0())) continue;
    await jalankanLangkah(i);
    toast(langkah[i].judul);
    await render();
    await new Promise((r) => setTimeout(r, 900));
  }
  return { pesan: 'Skenario selesai.' };
};

daftarRute([{ pola: '/demo', tampil: demoPage, akses: 'tamu', judul: 'Mode Demo' }]);
export { raw, rp, muat };
