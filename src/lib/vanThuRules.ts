/**
 * Luật cấp số văn bản đi (GETC, GETCHY, Công đoàn GETC) — module thuần, không đụng PocketBase.
 * Plan `plans/2026-12-22-van-thu-cap-so-van-ban.md`; thử: `npx tsx scripts/vt_test.ts`.
 *
 * Căn cứ tham khảo: Nghị định 30/2020/NĐ-CP — Điều 15 (đếm từ 01 ngày 01/01 đến hết 31/12, theo thứ tự
 * thời gian, không trùng trong năm; cách đánh số do người đứng đầu quyết), Phụ lục I (số dưới 10 thêm
 * số 0; "/" giữa số và ký hiệu, "-" giữa các nhóm chữ), Phụ lục III (chữ viết tắt), Phụ lục IV (sổ 10 cột).
 */
import { pad2 } from './format';
import { normalizeSearch } from './dm/search';

export type CongTy = 'GETC' | 'GETCHY' | 'CĐGETC';
export type TrangThai = 'da_cap' | 'huy';

export const CONG_TY: Record<CongTy, string> = {
  GETC: 'Công ty Cổ phần Mua bán điện GELEX',
  GETCHY: 'Công ty Cổ phần Mua bán điện GELEX Hưng Yên',
  'CĐGETC': 'Công đoàn cơ sở Công ty Cổ phần Mua bán điện GELEX',
};

/**
 * Phụ lục III Nghị định 30 + bốn loại công ty tự đặt: CV, BBH, BBKP, BQ. Loại hay dùng đứng đầu (user chọn 28/12/2026).
 * Sổ 2026 ghi công văn là "VB"; từ 2027 gộp hết về "CV" (user chốt 28/12/2026).
 */
export const LOAI_VAN_BAN: { ma: string; ten: string }[] = [
  { ma: 'TTr', ten: 'Tờ trình' },
  { ma: 'NQ', ten: 'Nghị quyết' },
  { ma: 'BBH', ten: 'Biên bản họp' },
  { ma: 'QĐ', ten: 'Quyết định' },
  { ma: 'TB', ten: 'Thông báo' },
  { ma: 'BB', ten: 'Biên bản' },
  { ma: 'BC', ten: 'Báo cáo' },
  { ma: 'CV', ten: 'Công văn' },
  { ma: 'BBKP', ten: 'Biên bản kiểm phiếu' },
  { ma: 'BQ', ten: 'Phiếu xin ý kiến' },
  { ma: 'GM', ten: 'Giấy mời' },
  { ma: 'GUQ', ten: 'Giấy ủy quyền' },
  { ma: 'KH', ten: 'Kế hoạch' },
  { ma: 'GGT', ten: 'Giấy giới thiệu' },
  { ma: 'HĐ', ten: 'Hợp đồng' },
  { ma: 'CT', ten: 'Chỉ thị' },
  { ma: 'QC', ten: 'Quy chế' },
  { ma: 'QyĐ', ten: 'Quy định' },
  { ma: 'HD', ten: 'Hướng dẫn' },
  { ma: 'CTr', ten: 'Chương trình' },
  { ma: 'PA', ten: 'Phương án' },
  { ma: 'ĐA', ten: 'Đề án' },
  { ma: 'DA', ten: 'Dự án' },
  { ma: 'TC', ten: 'Thông cáo' },
  { ma: 'CĐ', ten: 'Công điện' },
  { ma: 'BGN', ten: 'Bản ghi nhớ' },
  { ma: 'BTT', ten: 'Bản thỏa thuận' },
  { ma: 'GNP', ten: 'Giấy nghỉ phép' },
  { ma: 'PG', ten: 'Phiếu gửi' },
  { ma: 'PC', ten: 'Phiếu chuyển' },
  { ma: 'PB', ten: 'Phiếu báo' },
];
export const tenLoai = (ma: string) => LOAI_VAN_BAN.find(l => l.ma === ma)?.ten ?? ma;

/** Cấp trình ký, đứng cuối ký hiệu — danh sách cố định (user chốt 28/12/2026). Thêm cấp mới thì thêm ở đây. */
export const CAP_TRINH_KY = ['GĐ', 'HĐQT', 'ĐHĐCĐ', 'KT-KD', 'KH-TC-TH', 'CĐCS'];

/** Sổ trong app mở từ năm này; văn bản năm trước vẫn lấy số ở file cũ của Văn thư. */
export const NAM_MO_SO = 2027;

/** KCN thuộc công ty nào — chữ viết tắt lấy từ cách Văn thư ghi trong sổ 2026. */
const KCN: { cong_ty: CongTy; ten: string; mau: RegExp }[] = [
  { cong_ty: 'GETCHY', ten: 'KCN Yên Mỹ', mau: /\byen my\b|\bkcn\s*ym\b|\bym\s?\d\b/ },
  { cong_ty: 'GETC', ten: 'KCN Tiền Hải', mau: /\btien hai\b|\bkcn\s*th\b/ },
  { cong_ty: 'GETC', ten: 'KCN Thuận Thành I', mau: /\bthuan thanh\b|\b(kcn\s*)?tti\b/ },
  { cong_ty: 'GETC', ten: 'KCN Phong Điền', mau: /\bphong dien\b|\bkcn\s*pd\b/ },
  { cong_ty: 'GETC', ten: 'KCN số 3', mau: /\bkcn\s*(so\s*)?0?3\b/ },
];
/** Nội dung chỉ nhắc KCN của công ty kia ⇒ câu hỏi lại; `''` = không có gì lạ. Chỉ nhắc, không chặn. */
export function canhBaoCongTy(ct: CongTy, trichYeu: string): string {
  if (ct === 'CĐGETC') return '';
  const chu = normalizeSearch(trichYeu), nhac = KCN.filter(k => k.mau.test(chu));
  if (!nhac.length || nhac.some(k => k.cong_ty === ct)) return '';
  return `Nội dung nhắc ${nhac.map(k => k.ten).join(', ')} thuộc ${nhac[0].cong_ty}, nhưng đang chọn ${ct}.`;
}

/** Mỗi loại văn bản một dãy số riêng. Muốn mọi loại đếm chung: trả về 'CHUNG' (đổi TRƯỚC khi cấp số đầu tiên của năm). */
export const daySoCua = (loai: string) => loai;

/** Khuôn đang dùng của công ty: `37/2026/GETC/TTr-KT-KD`. */
export const soKyHieu = (v: { so: number; nam: number; cong_ty: string; loai: string; don_vi: string }) =>
  `${pad2(v.so)}/${v.nam}/${v.cong_ty}/${v.loai}${v.don_vi ? `-${v.don_vi}` : ''}`;

/** `" kt - kd "` → `"KT-KD"`. */
export const chuanDonVi = (s: string) =>
  s.normalize('NFC').toLocaleUpperCase('vi').replace(/\s*-\s*/g, '-').replace(/\s+/g, '').replace(/^-+|-+$/g, '');

export interface ThongTinVanBan {
  ngay_vb: string; // YYYY-MM-DD
  trich_yeu: string;
  nguoi_ky: string;
  noi_nhan: string;
  nguoi_nhan_luu: string;
  so_ban: number;
  ngay_chuyen: string;
  ky_nhan: string;
  link: string;
  ghi_chu: string;
  /** Khác rỗng = số bù: ngày văn bản lùi so với số đã cấp trước đó, Văn thư ghi vì sao. */
  ly_do_bu: string;
}
export interface YeuCauCapSo extends ThongTinVanBan {
  cong_ty: CongTy;
  loai: string;
  don_vi: string;
  /** Mã của MỘT lần bấm: gửi lại vì rớt mạng thì vẫn ra đúng số cũ, không mất thêm số. */
  ma_yc: string;
  /** Chỉ dùng khi dãy số chưa có số nào trong app (bắt đầu dùng giữa năm). */
  so_bat_dau?: number;
}
export interface VanBanDi extends ThongTinVanBan {
  id: string;
  cong_ty: CongTy;
  nam: number;
  day_so: string;
  so: number;
  so_ky_hieu: string;
  loai: string;
  don_vi: string;
  trang_thai: TrangThai;
  ly_do_huy: string;
  nguoi_huy: string;
  nguoi_cap: string;
  ma_yc: string;
  created: string;
  updated: string;
}
export type VanBanMoi = Omit<VanBanDi, 'id' | 'created' | 'updated'>;

export class LoiCapSo extends Error {}
/** Ngày không theo thứ tự số: chỉ đi tiếp được khi ghi lý do. */
export class LoiCanLyDo extends LoiCapSo {}

const NGAY = /^\d{4}-\d{2}-\d{2}$/;
export const ngayVN = (d?: string) => (d && NGAY.test(d) ? d.split('-').reverse().join('/') : '');
/** Ngày bấm cấp số (giờ Việt Nam, YYYY-MM-DD) — PocketBase tự ghi, không sửa được qua app. */
export const ngayCap = (v: { created: string }) => ngayGhi(v.created);
/** Số đã hủy thì khoá, không sửa được nữa ⇒ lần ghi cuối chính là lúc hủy. */
export const ngayHuy = (v: { updated: string }) => ngayGhi(v.updated);
function ngayGhi(luc: string): string {
  const t = Date.parse((luc || '').replace(' ', 'T'));
  return Number.isNaN(t) ? '' : new Date(t + 7 * 3600e3).toISOString().slice(0, 10);
}
/** `"Nhầm loại (Lan hủy ngày 28/12/2026)"` */
export const thongTinHuy = (v: { ly_do_huy: string; nguoi_huy: string; updated: string }) =>
  `${v.ly_do_huy} (${v.nguoi_huy ? `${v.nguoi_huy} hủy` : 'hủy'} ngày ${ngayVN(ngayHuy(v))})`;

/** Câu báo lỗi của phần thông tin, `''` = hợp lệ. */
export function loiThongTin(v: ThongTinVanBan, homNay: string): string {
  if (!NGAY.test(v.ngay_vb)) return 'Chưa chọn ngày văn bản.';
  if (v.ngay_vb > homNay) return 'Ngày văn bản đang ở tương lai. Số chỉ cấp cho văn bản đã ký.';
  if (!v.trich_yeu.trim()) return 'Chưa nhập trích yếu nội dung.';
  if (!Number.isInteger(v.so_ban) || v.so_ban < 1) return 'Số lượng bản phải là số nguyên từ 1 trở lên.';
  if (v.ngay_chuyen && v.ngay_chuyen < v.ngay_vb) return 'Ngày chuyển không được trước ngày văn bản.';
  if (v.link.trim() && !/^https?:\/\//i.test(v.link.trim())) return 'Đường dẫn bản scan phải bắt đầu bằng http:// hoặc https://.';
  return '';
}

/** Số nhỏ đi trước, số lớn đi sau: ngày phải nằm giữa hai số liền kề còn hiệu lực (không tính số bù). */
export function loiThuTuNgay(ngay: string, truoc?: VanBanDi | null, sau?: VanBanDi | null): string {
  if (truoc && ngay < truoc.ngay_vb) return `Số ${truoc.so_ky_hieu} đã cấp cho văn bản ngày ${ngayVN(truoc.ngay_vb)}. Số sau phải có ngày từ hôm đó trở đi.`;
  if (sau && ngay > sau.ngay_vb) return `Số ${sau.so_ky_hieu} đã cấp cho văn bản ngày ${ngayVN(sau.ngay_vb)}. Số trước không được có ngày sau hôm đó.`;
  return '';
}

export interface DaySo { cong_ty: CongTy; nam: number; day_so: string }
/** Chỗ cất sổ. App dùng PocketBase (`lib/vanThu.ts`), bộ thử dùng bản trong bộ nhớ. */
export interface KhoVanBan {
  /** Số lớn nhất của dãy, kể cả số đã hủy. */
  cuoi(d: DaySo): Promise<VanBanDi | null>;
  /** Số còn hiệu lực liền trước / liền sau `so`, BỎ QUA số bù (ngày của số bù vốn không theo thứ tự). */
  lienKe(d: DaySo, so: number, huong: 'truoc' | 'sau'): Promise<VanBanDi | null>;
  theoYeuCau(ma_yc: string): Promise<VanBanDi | null>;
  /** Phải từ chối khi trùng (công ty, năm, dãy, số) hoặc trùng `ma_yc`. */
  tao(v: VanBanMoi): Promise<VanBanDi>;
}

export const soTiepTheo = (cuoi: { so: number } | null, batDau = 1) => (cuoi ? cuoi.so + 1 : batDau);

/**
 * Lấy số kế tiếp. Hai người bấm cùng lúc: kho từ chối số trùng, người đến sau đọc lại và lấy số kế.
 * Số chỉ mất khi bản ghi đã lưu ⇒ không có số nhảy cóc.
 */
export async function capSo(kho: KhoVanBan, yc: YeuCauCapSo, nguoiCap: string, homNay: string): Promise<VanBanDi> {
  const loi = loiThongTin(yc, homNay);
  if (loi) throw new LoiCapSo(loi);
  if (!CONG_TY[yc.cong_ty]) throw new LoiCapSo('Chưa chọn công ty.');
  if (!LOAI_VAN_BAN.some(l => l.ma === yc.loai)) throw new LoiCapSo('Chưa chọn loại văn bản.');
  const don_vi = chuanDonVi(yc.don_vi);
  if (!don_vi) throw new LoiCapSo('Chưa chọn cấp trình ký.');
  const batDau = yc.so_bat_dau ?? 1;
  if (!Number.isInteger(batDau) || batDau < 1) throw new LoiCapSo('Số bắt đầu phải là số nguyên từ 1 trở lên.');

  const day: DaySo = { cong_ty: yc.cong_ty, nam: Number(yc.ngay_vb.slice(0, 4)), day_so: daySoCua(yc.loai) };
  for (let lan = 0; lan < 8; lan++) {
    const cuoi = await kho.cuoi(day);
    const so = soTiepTheo(cuoi, batDau);
    const loiNgay = loiThuTuNgay(yc.ngay_vb, await kho.lienKe(day, so, 'truoc'));
    const ly_do_bu = loiNgay ? yc.ly_do_bu.trim() : '';
    if (loiNgay && !ly_do_bu) throw new LoiCanLyDo(loiNgay);
    const { so_bat_dau: _bo, ...tt } = yc;
    const moi: VanBanMoi = {
      ...tt, ...day, so, don_vi, trich_yeu: yc.trich_yeu.trim(), nguoi_ky: yc.nguoi_ky.trim(), link: yc.link.trim(),
      so_ky_hieu: soKyHieu({ so, nam: day.nam, cong_ty: yc.cong_ty, loai: yc.loai, don_vi }),
      trang_thai: 'da_cap', ly_do_huy: '', nguoi_huy: '', ly_do_bu, nguoi_cap: nguoiCap,
    };
    try {
      return await kho.tao(moi);
    } catch (err) {
      const daCo = await kho.theoYeuCau(yc.ma_yc);   // đã lưu nhưng câu trả lời bị rớt
      if (daCo) return daCo;
      const lai = await kho.cuoi(day);
      if (!lai || lai.so < so) throw err;             // không phải do người khác lấy mất số
    }
  }
  throw new LoiCapSo('Đang có nhiều người cấp số cùng lúc. Bấm lại sau vài giây.');
}

/** 10 cột tối thiểu của sổ đăng ký văn bản đi — Phụ lục IV Nghị định 30/2020. */
export const COT_SO = [
  'Số, ký hiệu văn bản', 'Ngày tháng văn bản', 'Tên loại và trích yếu nội dung văn bản', 'Người ký', 'Nơi nhận văn bản',
  'Đơn vị, người nhận bản lưu', 'Số lượng bản', 'Ngày chuyển', 'Ký nhận', 'Ghi chú',
];
export const dongSo = (v: VanBanDi): (string | number)[] => [
  v.so_ky_hieu, ngayVN(v.ngay_vb), `${tenLoai(v.loai)}: ${v.trich_yeu}`, v.nguoi_ky, v.noi_nhan, v.nguoi_nhan_luu,
  v.so_ban, ngayVN(v.ngay_chuyen), v.ky_nhan,
  [v.trang_thai === 'huy' ? `ĐÃ HỦY: ${thongTinHuy(v)}` : '', v.ly_do_bu ? `SỐ BÙ, cấp ngày ${ngayVN(ngayCap(v))}: ${v.ly_do_bu}` : '', v.ghi_chu].filter(Boolean).join('. '),
];
