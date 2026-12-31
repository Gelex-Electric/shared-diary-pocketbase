/**
 * Kiểm `src/lib/invoiceXmlCheck.ts` với XML thật — CHỈ ĐỌC file local, không gọi mạng.
 *   1. Mọi XML trong thư mục (bản gốc từ cổng hóa đơn) phải ĐƯỢC nhận.
 *   2. Bỏ / làm rỗng từng phần của file đầu tiên thì phải bị TỪ CHỐI, đúng tên phần thiếu.
 * Chạy:  npx tsx scripts/invoice_xml_check_test.ts "<thư mục XML gốc>" ["<file XML nháp phải bị từ chối>" …]
 */
import fs from 'node:fs';
import path from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { parseInvoiceXml } from '../src/lib/parseInvoiceXml';
import { missingInvoiceParts } from '../src/lib/invoiceXmlCheck';

(globalThis as any).DOMParser = DOMParser;
const [dir, ...drafts] = process.argv.slice(2);
if (!dir) { console.error('Cần thư mục XML.'); process.exit(1); }
const check = (xml: string) => missingInvoiceParts(parseInvoiceXml(xml), xml);
const files = fs.readdirSync(dir, { recursive: true }).map(String).filter(f => f.toLowerCase().endsWith('.xml'));
const fail: string[] = [];
for (const f of files) {
  const miss = check(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (miss.length) fail.push(`${f}: bị từ chối oan — ${miss.join(', ')}`);
}
const good = fs.readFileSync(path.join(dir, files[0]), 'utf8');
const cases: [string, string][] = [
  ['mã CQT', good.replace(/<MCCQT[^>]*>[^<]*<\/MCCQT>/, '')],
  ['số hóa đơn', good.replace(/<SHDon>[^<]*</, '<SHDon>0<')],
  ['chữ ký số', good.replace(/SignatureValue/g, 'Bo')],
  ['ký hiệu hóa đơn', good.replace(/<KHHDon>[^<]*</, '<KHHDon><')],
  ['mã khách hàng', good.replace(/<MKHang>[^<]*</g, '<MKHang><')],
  ['mã tra cứu', good.replace(/(<TTruong>Fkey<\/TTruong>\s*<KDLieu>[^<]*<\/KDLieu>\s*<DLieu>)[^<]*/, '$10000')],
  ['tổng tiền thanh toán', good.replace(/<TgTTTBSo>[^<]*</, '<TgTTTBSo><')],
];
for (const [label, xml] of cases) {
  const miss = check(xml);
  if (miss.join() !== label) fail.push(`bỏ "${label}" nhưng báo thiếu: ${miss.join(', ') || 'không gì'}`);
}
for (const d of drafts) {
  // Tham số có thể là phong bì <string> của CCIS — bóc phần HDon.
  const raw = fs.readFileSync(d, 'utf8');
  const miss = check((raw.match(/<HDon>[\s\S]*<\/HDon>/) || [raw])[0]);
  if (!miss.length) fail.push(`${d}: bản nháp mà vẫn nhận`); else console.log(`${path.basename(d)} bị từ chối: thiếu ${miss.join(', ')}`);
}
console.log(`${files.length} XML gốc, ${cases.length} ca bỏ từng phần`);
if (fail.length) { console.error(`ĐỎ ${fail.length}:\n` + fail.slice(0, 20).join('\n')); process.exit(1); }
console.log('XANH');
