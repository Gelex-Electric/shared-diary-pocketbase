/**
 * Panel "Biên bản nghiệm thu" — văn bản đi kèm #2 của hợp đồng QLVH (02/12/2026).
 *
 * Chọn hợp đồng + KỲ nghiệm thu (12 tháng tính từ ngày hiệu lực, kỳ cuối lấy
 * phần còn lại — `bbntPeriods`), xem trước, sửa vài chỗ hay khác giữa các biên
 * bản (cụm trạm, "về việc", các phụ lục, người tổ vận hành) rồi TẢI WORD theo
 * mẫu chung của bộ 144 BBNT. Không ghi gì vào CSDL (user chốt 02/12/2026).
 *
 * Ngày lập bỏ trống ⇒ để chấm "......" như mẫu (ký tay), năm = năm cuối kỳ.
 */

import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Download, RefreshCw } from 'lucide-react';
import { SideSheet } from '../ui/SideSheet';
import { Select } from '../ui/Select';
import { DatePicker } from '../ui/DateTimePickers';
import { Switch } from '../ui/Switch';
import { toast as notify } from '../../lib/toast';
import {
  bbntPeriods, bbntSent, dayOf, dnttEntityOf, fetchStations, todayStr,
  type ContractWithSchedule, type DmStation,
} from '../../lib/qlvh';
import { DNTT_ENTITY } from '../../lib/qlvhDntt';
import {
  BBNT_REP_B, bbntB2CvOn, bbntPaymentOfPeriod, bbntDefaultVeViec, bbntFields, bbntFileName, bbntTba, defaultPeriod, generateBbntDocx, zoneDocOf,
} from '../../lib/qlvhBbnt';

const INPUT = 'w-full px-3 py-2 bg-surface border border-[var(--border)] rounded text-sm focus:ring-2 focus:ring-accent outline-none';
const vnDate = (d?: string) => { const x = dayOf(d); if (!x) return '—'; const [y, m, dd] = x.split('-'); return `${dd}/${m}/${y}`; };

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold uppercase tracking-wider text-faint mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-faint mt-1">{hint}</span>}
    </label>
  );
}

export default function BbntSheet({
  open, onClose, rows, initialContractId, initialPeriod, onToggleSent,
}: {
  open: boolean;
  onClose: () => void;
  rows: ContractWithSchedule[];
  initialContractId?: string;
  /** Mở sẵn đúng kỳ (từ panel Văn bản theo đợt — kỳ ứng với đợt). */
  initialPeriod?: number;
  /** Bật/tắt "đã gửi" BBNT của một ĐỢT (mỗi đợt 1 BBNT) — công tắc cạnh nút Tải Word (user 17/12/2026). */
  onToggleSent?: (row: ContractWithSchedule, paymentId: string, on: boolean) => void;
}) {
  const usable = useMemo(() => rows.filter(r => r.contract.effective_from && r.contract.effective_to), [rows]);
  const [stations, setStations] = useState<DmStation[]>([]);
  const [contractId, setContractId] = useState('');
  const [k, setK] = useState(1);
  const [date, setDate] = useState('');
  const [tba, setTba] = useState('');
  const [veViec, setVeViec] = useState('');
  const [phuLuc, setPhuLuc] = useState('');
  const [b3Ten, setB3Ten] = useState('');
  const [b1Ten, setB1Ten] = useState(BBNT_REP_B.b1_ten);
  const [b1Cv, setB1Cv] = useState(BBNT_REP_B.b1_cv);
  const [b2Ten, setB2Ten] = useState(BBNT_REP_B.b2_ten);
  const [b2Cv, setB2Cv] = useState(BBNT_REP_B.b2_cv);
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetchStations().then(setStations).catch(() => setStations([])); }, []);

  useEffect(() => {
    if (!open) return;
    const first = usable.find(r => r.contract.id === initialContractId)
      || usable.find(r => r.contract.status_manual === 'dang_hieu_luc') || usable[0];
    setContractId(first?.contract.id || '');
    setDate('');
    setB1Ten(BBNT_REP_B.b1_ten); setB1Cv(BBNT_REP_B.b1_cv);
    setB2Ten(BBNT_REP_B.b2_ten); setB2Cv(BBNT_REP_B.b2_cv);
    if (initialPeriod) setK(initialPeriod);
    /* Chỉ chạy khi MỞ panel: danh sách đổi do vừa bấm "đã gửi" thì giữ nguyên lựa chọn đang điền. */
  }, [open, initialContractId, initialPeriod]);   // eslint-disable-line react-hooks/exhaustive-deps

  const row = usable.find(r => r.contract.id === contractId);
  const periods = useMemo(
    () => (row ? bbntPeriods(row.contract.effective_from, row.contract.effective_to) : []),
    [row?.contract.effective_from, row?.contract.effective_to],   // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* Đổi hợp đồng: điền lại kỳ đang chạy + câu chữ mặc định. */
  useEffect(() => {
    if (!row) return;
    setK(initialPeriod && periods.some(p => p.k === initialPeriod) ? initialPeriod : defaultPeriod(periods, todayStr())?.k || 1);
    const t = bbntTba(row, stations);
    setTba(t);
    setVeViec(bbntDefaultVeViec(row, t));
    setPhuLuc('');
    setB3Ten(zoneDocOf(row).nguoi || '');
  }, [row?.contract.id, stations]);   // eslint-disable-line react-hooks/exhaustive-deps

  const fields = useMemo(() => {
    if (!row) return null;
    try { return bbntFields(row, { k, date, tba, veViec, phuLuc, b1Ten, b1Cv, b2Ten, b2Cv, b3Ten }); } catch { return null; }
  }, [row, k, date, tba, veViec, phuLuc, b1Ten, b1Cv, b2Ten, b2Cv, b3Ten]);

  const period = periods.find(p => p.k === k);

  /* Đợt ứng với kỳ đang chọn (để đánh dấu đã gửi): số đợt = số kỳ ⇒ đợt thứ k; không thì đợt có
     hạn thanh toán nằm trong kỳ. Không khớp ⇒ ẩn công tắc. */
  const payOfPeriod = row && period ? bbntPaymentOfPeriod(row, k) : undefined;

  /* Chức vụ đại diện thứ hai theo ngày lập (trống ⇒ ngày cuối kỳ): trước 2025 "Kỹ thuật – Vận hành",
     từ 2025 "Kỹ thuật – Kinh doanh". Chỉ tự đổi khi ô đang là một trong hai giá trị mặc định. */
  const ngayLap = date || period?.to || '';
  useEffect(() => {
    setB2Cv(cv => (cv === BBNT_REP_B.b2_cv || cv === bbntB2CvOn('2000-01-01') ? bbntB2CvOn(ngayLap) : cv));
  }, [ngayLap, open]);

  const download = async () => {
    if (!row || !fields || !period) return;
    if (!tba.trim() || !veViec.trim()) { notify.error('Điền "Trạm biến áp" và "Về việc" trước khi tải.'); return; }
    setBusy(true);
    try {
      const blob = await generateBbntDocx(fields);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = bbntFileName(row.contract.contract_no, period);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify.success(`Đã tải ${a.download}`);
    } catch (err: any) {
      notify.error(err?.message || 'Không tạo được file Word.');
    } finally {
      setBusy(false);
    }
  };

  const entity = row ? DNTT_ENTITY[dnttEntityOf(row.contract.contract_no)] : null;
  const z = row ? zoneDocOf(row) : null;
  const today = todayStr();

  return (
    <SideSheet open={open} onClose={onClose} width={560}
      title={<span className="inline-flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-accent" />Biên bản nghiệm thu</span>}
      subtitle={row ? `${row.customerCode ? `${row.customerCode} · ` : ''}${row.customerName}` : ''}
      footer={<>
        <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={onClose}>Đóng</button>
        {row && payOfPeriod && onToggleSent && (
          <Switch checked={bbntSent(row, payOfPeriod.id)} label={`Đã gửi (đợt ${payOfPeriod.seq})`}
            title="Đánh dấu đã gửi biên bản nghiệm thu của đợt này"
            onChange={v => onToggleSent(row, payOfPeriod.id, v)} />
        )}
        <button type="button" className="vl-btn vl-btn-primary vl-btn-sm" onClick={download} disabled={!fields || busy}>
          {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Tải Word
        </button>
      </>}>
      {usable.length === 0 ? (
        <p className="p-5 text-sm text-faint">Khách này chưa có hợp đồng nào ghi đủ ngày hiệu lực.</p>
      ) : (
        <div className="p-5 space-y-4">
          {usable.length > 1 && (
            <Field label="Hợp đồng">
              <Select value={contractId} onChange={setContractId}
                options={usable.map(r => ({ value: r.contract.id, label: r.contract.contract_no }))} />
            </Field>
          )}
          {row && (
            <Field label="Kỳ nghiệm thu" hint={entity ? `Bên B: ${entity.name}` : undefined}>
              <Select value={String(k)} onChange={v => setK(Number(v))}
                options={periods.map(p => ({
                  value: String(p.k),
                  label: `${p.n > 1 ? `Năm thứ ${p.k}/${p.n}` : 'Toàn hợp đồng'} · ${vnDate(p.from)} → ${vnDate(p.to)} · ${p.months} tháng${
                    p.to < today ? ' · đã đến hạn' : p.from <= today ? ' · đang chạy' : ''}`,
                }))} />
            </Field>
          )}
          <Field label="Ngày lập biên bản" hint="Để trống ⇒ giữ chấm “......” như mẫu để ghi tay khi ký.">
            <div className="flex items-center gap-2">
              <div className="flex-1"><DatePicker value={date} onChange={setDate} usePortal /></div>
              {date && (
                <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={() => setDate('')}>Để trống</button>
              )}
            </div>
          </Field>
          <Field label="Trạm biến áp" hint="Gợi ý theo trạm đã gắn với hợp đồng — dùng cho tiêu đề và mục Nội dung.">
            <input className={INPUT} value={tba} onChange={e => setTba(e.target.value)} />
          </Field>
          <Field label="Về việc (mục căn cứ)" hint="Đuôi câu “… về việc quản lý vận hành …” — nên đối chiếu hợp đồng.">
            <textarea className={INPUT} rows={2} value={veViec} onChange={e => setVeViec(e.target.value)} />
          </Field>
          <Field label="Phụ lục hợp đồng (nếu có)" hint="Mỗi dòng một căn cứ, vd: Phụ lục Hợp đồng số …/PL/HĐ-QLVH/… ngày dd/mm/yyyy giữa … và …">
            <textarea className={INPUT} rows={2} value={phuLuc} onChange={e => setPhuLuc(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Đại diện bên B (ký)"><input className={INPUT} value={b1Ten} onChange={e => setB1Ten(e.target.value)} /></Field>
            <Field label="Chức vụ"><input className={INPUT} value={b1Cv} onChange={e => setB1Cv(e.target.value)} /></Field>
            <Field label="Đại diện bên B"><input className={INPUT} value={b2Ten} onChange={e => setB2Ten(e.target.value)} /></Field>
            <Field label="Chức vụ"><input className={INPUT} value={b2Cv} onChange={e => setB2Cv(e.target.value)} /></Field>
          </div>
          <Field label={`Người tổ vận hành ${z?.to || ''}`} hint="Ô đại diện bỏ trống ⇒ để chấm điền tay khi ký.">
            <input className={INPUT} value={b3Ten} onChange={e => setB3Ten(e.target.value)} />
          </Field>

          {fields && period && (
            <div className="vl-card p-4 space-y-1.5 text-sm">
              <div className="text-[11px] font-bold text-faint uppercase tracking-wider mb-1">Xem trước</div>
              <div className="text-soft">{fields.noi_lap}, ngày {fields.dd} tháng {fields.mm} năm {fields.yyyy}</div>
              <div className="font-bold text-ink">KHỐI LƯỢNG HOÀN THÀNH{fields.tieu_de_ky}</div>
              <div className="text-soft">Địa điểm: {fields.dia_diem}</div>
              <div className="text-soft">Từ ngày {fields.tu_ngay} đến ngày {fields.den_ngay}</div>
              <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-[var(--border)] text-center">
                <div><div className="text-[11px] text-faint">Theo HĐ</div><div className="font-bold tabular-nums">{fields.so_thang} tháng</div></div>
                <div><div className="text-[11px] text-faint">Kỳ này</div><div className="font-bold tabular-nums">{fields.ky_nay} tháng</div></div>
                <div><div className="text-[11px] text-faint">Lũy kế</div><div className="font-bold tabular-nums">{fields.luy_ke} tháng</div></div>
              </div>
              <div className="text-xs text-faint pt-1">
                Bên B: {fields.b1_ten} ({fields.b1_cv}), {fields.b2_ten} ({fields.b2_cv}), {fields.b3_cv} — chân ký {fields.tvh}.
              </div>
            </div>
          )}
          {row && (
            <p className="text-[11px] text-faint">
              Hợp đồng ký {vnDate(row.contract.sign_date)} · hiệu lực {vnDate(row.contract.effective_from)} → {vnDate(row.contract.effective_to)}.
            </p>
          )}
        </div>
      )}
    </SideSheet>
  );
}
