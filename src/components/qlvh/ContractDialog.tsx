/**
 * Hộp thoại thêm / sửa hợp đồng QLVH kèm lịch đợt thanh toán.
 *
 * Nguyên tắc bám theo:
 *  - VAT và tổng sau thuế là ô DẪN XUẤT, chỉ hiện, không cho gõ (computeVat).
 *  - Nút "Sinh lịch thanh toán" chỉ tạo BẢN NHÁP — mọi dòng vẫn sửa tay được.
 *  - Đợt đã ghi nhận thu tiền thì KHOÁ (isLocked): không sửa ngày/tiền, không
 *    xoá, không sinh lại lịch. Sửa hồi tố cái đã đối chiếu với kế toán là mất dấu.
 *  - Tổng các đợt lệch giá trị hợp đồng thì CẢNH BÁO MỀM, không chặn lưu.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle, CalendarClock, FileSignature, Lock, Plus, RefreshCw, Trash2, Wand2, X,
} from 'lucide-react';
import { Select } from '../ui/Select';
import { DatePicker } from '../ui/DateTimePickers';
import { useConfirm } from '../ui/ConfirmDialog';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { toast as notify } from '../../lib/toast';
import {
  CONTRACT_STATUS_LABEL, buildSchedule, computeVat, durationMonths, fetchContract,
  fetchContractsOfCustomer, fetchCustomers, fetchItems, fetchStations, fetchZones, findSuperseded,
  isLocked, saveContract, scheduleWarning, updateContractStatus,
  withVat, withoutVat,
  type ContractStatus, type ContractWithSchedule, type DmCustomer, type DmStation, type DmZone, type ItemInput,
  type PaymentInput,
} from '../../lib/qlvh';
import { money } from '../../lib/format';

const INPUT =
  'w-full px-3 py-2 bg-surface border border-[var(--border)] rounded text-sm ' +
  'focus:ring-2 focus:ring-accent outline-none disabled:opacity-60 disabled:cursor-not-allowed';

const dateVN = (v?: string) => {
  const d = String(v || '').slice(0, 10);
  if (!d) return '—';
  const [y, m, dd] = d.split('-');
  return dd ? `${dd}/${m}/${y}` : d;
};
/** Ô tiền: gõ gì cũng chỉ giữ chữ số, hiện lại có dấu phân cách. */
const parseMoney = (s: string) => Number(String(s).replace(/[^\d]/g, '')) || 0;

/**
 * Tên trường theo ngôn ngữ người dùng — PocketBase trả khoá kỹ thuật
 * (`contract_no`), hiện trần ra thì người nhập phải tự đoán đó là ô nào.
 */
const FIELD_LABEL: Record<string, string> = {
  contract_no:      'Số hợp đồng',
  customer:         'Khách hàng',
  zone:             'Khu công nghiệp',
  stations:         'Trạm quản lý vận hành',
  sign_date:        'Ngày ký',
  effective_from:   'Ngày hiệu lực',
  effective_to:     'Ngày hết hiệu lực',
  value_before_vat: 'Giá trị trước thuế',
  vat_rate:         'Thuế suất',
};

/**
 * Dịch lỗi lưu thành câu người nhập hiểu và biết phải làm gì.
 *
 * PocketBase để chi tiết ở `response.data` còn `message` ngoài cùng chỉ là
 * "Failed to create record." — app vốn hiện mỗi `message` đó nên người dùng
 * không biết sai ở đâu (gặp thật 21/10/2026: gõ trùng số hợp đồng LOGOS, màn
 * hình chỉ báo "Failed to create record.").
 *
 * Ca trùng số hợp đồng được viết riêng vì nó không phải lỗi gõ sai mà là **nhầm
 * thao tác**: hợp đồng đã có rồi, cần mở ra SỬA chứ không phải thêm mới.
 */
function saveErrorMessage(err: unknown, contractNo: string): string {
  const e = err as {
    response?: { data?: Record<string, { code?: string; message?: string }>; message?: string };
    message?: string;
  };
  const fields = e?.response?.data;

  if (fields?.contract_no?.code === 'validation_not_unique') {
    return `Số hợp đồng "${contractNo}" đã có trong hệ thống. `
      + `Mở hợp đồng đó ra sửa, thay vì thêm mới.`;
  }

  const parts = Object.entries(fields || {})
    .map(([k, v]) => (v?.message ? `${FIELD_LABEL[k] || k}: ${v.message}` : ''))
    .filter(Boolean);
  if (parts.length) return parts.join(' · ');

  /* Lỗi do chính saveContract ném ra (vd xoá đợt đã thu tiền) nằm ở đây. */
  return e?.response?.message || e?.message || 'Lưu hợp đồng thất bại.';
}

const VAT_OPTIONS = [
  { value: '0', label: 'Không chịu thuế (0%)' },
  { value: '5', label: '5%' },
  { value: '8', label: '8%' },
  { value: '10', label: '10%' },
];

/**
 * 'tam_dung' cố ý KHÔNG có trong ô chọn (user chốt 21/08/2026) — thực tế hợp
 * đồng chỉ có 3 trạng thái này. Nhãn vẫn giữ trong `CONTRACT_STATUS_LABEL` để
 * bản ghi cũ (nếu có) còn hiện đúng chữ thay vì hiện mã trơ.
 */
/* 'du_thao' bỏ khỏi ô chọn từ 30/11/2026 (user: không lưu dự thảo). */
const STATUS_OPTIONS = (['dang_hieu_luc', 'da_thanh_ly'] as ContractStatus[])
  .map(v => ({ value: v, label: CONTRACT_STATUS_LABEL[v] }));

/** Dòng lịch trong form — thêm cờ `locked` để giao diện biết khoá ô nào. */
interface Row extends PaymentInput {
  locked: boolean;
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-faint mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-faint mt-1">{hint}</p>}
    </div>
  );
}

export default function ContractDialog({
  open, contractId, onClose, onSaved,
}: {
  open: boolean;
  contractId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const { track, requestClose, dialog: discardDialog } = useDiscardGuard(open, onClose);

  const [customers, setCustomers] = useState<DmCustomer[]>([]);
  const [zones, setZones] = useState<DmZone[]>([]);
  const [allStations, setAllStations] = useState<DmStation[]>([]);
  /** Hợp đồng sẵn có của khách đang chọn — để dò bản cũ chưa thanh lý. */
  const [customerContracts, setCustomerContracts] = useState<ContractWithSchedule[]>([]);
  /** Id hợp đồng cũ người dùng đã tích "đồng thời thanh lý". */
  const [toLiquidate, setToLiquidate] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [contractNo, setContractNo] = useState('');
  const [customer, setCustomer] = useState('');
  const [zone, setZone] = useState('');
  const [stations, setStations] = useState<string[]>([]);
  const [signDate, setSignDate] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [beforeVat, setBeforeVat] = useState(0);
  const [vatRate, setVatRate] = useState(8);
  const [cheXuat, setCheXuat] = useState(false);
  const [terms, setTerms] = useState('');
  const [status, setStatus] = useState<ContractStatus>('dang_hieu_luc');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [items, setItems] = useState<ItemInput[]>([]);
  /**
   * Lịch đang do app TỰ SINH theo khoảng hiệu lực (30/11/2026 — 3 hợp đồng bị
   * lưu với lịch rỗng vì người nhập quên bấm "Sinh lịch"). Còn `true` thì đổi
   * ngày hiệu lực / giá trị là lịch sinh lại theo; người dùng sửa tay một dòng
   * bất kỳ thì tắt, để không ghi đè điều khoản riêng họ vừa nhập.
   */
  const [autoRows, setAutoRows] = useState(true);
  /** Khách đã được tự chọn sẵn toàn bộ trạm — chỉ làm MỘT lần mỗi khách, để
   *  người dùng bỏ bớt trạm xong không bị điền lại. */
  const autoStationsFor = useRef('');
  /**
   * Form đã nạp xong (thêm mới: đã dọn; sửa: đã đọc hợp đồng). Hai hiệu ứng tự
   * điền trạm / tự sinh lịch CHỜ cờ này: ở lượt render đầu sau khi mở, state
   * còn là của lần mở trước — tự điền lúc đó sẽ ghi dữ liệu cũ vào form mới.
   */
  const [ready, setReady] = useState(false);

  /* Chế xuất (EPE) ⇒ thuế GTGT 0%, không cho chọn thuế suất khác. */
  const effectiveVat = cheXuat ? 0 : vatRate;
  const { value_vat, value_total } = useMemo(
    () => computeVat(beforeVat, effectiveVat), [beforeVat, effectiveVat],
  );

  /**
   * NHẬP theo giá trị SAU THUẾ (user chốt 21/08/2026) — đúng con số trên uỷ
   * nhiệm chi. Trước thuế và tiền thuế thành ô dẫn xuất chỉ hiện.
   * CSDL vẫn lưu trước thuế nên state gốc vẫn là `beforeVat`; ô nhập chỉ là lớp
   * quy đổi, tránh nhân/chia lại 130 đợt đã có.
   */
  const setGrossValue = (gross: number) => setBeforeVat(withoutVat(gross, effectiveVat));
  const grossOf = (net: number) => withVat(net, effectiveVat);

  /* Cảnh báo lệch tổng so sánh trên số SAU THUẾ để khớp cái mắt đang nhìn. */
  const warning = useMemo(
    () => scheduleWarning(
      rows.map(r => ({ ...r, amount_due: grossOf(r.amount_due) })),
      value_total,
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, value_total, effectiveVat],
  );
  const months = useMemo(() => (from && to ? durationMonths(from, to) : 0), [from, to]);
  const hasLocked = rows.some(r => r.locked);

  /* Danh mục nạp một lần khi mở hộp thoại. */
  useEffect(() => {
    if (!open) return;
    Promise.all([fetchCustomers(), fetchZones()])
      .then(([cs, zs]) => { setCustomers(cs); setZones(zs); })
      .catch(err => notify.error(`Không tải được danh mục: ${err.message}`));

    /* Trạm nạp RIÊNG, không gộp vào Promise.all trên: dm_station là danh mục
       của module khác, quyền đọc có thể khác. Gộp chung thì một lỗi quyền ở đây
       làm hỏng luôn ô Khách hàng và ô KCN — hộp thoại thành vô dụng. */
    fetchStations()
      .then(setAllStations)
      .catch(() => setAllStations([]));
  }, [open]);

  /* Hợp đồng sẵn có của khách — CHỈ khi thêm mới. Lúc sửa thì không nhắc thanh
     lý: người dùng đang chỉnh bản ghi cũ, không phải tái ký. */
  useEffect(() => {
    if (!open || contractId || !customer) { setCustomerContracts([]); setToLiquidate([]); return; }
    let alive = true;
    fetchContractsOfCustomer(customer)
      .then(list => { if (alive) setCustomerContracts(list); })
      .catch(() => { if (alive) setCustomerContracts([]); });
    return () => { alive = false; };
  }, [open, contractId, customer]);

  /* Nạp hợp đồng đang sửa, hoặc dọn sạch form khi thêm mới. */
  useEffect(() => {
    if (!open) { setReady(false); return; }
    autoStationsFor.current = '';
    if (!contractId) {
      setAutoRows(true);
      setReady(true);
      setContractNo(''); setCustomer(''); setZone(''); setStations([]); setSignDate(''); setFrom(''); setTo('');
      setBeforeVat(0); setVatRate(8); setCheXuat(false); setTerms(''); setStatus('dang_hieu_luc'); setNote(''); setRows([]); setItems([]);
      return;
    }
    setLoading(true);
    fetchContract(contractId)
      .then(({ contract: c, payments }) => {
        setContractNo(c.contract_no);
        setCustomer(c.customer);
        setZone(c.zone);
        setStations(c.stations || []);
        setSignDate(String(c.sign_date || '').slice(0, 10));
        setFrom(String(c.effective_from || '').slice(0, 10));
        setTo(String(c.effective_to || '').slice(0, 10));
        setBeforeVat(c.value_before_vat || 0);
        setVatRate(c.vat_rate ?? 8);
        setCheXuat(Boolean(c.che_xuat));
        setTerms(c.payment_terms || '');
        setStatus(c.status_manual || 'dang_hieu_luc');
        setNote(c.note || '');
        /* Hợp đồng cũ CHƯA có đợt nào ⇒ cho tự sinh luôn khi mở ra sửa. */
        setAutoRows(payments.length === 0);
        setRows(payments.map(p => ({
          seq: p.seq,
          due_date: String(p.due_date || '').slice(0, 10),
          pct: p.pct,
          amount_due: p.amount_due,
          paid_date: String(p.paid_date || '').slice(0, 10),
          amount_paid: p.amount_paid,
          invoice_no: p.invoice_no,
          note: p.note,
          locked: isLocked(p),
        })));
        fetchItems(contractId).then(its => setItems(its.map(({ id: _id, contract: _c, ...i }) => i))).catch(() => setItems([]));
      })
      .catch(err => notify.error(`Không tải được hợp đồng: ${err.message}`))
      .finally(() => { setLoading(false); setReady(true); });
  }, [open, contractId]);

  /* Chọn khách thì điền sẵn KCN theo danh mục — vẫn cho đổi tay nếu đặc thù. */
  const pickCustomer = (id: string) => {
    setCustomer(id);
    const c = customers.find(x => x.id === id);
    if (c?.zone && !zone) setZone(c.zone);

    /* Đổi khách thì bỏ những trạm thuộc khách KHÁC — giữ lại là gắn hợp đồng
       vào trạm của người ngoài. Báo cho người nhập biết chứ không bỏ im lặng. */
    setStations(prev => {
      const kept = prev.filter(sid => allStations.find(s => s.id === sid)?.customer === id);
      const dropped = prev.length - kept.length;
      if (dropped > 0) notify.info(`Đã bỏ ${dropped} trạm không thuộc khách hàng vừa chọn.`);
      return kept;
    });
  };

  const generate = async () => {
    if (!from) { notify.error('Nhập ngày hiệu lực trước khi sinh lịch.'); return; }
    if (hasLocked) {
      notify.error('Hợp đồng đã có đợt ghi nhận thu tiền — không sinh lại lịch được.');
      return;
    }
    if (rows.length > 0) {
      const ok = await confirm({
        title: 'Sinh lại lịch thanh toán?',
        message: `Toàn bộ ${rows.length} đợt đang có sẽ bị thay bằng lịch mới.`,
        confirmLabel: 'Sinh lại',
        variant: 'warning',
      });
      if (!ok) return;
    }
    const draft = buildSchedule(from, to, beforeVat);
    setRows(draft.map(({ months: _months, ...d }) => ({ ...d, locked: false })));
    setAutoRows(true);
    const last = draft[draft.length - 1];
    notify.success(
      draft.length > 1 && last.months < 12
        ? `Đã sinh ${draft.length} đợt — đợt cuối chỉ phủ ${last.months} tháng nên ít tiền hơn.`
        : `Đã sinh ${draft.length} đợt — sửa lại từng dòng nếu hợp đồng có điều khoản riêng.`,
    );
  };
  /* Tự sinh lịch theo khoảng hiệu lực: đủ ngày hiệu lực + hết hiệu lực + giá
     trị là có lịch ngay, không phải nhớ bấm nút. Số đợt = số năm hiệu lực
     (buildSchedule: 12 → 1 đợt, 36 → 3 đợt, 18 → 12 + 6 tháng). */
  useEffect(() => {
    if (!ready || loading || !autoRows || hasLocked) return;
    if (!from || !to || to < from || beforeVat <= 0) return;
    const draft = buildSchedule(from, to, beforeVat);
    setRows(draft.map(({ months: _months, ...d }) => ({ ...d, locked: false })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loading, autoRows, from, to, beforeVat]);

  /* Mọi sửa tay vào bảng đợt đều tắt tự sinh. */
  const patchRow = (i: number, patch: Partial<Row>) => {
    setAutoRows(false);
    setRows(rs => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setAutoRows(false);
    setRows(rs => [...rs, {
      seq: rs.length > 0 ? Math.max(...rs.map(r => r.seq)) + 1 : 1,
      due_date: '', amount_due: 0, locked: false,
    }]);
  };

  const removeRow = (i: number) => { setAutoRows(false); setRows(rs => rs.filter((_, k) => k !== i)); };

  /** Nhập % thì tự quy ra tiền — nhưng vẫn LƯU RA TIỀN để báo cáo khỏi tính lại. */
  const setPct = (i: number, pct: number) =>
    patchRow(i, { pct, amount_due: Math.round((beforeVat * pct) / 100) });

  const save = async () => {
    if (!contractNo.trim()) { notify.error('Chưa nhập số hợp đồng.'); return; }
    if (!customer) { notify.error('Chưa chọn khách hàng.'); return; }
    if (!zone) { notify.error('Chưa chọn khu công nghiệp.'); return; }
    if (from && to && to < from) { notify.error('Ngày hết hiệu lực đang trước ngày hiệu lực.'); return; }
    if (rows.some(r => !r.due_date)) { notify.error('Có đợt chưa nhập ngày đến hạn.'); return; }
    /* Chốt chặn cuối: lịch rỗng thì hợp đồng không vào công nợ/KPI. Dự thảo
       thì cho qua (chưa ký, chưa có nghĩa vụ thu). */
    if (rows.length === 0 && status !== 'du_thao') {
      const ok = await confirm({
        title: 'Hợp đồng chưa có đợt thanh toán',
        message: 'Không có đợt nào thì hợp đồng không được tính vào công nợ và nhắc hạn. '
          + 'Nhập đủ ngày hiệu lực, ngày hết hiệu lực và giá trị để app tự sinh lịch. Vẫn lưu?',
        confirmLabel: 'Vẫn lưu',
        variant: 'warning',
      });
      if (!ok) return;
    }

    setSaving(true);
    try {
      await saveContract(
        {
          contract_no: contractNo.trim(), customer, zone, stations,
          sign_date: signDate, effective_from: from, effective_to: to,
          value_before_vat: beforeVat, vat_rate: effectiveVat, value_vat, value_total, che_xuat: cheXuat,
          payment_terms: terms, status_manual: status, note,
        },
        rows.map(({ locked: _locked, ...r }) => r),
        contractId,
        items,
      );
      notify.success(contractId ? 'Đã cập nhật hợp đồng.' : 'Đã thêm hợp đồng.');

      /* Thanh lý bản cũ SAU khi hợp đồng mới đã lưu xong. Làm ngược lại mà bước
         tạo hỏng thì hợp đồng cũ bị đóng oan trong khi bản mới chưa tồn tại.
         Lỗi ở bước này KHÔNG được làm hỏng kết quả lưu — chỉ báo riêng. */
      const liquidated: string[] = [];
      for (const id of toLiquidate) {
        try {
          await updateContractStatus(id, 'da_thanh_ly');
          liquidated.push(id);
        } catch {
          const no = superseded.find(s => s.row.contract.id === id)?.row.contract.contract_no || id;
          notify.error(`Hợp đồng mới đã lưu, nhưng KHÔNG thanh lý được ${no}. Sửa trạng thái thủ công.`);
        }
      }
      if (liquidated.length > 0) {
        notify.success(`Đã thanh lý ${liquidated.length} hợp đồng cũ.`);
      }

      onSaved();
      onClose();
    } catch (err: unknown) {
      notify.error(saveErrorMessage(err, contractNo.trim()));
    } finally {
      setSaving(false);
    }
  };

  const customerOptions = useMemo(
    () => customers.map(c => ({ value: c.id, label: `${c.mkh} — ${c.name}` })),
    [customers],
  );
  const zoneOptions = useMemo(() => zones.map(z => ({ value: z.id, label: z.name })), [zones]);

  /* --- Trạm: chỉ trạm CỦA KHÁCH đang chọn ------------------------------- */

  /** Nhãn trạm: mã là khoá, kèm định danh và công suất cho dễ nhận ra tại chỗ. */
  const stationLabel = (s: DmStation) =>
    [s.code, s.ident, s.sdm_kva ? `${s.sdm_kva}kVA` : ''].filter(Boolean).join(' · ');

  /** Trạm của khách hàng đang chọn. Không có khách thì rỗng — ô sẽ bị khoá. */
  const stationsOfCustomer = useMemo(
    () => (customer ? allStations.filter(s => s.customer === customer) : []),
    [allStations, customer],
  );

  /** Đã chọn rồi thì không liệt kê lại trong ô "Thêm trạm…". */
  const stationOptions = useMemo(
    () => stationsOfCustomer
      .filter(s => !stations.includes(s.id))
      .map(s => ({ value: s.id, label: stationLabel(s) })),
    [stationsOfCustomer, stations],
  );

  /**
   * Trạm đã chọn, kèm bản ghi danh mục. Bản ghi có thể KHÔNG tìm thấy (trạm đã
   * bị xoá khỏi danh mục, hoặc không có quyền đọc) — vẫn hiện chip để người
   * dùng thấy có thứ gì đó đang gắn, thay vì lặng lẽ biến mất.
   */
  const pickedStations = useMemo(
    () => stations.map(id => ({ id, station: allStations.find(s => s.id === id) })),
    [stations, allStations],
  );

  /* Mặc định chọn TẤT CẢ trạm của khách (user yêu cầu 30/11/2026) — phần lớn
     hợp đồng nhận vận hành mọi trạm của khách; khách nhiều cơ sở thì bỏ bớt.
     Chỉ điền khi đang chưa có trạm nào, mỗi khách một lần. */
  useEffect(() => {
    if (!ready || loading || !customer || stations.length > 0) return;
    if (autoStationsFor.current === customer || stationsOfCustomer.length === 0) return;
    autoStationsFor.current = customer;
    setStations(stationsOfCustomer.map(s => s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loading, customer, stationsOfCustomer]);

  const addStation = (id: string) => { if (id) setStations(prev => [...prev, id]); };
  const removeStation = (id: string) => setStations(prev => prev.filter(x => x !== id));

  /* ------ Hợp đồng cũ của khách có thể đang bị hợp đồng này thay thế ------ */

  const superseded = useMemo(() => {
    const found = findSuperseded(
      customerContracts.map(r => r.contract),
      from,
      stations,
    );
    return found.map(({ contract, match }) => {
      const row = customerContracts.find(r => r.contract.id === contract.id)!;
      /* "Thu đủ" phải có ÍT NHẤT một đợt: hợp đồng chưa nhập đợt nào cũng cho
         remaining = 0, coi là đã thu xong thì sẽ thanh lý nhầm. */
      const hasSchedule = row.payments.length > 0;
      const debt = row.totals.remaining;
      return {
        row, match,
        canLiquidate: match === 'thay_the' && hasSchedule && debt <= 0,
        /* Lý do KHÔNG cho tích — hiện ra chứ không khoá ô im lặng. */
        blockReason: match !== 'thay_the'
          ? 'chưa đối chiếu được trạm'
          : !hasSchedule ? 'hợp đồng chưa có đợt thanh toán nào'
            : debt > 0 ? `còn ${money(withVat(debt, row.contract.vat_rate || 0))}đ chưa thu`
              : '',
      };
    });
  }, [customerContracts, from, stations]);

  /* Mặc định BẬT cho hợp đồng đủ điều kiện (user chốt 21/10) — đúng việc đang
     phải làm tay hiện giờ; vẫn bỏ tích được.
     Đặt lại mỗi khi kết quả dò đổi cũng chính là chốt chặn: sửa ngày/trạm sau
     khi đã tích thì id không còn đủ điều kiện sẽ bị loại, không thanh lý nhầm. */
  useEffect(() => {
    setToLiquidate(superseded.filter(s => s.canLiquidate).map(s => s.row.contract.id));
  }, [superseded]);

  /** Vì sao ô trạm không dùng được — mỗi tình huống một câu, không im lặng. */
  const stationBlocker = !customer
    ? 'Chọn khách hàng trước để hiện danh sách trạm.'
    : stationsOfCustomer.length === 0
      ? 'Khách hàng này chưa có trạm nào trong Danh mục › Trạm.'
      : '';

  return (
    <>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[60] flex items-start md:items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => void requestClose()}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 10 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="relative w-full max-w-5xl max-h-[90vh] my-4 flex flex-col bg-surface rounded-2xl shadow-2xl overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center gap-3 px-6 py-4 border-b border-[var(--border)] bg-subtle/60 shrink-0">
                <div className="p-2 bg-accent-soft rounded-xl text-accent">
                  <FileSignature className="w-5 h-5" />
                </div>
                <h3 className="flex-1 text-lg font-black text-ink tracking-tight">
                  {contractId ? 'Sửa hợp đồng' : 'Thêm hợp đồng'}
                </h3>
                <button type="button" aria-label="Đóng" onClick={() => void requestClose()} className="p-2 rounded-lg text-faint hover:bg-subtle hover:text-dim transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6" {...track}>
                {loading ? (
                  <div className="flex items-center justify-center py-16 text-faint gap-2">
                    <RefreshCw className="w-5 h-5 animate-spin" /> Đang tải hợp đồng…
                  </div>
                ) : (
                  <>
                    {/* Thông tin chung */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Field label="Số hợp đồng *">
                        <input value={contractNo} onChange={e => setContractNo(e.target.value)}
                          placeholder="VD: 12/2026/HĐQLVH" className={INPUT} />
                      </Field>
                      <Field label="Khách hàng *">
                        <Select value={customer} onChange={pickCustomer} options={customerOptions}
                          placeholder="Chọn khách hàng..." searchable />
                      </Field>
                      <Field label="Khu công nghiệp *">
                        <Select value={zone} onChange={setZone} options={zoneOptions} placeholder="Chọn KCN..." />
                      </Field>
                      <Field label="Trạng thái hợp đồng">
                        <Select value={status} onChange={v => setStatus(v as ContractStatus)} options={STATUS_OPTIONS} />
                      </Field>
                    </div>

                    {/* Trạm nhận vận hành — một hợp đồng có thể gồm nhiều trạm.
                        App chưa có bộ chọn nhiều giá trị, nên ghép từ thứ sẵn
                        có: chip có nút × + ô Select chỉ liệt kê trạm chưa chọn
                        (user duyệt cách này 17/09/2026). */}
                    <Field label="Trạm quản lý vận hành">
                      {pickedStations.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {pickedStations.map(({ id, station }) => (
                            <span key={id}
                              className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded vl-badge-info">
                              {station ? stationLabel(station) : 'Trạm không còn trong danh mục'}
                              <button type="button" onClick={() => removeStation(id)}
                                className="opacity-60 hover:opacity-100" title="Bỏ trạm này">
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <Select value="" onChange={addStation} options={stationOptions}
                        placeholder={stationOptions.length > 0 ? 'Thêm trạm…' : 'Không còn trạm để thêm'}
                        disabled={Boolean(stationBlocker) || stationOptions.length === 0}
                        searchable />
                      {stationBlocker && <p className="text-[11px] text-faint mt-1">{stationBlocker}</p>}
                    </Field>

                    {/* Hợp đồng cũ của khách có thể đang bị bản này thay thế.
                        Chỉ NHẮC, không bao giờ chặn lưu — 6/8 khách có nhiều
                        hợp đồng là chạy song song hợp lệ (xem findSuperseded). */}
                    {superseded.length > 0 && (
                      <div className="vl-alert vl-alert-light-warning text-sm">
                        <p className="font-semibold mb-2">
                          Khách hàng này còn hợp đồng chưa thanh lý, kết thúc trước ngày hợp đồng mới bắt đầu:
                        </p>
                        <div className="space-y-1.5">
                          {superseded.map(s => (
                            <label key={s.row.contract.id}
                              className={`flex items-start gap-2 ${s.canLiquidate ? 'cursor-pointer' : ''}`}>
                              <input type="checkbox" disabled={!s.canLiquidate}
                                checked={toLiquidate.includes(s.row.contract.id)}
                                onChange={e => setToLiquidate(prev => e.target.checked
                                  ? [...prev, s.row.contract.id]
                                  : prev.filter(x => x !== s.row.contract.id))}
                                className="w-4 h-4 mt-0.5 accent-[var(--accent)] disabled:opacity-40" />
                              <span className="min-w-0">
                                <span className="font-mono text-xs font-bold">{s.row.contract.contract_no}</span>
                                <span className="text-xs opacity-80">
                                  {' · '}{dateVN(s.row.contract.effective_from)}–{dateVN(s.row.contract.effective_to)}
                                </span>
                                <span className="block text-xs">
                                  {s.canLiquidate
                                    ? 'Đã thu đủ — đồng thời thanh lý khi lưu'
                                    : `Không thanh lý tự động được: ${s.blockReason}`}
                                </span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Ô tích để riêng một dòng: nằm trong ô Trạng thái thì nó đội
                        chiều cao cột và làm lệch hàng các ô tiền phía dưới. */}
                    <label className="flex items-center gap-2.5 text-sm text-dim cursor-pointer select-none">
                      <input type="checkbox" checked={cheXuat}
                        onChange={e => setCheXuat(e.target.checked)}
                        className="w-4 h-4 accent-[var(--accent)]" />
                      Doanh nghiệp chế xuất (thuế GTGT 0%)
                    </label>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <Field label="Ngày ký">
                        <DatePicker value={signDate} onChange={setSignDate} usePortal />
                      </Field>
                      <Field label="Hiệu lực từ">
                        <DatePicker value={from} onChange={setFrom} usePortal />
                      </Field>
                      <Field label="Hiệu lực đến"
                        hint={months > 0 ? `Thời hạn ${months} tháng` : undefined}>
                        <DatePicker value={to} onChange={setTo} usePortal />
                      </Field>
                    </div>

                    {/* Giá trị */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                      <Field label="Giá trị sau thuế (đ)">
                        <input value={value_total ? money(value_total) : ''} inputMode="numeric"
                          onChange={e => setGrossValue(parseMoney(e.target.value))}
                          placeholder="0" className={`${INPUT} text-right tabular-nums font-bold text-ink`} />
                      </Field>
                      <Field label="Thuế suất">
                        <Select value={String(effectiveVat)} onChange={v => setVatRate(Number(v))}
                          options={VAT_OPTIONS} disabled={cheXuat} />
                      </Field>
                      <Field label="Tiền thuế">
                        <input value={money(value_vat)} disabled className={`${INPUT} text-right tabular-nums`} />
                      </Field>
                      <Field label="Giá trị trước thuế">
                        <input value={money(beforeVat)} disabled className={`${INPUT} text-right tabular-nums`} />
                      </Field>
                    </div>

                    {/* Lịch thanh toán */}
                    <div className="vl-card overflow-hidden">
                      <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 border-b border-[var(--border)] bg-subtle/40">
                        <CalendarClock className="w-4 h-4 text-accent shrink-0" />
                        <span className="font-bold text-sm text-ink flex-1">Lịch thanh toán</span>
                        <button onClick={generate} disabled={hasLocked}
                          className="vl-btn vl-btn-outline-primary vl-btn-sm" type="button">
                          <Wand2 className="w-3.5 h-3.5" /> Sinh lịch thanh toán
                        </button>
                        <button onClick={addRow} className="vl-btn vl-btn-secondary vl-btn-sm" type="button">
                          <Plus className="w-3.5 h-3.5" /> Thêm đợt
                        </button>
                      </div>

                      {autoRows && !hasLocked && rows.length > 0 && (
                        <p className="px-5 py-2.5 text-[11px] text-soft border-b border-[var(--border)] flex items-center gap-2">
                          <Wand2 className="w-3.5 h-3.5 shrink-0" />
                          Lịch tự sinh theo thời hạn hiệu lực ({months} tháng · {rows.length} đợt), tự cập nhật khi đổi ngày hoặc giá trị.
                          Sửa tay một dòng bất kỳ thì ngừng tự sinh.
                        </p>
                      )}

                      {hasLocked && (
                        <p className="px-5 py-2.5 text-[11px] text-soft border-b border-[var(--border)] flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          Đợt đã ghi nhận thu tiền được khoá. Muốn sửa thì xoá phiếu thu của đợt đó trước.
                        </p>
                      )}

                      {rows.length === 0 ? (
                        <p className="px-5 py-6 text-center text-sm text-faint">
                          Chưa có đợt nào. Nhập ngày hiệu lực rồi bấm <b>Sinh lịch thanh toán</b>,
                          hoặc thêm từng đợt bằng tay.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="vl-table w-full text-left border-collapse min-w-[720px]">
                            <thead>
                              <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider bg-subtle/50">
                                <th className="py-2.5 px-3 w-[64px] text-center">Đợt</th>
                                <th className="py-2.5 px-3 w-[190px]">Đến hạn</th>
                                <th className="py-2.5 px-3 w-[110px] text-right">% giá trị</th>
                                <th className="py-2.5 px-3 text-right">Số tiền sau thuế (đ)</th>
                                <th className="py-2.5 px-3 w-[60px]" />
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((r, i) => (
                                <tr key={i} className="border-b border-[var(--border)] last:border-0">
                                  <td className="py-2 px-3 text-center font-bold tabular-nums text-ink">
                                    {r.locked ? <Lock className="w-3.5 h-3.5 inline mr-1 text-faint" /> : null}
                                    {r.seq}
                                  </td>
                                  <td className="py-2 px-3">
                                    {r.locked ? (
                                      <span className="tabular-nums text-soft">{dateVN(r.due_date)}</span>
                                    ) : (
                                      <DatePicker value={r.due_date} onChange={v => patchRow(i, { due_date: v })} usePortal />
                                    )}
                                  </td>
                                  <td className="py-2 px-3">
                                    <input value={r.pct ?? ''} inputMode="numeric" disabled={r.locked}
                                      onChange={e => setPct(i, Number(e.target.value.replace(/[^\d.]/g, '')) || 0)}
                                      placeholder="—" className={`${INPUT} text-right tabular-nums`} />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input value={r.amount_due ? money(grossOf(r.amount_due)) : ''} inputMode="numeric"
                                      disabled={r.locked}
                                      onChange={e => patchRow(i, {
                                        // gõ số sau thuế → lưu trước thuế
                                        amount_due: withoutVat(parseMoney(e.target.value), effectiveVat),
                                        pct: undefined,
                                      })}
                                      placeholder="0" className={`${INPUT} text-right tabular-nums`} />
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <button type="button" onClick={() => removeRow(i)} disabled={r.locked}
                                      className="p-1.5 rounded text-faint hover:text-[var(--danger)] hover:bg-subtle disabled:opacity-30 disabled:cursor-not-allowed">
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {warning && (
                        <p className="vl-alert vl-alert-light-warning m-4 flex items-start gap-2 text-xs">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{warning} Vẫn lưu được — kiểm tra lại nếu không phải do làm tròn.</span>
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Field label="Điều khoản thanh toán">
                        <textarea value={terms} onChange={e => setTerms(e.target.value)} rows={3}
                          placeholder="Trích từ hợp đồng…" className={INPUT} />
                      </Field>
                      <Field label="Ghi chú">
                        <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} className={INPUT} />
                      </Field>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[var(--border)] bg-subtle/40 shrink-0">
                <button onClick={() => void requestClose()} className="vl-btn vl-btn-secondary" type="button">Huỷ</button>
                <button onClick={save} disabled={saving || loading} className="vl-btn vl-btn-primary" type="button">
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                  {contractId ? 'Lưu thay đổi' : 'Thêm hợp đồng'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {dialog}
      {discardDialog}
    </>
  );
}
