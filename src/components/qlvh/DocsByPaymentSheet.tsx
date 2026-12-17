/**
 * Panel "Văn bản đi kèm theo đợt" — mở khi bấm thẻ Đề nghị thanh toán / Biên bản nghiệm thu
 * ở cột Văn bản đi kèm (user 17/12/2026: hiện đủ ĐNTT + BBNT TỪNG ĐỢT, không bắt chọn đợt sau).
 *
 * Mỗi đợt một dòng: trạng thái thu + 2 văn bản, mỗi văn bản có ô tích "đã gửi" và nút "Soạn"
 * (mở panel soạn có sẵn — DnttSheet / BbntSheet — đã chọn đúng đợt / kỳ ứng với đợt).
 * Dùng lại SideSheet + vl-table + vl-btn; không tự vẽ thành phần mới.
 */
import { FileText } from 'lucide-react';
import { SideSheet } from '../ui/SideSheet';
import {
  CONTRACT_STATUS_LABEL, bbntSent, dayOf, dnttSent, isDraft, paymentDisplay, todayStr,
  type ContractWithSchedule,
} from '../../lib/qlvh';
import { bbntPeriodOfPayment } from '../../lib/qlvhBbnt';

const vnDate = (d?: string) => { const x = dayOf(d); if (!x) return '—'; const [y, m, dd] = x.split('-'); return `${dd}/${m}/${y}`; };

export type DocKind = 'dntt' | 'bbnt';

export default function DocsByPaymentSheet({ open, onClose, rows, onToggleSent, onCompose }: {
  open: boolean;
  onClose: () => void;
  /** Các hợp đồng của khách. */
  rows: ContractWithSchedule[];
  onToggleSent: (row: ContractWithSchedule, kind: DocKind, paymentId: string, on: boolean) => void;
  /** Mở panel soạn: ĐNTT theo đợt, BBNT theo kỳ ứng với đợt. */
  onCompose: (row: ContractWithSchedule, kind: DocKind, paymentId: string, period?: number) => void;
}) {
  const today = todayStr();
  /* HĐ đang hiệu lực lên trước, thanh lý xuống cuối; bỏ dự thảo và HĐ chưa có đợt. */
  const list = rows.filter(r => !isDraft(r.contract) && r.payments.length > 0)
    .sort((a, b) => Number(a.contract.status_manual === 'da_thanh_ly') - Number(b.contract.status_manual === 'da_thanh_ly'));
  const first = rows[0];

  return (
    <SideSheet open={open} onClose={onClose} width={820}
      title={<span className="inline-flex items-center gap-2"><FileText className="w-4 h-4 text-accent" />Văn bản đi kèm theo đợt</span>}
      subtitle={first ? `${first.customerCode ? `${first.customerCode} · ` : ''}${first.customerName}` : ''}
      footer={<button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={onClose}>Đóng</button>}>
      {list.length === 0 ? (
        <p className="p-5 text-sm text-faint">Khách này chưa có hợp đồng nào có đợt thanh toán.</p>
      ) : (
        <div className="p-5 space-y-5">
          <p className="text-[11px] text-faint">
            Mỗi đợt một Đề nghị thanh toán và một Biên bản nghiệm thu. Tích ô khi đã gửi khách
            (đợt đã gửi ĐNTT mà chưa thu ⇒ “Chờ thanh toán”); bấm “Soạn” để điền và tải Word.
          </p>
          {list.map(r => (
            <section key={r.contract.id} className="vl-card overflow-hidden">
              <header className="px-4 py-2.5 border-b border-[var(--border)] bg-subtle/50 flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold text-ink">{r.contract.contract_no}</span>
                <span className="text-[11px] text-faint">
                  {CONTRACT_STATUS_LABEL[r.contract.status_manual || 'dang_hieu_luc']} · hiệu lực {vnDate(r.contract.effective_from)} → {vnDate(r.contract.effective_to)}
                </span>
              </header>
              <div className="overflow-x-auto">
                <table className="vl-table w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider">
                      <th className="py-2.5 px-4 w-[150px]">Đợt</th>
                      <th className="py-2.5 px-4">Trạng thái thu</th>
                      <th className="py-2.5 px-4 w-[180px] text-center whitespace-nowrap">Đề nghị thanh toán</th>
                      <th className="py-2.5 px-4 w-[180px] text-center whitespace-nowrap">Biên bản nghiệm thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.payments.map(p => {
                      const dn = dnttSent(r, p.id);
                      const bb = bbntSent(r, p.id);
                      const disp = paymentDisplay(p, dn, today);
                      const k = bbntPeriodOfPayment(r, p.id);
                      return (
                        <tr key={p.id} className="border-b border-[var(--border)] last:border-0">
                          <td className="py-2.5 px-4">
                            <span className="block text-sm font-bold text-ink">Đợt {p.seq}</span>
                            <span className="block text-[11px] text-faint tabular-nums">hạn {vnDate(p.due_date)}</span>
                          </td>
                          <td className="py-2.5 px-4"><span className={disp.badge}>{disp.label}</span></td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center justify-center gap-2">
                              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-soft cursor-pointer whitespace-nowrap"
                                title="Đã gửi đề nghị thanh toán đợt này">
                                <input type="checkbox" checked={dn} className="w-4 h-4 accent-[var(--accent)]"
                                  onChange={e => onToggleSent(r, 'dntt', p.id, e.target.checked)} />
                                Đã gửi
                              </label>
                              <button type="button" className="vl-btn vl-btn-outline-primary vl-btn-sm"
                                onClick={() => onCompose(r, 'dntt', p.id)}>Soạn</button>
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center justify-center gap-2">
                              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-soft cursor-pointer whitespace-nowrap"
                                title="Đã gửi biên bản nghiệm thu đợt này">
                                <input type="checkbox" checked={bb} className="w-4 h-4 accent-[var(--accent)]"
                                  onChange={e => onToggleSent(r, 'bbnt', p.id, e.target.checked)} />
                                Đã gửi
                              </label>
                              <button type="button" className="vl-btn vl-btn-outline-primary vl-btn-sm"
                                disabled={!k} title={k ? `Kỳ nghiệm thu ${k}` : 'Không ghép được đợt này với kỳ 12 tháng — soạn trong panel BBNT'}
                                onClick={() => onCompose(r, 'bbnt', p.id, k)}>Soạn</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </SideSheet>
  );
}
