// Kiểm thử src/lib/touCheck.ts (đánh giá khung giờ cũ/mới của công tơ).
//
//   node scripts/test_tou_check.mjs [file ChiSo_30min/<ngày>.csv ...]
//
// Phần 1: dữ liệu giả — công tơ chạy đúng khung cũ / mới / đổi giữa ngày / Chủ nhật.
// Phần 2 (nếu truyền file CSV thật): in số công tơ theo kết luận và danh sách
// công tơ khung cũ / lẫn lộn để so với kết quả đã kiểm tay.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import(pathToFileURL(join(ROOT, 'node_modules/esbuild/lib/main.js')).href);
const out = await esbuild.build({
  entryPoints: [join(ROOT, 'src/lib/touCheck.ts')], bundle: true, write: false, format: 'esm', platform: 'neutral',
});
const T = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

let fail = 0;
const eq = (name, got, want) => {
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${got}${ok ? '' : ` (mong ${want})`}`);
};

/** Ngày giả: mỗi 30 phút tăng 1 kWh vào biểu theo `frameAt(phút)`. */
function fakeDay(day, frameAt) {
  const rows = [];
  const reg = { BT: 100, CD: 50, TD: 30 };
  for (let m = 0; m <= 23 * 60 + 30; m += 30) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
    rows.push({ DATE_TIME: `${day} ${hh}:${mm}:00`, BT: reg.BT.toFixed(3), CD: reg.CD.toFixed(3), TD: reg.TD.toFixed(3) });
    reg[frameAt(m + 15)] += 1;   // mức tăng của chu kỳ [m, m+30] nằm ở biểu giữa chu kỳ
  }
  return rows;
}
const sunOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
const by = (frame, day) => (m) => T.rateAt(frame, m, sunOf(day));

eq('Thứ Hai, khung cũ', T.classifyMeterDay(fakeDay('2026-12-14', by(T.OLD_FRAME, '2026-12-14'))).verdict, 'old');
eq('Thứ Hai, khung mới', T.classifyMeterDay(fakeDay('2026-12-14', by(T.NEW_FRAME, '2026-12-14'))).verdict, 'new');
eq('Chủ nhật, khung cũ', T.classifyMeterDay(fakeDay('2026-12-13', by(T.OLD_FRAME, '2026-12-13'))).verdict, 'old');
eq('Chủ nhật, khung mới', T.classifyMeterDay(fakeDay('2026-12-13', by(T.NEW_FRAME, '2026-12-13'))).verdict, 'new');
eq('Đổi lúc 12:00', T.classifyMeterDay(fakeDay('2026-12-14',
  (m) => (m < 720 ? by(T.OLD_FRAME, '2026-12-14') : by(T.NEW_FRAME, '2026-12-14'))(m))).verdict, 'switched');
const flat = fakeDay('2026-12-14', () => 'BT').map(r => ({ ...r, BT: '100.000' }));
eq('Không tiêu thụ', T.classifyMeterDay(flat).verdict, 'idle');
/* Chu kỳ phân biệt ngày thường: 04:00–06:00 (4), 09:30–11:30 (4), 17:00–17:30 (1),
   20:00–22:00 (4, cũ BT/mới CĐ), 22:00–22:30 (1, cũ TĐ/mới CĐ), 22:30–23:30 (2, cũ TĐ/mới BT;
   23:30–24:00 không có bản ghi cuối trong file ngày). */
eq('Số chu kỳ phân biệt Thứ Hai', T.classifyMeterDay(fakeDay('2026-12-14', by(T.OLD_FRAME, '2026-12-14'))).cycles.length, 16);
eq('Câu bằng chứng', T.describeCycle({ from: '05:00', to: '05:30', rate: 'BT', delta: 0.01, oldRate: 'BT', newRate: 'TD', frame: 'old' }),
  '05:00–05:30 BT +0,01 (khung mới phải là TĐ)');

for (const f of process.argv.slice(2)) {
  const lines = readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(',');
  const byMeter = new Map();
  for (const l of lines.slice(1)) {
    const c = l.split(','); const r = Object.fromEntries(head.map((h, i) => [h, c[i]]));
    if (!byMeter.has(r.METER_NO)) byMeter.set(r.METER_NO, []);
    byMeter.get(r.METER_NO).push(r);
  }
  const count = {}; const flagged = [];
  for (const [m, rows] of byMeter) {
    const res = T.classifyMeterDay(rows);
    count[res.verdict] = (count[res.verdict] ?? 0) + 1;
    if (res.verdict === 'old' || res.verdict === 'mixed') flagged.push(`${m} ${res.verdict} cũ ${res.oldCount}/mới ${res.newCount} | ${res.cycles.slice(-2).map(T.describeCycle).join('; ')}`);
  }
  console.log(`\n== ${f}: ${byMeter.size} công tơ`, count);
  for (const x of flagged) console.log('  ' + x);
}

if (fail) { console.error(`\n${fail} kiểm thử SAI`); process.exit(1); }
console.log('\nTất cả kiểm thử giả đều đúng.');
