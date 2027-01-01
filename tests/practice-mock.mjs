// Practice sets on the local test server: ten invented questions, repeated to 100. The real sets are never in this repository.
// PRACTICE_MIN=1 shortens the time. PRACTICE_DIR=<folder with set1.json … and img/> shows real sets on this computer only.
import fs from 'node:fs/promises';
import path from 'node:path';

const X = [
  ['Hitung', 'Sebuah kotak berisi 3 bola merah dan 5 bola biru.\n\nBerapa jumlah semua bola?', ['5', '6', '7', '8', '9'], 3, '3 + 5 = 8.', '', , { option: 1, text: 'Enam didapat bila bola merah dihitung dua kali dan bola biru dilupakan.' }],
  ['Hitung', 'Berapa menit dalam dua jam?', ['60', '90', '100', '120', '150'], 3, 'Satu jam 60 menit, jadi 2 × 60 = 120.', ''],
  ['Warna', 'Lihat gambar. Warna lingkaran di tengah adalah …', ['Merah muda', 'Hijau', 'Biru', 'Kuning', 'Ungu'], 0, 'Lingkaran pada gambar berwarna merah muda.', 'Soal ini hanya untuk mencoba gambar.', ['demo-1.svg']],
  ['Hewan', 'Seekor hewan hidup di air, bernapas dengan insang, dan memiliki sirip. Hewan ini paling mungkin adalah …', ['Kucing', 'Ikan', 'Burung', 'Katak dewasa', 'Kelinci'], 1, 'Insang dan sirip adalah ciri ikan.', 'Katak muda (berudu) juga bernapas dengan insang.', , { option: 3, text: 'Katak dewasa bernapas dengan paru-paru dan kulit, dan tidak memiliki sirip.' }],
  ['Hewan', 'Manakah yang bukan mamalia?', ['Paus', 'Kelelawar', 'Ayam', 'Kucing', 'Sapi'], 2, 'Ayam adalah burung (unggas).', '', , { option: 9, text: 'Nomor pilihan ini salah dengan sengaja: baris ini tidak boleh muncul.' }],
  ['Kalender', 'Bulan apakah yang terletak tepat setelah Januari?', ['Maret', 'Desember', 'April', 'Februari', 'Juni'], 3, 'Urutannya Januari, Februari, Maret.', ''],
  ['Kalender', 'Teks panjang untuk mencoba tampilan. Seorang pelajar menyusun jadwal belajar selama satu minggu. Setiap hari ia belajar dua jam pada pagi hari dan satu jam pada malam hari, kecuali hari Minggu, ketika ia hanya belajar satu jam pada pagi hari dan beristirahat setelahnya.\n\nJadwal:\n- Senin sampai Sabtu: 3 jam\n- Minggu: 1 jam\n\nBerapa jam ia belajar dalam satu minggu?', ['18 jam, yaitu enam hari dikali tiga jam tanpa menghitung hari Minggu', '19 jam, yaitu enam hari dikali tiga jam ditambah satu jam pada hari Minggu', '20 jam', '21 jam', '22 jam'], 1, '6 × 3 + 1 = 19 jam.', ''],
  ['Warna', 'Campuran biru dan kuning menghasilkan …', ['Hijau', 'Merah', 'Hitam', 'Putih', 'Ungu'], 0, 'Biru + kuning = hijau.', ''],
  ['Hitung', 'Uji tampilan khusus: <b>3 < 5 & 5 > 3</b>. Apakah pernyataan itu benar?', ['Benar', 'Salah', 'Tidak dapat ditentukan'], 0, 'Tiga lebih kecil dari lima.', ''],
  ['Hewan', 'Berapa kaki seekor laba-laba?', ['4', '6', '8', '10', '12'], 2, 'Laba-laba berkaki delapan, serangga berkaki enam.', ''],
];
const demo = (set) => ({ set, minutes: +process.env.PRACTICE_MIN || 120, questions: Array.from({ length: +process.env.PRACTICE_N || 100 }, (_, i) => { const [subject, stem, options, answer, why, note, images = [], trap] = X[i % X.length]; return { n: i + 1, id: `DEMO${set}-${i + 1}`, subject, stem, options, answer, why, note, images, ...(trap ? { trap } : {}) }; }) });
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="560"><rect width="900" height="560" fill="#F2E5E1"/><circle cx="450" cy="280" r="170" fill="#D58198"/><text x="450" y="520" font-size="28" text-anchor="middle" font-family="sans-serif" fill="#503429">Gambar contoh</text></svg>';
const TYPES = { '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

export async function practiceMock(res, pathname) {
  const send = (code, type, body) => res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
  const rel = decodeURIComponent(pathname.slice('/mock/practice/'.length)); const dir = process.env.PRACTICE_DIR;
  if (!/^(set[1-3]\.json|img\/[\w.-]+)$/.test(rel)) return send(404, 'text/plain', '');
  try {
    if (dir) return send(200, TYPES[path.extname(rel)] || 'application/octet-stream', await fs.readFile(path.join(dir, rel)));
    if (rel.startsWith('img/')) return send(200, TYPES['.svg'], PICTURE);
    return send(200, TYPES['.json'], JSON.stringify(demo(+rel[3])));
  } catch { return send(404, 'text/plain', ''); }
}
