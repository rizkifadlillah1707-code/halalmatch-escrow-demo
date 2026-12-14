import { daftarRute, FORM, AKSI } from '../main.js';
import { html, raw, rp, tgl, tglJam, angka } from '../util.js';
import { ikon, neraca, jalur, kepala, status, catatan, kosong } from '../ui.js';
import { db, now, simpan, audit as catatAudit, penggunaAktif, verifikasiRantaiAudit } from '../store.js';
import { STATUS, STATUS_AKHIR } from '../domain/mesin.js';
import { saldoAkun, AKUN } from '../domain/ledger.js';
import * as L from '../layanan.js';
import { danaCampaign, kartuDana, tabelKriteria } from './app.js';

const OPS = ['VERIFIKATOR', 'KEUANGAN', 'ADMIN', 'DPS'];

// ================= Verifikasi (KYB/KYC, sertifikat manual, FraudFlag) =================
function verifikasi() {
  const kyb = db.s.orgs.filter((o) => o.kyb.status === 'DITINJAU');
  const manual = db.s.campaigns.flatMap((c) => c.perkenalan.filter((p) => p.sertifikat?.status === 'MANUAL').map((p) => ({ c, p })));
  const flag = db.s.laporanPengguna.filter((x) => x.jenis === 'FRAUD_FLAG').reverse();
  return html`${kepala('Antrean verifikasi', { ket: 'Target layanan: 2 hari kerja' })}
    <section class="kartu"><header><h2>KYB / KYC</h2><span class="angka">${kyb.length}</span></header>${kyb.length ? kyb.map((o) => html`<form class="form" data-form="putus-kyb" style="padding:14px 0;border-bottom:1px solid var(--rule-2)"><input type="hidden" name="id" value="${o.id}">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><b>${o.nama}</b> <span class="redup">${o.perorangan ? 'Kurator perorangan' : o.jenis.toLowerCase()} · diajukan ${tglJam(o.kyb.diajukanAt)}</span></div></div>
      <dl class="dl">${Object.entries(o.kyb.data).filter(([, v]) => v).map(([k, v]) => html`<dt>${k}</dt><dd class="mono">${v}</dd>`)}</dl>
      <label class="isian"><span>Catatan (wajib bila ditolak)</span><input name="catatan"></label><p class="galat" data-galat role="alert"></p>
      <div style="display:flex;gap:8px"><button class="tombol" type="submit" name="putusan" value="1">Setujui</button><button class="tombol bahaya" type="submit" name="putusan" value="0">Tolak</button></div></form>`) : kosong('Antrean kosong', 'Tidak ada pengajuan KYB/KYC yang menunggu.')}</section>
    <section class="kartu"><header><h2>Sertifikat halal: cek manual</h2><span class="angka">${manual.length}</span></header>${manual.length ? manual.map(({ c, p }) => html`<form class="form" data-form="putus-sertifikat" style="padding:14px 0;border-bottom:1px solid var(--rule-2)"><input type="hidden" name="cid" value="${c.id}"><input type="hidden" name="pid" value="${p.id}">
      <p><b class="mono">${p.sertifikat.nomor}</b> · ${p.namaPemasok} untuk ${c.kode} (${c.bahan})</p><p class="redup">Tidak ditemukan di registri BPJPH sandbox. Cocokkan dengan dokumen fisik atau situs resmi.</p>
      <label class="isian"><span>Catatan</span><input name="catatan" required></label><p class="galat" data-galat role="alert"></p>
      <div style="display:flex;gap:8px"><button class="tombol" type="submit" name="valid" value="1">Valid</button><button class="tombol bahaya" type="submit" name="valid" value="0">Tidak valid</button></div></form>`) : kosong('Tidak ada sertifikat yang menunggu', 'Sertifikat yang tidak dikenali registri muncul di sini.')}</section>
    <section class="kartu"><header><h2>FraudFlag</h2><span class="angka">${flag.length}</span></header>${flag.length ? html`<ul class="waktu">${flag.map((f) => html`<li><time>${tglJam(f.at)}</time><div><b>${L.cariUser(f.userId)?.nama}</b> · ${L.cariCampaign(f.campaignId)?.kode}<p class="redup">${f.ket}</p></div></li>`)}</ul>` : kosong('Tidak ada tanda kecurangan', '')}</section>`;
}
FORM['putus-kyb'] = async (d, _f, b) => { await L.putuskanKyb(d.id, b?.value === '1', d.catatan); return { pesan: 'Keputusan tersimpan.' }; };
FORM['putus-sertifikat'] = async (d, _f, b) => { await L.putuskanSertifikatManual(d.cid, d.pid, b?.value === '1', d.catatan); return { pesan: 'Hasil verifikasi manual tersimpan.' }; };

// ================= Semua campaign =================
function opsCampaign({ q }) {
  let cs = [...db.s.campaigns].reverse();
  if (q.status) cs = cs.filter((c) => c.status === q.status);
  return html`${kepala('Semua campaign', { ket: `${db.s.campaigns.length} campaign` })}
    <nav class="tab" aria-label="Saring status"><a href="#/ops/campaign" ${!q.status ? raw('aria-current="true"') : ''}>Semua</a>${Object.entries(STATUS).map(([k, l]) => html`<a href="#/ops/campaign?status=${k}" ${q.status === k ? raw('aria-current="true"') : ''}>${l}<span class="angka">${db.s.campaigns.filter((c) => c.status === k).length}</span></a>`)}</nav>
    <section class="kartu">${cs.length ? html`<div class="tabel-wadah"><table><thead><tr><th>Kode</th><th>Judul</th><th>Produsen</th><th>Kurator</th><th>Status</th><th class="n">Ju'l</th><th class="n">Terkunci</th></tr></thead><tbody>${cs.map((c) => html`<tr><td class="mono"><a href="#/ops/campaign/${c.id}">${c.kode}</a></td><td>${c.judul}</td><td>${L.cariOrg(c.produsenOrgId)?.nama}</td><td>${c.kuratorId ? L.cariUser(c.kuratorId)?.nama : '–'}</td><td>${status(c.status)}</td><td class="n">${c.akad ? rp(c.akad.jul) : '–'}</td><td class="n">${c.akad ? rp(danaCampaign(c).terkunci) : '–'}</td></tr>`)}</tbody></table></div>` : kosong('Tidak ada campaign', '')}</section>`;
}

function opsCampaignDetail({ p }) {
  const c = L.cariCampaign(p.id);
  if (!c) return html`${kepala('Tidak ditemukan')}`;
  const jr = db.s.jurnal.filter((j) => j.campaignId === c.id);
  return html`${kepala(c.judul, { kode: c.kode, ket: html`${status(c.status)} · ${L.cariOrg(c.produsenOrgId)?.nama}`, aksi: c.ijab ? html`<a class="tombol kedua" href="#/cetak/akad/${c.id}">Dokumen akad</a>` : '' })}
    <div class="dua"><div class="kolom"><section class="kartu"><h2>Jalur akad</h2>${jalur(c)}</section>
      ${c.kuratorId ? html`<section class="kartu"><h2>Kriteria</h2>${tabelKriteria(c)}</section>` : ''}
      <section class="kartu"><h2>Jurnal campaign</h2>${tabelJurnal(jr)}</section>
      <section class="kartu"><h2>Riwayat</h2><ul class="waktu">${[...c.riwayat].reverse().map((r) => html`<li><time>${tglJam(r.at)}</time><div>${STATUS[r.dari]} → ${status(r.ke)} <span class="redup">${r.event} · ${r.oleh === 'sistem' ? 'sistem' : L.cariUser(r.oleh)?.nama ?? r.oleh} ${r.catatan ? `· ${r.catatan}` : ''}</span></div></li>`)}</ul></section>
    </div><aside>${c.akad ? html`<div class="kartu">${neraca(c.akad)}</div>${kartuDana(c)}` : ''}</aside></div>`;
}

function tabelJurnal(jr) {
  if (!jr.length) return kosong('Belum ada jurnal', '');
  return html`<div class="tabel-wadah"><table><thead><tr><th>Waktu</th><th>Keterangan</th><th>Akun</th><th class="n">Debit</th><th class="n">Kredit</th></tr></thead>
    <tbody>${jr.map((j) => j.baris.map((b, i) => html`<tr>${i === 0 ? html`<td rowspan="${j.baris.length}" class="mono">${tglJam(j.at)}<br><span class="redup">${j.kode}</span></td><td rowspan="${j.baris.length}">${j.keterangan}</td>` : ''}<td><span class="mono">${b.akun}</span> ${AKUN[b.akun] ?? ''}</td><td class="n">${b.debit ? rp(b.debit) : ''}</td><td class="n">${b.kredit ? rp(b.kredit) : ''}</td></tr>`))}</tbody></table></div>`;
}

// ================= Sengketa =================
function opsSengketa() {
  const ss = [...db.s.sengketa].reverse();
  return html`${kepala('Antrean sengketa', { ket: 'Mediasi 7 hari kerja, lalu opini DPS bila perlu' })}
    <section class="kartu">${ss.length ? html`<div class="tabel-wadah"><table><thead><tr><th>Campaign</th><th>Dibuka</th><th>Tahap</th><th>Batas mediasi</th><th></th></tr></thead><tbody>${ss.map((s) => { const c = L.cariCampaign(s.campaignId); return html`<tr><td class="mono">${c.kode}</td><td>${tglJam(s.at)}</td><td>${s.keputusan ? html`<span class="status ok">diputus</span>` : html`<span class="status tunggu">${s.tahap.replace('_', ' ').toLowerCase()}</span>`}</td><td class="${s.mediasiSampai < now() && !s.keputusan ? 'gagal' : ''}">${tglJam(s.mediasiSampai)}</td><td><a href="#/app/sengketa/${s.id}">Buka</a></td></tr>`; })}</tbody></table></div>` : kosong('Tidak ada sengketa', 'Sengketa muncul saat produsen menolak prestasi.')}</section>`;
}

// ================= Keuangan: buku besar, rekonsiliasi, transfer, maker-checker =================
function keuangan({ u }) {
  const s = saldoAkun(db.s.jurnal);
  const rk = db.s.rekonsiliasi.at(-1);
  const gagal = db.s.transfer.filter((t) => t.status !== 'BERHASIL');
  const mc = [...db.s.makerChecker].reverse();
  const bolehUbah = u.peran === 'KEUANGAN';
  return html`${kepala('Keuangan', { ket: 'Buku besar berpasangan, rekonsiliasi harian, dan transfer', aksi: bolehUbah ? html`<button class="tombol" data-aksi="rekon">${ikon('putar')}Rekonsiliasi sekarang</button>` : '' })}
    ${db.s.pencairanDihentikan ? catatan('gagal', html`<b>Pencairan otomatis dihentikan</b> karena rekonsiliasi menemukan selisih. Lanjutkan hanya lewat persetujuan dua orang.`, 'sengketa') : ''}
    <dl class="ringkas" style="margin-bottom:16px"><div><dt>Saldo escrow (ledger 1100)</dt><dd>${rp(s['1100'] ?? 0n)}</dd></div><div><dt>Saldo bank mitra (sandbox)</dt><dd>${rp(db.s.bank.saldo)}</dd></div><div><dt>Titipan ju'l (2100)</dt><dd>${rp(s['2100'] ?? 0n)}</dd></div><div><dt>Pendapatan ujrah (4100)</dt><dd>${rp(s['4100'] ?? 0n)}</dd></div></dl>
    <div class="dua"><div class="kolom">
      <section class="kartu"><h2>Neraca saldo</h2><div class="tabel-wadah"><table><thead><tr><th>Akun</th><th class="n">Saldo</th></tr></thead><tbody>${Object.entries(AKUN).map(([k, n]) => html`<tr><td><span class="mono">${k}</span> ${n}</td><td class="n">${rp(s[k] ?? 0n)}</td></tr>`)}</tbody></table></div></section>
      <section class="kartu"><header><h2>Transfer perlu tindakan</h2><span class="angka">${gagal.length}</span></header>${gagal.length ? html`<div class="tabel-wadah"><table><thead><tr><th>Campaign</th><th>Jenis</th><th>Status</th><th class="n">Jumlah</th><th></th></tr></thead><tbody>${gagal.map((t) => html`<tr><td class="mono">${t.kode}</td><td>${t.jenis.toLowerCase()}</td><td><span class="status ${t.status === 'GAGAL' ? 'gagal' : 'tunggu'}">${t.status.toLowerCase()}</span><br><span class="redup">${t.catatan ?? ''}</span></td><td class="n">${rp(t.jumlah)}</td><td>${bolehUbah ? html`<button class="tombol kedua kecil" data-aksi="ulang-transfer" data-id="${t.id}">Ulangi</button>` : ''}</td></tr>`)}</tbody></table></div>` : kosong('Semua transfer berhasil', 'Transfer gagal tidak memposting jurnal; kewajiban tetap terbuka sampai berhasil.')}</section>
      <section class="kartu"><header><h2>Persetujuan dua orang</h2><span class="redup">Pengaju tidak bisa menyetujui sendiri</span></header>
        ${mc.length ? html`<ul class="waktu">${mc.map((r) => html`<li><time>${tglJam(r.at)}</time><div><b>${L.JENIS_MC[r.jenis]}</b> <span class="status ${r.status === 'DISETUJUI' ? 'ok' : r.status === 'DITOLAK' ? 'gagal' : 'tunggu'}">${r.status.toLowerCase()}</span>
          <p class="redup">Diajukan ${r.namaPengaju}: ${r.alasan}${r.namaPemutus ? ` · diputus ${r.namaPemutus}` : ''}</p>
          ${r.status === 'MENUNGGU' && r.diajukanOleh !== u.id ? html`<form class="form" data-form="putus-mc" style="margin-top:8px"><input type="hidden" name="id" value="${r.id}"><div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap"><label class="isian"><span>Kode 2FA</span><input name="kode" inputmode="numeric" maxlength="6" required style="width:130px"></label><button class="tombol kecil" type="submit" name="v" value="1">Setujui</button><button class="tombol bahaya kecil" type="submit" name="v" value="0">Tolak</button></div><p class="galat" data-galat role="alert"></p></form>` : ''}</div></li>`)}</ul>` : kosong('Belum ada pengajuan', '')}
        <form class="form" data-form="ajukan-mc" style="margin-top:14px"><div class="baris-isian"><label class="isian"><span>Jenis</span><select name="jenis">${Object.entries(L.JENIS_MC).filter(([k]) => k !== 'USUL_TARIF' && k !== 'BEKUKAN_AKUN').map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
          <label class="isian"><span>Jumlah koreksi (bila koreksi jurnal)</span><input name="jumlah" type="number" min="1"></label></div>
          <div class="baris-isian"><label class="isian"><span>Akun debit</span><select name="debit">${Object.entries(AKUN).map(([k, n]) => html`<option value="${k}">${k} ${n}</option>`)}</select></label><label class="isian"><span>Akun kredit</span><select name="kredit">${Object.entries(AKUN).map(([k, n]) => html`<option value="${k}" ${k === '1100' ? 'selected' : ''}>${k} ${n}</option>`)}</select></label></div>
          <label class="isian"><span>Alasan</span><input name="alasan" required></label><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Ajukan</button></form></section>
      <section class="kartu"><h2>Buku besar (50 jurnal terakhir)</h2>${tabelJurnalRingkas()}</section>
    </div><aside>
      <section class="kartu"><h2>Rekonsiliasi terakhir</h2>${rk ? html`<div class="slip"><div class="baris"><span class="nama">Ledger 1100</span><span class="titik"></span><span class="nilai">${rp(rk.saldoLedger)}</span></div><div class="baris"><span class="nama">Mutasi bank</span><span class="titik"></span><span class="nilai">${rp(rk.saldoBank)}</span></div><div class="baris neto"><span class="nama">Selisih</span><span class="titik"></span><span class="nilai">${rp(rk.selisih)}</span></div></div><p style="margin-top:8px"><span class="status ${rk.status === 'COCOK' ? 'ok' : 'gagal'}">${rk.status.toLowerCase()}</span> <span class="redup">${tglJam(rk.at)}</span></p>` : html`<p class="redup">Belum ada.</p>`}</section>
      ${bolehUbah ? html`<section class="kartu"><h2>Simulasi gangguan</h2><p class="redup">Untuk menguji kontrol: transfer ditolak bank, atau mutasi bank tak terduga.</p>
        <div style="display:grid;gap:8px;margin-top:10px"><button class="tombol kedua" data-aksi="sim-transfer" data-nilai="${db.s.simulasiTransferGagal ? '0' : '1'}">${db.s.simulasiTransferGagal ? 'Matikan' : 'Nyalakan'} simulasi transfer gagal</button><button class="tombol bahaya" data-aksi="suntik">Catat biaya bank Rp25.000 (selisih)</button></div></section>` : ''}
      <section class="kartu"><h2>Mutasi bank escrow</h2><ul class="waktu">${[...db.s.bank.mutasi].reverse().slice(0, 12).map((m) => html`<li><time>${tglJam(m.at)}</time><div><span class="mono">${m.jenis === 'MASUK' ? '+' : '−'}${rp(m.jumlah)}</span><p class="redup">${m.ket}</p></div></li>`)}</ul></section>
    </aside></div>`;
}
function tabelJurnalRingkas() { return tabelJurnal([...db.s.jurnal].reverse().slice(0, 50)); }
AKSI.rekon = async () => { const r = await L.rekonsiliasi(penggunaAktif().id); return { pesan: `Rekonsiliasi: ${r.status.toLowerCase()}.` }; };
AKSI['ulang-transfer'] = async (d) => { await L.ulangiTransfer(d.id); return {}; };
AKSI['sim-transfer'] = async (d) => { await L.setSimulasiTransferGagal(d.nilai === '1'); return {}; };
AKSI.suntik = async () => { await L.suntikSelisih(); return { pesan: 'Mutasi bank dicatat. Jalankan rekonsiliasi.' }; };
FORM['ajukan-mc'] = async (d) => { await L.ajukanMC(d.jenis, d.jenis === 'KOREKSI_JURNAL' ? { jumlah: d.jumlah, debit: d.debit, kredit: d.kredit, keterangan: d.alasan } : {}, d.alasan); return { pesan: 'Diajukan. Menunggu persetujuan orang kedua.' }; };
FORM['putus-mc'] = async (d, _f, b) => { await L.putuskanMC(d.id, b?.value === '1', d.kode); return { pesan: 'Keputusan tersimpan.' }; };

// ================= Konfigurasi (tarif menunggu DPS, libur) =================
function konfigurasi() {
  const t = L.tarifAktif();
  return html`${kepala('Konfigurasi', { ket: 'Perubahan tarif dan kebijakan harus disahkan DPS sebelum berlaku' })}
    <div class="grid-2">
      <section class="kartu"><h2>Tarif ujrah</h2><div class="tabel-wadah"><table><thead><tr><th>Versi</th><th class="n">Ujrah</th><th>Status</th><th>Pengesahan</th></tr></thead><tbody>${db.s.dps.tarif.map((x) => html`<tr><td class="mono">v${x.versi}</td><td class="n">${x.ujrahBps / 100}%</td><td>${x.status.replace('_', ' ').toLowerCase()}</td><td class="redup">${x.disahkan ? `${x.disahkan.nomor} · ${tgl(x.disahkan.at)}` : '–'}</td></tr>`)}</tbody></table></div>
        <form class="form" data-form="usul-tarif" style="margin-top:14px"><div class="baris-isian"><label class="isian"><span>Usulan ujrah (%)</span><input name="persen" type="number" min="0.5" max="10" step="0.5" value="${t.ujrahBps / 100}" required></label><label class="isian"><span>Alasan</span><input name="alasan" required></label></div><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Ajukan (persetujuan dua orang, lalu DPS)</button></form></section>
      <section class="kartu"><h2>Batas akad aktif</h2><dl class="dl"><dt>Ju'l minimum</dt><dd class="mono">${rp(t.minJul)}</dd><dt>Ju'l maksimum</dt><dd class="mono">${rp(t.maxJul)}</dd><dt>Tenggat</dt><dd>${t.minTenggatHari} sampai ${t.maxTenggatHari} hari</dd><dt>Porsi verifikasi</dt><dd>${t.porsiVerifikasiBps / 100}% dari ujrah</dd><dt>Masa berlaku VA</dt><dd>24 jam</dd><dt>Batas level kurator</dt><dd>L1 2 · L2 5 · L3 10</dd></dl>
        <p class="redup" style="margin-top:10px">Nilai usulan, menunggu pengesahan akhir DPS.</p></section>
      <section class="kartu"><h2>Kebijakan pembatalan</h2>${db.s.dps.kebijakan.map((k) => html`<p><span class="mono">v${k.versi}</span> ${k.status.toLowerCase()}: 0% / ${k.tingkat.PERKENALAN_TERKONFIRMASI / 100}% / ${k.tingkat.DRAF_KONTRAK_DISETUJUI / 100}%</p>`)}</section>
      <form class="kartu form" data-form="libur"><h2>Kalender hari libur</h2><p class="mono">${db.s.libur.join(', ')}</p><label class="isian"><span>Tambah tanggal (YYYY-MM-DD)</span><input name="tgl" pattern="\\d{4}-\\d{2}-\\d{2}" required></label><p class="galat" data-galat role="alert"></p><button class="tombol kedua" type="submit">Tambah</button></form>
    </div>`;
}
FORM['usul-tarif'] = async (d) => { await L.ajukanMC('USUL_TARIF', { ujrahBps: Math.round(Number(d.persen) * 100) }, d.alasan); return { pesan: 'Usulan tarif menunggu persetujuan orang kedua.' }; };
FORM.libur = async (d) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d.tgl)) throw new L.Galat('Format tanggal YYYY-MM-DD.'); db.s.libur = [...new Set([...db.s.libur, d.tgl])].sort(); await catatAudit(penggunaAktif().id, 'TAMBAH_LIBUR', 'kalender', { tgl: d.tgl }); simpan(); return { pesan: 'Tanggal libur ditambahkan.' }; };

// ================= Pengguna =================
function pengguna({ u }) {
  const lap = db.s.laporanPengguna.filter((x) => x.jenis === 'LAPORAN').reverse();
  const hapus = db.s.users.filter((x) => x.permintaanHapus);
  return html`${kepala('Pengguna', { ket: `${db.s.users.length} akun` })}
    <section class="kartu"><div class="tabel-wadah"><table><thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Organisasi</th><th>2FA</th><th>Status</th><th></th></tr></thead><tbody>${db.s.users.map((x) => html`<tr><td>${x.nama}</td><td class="mono">${x.email}</td><td>${x.peran.toLowerCase()}</td><td>${L.cariOrg(x.orgId)?.nama}</td><td>${x.totpAktif ? 'aktif' : '–'}</td><td>${x.dibekukan ? html`<span class="status gagal">dibekukan</span>` : x.terkunciSampai > now() ? html`<span class="status tunggu">terkunci</span>` : html`<span class="status ok">aktif</span>`}</td>
      <td>${!x.dibekukan && x.id !== u.id && !OPS.includes(x.peran) ? html`<button class="tombol teks kecil" data-aksi="usul-beku" data-id="${x.id}" data-nama="${x.nama}">Usulkan pembekuan</button>` : ''}</td></tr>`)}</tbody></table></div></section>
    <div class="grid-2"><section class="kartu"><h2>Laporan pengguna</h2>${lap.length ? html`<ul class="waktu">${lap.map((x) => html`<li><time>${tglJam(x.at)}</time><div><b>${L.cariUser(x.userId)?.nama}</b><p class="redup">${x.ket}</p></div></li>`)}</ul>` : kosong('Belum ada laporan', '')}</section>
      <section class="kartu"><h2>Permintaan penghapusan data</h2>${hapus.length ? html`<ul class="waktu">${hapus.map((x) => html`<li><time>${tgl(x.permintaanHapus)}</time><div>${x.nama}<p class="redup">Hapus data profil; data transaksi disimpan sesuai retensi.</p></div></li>`)}</ul>` : kosong('Tidak ada permintaan', '')}</section></div>`;
}
AKSI['usul-beku'] = async (d) => { await L.ajukanMC('BEKUKAN_AKUN', { userId: d.id }, `Pembekuan akun ${d.nama} oleh admin`); return { pesan: 'Pembekuan diajukan; perlu persetujuan orang kedua di halaman Keuangan.' }; };

// ================= Laporan (FR-038) =================
function laporan({ q }) {
  const cs = db.s.campaigns.filter((c) => c.akad);
  const per = Object.fromEntries(Object.keys(STATUS).map((k) => [k, db.s.campaigns.filter((c) => c.status === k).length]));
  const s = saldoAkun(db.s.jurnal);
  const tertahan = (s['2100'] ?? 0n) + (s['2200'] ?? 0n);
  const berakhir = cs.filter((c) => STATUS_AKHIR.includes(c.status) && c.kuratorId);
  const sukses = berakhir.filter((c) => c.status === 'SELESAI').length;
  const bulan = {};
  for (const j of db.s.jurnal) for (const b of j.baris) if (b.akun === '4100') { const k = new Date(j.at + 7 * 3_600_000).toISOString().slice(0, 7); bulan[k] = (bulan[k] ?? 0n) + b.kredit - b.debit; }
  const rata = cs.length ? cs.reduce((a, c) => a + c.akad.ujrah, 0n) / BigInt(cs.length) : 0n;
  const biaya = BigInt(q.biaya ?? 15_000_000);
  const impas = rata > 0n ? (biaya + rata - 1n) / rata : 0n;
  const maks = Object.values(bulan).reduce((a, b) => (b > a ? b : a), 1n);
  return html`${kepala('Laporan', { aksi: html`<button class="tombol kedua" data-aksi="csv">${ikon('dokumen')}Ekspor CSV</button>` })}
    <dl class="ringkas" style="margin-bottom:16px"><div><dt>Dana tertahan (2100 + 2200)</dt><dd>${rp(tertahan)}</dd></div><div><dt>Tingkat keberhasilan</dt><dd>${berakhir.length ? Math.round((sukses / berakhir.length) * 100) : 0}% <span class="redup" style="font-size:var(--t-label)">(${sukses}/${berakhir.length})</span></dd></div><div><dt>Pendapatan ujrah total</dt><dd>${rp(s['4100'] ?? 0n)}</dd></div><div><dt>Ujrah rata-rata</dt><dd>${rp(rata)}</dd></div></dl>
    <div class="grid-2">
      <section class="kartu"><h2>Campaign per status</h2><div class="tabel-wadah"><table><tbody>${Object.entries(per).map(([k, n]) => html`<tr><td>${status(k)}</td><td class="n">${n}</td></tr>`)}</tbody></table></div></section>
      <section class="kartu"><h2>Pendapatan ujrah per bulan</h2>${Object.keys(bulan).length ? html`<div class="tabel-wadah"><table><tbody>${Object.entries(bulan).sort().map(([k, v]) => html`<tr><td class="mono">${k}</td><td style="width:50%"><div class="balok" style="margin:0;height:12px;background:transparent"><i class="seg-pla" style="width:${(Number(v) / Number(maks) * 100).toFixed(1)}%"></i></div></td><td class="n">${rp(v)}</td></tr>`)}</tbody></table></div>` : kosong('Belum ada pendapatan', '')}</section>
      <form class="kartu form" data-form="impas"><h2>Proyeksi impas</h2><label class="isian"><span>Biaya tetap per bulan (Rp)</span><input name="biaya" type="number" min="0" step="100000" value="${String(biaya)}"></label>
        <div class="slip"><div class="baris"><span class="nama">Ujrah rata-rata per campaign</span><span class="titik"></span><span class="nilai">${rp(rata)}</span></div><div class="baris neto"><span class="nama">Campaign per bulan untuk impas</span><span class="titik"></span><span class="nilai">${angka(impas)}</span></div></div>
        <p class="redup">Dihitung dari data riil di ruang ini: ⌈biaya tetap ÷ ujrah rata-rata⌉.</p><button class="tombol kedua kecil" type="submit">Hitung ulang</button></form>
    </div>`;
}
FORM.impas = (d) => ({ ke: `#/ops/laporan?biaya=${encodeURIComponent(d.biaya)}` });
AKSI.csv = () => {
  const baris = [['kode', 'judul', 'status', 'jul', 'ujrah', 'total', 'terkunci', 'dicairkan', 'dikembalikan']];
  for (const c of db.s.campaigns.filter((x) => x.akad)) { const d = danaCampaign(c); baris.push([c.kode, c.judul, c.status, c.akad.jul, c.akad.ujrah, c.akad.totalSetoran, d.terkunci, d.dicairkan, d.dikembalikan]); }
  const csv = baris.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'laporan-campaign.csv'; a.click();
  return { tanpaRender: true };
};

// ================= Audit (FR-041) =================
async function audit({ q }) {
  const v = await verifikasiRantaiAudit();
  const cari = (q.cari ?? '').toLowerCase();
  const list = [...db.s.audit].reverse().filter((e) => !cari || `${e.aksi} ${e.objek} ${L.cariUser(e.aktor)?.nama ?? e.aktor}`.toLowerCase().includes(cari)).slice(0, 200);
  return html`${kepala('Jejak audit', { ket: `${db.s.audit.length} entri, berantai hash SHA-256` })}
    ${v.utuh ? catatan('ok', `Rantai utuh: ${v.jumlah} entri terverifikasi, tidak ada yang diubah.`, 'perisai') : catatan('gagal', `Rantai rusak pada entri ${v.id}. Data audit telah diubah di luar aplikasi.`)}
    <form class="kartu" data-form="cari-audit" style="margin-bottom:16px"><div style="display:flex;gap:8px;align-items:end"><label class="isian" style="flex:1"><span>Cari aksi, objek, atau aktor</span><input name="cari" value="${q.cari ?? ''}"></label><button class="tombol kedua" type="submit">Cari</button></div></form>
    <section class="kartu"><div class="tabel-wadah"><table><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Objek</th><th>Hash</th></tr></thead><tbody>${list.map((e) => html`<tr><td class="mono">${tglJam(e.at)}</td><td>${L.cariUser(e.aktor)?.nama ?? e.aktor}</td><td class="mono">${e.aksi}</td><td class="mono redup">${e.objek}</td><td class="mono redup" title="${e.hash}">${e.hash.slice(0, 10)}…</td></tr>`)}</tbody></table></div></section>`;
}
FORM['cari-audit'] = (d) => ({ ke: `#/ops/audit?cari=${encodeURIComponent(d.cari)}` });

// ================= Portal DPS (FR-037) =================
function dps() {
  const antre = ['tarif', 'kebijakan', 'templatAkad', 'templatKriteria'].flatMap((k) => db.s.dps[k].filter((x) => x.status === 'MENUNGGU_DPS').map((x) => ({ k, x })));
  const sg = db.s.sengketa.filter((s) => s.tahap === 'OPINI_DPS');
  const sampel = db.s.dps.sampel.at(-1);
  const NAMA = { tarif: 'Tarif ujrah', kebijakan: 'Kebijakan pembatalan', templatAkad: 'Templat akad', templatKriteria: 'Templat kriteria' };
  return html`${kepala('Portal Dewan Pengawas Syariah', { ket: 'Pengesahan, sampling transaksi, dan opini' })}
    <div class="dua"><div class="kolom">
      <section class="kartu"><header><h2>Antrean pengesahan</h2><span class="angka">${antre.length}</span></header>${antre.length ? antre.map(({ k, x }) => html`<form class="form" data-form="sahkan" style="padding:12px 0;border-bottom:1px solid var(--rule-2)"><input type="hidden" name="k" value="${k}"><input type="hidden" name="v" value="${x.versi}">
        <p><b>${NAMA[k]} v${x.versi}</b> ${x.judul ? `· ${x.judul}` : ''} ${x.ujrahBps ? `· ujrah ${x.ujrahBps / 100}%` : ''}</p><p class="redup">Diusulkan ${tglJam(x.diusulkanAt)}</p>
        <label class="isian"><span>Catatan syariah</span><input name="catatan"></label><p class="galat" data-galat role="alert"></p>
        <div style="display:flex;gap:8px"><button class="tombol" type="submit" name="s" value="1">Sahkan</button><button class="tombol bahaya" type="submit" name="s" value="0">Tolak</button></div></form>`) : kosong('Tidak ada yang menunggu', 'Usulan tarif, kebijakan, dan templat muncul di sini.')}</section>
      ${sg.length ? html`<section class="kartu"><h2>Permintaan opini sengketa</h2>${sg.map((s) => html`<p><a href="#/app/sengketa/${s.id}">${L.cariCampaign(s.campaignId).kode}</a> · dibuka ${tglJam(s.at)}</p>`)}</section>` : ''}
      <section class="kartu"><header><h2>Sampling transaksi</h2><button class="tombol kedua kecil" data-aksi="sampel">Ambil 3 sampel acak</button></header>
        ${sampel ? html`<p class="redup" style="margin-bottom:8px">Diambil ${sampel.oleh}, ${tglJam(sampel.at)}</p><div class="tabel-wadah"><table><thead><tr><th>Campaign</th><th>Status</th><th class="n">Ju'l</th><th class="n">Ujrah</th><th>Cek</th></tr></thead><tbody>${sampel.campaignIds.map((id) => { const c = L.cariCampaign(id); const d = danaCampaign(c); const cocok = STATUS_AKHIR.includes(c.status) ? d.terkunci === 0n : true; return html`<tr><td><a href="#/cetak/akad/${c.id}">${c.kode}</a></td><td>${status(c.status)}</td><td class="n">${rp(c.akad.jul)}</td><td class="n">${rp(c.akad.ujrah)}</td><td>${cocok ? html`<span class="status ok">sesuai akad</span>` : html`<span class="status gagal">periksa</span>`}</td></tr>`; })}</tbody></table></div>` : html`<p class="redup">Belum ada sampel.</p>`}</section>
      <form class="kartu form" data-form="opini"><h2>Terbitkan opini pengawasan</h2><label class="isian"><span>Judul</span><input name="judul" required></label><label class="isian"><span>Isi opini</span><textarea name="isi" rows="4" required></textarea></label><p class="galat" data-galat role="alert"></p><button class="tombol" type="submit">Terbitkan</button></form>
    </div><aside>
      <section class="kartu"><h2>Yang berlaku</h2><dl class="dl">${Object.entries(NAMA).map(([k, n]) => { const a = db.s.dps[k].find((x) => x.status === 'AKTIF'); return html`<dt>${n}</dt><dd>${a ? `v${a.versi} · ${a.disahkan?.nomor}` : '–'}</dd>`; })}</dl></section>
      <section class="kartu"><h2>Opini terbit</h2>${db.s.dps.opini.length ? html`<ul class="waktu">${[...db.s.dps.opini].reverse().map((o) => html`<li><time>${tgl(o.at)}</time><div><b>${o.judul}</b> <span class="mono redup">${o.nomor}</span><p class="redup">${o.isi}</p></div></li>`)}</ul>` : html`<p class="redup">Belum ada.</p>`}</section>
    </aside></div>`;
}
FORM.sahkan = async (d, _f, b) => { await L.sahkanDps(d.k, Number(d.v), b?.value === '1', d.catatan); return { pesan: 'Keputusan DPS tersimpan.' }; };
AKSI.sampel = async () => { await L.ambilSampel(3); return {}; };
FORM.opini = async (d) => { await L.terbitkanOpini(d.judul, d.isi); return { pesan: 'Opini terbit.' }; };

daftarRute([
  { pola: '/ops/verifikasi', tampil: verifikasi, akses: ['VERIFIKATOR', 'ADMIN'], judul: 'Verifikasi' },
  { pola: '/ops/campaign', tampil: opsCampaign, akses: OPS, judul: 'Semua campaign' },
  { pola: '/ops/campaign/:id', tampil: opsCampaignDetail, akses: OPS, judul: 'Detail campaign' },
  { pola: '/ops/sengketa', tampil: opsSengketa, akses: ['ADMIN'], judul: 'Sengketa' },
  { pola: '/ops/keuangan', tampil: keuangan, akses: ['KEUANGAN', 'ADMIN'], judul: 'Keuangan' },
  { pola: '/ops/konfigurasi', tampil: konfigurasi, akses: ['ADMIN'], judul: 'Konfigurasi' },
  { pola: '/ops/pengguna', tampil: pengguna, akses: ['ADMIN'], judul: 'Pengguna' },
  { pola: '/ops/laporan', tampil: laporan, akses: ['ADMIN', 'KEUANGAN', 'DPS'], judul: 'Laporan' },
  { pola: '/ops/audit', tampil: audit, akses: ['ADMIN'], judul: 'Jejak audit' },
  { pola: '/dps', tampil: dps, akses: ['DPS'], judul: 'Portal DPS' },
]);
export { now };
