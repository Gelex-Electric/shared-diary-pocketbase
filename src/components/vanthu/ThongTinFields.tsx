/** Các ô thông tin đi kèm số văn bản — dùng chung cho màn Cấp số và khung sửa trong Sổ văn bản đi. */
import type { ReactNode } from 'react';
import { DatePicker } from '../ui/DateTimePickers';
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

export function ThongTinFields({ value: v, onChange }: { value: ThongTinVanBan; onChange: (p: Partial<ThongTinVanBan>) => void }) {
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
      <Field label="Người ký" required>{chu('nguoi_ky', 'Họ tên người ký')}</Field>
      <Field label="Nơi nhận">{chu('noi_nhan', 'Như trên; Lưu VT')}</Field>
      <Field label="Đơn vị, người nhận bản lưu">{chu('nguoi_nhan_luu', 'Văn thư')}</Field>
      <Field label="Số lượng bản" required>
        <input type="number" min={1} value={v.so_ban || ''} onChange={e => onChange({ so_ban: Number(e.target.value) })} className={O_NHAP} />
      </Field>
      <Field label="Ngày chuyển"><DatePicker value={v.ngay_chuyen} onChange={d => onChange({ ngay_chuyen: d })} usePortal /></Field>
      <Field label="Ký nhận">{chu('ky_nhan', 'Người nhận văn bản')}</Field>
      <Field label="Link bản scan" hint="Dán đường dẫn SharePoint, app không lưu file.">{chu('link', 'https://…')}</Field>
      <Field label="Ghi chú" className="sm:col-span-2">{chu('ghi_chu', '')}</Field>
    </div>
  );
}

export async function saoChep(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
