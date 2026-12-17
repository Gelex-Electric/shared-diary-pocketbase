/**
 * Dựng template Word "Biên bản nghiệm thu khối lượng hoàn thành" (BBNT) cho
 * module QLVH từ MỘT biên bản mẫu thật (bộ 144 BBNT ở
 * "<ROOT>/10. App - Du lieu phu tro/06.QLVH", file để ngoài repo). Chọn bản
 * mẫu của HĐ NHIỀU KỲ (có dòng "NĂM THỨ …"). Chạy lại khi đổi mẫu:
 *
 *   node scripts/qlvh_build_bbnt_template.mjs "<file BBNT mẫu .docx>" "<chuỗi mẫu 1>" "<chuỗi mẫu 2>" …
 *
 * Các chuỗi sau đường dẫn = dữ liệu khách của bản mẫu (tên khách, số HĐ, ngày,
 * công suất…) — truyền khi chạy để script kiểm tra template không còn sót;
 * KHÔNG ghi vào script (repo public).
 *
 * Kết quả: public/QLVH-template/BBNT.docx — dùng chung GETC/GETCHY và mọi KCN.
 * Cách làm giống `qlvh_build_dntt_template.mjs`: sửa theo TỪNG ĐOẠN + chuỗi kỳ
 * vọng, mẫu đổi bố cục thì DỪNG. Riêng mục "Tài liệu làm căn cứ" tách thành
 * vòng lặp đoạn {#can_cu}…{/can_cu} (hợp đồng + các phụ lục, mỗi dòng 1 đoạn).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PizZip = require('pizzip');

const src = process.argv[2];
if (!src) { console.error('Thiếu đường dẫn file mẫu .docx'); process.exit(1); }
const out = path.resolve('public/QLVH-template/BBNT.docx');

const zip = new PizZip(fs.readFileSync(src));
let xml = zip.file('word/document.xml').asText();

const parts = xml.split('</w:p>');
const T_RE = /(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g;
const xmlEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textOf = p => [...p.matchAll(T_RE)].map(m => m[2]).join('').replace(/&amp;/g, '&');

function editPara(pi, expect, edits) {
  const p = parts[pi];
  if (!textOf(p).includes(expect)) throw new Error(`Đoạn ${pi} không còn chứa "${expect}" — mẫu đã đổi bố cục:\n${textOf(p)}`);
  let i = -1;
  parts[pi] = p.replace(T_RE, (all, open, body, close) => {
    i++;
    if (!(i in edits)) return all;
    const o = open.includes('xml:space') ? open : open.replace('<w:t', '<w:t xml:space="preserve"');
    return `${o}${xmlEsc(edits[i])}${close}`;
  });
}

editPara(2, 'ngày ...... tháng', { 0: '{noi_lap}, ngày {dd} tháng {mm} năm {yyyy}' });
editPara(4, 'KHỐI LƯỢNG HOÀN THÀNH', { 0: 'KHỐI LƯỢNG HOÀN THÀNH{tieu_de_ky}' });
editPara(5, 'CẤP ĐIỆN CHO', { 0: 'TUYẾN CÁP NGẦM TRUNG THẾ & {tba_hoa}', 1: 'CẤP ĐIỆN CHO {ten_kh_hoa}' });
editPara(6, 'Địa điểm', { 1: '{dia_diem}' });
editPara(8, 'Đại diện bên A', { 1: '{ten_kh}' });
editPara(15, 'Đại diện bên B', { 1: '{ten_dv}' });
editPara(16, '- Ông:', { 0: '- Ông: {b1_ten}' });
editPara(17, 'Chức vụ', { 0: 'Chức vụ: {b1_cv}' });
editPara(18, '- Ông:', { 0: '- Ông: {b2_ten}' });
editPara(19, 'Chức vụ', { 0: 'Chức vụ: {b2_cv}' });
editPara(20, '- Ông:', { 0: '- Ông: {b3_ten}' });
editPara(21, 'Tổ vận hành', { 0: 'Chức vụ: {b3_cv}' });
editPara(23, 'Bắt đầu', { 0: '- Bắt đầu: 09 giờ 00, ngày {dd} tháng {mm} năm {yyyy}.' });
editPara(24, 'Kết thúc', { 0: '- Kết thúc: 11 giờ 00, ngày {dd} tháng {mm} năm {yyyy}.' });
editPara(27, 'Hợp đồng số', { 0: '{.}' });
editPara(29, 'Hai bên cùng nhau xác nhận', {
  0: 'Hai bên cùng nhau xác nhận thời gian bên B đã hoàn thành công việc quản lý vận hành tuyến cáp ngầm trung thế & {tba} cấp điện cho {ten_kh}{cum_ky} (từ ngày {tu_ngay} đến ngày {den_ngay}) như sau:',
});
editPara(38, 'Chi phí thuê QLVH', {});
editPara(40, '', { 0: '{so_thang}' });
editPara(41, '', { 0: '{ky_nay}' });
editPara(42, '', { 0: '{luy_ke}' });
editPara(52, 'GIÁM ĐỐC', { 0: '{b1_cv_hoa}' });
editPara(58, '', { 0: '{b1_ten}' });
editPara(59, 'P. KT', { 0: '{b2_ky}: .............................................' });
editPara(60, 'TVH', { 0: '{tvh}: ........................................' });

/* Mục căn cứ: đoạn 27 → 3 đoạn {#can_cu} / {.} / {/can_cu} (paragraphLoop). */
const p27 = parts[27];
const asText = s => p27.replace(T_RE, (all, open, body, close) => `${open}${s}${close}`);
parts[27] = [asText('{#can_cu}'), p27, asText('{/can_cu}')].join('</w:p>');

xml = parts.join('</w:p>');

const plain = [...xml.matchAll(T_RE)].map(m => m[2]).join('');
const leaks = process.argv.slice(3);
if (leaks.length === 0) console.warn('⚠️ Không truyền chuỗi dữ liệu mẫu ⇒ bỏ qua kiểm tra sót dữ liệu khách.');
for (const leak of [...leaks, 'Lê Đức Tuân', 'Thái Bình', '22/0,4kV –', '2027']) {
  if (plain.includes(leak)) throw new Error(`Template còn sót "${leak}" — không ghi file.`);
}
zip.file('word/document.xml', xml);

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
console.log('Ô tự điền:', [...new Set(plain.match(/\{[#/]?[a-z_.]*\}/g))].join(' '));
