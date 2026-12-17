/**
 * Cờ "đã gửi" của MỘT đợt thanh toán: Đề nghị thanh toán (ĐNTT) và Biên bản nghiệm
 * thu (BBNT) — mỗi đợt một ĐNTT + một BBNT (user chốt 17/12/2026).
 *
 * CHỈ HIỂN THỊ. Bật/tắt đánh dấu chỉ có ở cột "Văn bản đi kèm" (ContractLifecycleBoard);
 * Tổng hợp, Lịch, bảng đợt chỉ hiện cờ. Dùng lớp badge chung `vl-badge-*`.
 */
import { ClipboardCheck, Send } from 'lucide-react';
import { bbntSent, dnttSent, type ContractWithSchedule } from '../../lib/qlvh';

const BASE = 'inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded';

export function SentFlags({ row, paymentId, hideEmpty = false }: {
  row: Pick<ContractWithSchedule, 'sent'>;
  paymentId: string;
  /** true ⇒ chưa gửi gì thì không vẽ gì (ô lịch, thẻ hẹp). */
  hideEmpty?: boolean;
}) {
  const dn = dnttSent(row, paymentId);
  const bb = bbntSent(row, paymentId);
  if (hideEmpty && !dn && !bb) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`${BASE} ${dn ? 'vl-badge-primary' : 'vl-badge-neutral opacity-50'}`}
        title={dn ? 'Đã gửi đề nghị thanh toán' : 'Chưa gửi đề nghị thanh toán'}>
        <Send className="w-3 h-3" />ĐNTT
      </span>
      <span className={`${BASE} ${bb ? 'vl-badge-success' : 'vl-badge-neutral opacity-50'}`}
        title={bb ? 'Đã gửi biên bản nghiệm thu' : 'Chưa gửi biên bản nghiệm thu'}>
        <ClipboardCheck className="w-3 h-3" />BBNT
      </span>
    </span>
  );
}
