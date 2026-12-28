/** Các ô thông tin đi kèm số văn bản — dùng chung cho màn Cấp số và khung sửa trong Sổ văn bản đi. */
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { DatePicker } from '../ui/DateTimePickers';
import { toast } from '../../lib/toast';
import type { ThongTinVanBan } from '../../lib/vanThuRules';

export const O_NHAP =
  'w-full px-3 py-2 bg-surface border border-[var(--border)] rounded text-sm ' +
  'focus:ring-2 focus:ring-accent outline-none disabled:opacity-75 disabled:cursor-not-allowed';

export function Field({ label, hint, required, className = '', children }: {
  label: string; hint?: string; required?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-faint mb-1.5">
        {label}{required && <span className="text-bad"> *</span>}
      </label>
      {children}
      {hint && <p className="text-[11px] text-faint mt-1">{hint}</p>}
    </div>
  );
}

/** Các ô không bắt buộc — thu gọn, chỉ tự mở khi văn bản đã có dữ liệu ở đó. */
const coThem = (v: ThongTinVanBan) => !!(v.nguoi_ky || v.noi_nhan || v.nguoi_nhan_luu || v.ngay_chuyen || v.ky_nhan || v.link || v.ghi_chu || v.so_ban !== 1);

export function ThongTinFields({ value: v, onChange, canLyDo = '' }: {
  value: ThongTinVanBan; onChange: (p: Partial<ThongTinVanBan>) => void;
  /** Khác rỗng = ngày không theo thứ tự số ⇒ hiện câu này và ô ghi lý do. */
  canLyDo?: string;
}) {
  const [mo, setMo] = useState(() => coThem(v));
  const chu = (k: 'nguoi_ky' | 'noi_nhan' | 'nguoi_nhan_luu' | 'ky_nhan' | 'link' | 'ghi_chu', placeholder: string) => (
    <input type="text" value={v[k]} onChange={e => onChange({ [k]: e.target.value })} placeholder={placeholder} className={O_NHAP} />
  );
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field label="Trích yếu nội dung" required className="sm:col-span-2">
        <textarea rows={2} value={v.trich_yeu} onChange={e => onChange({ trich_yeu: e.target.value })}
          placeholder="Về việc phê duyệt phương án…" className={O_NHAP} />
      </Field>
      <Field label="Ngày văn bản" required><DatePicker value={v.ngay_vb} onChange={d => onChange({ ngay_vb: d })} usePortal /></Field>
      {(canLyDo || v.ly_do_bu) && (
        <div className="sm:col-span-2 space-y-3">
          {canLyDo && <div className="vl-alert vl-alert-light-warning text-sm">{canLyDo} Văn bản ký trước mà nay mới lấy số thì ghi lý do bên dưới.</div>}
          <Field label="Lý do lấy số bù" required hint="Sổ và Excel sẽ ghi rõ đây là số bù, kèm ngày cấp thật.">
            <input type="text" value={v.ly_do_bu} onChange={e => onChange({ ly_do_bu: e.target.value })} placeholder="Ví dụ: ký ngày 15/01, phòng gửi lấy số muộn" className={O_NHAP} />
          </Field>
        </div>
      )}
      <button type="button" aria-expanded={mo} onClick={() => setMo(m => !m)}
        className="sm:col-span-2 justify-self-start inline-flex items-center gap-1.5 text-left text-sm font-semibold text-accent hover:underline">
        <ChevronDown className={`w-4 h-4 transition-transform ${mo ? 'rotate-180' : ''}`} /> Thông tin thêm, không bắt buộc (người ký, nơi nhận, số bản, link scan…)
      </button>
      {mo && <>
        <Field label="Người ký">{chu('nguoi_ky', 'Họ tên người ký')}</Field>
        <Field label="Nơi nhận">{chu('noi_nhan', 'Như trên; Lưu VT')}</Field>
        <Field label="Đơn vị, người nhận bản lưu">{chu('nguoi_nhan_luu', 'Văn thư')}</Field>
        <Field label="Số lượng bản">
          <input type="number" min={1} value={v.so_ban || ''} onChange={e => onChange({ so_ban: Number(e.target.value) })} className={O_NHAP} />
        </Field>
        <Field label="Ngày chuyển"><DatePicker value={v.ngay_chuyen} onChange={d => onChange({ ngay_chuyen: d })} usePortal /></Field>
        <Field label="Ký nhận">{chu('ky_nhan', 'Người nhận văn bản')}</Field>
        <Field label="Link bản scan" hint="Dán đường dẫn SharePoint, app không lưu file.">{chu('link', 'https://…')}</Field>
        <Field label="Ghi chú" className="sm:col-span-2">{chu('ghi_chu', '')}</Field>
      </>}
    </div>
  );
}

export async function chepSo(so: string) {
  try { await navigator.clipboard.writeText(so); toast.success('Đã sao chép', so); }
  catch { toast.warning('Trình duyệt không cho sao chép', so); }
}
