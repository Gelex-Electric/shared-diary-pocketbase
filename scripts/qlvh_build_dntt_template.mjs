/**
 * Dựng template Word "Đề nghị thanh toán" (ĐNTT) cho module QLVH từ MỘT file
 * ĐNTT mẫu thật của GETCHY (user gửi 30/11/2026, file để ngoài repo). Chạy lại
 * khi đổi mẫu:
 *
 *   node scripts/qlvh_build_dntt_template.mjs "<file mẫu .docx>" "<chuỗi mẫu 1>" "<chuỗi mẫu 2>" …
 *
 * Các chuỗi sau đường dẫn = dữ liệu khách của bản mẫu (tên viết tắt, số HĐ, số
 * tiền…) — truyền khi chạy để script kiểm tra template không còn sót; KHÔNG ghi
 * vào script (repo public).
 *
 * Kết quả: public/QLVH-template/DNTT.docx — dùng chung cho GETC và GETCHY (hai
 * mẫu chỉ khác tên đơn vị + số tài khoản, điền bằng ô {ten_dv…}, {so_tk}).
 *
 * VÌ SAO KHÔNG TÌM-THAY CHUỖI: Word cắt chữ thành nhiều run ("2608","/202","5"…).
 * Script này đi theo TỪNG ĐOẠN, đặt ô tự điền vào run đầu của vùng cần thay và
 * làm rỗng các run còn lại — giữ nguyên định dạng (đậm, cỡ chữ) của mẫu.
 * Mỗi chỗ thay kèm chuỗi kỳ vọng: mẫu đổi bố cục thì script DỪNG thay vì dựng
 * ra template sai.
 *
 * ⚠️ Repo public: template KHÔNG được còn dữ liệu khách — cuối script kiểm tra
 * không còn các chuỗi dữ liệu khách truyền qua dòng lệnh.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PizZip = require('pizzip');

const src = process.argv[2];
if (!src) { console.error('Thiếu đường dẫn file mẫu .docx'); process.exit(1); }
const out = path.resolve('public/QLVH-template/DNTT.docx');

const zip = new PizZip(fs.readFileSync(src));
let xml = zip.file('word/document.xml').asText();

/* Tách đoạn (giữ nguyên phần còn lại để ghép lại). */
const parts = xml.split('</w:p>');
const T_RE = /(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g;

const xmlEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Sửa đoạn số `pi`: `edits` = { runIndex: textMới | '' } ; `expect` = chuỗi phải
 * có trong đoạn trước khi sửa (chặn mẫu đã đổi).
 */
function editPara(pi, expect, edits) {
  const p = parts[pi];
  const text = [...p.matchAll(T_RE)].map(m => m[2]).join('').replace(/&amp;/g, '&');
  if (!text.includes(expect)) throw new Error(`Đoạn ${pi} không còn chứa "${expect}" — mẫu đã đổi bố cục:\n${text}`);
  let i = -1;
  parts[pi] = p.replace(T_RE, (all, open, body, close) => {
    i++;
    if (!(i in edits)) return all;
    const v = edits[i];
    /* xml:space="preserve" để giữ dấu cách đầu/cuối. */
    const o = open.includes('xml:space') ? open : open.replace('<w:t', '<w:t xml:space="preserve"');
    return `${o}${xmlEsc(v)}${close}`;
  });
}

const blank = (from, to) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, k) => [from + k, '']));

editPara(0, 'MUA BÁN ĐIỆN GELEX', { 0: '{ten_dv_dau}', ...blank(1, 3) });
editPara(4, 'Hà Nội, ngày', { 1: '{dd}', 3: '{mm}', 4: ' năm ', 5: '{yyyy}' });
editPara(7, 'Kính gửi', { 2: '{kinh_gui}' });
editPara(8, 'Lời đầu tiên', { 3: ' {ten_dv} ', ...blank(4, 9) });
editPara(9, 'Căn cứ', {
  8: '{so_hd}', ...blank(9, 13),
  18: '{kinh_gui}',
  20: 'và {ten_dv}', ...blank(21, 23),
  28: '{ngay_ky}', ...blank(29, 32),
  35: '{ve_viec}', ...blank(36, 40),
});
editPara(10, 'kính đề nghị', {
  0: '{ten_dv}', ...blank(1, 2),
  7: '{noi_dung}', 8: '',
  20: '{so_hd}', ...blank(21, 25),
});
editPara(11, 'Số tiền', { 7: '{tien_sau} ' });
editPara(12, 'Giá trị trước thuế', { 3: '{tien_truoc}' });
editPara(13, 'Thuế VAT', { 0: 'Thuế VAT {vat}%:  ', 4: '{tien_thue}' });
editPara(14, 'Giá trị sau thuế', { 3: '{tien_sau} ' });
editPara(15, 'Bằng chữ', { 2: '{bang_chu}' });
editPara(17, 'Đơn vị thụ hưởng', { 2: '{ten_dv}', ...blank(3, 5) });
editPara(18, 'Số tài kho', { 5: '{so_tk}' });

xml = parts.join('</w:p>');

/* Không được còn dữ liệu của bản mẫu (repo public). */
const plain = [...xml.matchAll(T_RE)].map(m => m[2]).join('');
const leaks = process.argv.slice(3);
if (leaks.length === 0) console.warn('⚠️ Không truyền chuỗi dữ liệu mẫu ⇒ bỏ qua kiểm tra sót dữ liệu khách.');
for (const leak of [...leaks, '8668669999', 'Hưng Yên', 'Ba mươi']) {
  if (plain.includes(leak)) throw new Error(`Template còn sót "${leak}" — không ghi file.`);
}
zip.file('word/document.xml', xml);

/* Xoá thông tin tác giả / tiêu đề trong docProps (lộ tên người soạn bản mẫu). */
const core = zip.file('docProps/core.xml');
if (core) {
  zip.file('docProps/core.xml', core.asText()
    .replace(/<dc:creator>[^<]*<\/dc:creator>/, '<dc:creator></dc:creator>')
    .replace(/<cp:lastModifiedBy>[^<]*<\/cp:lastModifiedBy>/, '<cp:lastModifiedBy></cp:lastModifiedBy>')
    .replace(/<dc:title>[^<]*<\/dc:title>/, '<dc:title></dc:title>'));
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log('Đã ghi', out);
console.log('Ô tự điền:', [...new Set(plain.match(/\{[a-z_]+\}/g))].join(' '));
