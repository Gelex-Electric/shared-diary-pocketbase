/**
 * Tải PDF hóa đơn điện tử từ cổng T-VAN HILO cho luồng SharePoint (`sharepointPush.ts`) — thay `BILLPDF` của CCIS
 * (31/12/2026). Ở Công nợ người dùng mở thẳng link HILO (`src/lib/hiloLink.ts`), không qua server.
 *
 * Vì sao: nút "Xem hóa đơn" của CCIS đã chuyển sang HILO, và PDF hóa đơn của CCIS để TRỐNG mã cơ quan thuế.
 * Không cần BILLVAL, không cần đăng nhập: token = base64(`KHMSHDon_KHHDon_SHDon|MSTNBan`), đủ trong `einvoice`.
 *
 * Trang `ViewFromEmail` cho id nội bộ của hóa đơn → `/Invoice/DownloadPDF?id=` (PDF), `/Invoice/Download?id=` (XML).
 * Luôn đối chiếu mã tra cứu (`MaTraCuu`, duy nhất) trong XML HILO trước khi trả PDF: hai công ty bán chung dãy số,
 * không được để lộ hóa đơn của khách khác.
 *
 * Biến môi trường: HILO_BASE_URL (không bắt buộc) — ghi đè địa chỉ cổng.
 */
import { CcisError } from './ccis';

const BASE = () => (process.env.HILO_BASE_URL || 'https://hddtes78portal.hilo.com.vn').replace(/\/$/, '');

/** Trường `einvoice` cần để tìm hóa đơn trên HILO. */
export const HILO_FIELDS = 'KHMSHDon,KHHDon,SHDon,MSTNBan,MaTraCuu';

export interface HiloInvoiceRef {
  KHMSHDon?: string; KHHDon?: string; SHDon?: string; MSTNBan?: string; MaTraCuu?: string;
}

export function hiloToken(r: HiloInvoiceRef): string {
  return Buffer.from(`${r.KHMSHDon}_${r.KHHDon}_${r.SHDon}|${r.MSTNBan}`, 'utf8').toString('base64');
}

async function get(path: string): Promise<Buffer> {
  try {
    const res = await fetch(`${BASE()}${path}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new CcisError(`Cổng HILO trả HTTP ${res.status}.`);
    return Buffer.from(await res.arrayBuffer());
  } catch (err: any) {
    if (err instanceof CcisError) throw err;
    throw new CcisError(`Không kết nối được cổng HILO: ${err?.cause?.message || err?.message || err}`);
  }
}

/** PDF hóa đơn (bản thể hiện, có mã cơ quan thuế). Không đúng hóa đơn / không phải PDF ⇒ lỗi. */
export async function fetchHiloPdf(r: HiloInvoiceRef): Promise<Buffer> {
  if (!r.KHMSHDon || !r.KHHDon || !r.SHDon || !r.MSTNBan || !r.MaTraCuu) {
    throw new CcisError('Hóa đơn thiếu ký hiệu, số, MST bên bán hoặc mã tra cứu — nạp lại XML.', 422);
  }
  const page = (await get(`/Invoice/ViewFromEmail?token=${encodeURIComponent(hiloToken(r))}`)).toString('utf8');
  const id = (page.match(/ajxCall4Portal\(\s*'(\d+)'/) || [])[1];
  if (!id) throw new CcisError(`Cổng HILO không có hóa đơn ${r.KHHDon}-${r.SHDon}.`);

  const [xml, pdf] = await Promise.all([get(`/Invoice/Download?id=${id}`), get(`/Invoice/DownloadPDF?id=${id}`)]);
  if (!xml.toString('utf8').includes(`>${r.MaTraCuu}<`)) {
    throw new CcisError(`Hóa đơn HILO trả về không khớp mã tra cứu của ${r.KHHDon}-${r.SHDon}.`);
  }
  if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new CcisError('Cổng HILO không trả PDF hóa đơn.');
  return pdf;
}
