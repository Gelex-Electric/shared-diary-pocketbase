/**
 * Kiểm `server/hilo.ts` với XML hóa đơn thật — CHỈ ĐỌC, có gọi cổng HILO (3 request mỗi file).
 * Chạy:  npx tsx scripts/hilo_test.ts "<file.xml>" ["<file.xml>" …]
 */
import fs from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { parseInvoiceXml } from '../src/lib/parseInvoiceXml';
import { fetchHiloPdf, hiloToken } from '../server/hilo';

(globalThis as any).DOMParser = DOMParser;
const fail: string[] = [];
if (hiloToken({ KHMSHDon: '1', KHHDon: 'C26TTD', SHDon: '608', MSTNBan: '0109975082' }) !== 'MV9DMjZUVERfNjA4fDAxMDk5NzUwODI=') {
  fail.push('token không khớp link mẫu của CCIS');
}
const files = process.argv.slice(2);
if (!files.length) { console.error('Cần ít nhất một file XML.'); process.exit(1); }
for (const f of files) {
  const h = parseInvoiceXml(fs.readFileSync(f, 'utf8')).header;
  const ref = { KHMSHDon: h.khmshdon, KHHDon: h.khhdon, SHDon: h.shdon, MSTNBan: h.mstNBan, MaTraCuu: h.maTraCuu };
  try { console.log(`${h.khhdon}-${h.shdon}: PDF ${(await fetchHiloPdf(ref)).length} byte`); }
  catch (e: any) { fail.push(`${f}: ${e.message}`); }
  if (f === files[0]) {
    const wrong = await fetchHiloPdf({ ...ref, MaTraCuu: 'SAI' }).then(() => 'trả PDF', e => String(e.message));
    if (!wrong.includes('không khớp mã tra cứu')) fail.push(`sai mã tra cứu mà không chặn: ${wrong}`);
  }
}
if (fail.length) { console.error('ĐỎ:\n' + fail.join('\n')); process.exit(1); }
console.log('XANH');
