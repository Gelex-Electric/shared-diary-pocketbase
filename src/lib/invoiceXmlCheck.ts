/**
 * Điều kiện nạp XML hóa đơn (user chốt 31/12/2026): chỉ nhận file XML tải lên thủ công và phải ĐẦY ĐỦ —
 * bản gốc từ cổng hóa đơn (HILO), đã có mã cơ quan thuế và chữ ký số. XML lấy từ CCIS (`GetXML`) là bản nháp:
 * số hóa đơn 0, mã tra cứu 0000, không mã CQT, không chữ ký ⇒ bị từ chối.
 */
import type { ParsedInvoice } from './parseInvoiceXml';

/** Tên các phần còn thiếu / không hợp lệ; rỗng = được nạp. */
export function missingInvoiceParts(inv: ParsedInvoice, xml: string): string[] {
  const h = inv.header;
  const out: string[] = [];
  const need = (ok: unknown, label: string) => { if (!ok) out.push(label); };

  need(h.mccqt, 'mã CQT');
  need(Number(h.shdon) > 0, 'số hóa đơn');
  need(h.khmshdon && h.khhdon, 'ký hiệu hóa đơn');
  need(h.nlap, 'ngày lập');
  need(/<(?:\w+:)?SignatureValue[\s>]/.test(xml), 'chữ ký số');
  need(inv.billId, 'BillId');
  // Mã tra cứu = BillId + 5 ký tự; bản nháp của CCIS ghi "0000".
  need(h.maTraCuu && !/^0+$/.test(h.maTraCuu), 'mã tra cứu');
  need(h.mstNBan, 'MST bên bán');
  need(inv.nmua.mkhang, 'mã khách hàng');
  need(inv.nmua.ten, 'tên khách hàng');
  need(h.year && h.month && h.startDate && h.endDate, 'kỳ hóa đơn');
  need(inv.tgTTTBSo, 'tổng tiền thanh toán');
  need(inv.rows.length > 0 && inv.rows.every(r => r.SCT && r.HSN && r.StartDate && r.EndDate), 'chỉ số công tơ');
  return out;
}
