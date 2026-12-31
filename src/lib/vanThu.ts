/**
 * Đọc/ghi sổ văn bản đi (`vt_van_ban_di`) — luật cấp số ở `vanThuRules.ts`.
 * Collection tạo bằng `scripts/vt_schema.mjs`: chỉ tài khoản `nhom = van_thu` đọc/tạo/sửa; không ai xoá qua app.
 */
import { pb } from './pocketbase';
import { today } from './format';
import { toast } from './toast';
import {
  COT_SO, CONG_TY, LoiCanLyDo, LoiCapSo, capSo, daySoCua, dongSo, loiThongTin, loiThuTuNgay, tenLoai,
  type CongTy, type DaySo, type KhoVanBan, type ThongTinVanBan, type VanBanDi, type YeuCauCapSo,
} from './vanThuRules';

const COL = 'vt_van_ban_di';
const col = () => pb.collection(COL);
const locDay = (d: DaySo) => pb.filter('cong_ty = {:c} && nam = {:n} && day_so = {:d}', { c: d.cong_ty, n: d.nam, d: d.day_so });
/** `requestKey: null`: hai lần đọc giống nhau không được huỷ lẫn nhau. */
const mot = async (filter: string, sort: string) =>
  (await col().getList<VanBanDi>(1, 1, { filter, sort, skipTotal: true, requestKey: null })).items[0] ?? null;

export const kho: KhoVanBan = {
  cuoi: d => mot(locDay(d), '-so'),
  lienKe: (d, so, huong) => mot(
    `${locDay(d)} && trang_thai = 'da_cap' && ly_do_bu = '' && so ${huong === 'truoc' ? '<' : '>'} ${Number(so)}`, huong === 'truoc' ? '-so' : 'so'),
  theoYeuCau: ma => mot(pb.filter('ma_yc = {:m}', { m: ma }), 'so'),
  tao: v => col().create<VanBanDi>(v, { requestKey: null }),
};

const nguoiDung = () => String(pb.authStore.model?.name || pb.authStore.model?.username || '');

/**
 * Đẩy bản vừa lưu sang list SharePoint (`server/vanThuApi.ts` → Power Automate). Chạy nền: số đã nằm trong sổ,
 * SharePoint lỗi thì chỉ nhắc, không làm hỏng việc cấp / sửa / hủy.
 */
function dongBo(v: VanBanDi): VanBanDi {
  void fetch(`/api/vanthu/${v.id}/dong-bo`, {
    method: 'POST', headers: { Authorization: pb.authStore.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ loai_ten: tenLoai(v.loai) }),
  }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); })
    .catch(() => toast.warning('Chưa đồng bộ sang SharePoint', `${v.so_ky_hieu} đã lưu trong sổ, chỉ thiếu bên SharePoint.`));
  return v;
}

export const capSoVanBan = async (yc: YeuCauCapSo) => dongBo(await capSo(kho, yc, nguoiDung(), today()));

export const docSo = (cong_ty: CongTy, nam: number) => col().getFullList<VanBanDi>({
  filter: pb.filter('cong_ty = {:c} && nam = {:n}', { c: cong_ty, n: nam }), sort: '-ngay_vb,-created', requestKey: null,
});

/** Mọi số đã cấp của một loại văn bản, mới nhất trước (gồm các năm trước và số đã hủy). */
export const docLoai = (cong_ty: CongTy, loai: string) => col().getFullList<VanBanDi>({
  filter: pb.filter('cong_ty = {:c} && day_so = {:d}', { c: cong_ty, d: daySoCua(loai) }), sort: '-nam,-so', requestKey: null,
});

/** Sửa thông tin đi kèm. Công ty, năm, loại, số không sửa được (rule PocketBase cũng chặn). */
export async function suaVanBan(v: VanBanDi, tt: ThongTinVanBan) {
  const loi = loiThongTin(tt, today());
  if (loi) throw new LoiCapSo(loi);
  if (tt.ngay_vb.slice(0, 4) !== String(v.nam)) throw new LoiCapSo(`Số này thuộc sổ năm ${v.nam}, ngày văn bản phải trong năm đó.`);
  let ly_do_bu = v.ly_do_bu;
  if (tt.ngay_vb !== v.ngay_vb || tt.ly_do_bu.trim() !== v.ly_do_bu) {
    const [truoc, sau] = await Promise.all([kho.lienKe(v, v.so, 'truoc'), kho.lienKe(v, v.so, 'sau')]);
    const loiNgay = loiThuTuNgay(tt.ngay_vb, truoc, sau);
    ly_do_bu = loiNgay ? tt.ly_do_bu.trim() : '';
    if (loiNgay && !ly_do_bu) throw new LoiCanLyDo(loiNgay);
  }
  return dongBo(await col().update<VanBanDi>(v.id, { ...tt, ly_do_bu }, { requestKey: null }));
}

/** Hủy số: giữ trong sổ kèm lý do, không cấp lại. */
export async function huySo(v: VanBanDi, lyDo: string) {
  if (!lyDo.trim()) throw new LoiCapSo('Chưa nhập lý do hủy.');
  return dongBo(await col().update<VanBanDi>(v.id, { trang_thai: 'huy', ly_do_huy: lyDo.trim(), nguoi_huy: nguoiDung() }, { requestKey: null }));
}

export async function xuatSo(cong_ty: CongTy, nam: number, rows: VanBanDi[]) {
  const XLSX = await import('xlsx');
  const thuTu = [...rows].sort((a, b) => a.ngay_vb.localeCompare(b.ngay_vb) || a.day_so.localeCompare(b.day_so) || a.so - b.so);
  const ws = XLSX.utils.aoa_to_sheet([
    [CONG_TY[cong_ty].toLocaleUpperCase('vi')], ['SỔ ĐĂNG KÝ VĂN BẢN ĐI'], [`Năm: ${nam}`], [],
    COT_SO, COT_SO.map((_, i) => `(${i + 1})`), ...thuTu.map(dongSo),
  ]);
  ws['!cols'] = [28, 13, 60, 22, 32, 24, 9, 13, 16, 32].map(wch => ({ wch }));
  ws['!merges'] = [0, 1, 2].map(r => ({ s: { r, c: 0 }, e: { r, c: 9 } }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Van ban di');
  XLSX.writeFile(wb, `SoVanBanDi_${cong_ty}_${nam}.xlsx`);
}

/** Câu báo lỗi cho người dùng. */
export function loiVanThu(err: unknown): string {
  if (err instanceof LoiCapSo) return err.message;
  const e = err as { status?: number };
  if (e?.status === 0) return 'Mất kết nối. Kiểm tra mạng rồi bấm lại, số không bị cấp hai lần.';
  if (e?.status === 404) return 'Chưa có sổ văn bản trên hệ thống, hoặc tài khoản không thuộc Nhóm Văn Thư.';
  if (e?.status === 400 || e?.status === 403) return 'Hệ thống từ chối lưu. Tài khoản phải thuộc Nhóm Văn Thư.';
  return 'Có lỗi khi kết nối hệ thống. Thử lại sau ít phút.';
}
