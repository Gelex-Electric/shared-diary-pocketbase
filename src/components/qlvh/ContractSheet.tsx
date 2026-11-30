/**
 * Chi tiết một hợp đồng QLVH — CHỈ XEM (mục 2.4, 30/11/2026).
 *
 * Tách 3 mảnh để dùng ở hai kiểu bố cục:
 *   - `ContractBadges`     nhãn KCN / trạng thái / thu tiền / hiệu lực
 *   - `ContractDetailBody` thân chi tiết (thông tin, lịch đợt gọn, Phụ lục 01)
 *   - `ContractSheet`      gói hai mảnh trên vào panel trượt (Tổng hợp, Danh sách)
 * Tab Lịch dùng thẳng hai mảnh đầu trong cột chi tiết bên phải (user yêu cầu
 * 30/11/2026: lịch | chi tiết đặt cạnh nhau, không trượt đè).
 *
 * Sửa số tiền/ngày thu vẫn làm ở Danh sách hoặc hộp "Sửa hợp đồng" qua
 * `onEdit` — chỉ có MỘT chỗ ghi dữ liệu.
 */

import { useEffect, useState } from 'react';
import { CalendarX2, Pencil, Wallet } from 'lucide-react';
import { SideSheet } from '../ui/SideSheet';
import { StationTags } from './StationTags';
import { zoneHexOf } from '../../lib/kcnColors';
import { money } from '../../lib/format';
import {
  CONTRACT_STATUS_BADGE, CONTRACT_STATUS_LABEL, STATUS_BADGE, STATUS_LABEL, VALIDITY_BADGE,
  contractValidity, dayOf, durationMonths, fetchItems, overdueDays, paymentStatus, validityText, withVat,
  type ContractItem, type ContractWithSchedule, type PaymentStatus,
} from '../../lib/qlvh';

const dateVN = (v?: string) => {
  const d = dayOf(v);
  if (!d) return '—';
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}`;
};

const SEVERITY: PaymentStatus[] = ['qua_han', 'thu_thieu', 'sap_den_han', 'chua_den_han', 'da_thu'];

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-faint">{label}</div>
      <div className="text-sm text-ink mt-0.5">{children}</div>
    </div>
  );
}

export function ContractBadges({ row }: { row: ContractWithSchedule }) {
  const c = row.contract;
  const found = row.payments.map(p => paymentStatus(p));
  const worst = SEVERITY.find(s => found.includes(s));
  const zColor = zoneHexOf(row.zoneCode);
  return (
    <>
      <span className="px-1.5 py-0.5 rounded text-[11px] font-bold"
        style={{ backgroundColor: `${zColor}1a`, color: zColor }}>{row.zoneName}</span>
      <span className={CONTRACT_STATUS_BADGE[c.status_manual]}>{CONTRACT_STATUS_LABEL[c.status_manual]}</span>
      {worst && (
        <span className={STATUS_BADGE[worst]}><Wallet className="w-3 h-3" />{STATUS_LABEL[worst]}</span>
      )}
      {c.status_manual === 'dang_hieu_luc' && contractValidity(c.effective_to) !== 'con_hieu_luc' && (
        <span className={VALIDITY_BADGE[contractValidity(c.effective_to)]}>
          <CalendarX2 className="w-3 h-3" />{validityText(c.effective_to)}
        </span>
      )}
    </>
  );
}

/** Thân chi tiết. `compact` = cột hẹp (lưới thông tin 1 cột, lề nhỏ). */
export function ContractDetailBody({
  row, compact = false, highlightPaymentId,
}: {
  row: ContractWithSchedule;
  compact?: boolean;
  /** Đợt đang được chọn trên lịch — tô sáng dòng đó. */
  highlightPaymentId?: string;
}) {
  const [items, setItems] = useState<ContractItem[]>([]);
  const c = row.contract;
  const rate = c.vat_rate || 0;
  const px = compact ? 'px-4' : 'px-5';
  /** Lề ô bảng — cột hẹp thì khít hơn để 4 cột vừa 340px, khỏi cuộn ngang. */
  const cx = compact ? 'px-2' : 'px-3';

  useEffect(() => {
    setItems([]);
    let alive = true;
    fetchItems(c.id).then(it => { if (alive) setItems(it); }).catch(() => {});
    return () => { alive = false; };
  }, [c.id]);

  const months = durationMonths(c.effective_from, c.effective_to);

  return (
    <div className="space-y-5 py-4">
      <div className={`${px} grid ${compact ? 'grid-cols-2' : 'grid-cols-2'} gap-x-6 gap-y-3`}>
        <Info label="Ngày ký">{dateVN(c.sign_date)}</Info>
        <Info label="Hiệu lực">
          {dateVN(c.effective_from)} – {dateVN(c.effective_to)}
          {months > 0 && <span className="text-faint"> · {months} tháng</span>}
        </Info>
        <Info label="Giá trị trước thuế">{money(c.value_before_vat)}đ</Info>
        <Info label={`Sau thuế (VAT ${rate}%)`}><b>{money(c.value_total)}đ</b></Info>
        <Info label="Đã thu (sau thuế)">{money(withVat(row.totals.paid, rate))}đ</Info>
        <Info label="Còn phải thu">
          <span className={row.totals.remaining > 0 ? 'font-bold' : ''}>{money(withVat(row.totals.remaining, rate))}đ</span>
        </Info>
        <div className="col-span-2">
          <Info label="Trạm quản lý vận hành">
            {row.stationCodes.length > 0 ? <StationTags codes={row.stationCodes} /> : <span className="text-faint">Chưa gắn trạm</span>}
          </Info>
        </div>
      </div>

      <section>
        <h4 className={`${px} mb-2 text-xs font-bold text-soft uppercase tracking-wider`}>Lịch thanh toán</h4>
        {/* Bảng GỌN cho cột/panel hẹp — bảng sửa tại chỗ của Danh sách rộng
            tối thiểu 900px, nhét vào đây là phải cuộn ngang. */}
        {row.payments.length === 0 ? (
          <p className={`${px} text-sm text-faint`}>Hợp đồng chưa có đợt thanh toán nào.</p>
        ) : (
          <div className="overflow-x-auto border-y border-[var(--border)]">
            <table className={`vl-table w-full text-left border-collapse text-sm ${compact ? 'table-fixed' : ''}`}>
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider bg-subtle/50">
                  <th className={`py-2 ${cx} w-10 text-center`}>Đợt</th>
                  <th className={`py-2 ${cx} text-center ${compact ? 'w-[86px]' : ''}`}>Hạn</th>
                  <th className={`py-2 ${cx} text-right ${compact ? 'w-[86px]' : ''}`}>Sau thuế</th>
                  {!compact && <th className="py-2 px-3 text-center">Ngày thu</th>}
                  <th className={`py-2 ${cx} text-center`}>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {row.payments.map(p => {
                  const st = paymentStatus(p);
                  const late = overdueDays(p);
                  const hl = p.id === highlightPaymentId;
                  return (
                    <tr key={p.id} className={`border-b border-[var(--border)] last:border-0 ${hl ? 'bg-accent-soft/60' : ''}`}>
                      <td className={`py-2 ${cx} text-center font-bold text-ink`}>{p.seq}</td>
                      <td className={`py-2 ${cx} text-center tabular-nums text-soft`}>{dateVN(p.due_date)}</td>
                      <td className={`py-2 ${cx} text-right tabular-nums font-semibold text-ink`}>{money(withVat(p.amount_due, rate))}</td>
                      {!compact && <td className="py-2 px-3 text-center tabular-nums text-soft">{dateVN(p.paid_date)}</td>}
                      <td className={`py-2 ${cx} text-center`}>
                        <span className={`${STATUS_BADGE[st]} whitespace-nowrap ${compact ? '!px-1.5 !text-[10px]' : ''}`}
                          title={dayOf(p.paid_date) ? `Thu ngày ${dateVN(p.paid_date)}` : undefined}>
                          {STATUS_LABEL[st]}{late > 0 && ` ${late}n`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h4 className={`${px} mb-2 text-xs font-bold text-soft uppercase tracking-wider`}>Phụ lục 01 — khối lượng & đơn giá</h4>
        {items.length === 0 ? (
          <p className={`${px} text-sm text-faint`}>Chưa nhập Phụ lục 01.</p>
        ) : (
          <div className="overflow-x-auto border-y border-[var(--border)]">
            <table className="vl-table w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider bg-subtle/50">
                  <th className="py-2 px-3 w-8 text-center">#</th>
                  <th className="py-2 px-3">Nội dung</th>
                  <th className="py-2 px-3 text-center">ĐVT</th>
                  <th className="py-2 px-3 text-right">KL</th>
                  <th className="py-2 px-3 text-right">Đơn giá</th>
                </tr>
              </thead>
              <tbody>
                {items.map(it => (
                  <tr key={it.id} className="border-b border-[var(--border)] last:border-0">
                    <td className="py-2 px-3 text-center text-soft">{it.seq}</td>
                    <td className="py-2 px-3 text-ink">{it.content}</td>
                    <td className="py-2 px-3 text-center text-soft">{it.unit}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{it.qty}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{money(it.unit_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(c.payment_terms || c.note) && (
        <section className={`${px} space-y-3`}>
          {c.payment_terms && <Info label="Điều khoản thanh toán"><span className="whitespace-pre-line">{c.payment_terms}</span></Info>}
          {c.note && <Info label="Ghi chú"><span className="whitespace-pre-line">{c.note}</span></Info>}
        </section>
      )}
    </div>
  );
}

export default function ContractSheet({
  row, onClose, onEdit,
}: {
  row: ContractWithSchedule | null;
  onClose: () => void;
  /** Có truyền (người có quyền sửa) thì hiện nút "Sửa hợp đồng". */
  onEdit?: (contractId: string) => void;
}) {
  const c = row?.contract;
  return (
    <SideSheet
      open={Boolean(row)}
      onClose={onClose}
      title={c ? <span className="font-mono">{c.contract_no}</span> : ''}
      subtitle={row ? `${row.customerCode ? `${row.customerCode} · ` : ''}${row.customerName}` : ''}
      headerExtra={row && <ContractBadges row={row} />}
      footer={c && onEdit && (
        <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={() => onEdit(c.id)}>
          <Pencil className="w-3.5 h-3.5" /> Sửa hợp đồng
        </button>
      )}
    >
      {row && <ContractDetailBody row={row} />}
    </SideSheet>
  );
}
