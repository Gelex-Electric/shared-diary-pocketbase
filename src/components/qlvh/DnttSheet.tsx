/**
 * Panel "Đề nghị thanh toán" — văn bản đi kèm #1 của hợp đồng QLVH (30/11/2026).
 *
 * Tự điền từ hợp đồng + đợt, cho sửa 3 chỗ hay khác nhau giữa các văn bản
 * (ngày lập, "Kính gửi", "Về việc"), xem trước số tiền rồi TẢI WORD theo đúng
 * mẫu GETC / GETCHY (đơn vị suy từ đuôi số hợp đồng). Không ghi gì vào CSDL.
 *
 * "Kính gửi" = dm_customer.low_name (tên viết thường của danh mục). "Về việc"
 * nhớ theo hợp đồng — lưu ở trình duyệt
 * (localStorage, tiện ích cá nhân; mất cũng chỉ phải gõ lại).
 */

import { useEffect, useMemo, useState } from 'react';
import { Download, FileText, RefreshCw } from 'lucide-react';
import { SideSheet } from '../ui/SideSheet';
import { Select } from '../ui/Select';
import { DatePicker } from '../ui/DateTimePickers';
import { Switch } from '../ui/Switch';
import { toast as notify } from '../../lib/toast';
import { money } from '../../lib/format';
import {
  dayOf, dnttEntityOf, dnttSent, fetchStations, todayStr, paymentDisplay,
  type ContractWithSchedule, type DmStation,
} from '../../lib/qlvh';
import {
  DNTT_ENTITY, defaultKinhGui, defaultPayment, defaultVeViec, dnttFields, dnttFileName, generateDnttDocx,
} from '../../lib/qlvhDntt';

const INPUT = 'w-full px-3 py-2 bg-surface border border-[var(--border)] rounded text-sm focus:ring-2 focus:ring-accent outline-none';
const vnDate = (d?: string) => { const x = dayOf(d); if (!x) return '—'; const [y, m, dd] = x.split('-'); return `${dd}/${m}/${y}`; };

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* chế độ riêng tư */ } },
};

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold uppercase tracking-wider text-faint mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-faint mt-1">{hint}</span>}
    </label>
  );
}

export default function DnttSheet({
  open, onClose, rows, initialContractId, initialPaymentId, onToggleSent,
}: {
  open: boolean;
  onClose: () => void;
  /** Các hợp đồng của khách (chọn được hợp đồng nào có đợt). */
  rows: ContractWithSchedule[];
  initialContractId?: string;
  /** Mở sẵn đúng đợt (từ panel Văn bản theo đợt). */
  initialPaymentId?: string;
  /** Bật/tắt "đã gửi" văn bản của một đợt — công tắc đặt cạnh nút Tải Word (user 17/12/2026). */
  onToggleSent?: (row: ContractWithSchedule, paymentId: string, on: boolean) => void;
}) {
  const usable = useMemo(() => rows.filter(r => r.payments.length > 0), [rows]);
  const [stations, setStations] = useState<DmStation[]>([]);
  const [contractId, setContractId] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [date, setDate] = useState(todayStr());
  const [kinhGui, setKinhGui] = useState('');
  const [veViec, setVeViec] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetchStations().then(setStations).catch(() => setStations([])); }, []);

  /* Mở panel: chọn hợp đồng (ưu tiên hợp đồng được chỉ định, rồi HĐ đang hiệu lực). */
  useEffect(() => {
    if (!open) return;
    const first = usable.find(r => r.contract.id === initialContractId)
      || usable.find(r => r.contract.status_manual === 'dang_hieu_luc') || usable[0];
    setContractId(first?.contract.id || '');
    setDate(todayStr());
    if (initialPaymentId) setPaymentId(initialPaymentId);
    /* Chỉ chạy khi MỞ panel: danh sách đổi do vừa bấm "đã gửi" thì giữ nguyên hợp đồng đang chọn. */
  }, [open, initialContractId, initialPaymentId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const row = usable.find(r => r.contract.id === contractId);

  /* Đổi hợp đồng: điền lại đợt mặc định + các câu chữ (ưu tiên bản đã nhớ). */
  useEffect(() => {
    if (!row) return;
    setPaymentId(initialPaymentId && row.payments.some(p => p.id === initialPaymentId)
      ? initialPaymentId : defaultPayment(row)?.id || '');
    /* "Kính gửi" LUÔN lấy tên viết thường của danh mục (dm_customer.low_name,
       người dùng soạn tay — user chốt 30/11/2026), KHÔNG nhớ bản sửa ở trình
       duyệt: sửa danh mục là văn bản sau theo ngay. Danh mục chưa có low_name
       thì mới tự chuyển từ tên viết hoa. */
    setKinhGui(row.contract.expand?.customer?.low_name?.trim()
      || defaultKinhGui(row.customerName, row.contract.expand?.customer?.short_name || ''));
    /* Bản đã nhớ còn đuôi ", tỉnh Hưng Yên." gắn cứng cũ mà KCN không ở Hưng Yên ⇒ bỏ, dùng mặc định mới. */
    const saved = store.get(`qlvh.dntt.veViec.${row.contract.id}`);
    const def = defaultVeViec(row, stations);
    setVeViec(saved && !(/tỉnh Hưng Yên\.?$/.test(saved) && !/Hưng Yên/.test(def)) ? saved : def);
  }, [row?.contract.id, stations]);   // eslint-disable-line react-hooks/exhaustive-deps

  const fields = useMemo(() => {
    if (!row || !paymentId) return null;
    try { return dnttFields(row, { date, kinhGui, veViec, paymentId }); } catch { return null; }
  }, [row, paymentId, date, kinhGui, veViec]);

  const download = async () => {
    if (!row || !fields) return;
    if (!kinhGui.trim() || !veViec.trim()) { notify.error('Điền "Kính gửi" và "Về việc" trước khi tải.'); return; }
    setBusy(true);
    try {
      const blob = await generateDnttDocx(fields);
      const seq = row.payments.find(p => p.id === paymentId)?.seq || 1;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = dnttFileName(row.contract.contract_no, seq);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      store.set(`qlvh.dntt.veViec.${row.contract.id}`, veViec.trim());
      notify.success(`Đã tải ${a.download}`);
    } catch (err: any) {
      notify.error(err?.message || 'Không tạo được file Word.');
    } finally {
      setBusy(false);
    }
  };

  const entity = row ? DNTT_ENTITY[dnttEntityOf(row.contract.contract_no)] : null;

  return (
    <SideSheet open={open} onClose={onClose} width={560}
      title={<span className="inline-flex items-center gap-2"><FileText className="w-4 h-4 text-accent" />Đề nghị thanh toán</span>}
      subtitle={row ? `${row.customerCode ? `${row.customerCode} · ` : ''}${row.customerName}` : ''}
      footer={<>
        <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={onClose}>Đóng</button>
        {row && paymentId && onToggleSent && (
          <Switch checked={dnttSent(row, paymentId)} label="Đã gửi" title="Đánh dấu đã gửi đề nghị thanh toán đợt này (đợt chưa thu ⇒ Chờ thanh toán)"
            onChange={v => onToggleSent(row, paymentId, v)} />
        )}
        <button type="button" className="vl-btn vl-btn-primary vl-btn-sm" onClick={download} disabled={!fields || busy}>
          {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Tải Word
        </button>
      </>}>
      {usable.length === 0 ? (
        <p className="p-5 text-sm text-faint">Khách này chưa có hợp đồng nào có đợt thanh toán.</p>
      ) : (
        <div className="p-5 space-y-4">
          {usable.length > 1 && (
            <Field label="Hợp đồng">
              <Select value={contractId} onChange={setContractId}
                options={usable.map(r => ({ value: r.contract.id, label: r.contract.contract_no }))} />
            </Field>
          )}
          {row && (
            <Field label="Đợt thanh toán" hint={entity ? `Bên đề nghị: ${entity.name} · TK ${entity.account}` : undefined}>
              <Select value={paymentId} onChange={setPaymentId}
                options={row.payments.map(p => ({
                  value: p.id,
                  label: `Đợt ${p.seq} · hạn ${vnDate(p.due_date)} · ${paymentDisplay(p, dnttSent(row, p.id)).label}`,
                }))} />
            </Field>
          )}
          <Field label="Ngày lập văn bản">
            <DatePicker value={date} onChange={setDate} usePortal />
          </Field>
          <Field label="Kính gửi" hint="Lấy tên viết thường trong Danh mục › Khách hàng. Sửa ở đây chỉ áp cho lần tải này — muốn sửa hẳn thì sửa trong danh mục.">
            <input className={INPUT} value={kinhGui} onChange={e => setKinhGui(e.target.value)} />
          </Field>
          <Field label="Về việc" hint="Phạm vi QLVH ghi trong hợp đồng — gợi ý theo trạm đã gắn, nên đối chiếu hợp đồng.">
            <textarea className={INPUT} rows={3} value={veViec} onChange={e => setVeViec(e.target.value)} />
          </Field>

          {fields && (
            <div className="vl-card p-4 space-y-1.5 text-sm">
              <div className="text-[11px] font-bold text-faint uppercase tracking-wider mb-1">Xem trước số tiền</div>
              <div className="text-soft">Nội dung: thanh toán <b className="text-ink">{fields.noi_dung}</b></div>
              <div className="flex justify-between"><span className="text-soft">Giá trị trước thuế</span><span className="tabular-nums">{fields.tien_truoc} đ</span></div>
              <div className="flex justify-between"><span className="text-soft">Thuế VAT {fields.vat}%</span><span className="tabular-nums">{fields.tien_thue} đ</span></div>
              <div className="flex justify-between font-bold text-ink border-t border-[var(--border)] pt-1.5"><span>Giá trị sau thuế</span><span className="tabular-nums">{fields.tien_sau} đ</span></div>
              <div className="text-xs text-soft italic">(Bằng chữ: {fields.bang_chu}./.)</div>
            </div>
          )}
          {row && !fields && <p className="text-sm text-faint">Chọn đợt thanh toán để xem trước.</p>}
          {row && (
            <p className="text-[11px] text-faint">
              Hợp đồng ký {vnDate(row.contract.sign_date)} · giá trị {money(row.contract.value_total)}đ.
            </p>
          )}
        </div>
      )}
    </SideSheet>
  );
}
