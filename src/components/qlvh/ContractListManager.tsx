/**
 * Màn hình danh sách hợp đồng quản lý vận hành (QLVH) — GIAI ĐOẠN 1: CHỈ ĐỌC.
 *
 * Một component cho cả hai khối, phân biệt bằng prop `scope` (nguyên tắc 17):
 *  - 'vanphong' : thấy toàn bộ KCN, chọn được KCN.
 *  - 'doi'      : chỉ KCN của tài khoản.
 *
 * Thêm/sửa hợp đồng và ghi nhận thu tiền làm ở Task 4–5.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Building2, CalendarClock, CalendarX2, ChevronRight, FileText, Pencil, Plus,
  Download, RefreshCw, Save, Search, Trash2, Wallet,
} from 'lucide-react';
import { Select } from '../ui/Select';
import { DatePicker } from '../ui/DateTimePickers';
import { StatTile, EmptyState } from '../ui/dashboard';
import { useConfirm } from '../ui/ConfirmDialog';
import { zoneHexOf } from '../../lib/kcnColors';
import { toast as notify } from '../../lib/toast';
import { useScopeAreas, type Scope } from '../../lib/scope';
import PaymentScheduleTable, { type PaymentEdit } from './PaymentScheduleTable';
import { VatSub } from './VatSub';
import { StationTags } from './StationTags';
import ContractDialog from './ContractDialog';
import ContractSheet from './ContractSheet';
import { SideSheet } from '../ui/SideSheet';
import DnttSheet from './DnttSheet';
import BbntSheet from './BbntSheet';
import DocsByPaymentSheet from './DocsByPaymentSheet';
import { ContractLifecycleBoard } from './ContractLifecycleBoard';
import {
  CONTRACT_STATUS_BADGE, CONTRACT_STATUS_LABEL, CONTRACT_STATUS_OPTIONS, STATUS_BADGE, STATUS_LABEL,
  allocatePayment, remainingOf, todayStr,
  deleteContract, fetchContracts, isDraft, setSent, paymentStatus, savePaymentEdits, summarize,
  updateContractStatus, withVat, byZoneThenCustomer, contractValidity, validityText, VALIDITY_BADGE,
  type ContractStatus, type ContractWithSchedule, type PaymentStatus,
} from '../../lib/qlvh';
import { money } from '../../lib/format';
import { buildTerms, matchesTerms } from '../../lib/dm/search';
import { exportContractsXlsx, missingSchedule } from '../../lib/qlvhExport';

/** Nhãn "chưa có lịch" — chuyện TIỀN (không vào công nợ) nên dùng biểu tượng ví. */
const NO_SCHEDULE_BADGE = `${STATUS_BADGE.sap_den_han} shrink-0`;

const dateVN = (v?: string) => {
  const d = String(v || '').slice(0, 10);
  if (!d) return '—';
  const [y, m, dd] = d.split('-');
  return dd ? `${dd}/${m}/${y}` : d;
};

/** Bộ lọc theo tình trạng thu tiền của hợp đồng (suy từ các đợt). */
type Filter = 'all' | 'qua_han' | 'sap_den_han' | 'con_phai_thu' | 'da_thu_xong' | 'chua_co_lich';

const FILTER_OPTIONS = [
  { value: 'all',           label: 'Tất cả hợp đồng' },
  { value: 'qua_han',       label: 'Có đợt quá hạn' },
  { value: 'sap_den_han',   label: 'Có đợt sắp đến hạn' },
  { value: 'con_phai_thu',  label: 'Còn phải thu' },
  { value: 'da_thu_xong',   label: 'Đã thu xong' },
  { value: 'chua_co_lich',  label: 'Chưa có lịch thanh toán' },
];

/** Trạng thái nặng nhất trong các đợt — dùng làm nhãn cho cả hợp đồng. */
const SEVERITY: PaymentStatus[] = ['qua_han', 'thu_thieu', 'sap_den_han', 'chua_den_han', 'da_thu'];

function worstStatus(row: ContractWithSchedule): PaymentStatus | null {
  if (row.payments.length === 0) return null;
  const found = row.payments.map(p => paymentStatus(p));
  for (const s of SEVERITY) if (found.includes(s)) return s;
  return null;
}

/** Trạng thái nặng nhất của cả nhóm hợp đồng cùng khách — nhãn cho thẻ. */
function worstOfGroup(rows: ContractWithSchedule[]): PaymentStatus | null {
  const found = rows.flatMap(r => r.payments).map(p => paymentStatus(p));
  for (const s of SEVERITY) if (found.includes(s)) return s;
  return null;
}

export default function ContractListManager({ scope, onOpenContract }: {
  scope: Scope;
  /** Có truyền (nằm trong QlvhPage) ⇒ bấm số hợp đồng chuyển sang tab Lịch và mở
   *  sẵn hợp đồng đó (user chốt 30/11/2026). Không truyền (vd khối Đội nhúng riêng,
   *  không có tab Lịch) ⇒ dùng panel trượt như cũ. */
  onOpenContract?: (contractId: string, paymentId?: string) => void;
}) {
  const { areas, canPickArea, allLabel, isOffice } = useScopeAreas(scope);
  const { confirm, dialog } = useConfirm();

  const [rows, setRows] = useState<ContractWithSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [area, setArea] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  /** Hợp đồng đang mở chi tiết trong thẻ khách (bảng thu gọn, 30/11/2026). */
  const [selRowId, setSelRowId] = useState<string | null>(null);
  /** Panel "Đề nghị thanh toán" đang mở: các HĐ của khách + HĐ chọn sẵn. */
  const [dntt, setDntt] = useState<{ rows: ContractWithSchedule[]; contractId?: string; paymentId?: string } | null>(null);
  const [bbnt, setBbnt] = useState<{ rows: ContractWithSchedule[]; contractId?: string; period?: number } | null>(null);
  /** Panel "Văn bản đi kèm theo đợt" (user 17/12/2026) — danh sách hợp đồng của khách. */
  const [docs, setDocs] = useState<ContractWithSchedule[] | null>(null);
  const [reload, setReload] = useState(0);
  /** null = đóng; '' = thêm mới; id = sửa hợp đồng đó. */
  const [editing, setEditing] = useState<string | null>(null);
  /** Hợp đồng đang xem trong panel trượt (mục 2.4). */
  const [sheetId, setSheetId] = useState<string | null>(null);
  /** Hợp đồng đang ghi nhận thu tiền. */
  /** Bản nháp sửa tại chỗ (Đã thu / Ngày thu), theo id đợt. Chưa lưu thì còn ở đây. */
  const [edits, setEdits] = useState<Record<string, PaymentEdit>>({});
  const [savingEdits, setSavingEdits] = useState(false);

  const editRow = (id: string, patch: PaymentEdit) =>
    setEdits(e => ({ ...e, [id]: { ...e[id], ...patch } }));

  /**
   * Ô "Ghi nhận khoản thu" theo từng hợp đồng (mục 2.1, 30/11/2026). Nhập số
   * khách chuyển (SAU THUẾ) + ngày → app điền NHÁP ngày thu vào các đợt tiền
   * phủ đủ (dùng đúng cơ chế sửa tại chỗ sẵn có), người dùng xem các dòng tô
   * sáng rồi bấm "Lưu N đợt vừa sửa" — không ghi thẳng vào CSDL.
   */
  const [alloc, setAlloc] = useState<Record<string, {
    amount: number; date: string; msg?: { warn: boolean; text: string };
  }>>({});

  const allocOf = (contractId: string) => alloc[contractId] || { amount: 0, date: todayStr() };
  const patchAlloc = (contractId: string, patch: Partial<{ amount: number; date: string }>) =>
    setAlloc(a => ({ ...a, [contractId]: { ...allocOf(contractId), ...patch, msg: undefined } }));

  const applyAllocation = (row: ContractWithSchedule) => {
    const c = row.contract;
    const rate = c.vat_rate || 0;
    const { amount, date } = allocOf(c.id);
    if (amount <= 0) { notify.error('Nhập số tiền khách chuyển (sau thuế).'); return; }
    if (!date) { notify.error('Chọn ngày thu.'); return; }

    /* Tính trên bản NHÁP hiện tại: đợt đã điền ngày nhưng chưa lưu thì không phủ lại. */
    const view = row.payments.map(p => ({ ...p, ...(edits[p.id] || {}) }));
    const res = allocatePayment(view, amount, rate);

    for (const cv of res.covered) {
      const p = row.payments.find(x => x.id === cv.id);
      if (p) editRow(p.id, { paid_date: date, amount_paid: p.amount_due });
    }

    const parts: string[] = [];
    if (res.covered.length > 0) {
      parts.push(`Đã điền ngày thu ${dateVN(date)} cho đợt ${res.covered.map(x => x.seq).join(', ')} `
        + `(${money(res.covered.reduce((s, x) => s + x.gross, 0))}đ).`);
    }
    const partial = res.next && res.next.short < res.next.gross;
    if (res.next && (partial || res.covered.length === 0)) {
      parts.push(`Đợt ${res.next.seq} cần ${money(res.next.gross)}đ, còn thiếu ${money(res.next.short)}đ — CHƯA đánh dấu đã thu.`);
    }
    if (res.leftover > 0) parts.push(`Còn dư ${money(res.leftover)}đ không đợt nào nhận — kiểm tra lại số tiền.`);
    if (res.covered.length > 0) parts.push('Xem các dòng tô sáng rồi bấm "Lưu … đợt vừa sửa".');

    setAlloc(a => ({ ...a, [c.id]: {
      amount, date,
      msg: { warn: res.covered.length === 0 || Boolean(partial) || res.leftover > 0, text: parts.join(' ') },
    } }));
  };

  /** Chỉ giữ bản nháp thuộc hợp đồng đang mở — đóng thẻ là bỏ, khỏi lưu nhầm. */
  const editsOf = (row: ContractWithSchedule) =>
    row.payments.filter(p => edits[p.id]).map(p => ({ id: p.id, ...edits[p.id] }));

  /** Đổi trạng thái pháp lý: ghi luôn, không cần bấm Lưu — chỉ một ô chọn. */
  const changeStatus = async (row: ContractWithSchedule, status: ContractStatus) => {
    if (status === row.contract.status_manual) return;
    try {
      await updateContractStatus(row.contract.id, status);
      notify.success(`${row.contract.contract_no}: ${CONTRACT_STATUS_LABEL[status]}.`);
      setReload(n => n + 1);
    } catch (err: any) {
      notify.error(err?.message || 'Đổi trạng thái thất bại.');
    }
  };

  /** Đánh dấu / bỏ đánh dấu văn bản ĐÃ GỬI của một đợt (mỗi đợt 1 ĐNTT + 1 BBNT) — ghi ngay vào
   *  qlvh_sent, mọi khối đều bấm được (Vận hành chỉ HĐ thuộc KCN mình — rule PB chặn). Công tắc CHỈ cạnh
   *  nút Tải Word trong panel ĐNTT/BBNT (user 17/12/2026); nơi khác chỉ hiện cờ. Cập nhật tại chỗ, không nạp lại. */
  const toggleSent = async (
    row: ContractWithSchedule, mark: { kind: 'dntt' | 'bbnt'; payment: string }, on: boolean,
  ) => {
    try {
      const sent = await setSent(row, mark, on);
      setRows(rs => rs.map(r => (r.contract.id === row.contract.id ? { ...r, sent } : r)));
      const seq = row.payments.find(p => p.id === mark.payment)?.seq;
      const what = `${mark.kind === 'dntt' ? 'Đề nghị thanh toán' : 'Biên bản nghiệm thu'} đợt ${seq ?? '?'}`;
      notify.success(`${row.contract.contract_no}: ${on ? `đã đánh dấu gửi ${what}` : `bỏ đánh dấu ${what}`}.`);
    } catch (err: any) {
      notify.error(err?.message || 'Không ghi được đánh dấu đã gửi.');
    }
  };
  /** Panel văn bản giữ danh sách lúc mở — tra lại bản mới nhất để thấy đánh dấu vừa bấm.
   *  useMemo: panel reset form theo danh sách, mảng mới mỗi lần render là reset liên tục. */
  const live = (list: ContractWithSchedule[]) => list.map(r => rows.find(x => x.contract.id === r.contract.id) || r);
  const dnttRows = useMemo(() => live(dntt?.rows || []), [dntt, rows]);   // eslint-disable-line react-hooks/exhaustive-deps
  const bbntRows = useMemo(() => live(bbnt?.rows || []), [bbnt, rows]);   // eslint-disable-line react-hooks/exhaustive-deps
  const docsRows = useMemo(() => live(docs || []), [docs, rows]);   // eslint-disable-line react-hooks/exhaustive-deps

  const saveEdits = async (row: ContractWithSchedule) => {
    const list = editsOf(row);
    if (list.length === 0) return;
    setSavingEdits(true);
    try {
      await savePaymentEdits(list);
      notify.success(`Đã lưu ${list.length} đợt.`);
      setEdits({});
      setAlloc({});
      setReload(n => n + 1);
    } catch (err: any) {
      notify.error(err?.message || 'Lưu thất bại.');
    } finally {
      setSavingEdits(false);
    }
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchContracts()
      .then(data => { if (alive) setRows(data); })
      .catch(err => { if (alive) notify.error(`Không tải được danh sách hợp đồng: ${err.message}`); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reload]);

  /* Chỉ khối Văn phòng được thêm/sửa/xoá — khớp API rule của PocketBase. */
  const canEdit = isOffice;

  const askDelete = async (row: ContractWithSchedule) => {
    const paid = row.totals.paid > 0;
    const ok = await confirm({
      title: `Xoá hợp đồng ${row.contract.contract_no}?`,
      message: paid
        ? `Hợp đồng đã ghi nhận thu ${money(withVat(row.totals.paid, row.contract.vat_rate || 0))}đ. Xoá là mất luôn toàn bộ ${row.payments.length} đợt và số đã thu.`
        : `Toàn bộ ${row.payments.length} đợt thanh toán sẽ bị xoá theo.`,
      confirmLabel: 'Xoá hợp đồng',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await deleteContract(row.contract.id);
      notify.success('Đã xoá hợp đồng.');
      setReload(n => n + 1);
    } catch (err: any) {
      notify.error(err?.message || 'Xoá hợp đồng thất bại.');
    }
  };

  /* Khối Đội chỉ được thấy KCN của mình — lọc ngay khi vào, không đợi user chọn. */
  const scoped = useMemo(
    () => rows.filter(r => areas.length === 0 || areas.includes(r.zoneName)),
    [rows, areas],
  );

  const visible = useMemo(() => {
    /* Tìm bằng bộ tìm chung của app (lib/dm/search): bỏ dấu + nhiều từ khoá
       AND — gõ "tien hai asahi" hay "T1 2500" đều ra. Mục 1.4 plan 30/11/2026. */
    const terms = buildTerms(query);
    const list = scoped.filter(r => {
      if (area && r.zoneName !== area) return false;
      if (!matchesTerms([
        r.contract.contract_no, r.customerName, r.customerCode,
        r.contract.expand?.customer?.short_name, r.zoneName, ...r.stationCodes,
      ], terms)) return false;

      const t = r.totals;
      if (filter === 'qua_han' && t.overdueCount === 0) return false;
      if (filter === 'sap_den_han' && t.dueSoonCount === 0) return false;
      if (filter === 'con_phai_thu' && t.remaining <= 0) return false;
      /* Không có đợt nào thì remaining = 0 nhưng KHÔNG phải "đã thu xong". */
      if (filter === 'da_thu_xong' && (t.remaining > 0 || r.payments.length === 0)) return false;
      if (filter === 'chua_co_lich' && !missingSchedule(r)) return false;
      return true;
    });

    /* KCN → MKH (user chốt 08/10/2026), dùng chung hàm với màn Tổng hợp để hai
       màn đọc song song không phải dò lại thứ tự. `numeric` trong hàm đó lo việc
       KCNTH-2 đứng trước KCNTH-10; khách chưa có mã xuống cuối nhóm KCN. */
    return list.sort(byZoneThenCustomer);
  }, [scoped, area, filter, query]);

  /* KPI tính trên phần đang hiện, để con số luôn khớp cái mắt đang nhìn.
     Trừ hợp đồng DỰ THẢO — chưa ký thì chưa có nghĩa vụ thu tiền. */
  const kpi = useMemo(() => {
    /* Giữ SONG SONG hai con số: trước thuế (số to) và sau thuế (dòng nhỏ).
       Quy đổi theo TỪNG hợp đồng rồi mới cộng: mỗi hợp đồng một thuế suất
       (chế xuất 0%, còn lại 8%), gộp hết rồi nhân một lần là sai. */
    const t = {
      valueTotal: 0, paid: 0, remaining: 0, overdueAmount: 0, dueSoonAmount: 0,
      valueTotalGross: 0, paidGross: 0, remainingGross: 0, overdueAmountGross: 0, dueSoonAmountGross: 0,
      overdueCount: 0, dueSoonCount: 0,
    };
    for (const r of visible) {
      if (isDraft(r.contract)) continue;
      const rate = r.contract.vat_rate || 0;
      const s = summarize(r.payments);
      t.valueTotal += s.valueTotal;
      t.paid += s.paid;
      t.remaining += s.remaining;
      t.overdueAmount += s.overdueAmount;
      t.dueSoonAmount += s.dueSoonAmount;
      t.valueTotalGross += withVat(s.valueTotal, rate);
      t.paidGross += withVat(s.paid, rate);
      t.remainingGross += withVat(s.remaining, rate);
      t.overdueAmountGross += withVat(s.overdueAmount, rate);
      t.dueSoonAmountGross += withVat(s.dueSoonAmount, rate);
      t.overdueCount += s.overdueCount;
      t.dueSoonCount += s.dueSoonCount;
    }
    return t;
  }, [visible]);
  const draftCount = useMemo(() => visible.filter(r => isDraft(r.contract)).length, [visible]);

  /**
   * Gom hợp đồng theo KHÁCH HÀNG — một khách nhiều hợp đồng (gia hạn từng năm,
   * nhiều trạm) thì nằm chung một thẻ, mở ra mới tách từng hợp đồng.
   *
   * Khoá gom: mã khách nếu có, không thì tên đã chuẩn hoá — 8 khách chưa có
   * trong danh mục vẫn gom đúng thay vì mỗi hợp đồng một thẻ.
   */
  const groups = useMemo(() => {
    const map = new Map<string, {
      key: string; customerName: string; customerCode: string;
      zoneName: string; zoneCode: string;
      rows: ContractWithSchedule[]; value: number; remaining: number;
      /** Số hợp đồng đã ký mà chưa có đợt thanh toán nào. */
      missing: number;
      statuses: [ContractStatus, number][];
      /** Hợp của trạm mọi hợp đồng cùng khách — thu gọn thẻ vẫn thấy khách này
       *  đang được vận hành những trạm nào, không phải mở ra mới biết. */
      stationCodes: string[];
    }>();

    for (const r of visible) {
      const key = r.customerCode || r.customerName.trim().toLowerCase();
      const g = map.get(key) || {
        key, customerName: r.customerName, customerCode: r.customerCode,
        zoneName: r.zoneName, zoneCode: r.zoneCode,
        rows: [], value: 0, remaining: 0, missing: 0, statuses: [], stationCodes: [],
      };
      g.rows.push(r);
      if (missingSchedule(r)) g.missing++;
      /* Nhiều hợp đồng của cùng khách hay phủ chung trạm — bỏ trùng, giữ thứ tự. */
      for (const code of r.stationCodes) {
        if (!g.stationCodes.includes(code)) g.stationCodes.push(code);
      }
      if (!isDraft(r.contract)) {
        g.value += r.contract.value_total || 0;
        g.remaining += withVat(r.totals.remaining, r.contract.vat_rate || 0);
      }
      map.set(key, g);
    }

    for (const g of map.values()) {
      /* Hợp đồng mới nhất lên trước — cái đang chạy thường là cái cần xem. */
      g.rows.sort((a, b) => String(b.contract.sign_date).localeCompare(String(a.contract.sign_date)));

      /* Đếm theo trạng thái để làm tag trên thẻ, giữ thứ tự hiệu lực → thanh lý. */
      const count = new Map<ContractStatus, number>();
      for (const r of g.rows) {
        const s = r.contract.status_manual || 'dang_hieu_luc';
        count.set(s, (count.get(s) || 0) + 1);
      }
      const ORDER: ContractStatus[] = ['dang_hieu_luc', 'du_thao', 'tam_dung', 'da_thanh_ly'];
      g.statuses = ORDER.filter(s => count.has(s)).map(s => [s, count.get(s)!] as [ContractStatus, number]);
    }

    /* Thẻ khách hàng cũng theo KCN → MKH, khớp thứ tự dòng bên trong. */
    return [...map.values()].sort(byZoneThenCustomer);
  }, [visible]);

  const areaOptions = useMemo(
    () => [{ value: '', label: allLabel }, ...areas.map(a => ({ value: a, label: a }))],
    [areas, allLabel],
  );

  /**
   * Chi tiết MỘT hợp đồng: trạng thái, ghi nhận thu, bảng đợt sửa tại chỗ, Sửa/Xoá.
   * Hiện trong PANEL TRƯỢT khi bấm thẻ ở bảng thu gọn (user 30/11/2026: không
   * kéo dài thẻ khách nữa).
   */
  const renderContractDetail = (row: ContractWithSchedule) => {
    const c = row.contract;
    const rowSt = worstStatus(row);
    return (
      <div key={c.id} className="border-t border-[var(--border)]">
        {/* Tiêu đề từng hợp đồng trong thẻ khách hàng */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-3 bg-subtle/40 border-b border-[var(--border)]">
          <button type="button" onClick={() => (onOpenContract ? onOpenContract(c.id) : setSheetId(c.id))} title="Xem chi tiết hợp đồng trên tab Lịch"
            className="font-mono text-xs font-bold bg-surface text-accent px-2 py-0.5 rounded border border-[var(--border)] hover:underline">
            {c.contract_no}
          </button>

          <StationTags codes={row.stationCodes} />

          <span className="text-[11px] text-faint flex-1 min-w-0 truncate">
            ký {dateVN(c.sign_date)} · hiệu lực {dateVN(c.effective_from)}–{dateVN(c.effective_to)}
          </span>

          {/* Trạng thái sửa ngay tại đây — thao tác hay dùng nhất,
              không đáng phải mở hộp thoại sửa hợp đồng. */}
          {canEdit ? (
            <Select
              value={c.status_manual}
              onChange={v => changeStatus(row, v as ContractStatus)}
              options={CONTRACT_STATUS_OPTIONS}
              className="w-[190px]"
            />
          ) : (
            <span className={CONTRACT_STATUS_BADGE[c.status_manual]}>
              {CONTRACT_STATUS_LABEL[c.status_manual]}
            </span>
          )}
          <span className="text-xs font-semibold tabular-nums text-ink">
            {money(c.value_total)}đ
            {row.totals.remaining > 0 && (
              <span className="text-faint font-normal"> · còn {money(withVat(row.totals.remaining, c.vat_rate || 0))}đ</span>
            )}
          </span>
          {/* HAI nhãn, hai chuyện khác nhau — xem qlvhRules:
              ví = thu tiền, lịch = hiệu lực hợp đồng. */}
          {rowSt && (
            <span className={STATUS_BADGE[rowSt]}>
              <Wallet className="w-3 h-3" />{STATUS_LABEL[rowSt]}
            </span>
          )}
          {missingSchedule(row) && (
            <span className={NO_SCHEDULE_BADGE}
              title="Hợp đồng không có đợt nào nên không được tính vào công nợ. Mở Sửa hợp đồng để app tự sinh lịch.">
              <Wallet className="w-3 h-3" />Chưa có lịch thanh toán
            </span>
          )}
          {c.status_manual === 'dang_hieu_luc'
            && contractValidity(c.effective_to) !== 'con_hieu_luc' && (
            <span className={VALIDITY_BADGE[contractValidity(c.effective_to)]}>
              <CalendarX2 className="w-3 h-3" />{validityText(c.effective_to)}
            </span>
          )}
        </div>

        {canEdit && row.payments.some(p => remainingOf(p) > 0) && (() => {
          const a = allocOf(c.id);
          return (
            <div className="px-5 py-3 border-b border-[var(--border)] bg-subtle/20">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-bold text-soft flex items-center gap-1.5 mr-1">
                  <Wallet className="w-3.5 h-3.5" /> Ghi nhận khoản thu
                </span>
                <input
                  value={a.amount ? money(a.amount) : ''}
                  onChange={e => patchAlloc(c.id, { amount: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })}
                  inputMode="numeric" placeholder="Số tiền khách chuyển (sau thuế)"
                  className="w-[230px] px-2 py-1.5 bg-surface border border-[var(--border)] rounded text-sm text-right tabular-nums focus:ring-2 focus:ring-accent outline-none"
                />
                <div className="w-[170px]">
                  <DatePicker value={a.date} onChange={v => patchAlloc(c.id, { date: v })} usePortal />
                </div>
                <button type="button" onClick={() => applyAllocation(row)}
                  className="vl-btn vl-btn-outline-primary vl-btn-sm">
                  Phân bổ vào các đợt
                </button>
              </div>
              {a.msg && (
                <p className={`mt-2 text-[11px] flex items-start gap-1.5 ${a.msg.warn ? 'text-[var(--warning)]' : 'text-soft'}`}>
                  {a.msg.warn && <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />}
                  {a.msg.text}
                </p>
              )}
            </div>
          );
        })()}

        <PaymentScheduleTable
          payments={row.payments}
          vatRate={c.vat_rate || 0}
          editable={canEdit}
          edits={edits}
          onEdit={editRow}
          sentOf={row}
        />

        {c.payment_terms && (
          <p className="px-5 py-3 text-xs text-soft border-t border-[var(--border)]">
            <span className="font-semibold text-faint uppercase tracking-wider mr-2">Điều khoản</span>
            {c.payment_terms}
          </p>
        )}

        {/* Văn bản đi kèm mở được cho MỌI khối (sinh Word + đánh dấu đã gửi ở qlvh_sent — user 17/12/2026);
            Lưu / Sửa / Xoá chỉ khối Văn phòng (user 02/12/2026). */}
        {(canEdit || row.payments.length > 0 || (c.effective_from && c.effective_to)) && (
          <div className="flex justify-end gap-2 px-5 py-3 border-t border-[var(--border)]">
            {canEdit && editsOf(row).length > 0 && (
              <button onClick={() => saveEdits(row)} disabled={savingEdits}
                className="vl-btn vl-btn-primary vl-btn-sm mr-auto" type="button">
                {savingEdits ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Lưu {editsOf(row).length} đợt vừa sửa
              </button>
            )}
            {/* Văn bản đi kèm #1 — mở panel ĐNTT, chọn sẵn hợp đồng này. */}
            {row.payments.length > 0 && (
              <button type="button" className="vl-btn vl-btn-outline-primary vl-btn-sm"
                onClick={() => { setSelRowId(null); setDntt({ rows: rows.filter(r => r.contract.customer === c.customer), contractId: c.id }); }}>
                <FileText className="w-3.5 h-3.5" /> Đề nghị thanh toán
              </button>
            )}
            {/* Văn bản đi kèm #2 — biên bản nghiệm thu theo kỳ. */}
            {c.effective_from && c.effective_to && (
              <button type="button" className="vl-btn vl-btn-outline-primary vl-btn-sm"
                onClick={() => { setSelRowId(null); setBbnt({ rows: rows.filter(r => r.contract.customer === c.customer), contractId: c.id }); }}>
                <FileText className="w-3.5 h-3.5" /> Biên bản nghiệm thu
              </button>
            )}
            {canEdit && (<>
              <button onClick={() => { setSelRowId(null); setEditing(c.id); }} className="vl-btn vl-btn-secondary vl-btn-sm" type="button">
                <Pencil className="w-3.5 h-3.5" /> Sửa hợp đồng
              </button>
              <button onClick={() => askDelete(row)} className="vl-btn vl-btn-danger vl-btn-sm" type="button">
                <Trash2 className="w-3.5 h-3.5" /> Xoá
              </button>
            </>)}
          </div>
        )}
      </div>
    );
  };

  const selRow = rows.find(r => r.contract.id === selRowId) || null;
  /** Đóng panel — còn đợt sửa chưa lưu thì hỏi trước, khỏi mất công nhập. */
  const closeDetail = async () => {
    if (selRow && editsOf(selRow).length > 0) {
      const ok = await confirm({
        title: 'Bỏ các đợt vừa sửa?',
        message: `Còn ${editsOf(selRow).length} đợt chưa lưu. Đóng panel sẽ bỏ các thay đổi này.`,
        confirmLabel: 'Bỏ thay đổi',
        variant: 'warning',
      });
      if (!ok) return;
    }
    setSelRowId(null); setEdits({}); setAlloc({});
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">

      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-ink">Hợp đồng quản lý vận hành</h2>
          <p className="text-sm text-faint mt-1">
            Theo dõi số hợp đồng, ngày ký và lịch thanh toán từng đợt.
          </p>
        </div>
        {/* Xuất đúng phần đang hiện (lọc + tìm), đúng thứ tự trên màn hình. */}
        <button
          type="button" disabled={loading || visible.length === 0}
          className="vl-btn vl-btn-outline-primary shrink-0"
          onClick={() => {
            const n = exportContractsXlsx(groups.flatMap(g => g.rows), area);
            notify.success(`Đã xuất ${n.contracts} hợp đồng · ${n.payments} đợt ra file Excel.`);
          }}
        >
          <Download className="w-4 h-4" /> Xuất Excel
        </button>
        {canEdit && (
          <button onClick={() => setEditing('')} className="vl-btn vl-btn-primary shrink-0" type="button">
            <Plus className="w-4 h-4" /> Thêm hợp đồng
          </button>
        )}
      </div>

      {/* KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatTile
          label="Tổng giá trị (trước thuế)" value={money(kpi.valueTotal)} unit="đ"
          sub={<VatSub gross={kpi.valueTotalGross} note={draftCount > 0
            ? `${groups.length} khách · ${visible.length} hợp đồng · ${draftCount} dự thảo không tính`
            : `${groups.length} khách · ${visible.length} hợp đồng`} />}
          icon={FileText} loading={loading}
        />
        <StatTile
          label="Đã thu (trước thuế)" value={money(kpi.paid)} unit="đ" tone="ok"
          sub={<VatSub gross={kpi.paidGross}
            note={kpi.valueTotal > 0 ? `${Math.round((kpi.paid / kpi.valueTotal) * 100)}% giá trị` : '—'} />}
          subTone="ok" icon={Wallet} loading={loading}
        />
        <StatTile
          label="Còn phải thu (trước thuế)" value={money(kpi.remaining)} unit="đ"
          tone={kpi.remaining > 0 ? 'warn' : 'ok'} icon={CalendarClock} loading={loading}
          sub={<VatSub gross={kpi.remainingGross}
            note={kpi.dueSoonCount > 0 ? `${kpi.dueSoonCount} đợt sắp đến hạn` : 'Không có đợt sắp đến hạn'} />}
          subTone={kpi.remaining > 0 ? 'warn' : 'neutral'}
        />
        {/* Ô này đếm ĐỢT, không phải tiền — số to giữ nguyên, chỉ dòng tiền
            bên dưới mới tách trước/sau thuế. */}
        <StatTile
          label="Quá hạn" value={kpi.overdueCount} unit="đợt"
          tone={kpi.overdueCount > 0 ? 'bad' : 'ok'} icon={AlertTriangle} loading={loading}
          sub={kpi.overdueCount > 0
            ? <VatSub lead={`${money(kpi.overdueAmount)}đ chưa thu`} gross={kpi.overdueAmountGross} />
            : 'Không có đợt quá hạn'}
          subTone={kpi.overdueCount > 0 ? 'bad' : 'ok'}
        />
      </div>

      {/* Bộ lọc */}
      <div className="vl-card p-4 flex flex-col lg:flex-row gap-3 lg:items-end">
        <div className="flex-1 min-w-0">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-faint mb-1.5">
            Tìm hợp đồng
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Số HĐ, tên/mã khách hàng, mã trạm, KCN… (không cần dấu)"
              className="w-full pl-10 pr-4 py-2 bg-surface border border-[var(--border)] rounded text-sm focus:ring-2 focus:ring-accent outline-none"
            />
          </div>
        </div>

        {canPickArea && (
          <Select
            label="Khu công nghiệp" value={area} onChange={setArea}
            options={areaOptions} icon={Building2} className="lg:w-[240px]"
          />
        )}

        <Select
          label="Tình trạng thu" value={filter} onChange={v => setFilter(v as Filter)}
          options={FILTER_OPTIONS} className="lg:w-[220px]"
        />
      </div>

      {/* Danh sách */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-faint gap-2">
          <RefreshCw className="w-5 h-5 animate-spin" /> Đang tải hợp đồng…
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={rows.length === 0 ? 'Chưa có hợp đồng nào' : 'Không có hợp đồng khớp bộ lọc'}
          hint={rows.length === 0
            ? 'Hợp đồng sẽ hiện ở đây sau khi được thêm vào.'
            : 'Thử bỏ bớt điều kiện lọc hoặc xoá từ khoá tìm kiếm.'}
        />
      ) : (
        <div className="vl-accordion">
          {groups.map(g => {
            const open = openId === g.key;
            const zColor = zoneHexOf(g.zoneCode);
            const st = worstOfGroup(g.rows);
            return (
              <div key={g.key} className={`vl-accordion-item ${open ? 'is-open' : ''}`}
                style={{ borderLeft: `4px solid ${zColor}` }}>
                <button
                  className="vl-accordion-header"
                  onClick={() => {
                    setOpenId(open ? null : g.key); setEdits({}); setAlloc({});
                    setSelRowId(null);
                  }}
                >
                  <span className="flex-1 min-w-0 text-left">
                    <span className="block font-bold truncate">{g.customerName}</span>
                    <span className="text-[11px] text-faint mt-0.5 flex items-center gap-2 flex-wrap">
                      {g.customerCode && (
                        <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent font-bold">
                          MKH: {g.customerCode}
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded font-bold"
                        style={{ backgroundColor: `${zColor}1a`, color: zColor }}>
                        {g.zoneName}
                      </span>
                      <span>{g.rows.length} hợp đồng</span>

                      {/* Thẻ khách: chỉ SỐ LƯỢNG trạm. Mã cụ thể nằm ở từng hợp
                          đồng bên trong — một khách có thể có cả chục trạm. */}
                      <StationTags codes={g.stationCodes} countOnly />

                      {/* Tag trạng thái pháp lý — thu gọn thẻ vẫn thấy ngay khách
                          này còn hợp đồng hiệu lực hay đã thanh lý hết. */}
                      {g.statuses.map(([st, n]) => (
                        <span key={st} className={CONTRACT_STATUS_BADGE[st]}>
                          {CONTRACT_STATUS_LABEL[st]}{g.rows.length > 1 && ` ×${n}`}
                        </span>
                      ))}
                    </span>
                  </span>

                  <span className="hidden md:block text-right shrink-0">
                    <span className="block text-sm font-semibold tabular-nums">{money(g.value)}đ</span>
                    <span className="block text-[11px] text-faint tabular-nums mt-0.5">
                      {g.remaining > 0 ? `còn ${money(g.remaining)}đ`
                        : g.missing > 0 ? 'chưa có lịch thanh toán' : 'đã thu đủ'}
                    </span>
                  </span>

                  {g.missing > 0 && (
                    <span className={NO_SCHEDULE_BADGE}>
                      <Wallet className="w-3 h-3" />Chưa có lịch{g.rows.length > 1 && ` ×${g.missing}`}
                    </span>
                  )}

                  {/* Nhãn THANH TOÁN (ví) — ở cấp khách hàng rất dễ bị đọc nhầm
                      thành hợp đồng hết hạn, nên bắt buộc có biểu tượng. */}
                  {st && (
                    <span className={`${STATUS_BADGE[st]} shrink-0`}>
                      <Wallet className="w-3 h-3" />{STATUS_LABEL[st]}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 vl-accordion-chevron" />
                </button>

                {open && (
                  <div className="vl-accordion-body">
                    {/* Thu gọn kiểu kanban vòng đời; bấm thẻ ⇒ panel trượt chi tiết. */}
                    <ContractLifecycleBoard rows={g.rows} selectedId={selRowId}
                      onSelect={id => { setSelRowId(id); setEdits({}); setAlloc({}); }}
                      onOpenDocument={() => setDocs(g.rows)}
                      onToggleSent={(r, kind, payment, on) => toggleSent(r, { kind, payment }, on)} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ContractDialog
        open={editing !== null}
        contractId={editing || undefined}
        onClose={() => setEditing(null)}
        onSaved={() => setReload(n => n + 1)}
      />
      <SideSheet open={Boolean(selRow)} onClose={closeDetail} width={1000}
        title={selRow ? <span className="font-mono">{selRow.contract.contract_no}</span> : ''}
        subtitle={selRow ? `${selRow.customerCode ? `${selRow.customerCode} · ` : ''}${selRow.customerName} · ${selRow.zoneName}` : ''}>
        {selRow && renderContractDetail(selRow)}
      </SideSheet>
      {/* Panel theo đợt đặt TRƯỚC 2 panel soạn: mở panel soạn từ đây thì panel soạn nằm trên. */}
      <DocsByPaymentSheet open={Boolean(docs)} onClose={() => setDocs(null)} rows={docsRows}
        onToggleSent={(r, kind, payment, on) => toggleSent(r, { kind, payment }, on)}
        onCompose={(r, kind, paymentId, period) => (kind === 'dntt'
          ? setDntt({ rows: docs || [r], contractId: r.contract.id, paymentId })
          : setBbnt({ rows: docs || [r], contractId: r.contract.id, period }))} />
      <DnttSheet open={Boolean(dntt)} onClose={() => setDntt(null)}
        rows={dnttRows} initialContractId={dntt?.contractId} initialPaymentId={dntt?.paymentId}
        onToggleSent={(r, payment, on) => toggleSent(r, { kind: 'dntt', payment }, on)} />
      <BbntSheet open={Boolean(bbnt)} onClose={() => setBbnt(null)}
        rows={bbntRows} initialContractId={bbnt?.contractId} initialPeriod={bbnt?.period}
        onToggleSent={(r, payment, on) => toggleSent(r, { kind: 'bbnt', payment }, on)} />
      <ContractSheet
        row={rows.find(r => r.contract.id === sheetId) || null}
        onClose={() => setSheetId(null)}
        onEdit={canEdit ? id => { setSheetId(null); setEditing(id); } : undefined}
      />
      {dialog}
    </div>
  );
}
