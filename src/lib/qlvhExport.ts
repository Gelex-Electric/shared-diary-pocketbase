/**
 * Xuất Excel module QLVH (mục 1.3 plan 30/11/2026).
 *
 * Hai sheet, đúng THỨ TỰ đang hiện trên màn hình (nơi gọi truyền vào đã lọc &
 * sắp xếp) để đối chiếu với kế toán không phải dò lại:
 *   HopDong        — mỗi hợp đồng một dòng
 *   DotThanhToan   — mỗi đợt một dòng
 *
 * Tiền ghi CẢ trước thuế (khớp hợp đồng) lẫn sau thuế (số khách thực trả) —
 * cùng quy ước hai con số với màn hình (user chốt 17/09/2026). Cột tiền là SỐ,
 * không phải chuỗi đã định dạng, để kế toán cộng/lọc được trong Excel.
 */

import * as XLSX from 'xlsx';
import {
  CONTRACT_STATUS_LABEL, STATUS_LABEL, VALIDITY_LABEL,
  contractValidity, dayOf, isDraft, overdueDays, paymentStatus, remainingOf, todayStr, withVat,
  type ContractWithSchedule,
} from './qlvh';

const vnDate = (v?: string) => {
  const d = dayOf(v);
  if (!d) return '';
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}`;
};

/** Hợp đồng đã ký mà chưa có đợt nào — không vào công nợ, phải bổ sung lịch. */
export const missingSchedule = (r: ContractWithSchedule) =>
  !isDraft(r.contract) && r.payments.length === 0;

type Cell = string | number;

function contractRow(r: ContractWithSchedule, today: string): Record<string, Cell> {
  const c = r.contract;
  const rate = c.vat_rate || 0;
  const t = r.totals;
  const draft = isDraft(c);
  return {
    'KCN': r.zoneName,
    'MKH': r.customerCode,
    'Khách hàng': r.customerName,
    'Số hợp đồng': c.contract_no,
    'Trạm QLVH': r.stationCodes.join(', '),
    'Ngày ký': vnDate(c.sign_date),
    'Hiệu lực từ': vnDate(c.effective_from),
    'Hiệu lực đến': vnDate(c.effective_to),
    'Trạng thái hợp đồng': CONTRACT_STATUS_LABEL[c.status_manual] || c.status_manual,
    'Tình trạng hiệu lực': dayOf(c.effective_to) ? VALIDITY_LABEL[contractValidity(c.effective_to, today)] : '',
    'Thuế suất (%)': rate,
    'Giá trị trước thuế': c.value_before_vat || 0,
    'Tiền thuế': c.value_vat || 0,
    'Giá trị sau thuế': c.value_total || 0,
    'Số đợt': r.payments.length,
    'Đã thu (trước thuế)': t.paid,
    'Đã thu (sau thuế)': withVat(t.paid, rate),
    'Còn phải thu (trước thuế)': t.remaining,
    'Còn phải thu (sau thuế)': withVat(t.remaining, rate),
    'Số đợt quá hạn': t.overdueCount,
    'Quá hạn (sau thuế)': withVat(t.overdueAmount, rate),
    'Ghi chú': draft ? 'Dự thảo — không tính công nợ'
      : r.payments.length === 0 ? 'CHƯA CÓ LỊCH THANH TOÁN' : (c.note || ''),
  };
}

function paymentRows(r: ContractWithSchedule, today: string): Record<string, Cell>[] {
  const c = r.contract;
  const rate = c.vat_rate || 0;
  return r.payments.map(p => {
    const st = paymentStatus(p, today);
    return {
      'KCN': r.zoneName,
      'MKH': r.customerCode,
      'Khách hàng': r.customerName,
      'Số hợp đồng': c.contract_no,
      'Đợt': p.seq,
      'Hạn thanh toán': vnDate(p.due_date),
      'Phải thu (trước thuế)': p.amount_due || 0,
      'Phải thu (sau thuế)': withVat(p.amount_due, rate),
      'Ngày thanh toán': vnDate(p.paid_date),
      'Còn lại (sau thuế)': withVat(remainingOf(p), rate),
      'Ngày xuất hoá đơn': vnDate(p.invoice_date),
      'Số hoá đơn': p.invoice_no || '',
      'Tình trạng thu': STATUS_LABEL[st],
      'Số ngày quá hạn': overdueDays(p, today) || '',
    };
  });
}

/** Độ rộng cột theo nội dung dài nhất (giới hạn 10–45 ký tự). */
function fitColumns(rows: Record<string, Cell>[], headers: string[]) {
  return headers.map(h => ({
    wch: Math.min(45, Math.max(10, h.length + 2,
      ...rows.map(r => String(r[h] ?? '').length + 2))),
  }));
}

function sheet(rows: Record<string, Cell>[]) {
  const headers = rows.length ? Object.keys(rows[0]) : [];
  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  ws['!cols'] = fitColumns(rows, headers);
  return ws;
}

/**
 * Ghi file Excel cho danh sách hợp đồng đang hiện. Trả về số hợp đồng / số đợt
 * đã xuất để nơi gọi báo cho người dùng.
 */
export function exportContractsXlsx(
  list: ContractWithSchedule[],
  fileTag = '',
  today: string = todayStr(),
): { contracts: number; payments: number } {
  const contracts = list.map(r => contractRow(r, today));
  const payments = list.flatMap(r => paymentRows(r, today));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(contracts), 'HopDong');
  XLSX.utils.book_append_sheet(wb, sheet(payments), 'DotThanhToan');

  const stamp = today.replace(/-/g, '');
  const tag = fileTag ? `_${fileTag.replace(/[\\/:*?"<>|\s]+/g, '-')}` : '';
  XLSX.writeFile(wb, `QLVH_HopDong_${stamp}${tag}.xlsx`);
  return { contracts: contracts.length, payments: payments.length };
}
