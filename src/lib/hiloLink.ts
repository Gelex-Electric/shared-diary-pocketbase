/**
 * Link xem hóa đơn điện tử ở cổng T-VAN HILO (có mã cơ quan thuế; xem, tải PDF + XML, không cần đăng nhập).
 * Cùng khuôn với nút "Xem hóa đơn" của CCIS: token = base64(`KHMSHDon_KHHDon_SHDon|MSTNBan`), đủ trong `einvoice`.
 * Token chỉ là base64, KHÔNG phải mã hóa: ai cầm link cũng xem được hóa đơn đó.
 */
export interface HiloRef { KHMSHDon?: string; KHHDon?: string; SHDon?: string; MSTNBan?: string }

/** Trường `einvoice` cần đọc để dựng link. */
export const HILO_FIELDS = 'KHMSHDon,KHHDon,SHDon,MSTNBan';

/** Thiếu trường nào ⇒ null (không hiện nút). */
export function hiloInvoiceUrl(e: HiloRef): string | null {
  if (!e.KHMSHDon || !e.KHHDon || !e.SHDon || !e.MSTNBan) return null;
  const token = btoa(`${e.KHMSHDon}_${e.KHHDon}_${e.SHDon}|${e.MSTNBan}`);
  return `https://hddtes78portal.hilo.com.vn/Invoice/ViewFromEmail?token=${encodeURIComponent(token)}`;
}
