/** Bộ thử luật cấp số văn bản — chạy: npx tsx scripts/vt_test.ts (trong bộ nhớ, không đụng dữ liệu thật). */
import {
  CAP_TRINH_KY, COT_SO, LOAI_VAN_BAN, LoiCanLyDo, LoiCapSo, canhBaoCongTy, capSo, chuanDonVi, dongSo, loiThuTuNgay, soKyHieu,
  type DaySo, type KhoVanBan, type VanBanDi, type YeuCauCapSo,
} from '../src/lib/vanThuRules';

let pass = 0; const fails: string[] = [];
const eq = (a: unknown, b: unknown, ten: string) => {
  if (JSON.stringify(a) === JSON.stringify(b)) pass++; else fails.push(`${ten}\n   ra   ${JSON.stringify(a)}\n   mong ${JSON.stringify(b)}`);
};
const loi = async (p: Promise<unknown>, chua: string, ten: string) => {
  try { await p; fails.push(`${ten}: không báo lỗi`); }
  catch (e) { eq(e instanceof LoiCapSo && (e as Error).message.includes(chua), true, `${ten} (${(e as Error).message})`); }
};

const nghi = () => new Promise(r => setTimeout(r, Math.random() * 4));
function khoGia() {
  const db: VanBanDi[] = []; let rotMang = 0;
  const cung = (v: VanBanDi, d: DaySo) => v.cong_ty === d.cong_ty && v.nam === d.nam && v.day_so === d.day_so;
  const k: KhoVanBan = {
    async cuoi(d) { await nghi(); return db.filter(v => cung(v, d)).sort((a, b) => b.so - a.so)[0] ?? null; },
    async lienKe(d, so, h) {
      await nghi();
      const r = db.filter(v => cung(v, d) && v.trang_thai === 'da_cap' && !v.ly_do_bu && (h === 'truoc' ? v.so < so : v.so > so)).sort((a, b) => a.so - b.so);
      return (h === 'truoc' ? r.at(-1) : r[0]) ?? null;
    },
    async theoYeuCau(m) { return db.find(v => v.ma_yc === m) ?? null; },
    async tao(v) {
      await nghi();
      if (db.some(x => (cung(x, v) && x.so === v.so) || x.ma_yc === v.ma_yc)) throw new Error('not unique');
      const r = { ...v, id: `v${db.length}`, created: '', updated: '' }; db.push(r);
      if (rotMang > 0) { rotMang--; throw new Error('mất mạng'); }
      return r;
    },
  };
  return { db, k, rot: () => { rotMang = 1; } };
}
let n = 0;
const yc = (o: Partial<YeuCauCapSo> = {}): YeuCauCapSo => ({
  cong_ty: 'GETC', loai: 'TTr', don_vi: 'KT-KD', ngay_vb: '2027-01-05', trich_yeu: 'Thử', nguoi_ky: 'A', noi_nhan: '', nguoi_nhan_luu: '',
  so_ban: 1, ngay_chuyen: '', ky_nhan: '', link: '', ghi_chu: '', ly_do_bu: '', ma_yc: `yc${++n}`, ...o,
});
const HN = '2028-12-31';

async function main() {
  eq(soKyHieu({ so: 37, nam: 2026, cong_ty: 'GETC', loai: 'TTr', don_vi: 'KT-KD' }), '37/2026/GETC/TTr-KT-KD', 'đúng tờ trình thật của GETC');
  eq(soKyHieu({ so: 5, nam: 2027, cong_ty: 'GETCHY', loai: 'TB', don_vi: 'GĐ' }), '05/2027/GETCHY/TB-GĐ', 'số dưới 10 thêm số 0');
  eq(soKyHieu({ so: 120, nam: 2027, cong_ty: 'GETC', loai: 'QĐ', don_vi: '' }), '120/2027/GETC/QĐ', 'không có đơn vị thì không thừa dấu gạch');
  eq([chuanDonVi(' kt - kd '), chuanDonVi('gđ'), chuanDonVi('-hđqt-')], ['KT-KD', 'GĐ', 'HĐQT'], 'chuẩn hoá đơn vị');

  const { db, k } = khoGia();
  const cap = async (o?: Partial<YeuCauCapSo>) => (await capSo(k, yc(o), 'VT', HN)).so_ky_hieu;
  eq(await cap(), '01/2027/GETC/TTr-KT-KD', 'số đầu năm');
  eq(await cap(), '02/2027/GETC/TTr-KT-KD', 'số kế');
  eq(await cap({ loai: 'TB' }), '01/2027/GETC/TB-KT-KD', 'loại khác đếm riêng');
  eq(await cap({ cong_ty: 'GETCHY' }), '01/2027/GETCHY/TTr-KT-KD', 'công ty khác đếm riêng');
  eq(await cap({ don_vi: 'GĐ' }), '03/2027/GETC/TTr-GĐ', 'khác đơn vị soạn vẫn cùng dãy');
  eq(await cap({ ngay_vb: '2028-01-03' }), '01/2028/GETC/TTr-KT-KD', 'sang năm về 01');
  eq(await cap(), '04/2027/GETC/TTr-KT-KD', 'dãy năm cũ không bị ảnh hưởng');

  db.find(v => v.so === 4 && v.nam === 2027)!.trang_thai = 'huy';
  eq(await cap(), '05/2027/GETC/TTr-KT-KD', 'số đã hủy không cấp lại');
  await loi(cap({ ngay_vb: '2027-01-04' }), '05/2027/GETC/TTr-KT-KD', 'lùi ngày so với số trước');
  eq(await cap({ ngay_vb: '2027-03-01' }), '06/2027/GETC/TTr-KT-KD', 'ngày sau');
  db.find(v => v.so === 6)!.trang_thai = 'huy';
  eq(await cap({ ngay_vb: '2027-01-06' }), '07/2027/GETC/TTr-KT-KD', 'số cấp nhầm ngày đã hủy thì không cản số sau');

  await loi(cap({ ngay_vb: '2029-01-01' }), 'tương lai', 'ngày tương lai');
  await loi(cap({ trich_yeu: ' ' }), 'trích yếu', 'thiếu trích yếu');
  eq((await capSo(khoGia().k, yc({ nguoi_ky: '' }), 'VT', HN)).so, 1, 'để trống người ký vẫn cấp được số');
  await loi(cap({ so_ban: 0 }), 'Số lượng bản', 'số bản = 0');
  await loi(cap({ loai: 'XX' }), 'loại văn bản', 'loại lạ');
  await loi(cap({ don_vi: '' }), 'cấp trình ký', 'chưa chọn cấp trình ký');
  await loi(cap({ link: 'javascript:alert(1)' }), 'http', 'link không phải http');

  eq(await cap({ loai: 'BC', so_bat_dau: 38 }), '38/2027/GETC/BC-KT-KD', 'bắt đầu giữa năm');
  eq(await cap({ loai: 'BC', so_bat_dau: 5 }), '39/2027/GETC/BC-KT-KD', 'đã có số thì bỏ qua số bắt đầu');

  const b = khoGia();
  const bu = (o: Partial<YeuCauCapSo>) => capSo(b.k, yc({ loai: 'QĐ', ...o }), 'VT', HN);
  await bu({ ngay_vb: '2027-03-10' });
  await loi(bu({ ngay_vb: '2027-01-15' }), '10/03/2027', 'lùi ngày mà không ghi lý do thì chặn');
  try { await bu({ ngay_vb: '2027-01-15', ly_do_bu: '  ' }); fails.push('lý do toàn dấu cách vẫn lọt'); } catch (e) { eq(e instanceof LoiCanLyDo, true, 'báo đúng loại lỗi cần lý do'); }
  const sb = await bu({ ngay_vb: '2027-01-15', ly_do_bu: ' gửi muộn ' });
  eq([sb.so, sb.ngay_vb, sb.ly_do_bu], [2, '2027-01-15', 'gửi muộn'], 'số bù: vẫn lấy số kế tiếp, giữ lý do');
  await loi(bu({ ngay_vb: '2027-02-01' }), '10/03/2027', 'số bù không làm lùi mốc ngày của dãy');
  eq((await bu({ ngay_vb: '2027-03-11', ly_do_bu: 'thừa' })).ly_do_bu, '', 'ngày đúng thứ tự thì không thành số bù');
  eq(dongSo({ ...sb, created: '2027-03-12 18:30:00.000Z' }).at(-1), 'SỐ BÙ, cấp ngày 13/03/2027: gửi muộn', 'Excel ghi số bù kèm ngày cấp thật theo giờ Việt Nam');

  eq(await cap({ cong_ty: 'CĐGETC', loai: 'NQ', don_vi: 'cđcs' }), '01/2027/CĐGETC/NQ-CĐCS', 'Công đoàn có dãy riêng');
  eq(await cap({ loai: 'BBKP', don_vi: 'HĐQT' }), '01/2027/GETC/BBKP-HĐQT', 'biên bản kiểm phiếu');
  eq(await cap({ loai: 'CV', don_vi: 'GĐ' }), '01/2027/GETC/CV-GĐ', 'công văn dùng CV');
  eq(await cap({ loai: 'BBH', don_vi: 'HĐQT' }), '01/2027/GETC/BBH-HĐQT', 'biên bản họp đếm riêng với biên bản');
  eq(LOAI_VAN_BAN.slice(0, 6).map(l => l.ma), ['TTr', 'NQ', 'BBH', 'QĐ', 'TB', 'BB'], 'loại hay dùng đứng đầu');
  eq([LOAI_VAN_BAN.length, new Set(LOAI_VAN_BAN.map(l => l.ma)).size], [31, 31], 'không mất, không lặp loại nào');
  eq(CAP_TRINH_KY.map(chuanDonVi), CAP_TRINH_KY, 'cấp trình ký giữ nguyên chữ khi ghi vào số');
  await loi(cap({ loai: 'VB' }), 'loại văn bản', 'không còn loại VB');

  const nham = (c: YeuCauCapSo['cong_ty'], t: string) => canhBaoCongTy(c, t) !== '';
  eq([nham('GETC', 'Thông báo cắt điện KCN Yên Mỹ'), nham('GETCHY', 'Thông báo cắt điện KCN Tiền Hải'), nham('GETC', 'cài đặt công tơ KCNYM'), nham('GETCHY', 'Sự cố KCNTTI'), nham('GETCHY', 'cắt điện KCN03')],
    [true, true, true, true, true], 'nhắc KCN của công ty kia thì hỏi lại');
  eq([nham('GETC', 'Thông báo KCN số 3'), nham('GETCHY', 'KCN Yên Mỹ'), nham('GETC', 'KCN Yên Mỹ và KCN Tiền Hải'), nham('CĐGETC', 'KCN Yên Mỹ'), nham('GETCHY', 'Cấp điện TITAN'), nham('GETC', 'KCN Số 01')],
    [false, false, false, false, false, false], 'không có gì lạ thì im');

  const s = khoGia();
  const kq = await Promise.all(Array.from({ length: 6 }, () => capSo(s.k, yc(), 'VT', HN)));
  eq(kq.map(v => v.so).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6], '6 người bấm cùng lúc: không trùng, không nhảy');

  const r = khoGia(); r.rot();
  const v = await capSo(r.k, yc(), 'VT', HN);
  eq([v.so, r.db.length], [1, 1], 'rớt mạng sau khi lưu: vẫn đúng một số');

  eq(loiThuTuNgay('2027-01-05', db[0], db[0]), '', 'cùng ngày với hai số kề thì được');
  eq(loiThuTuNgay('2027-01-06', null, db[0]) !== '', true, 'sửa ngày vượt số sau thì chặn');
  eq(dongSo(db[0]).length, COT_SO.length, 'dòng Excel đủ 10 cột');
  eq(dongSo({ ...db[0], trang_thai: 'huy', ly_do_huy: 'nhầm', nguoi_huy: 'Lan', updated: '2027-01-08 18:00:00.000Z', ghi_chu: 'x' }).at(-1), 'ĐÃ HỦY: nhầm (Lan hủy ngày 09/01/2027). x', 'số hủy ghi trong cột ghi chú');

  console.log(`${pass} đạt, ${fails.length} hỏng`); fails.forEach(f => console.log('✗', f));
  if (fails.length) process.exit(1);
}
void main();
