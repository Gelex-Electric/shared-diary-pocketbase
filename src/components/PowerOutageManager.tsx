import React, { useState, useEffect, useCallback } from 'react';
import { pb, AREAS, ID_TO_AREA } from '../lib/pocketbase';
import { getTables } from '../lib/dm/catalogStore';
import { operatingCustomerIds } from '../lib/dm/pointStatus';
import { PowerOutage, OutageCustomer, OutageSlot, OutageAppendix } from '../types';
import {
  Plus, Trash2, Edit2, X,
  Search, Download, RefreshCw, ZapOff, AlertTriangle,
  CalendarClock, Users, MapPin, CheckSquare, Square, BookOpen, UserPlus,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Select } from './ui/Select';
import { DatePicker, TimePicker, MonthPicker } from './ui/DateTimePickers';
import { useConfirm } from './ui/ConfirmDialog';
import { useDiscardGuard } from './ui/useDiscardGuard';
import { generateOutageDocx, defaultAreaText } from '../lib/outageDocx';
import { loadLowNameMap, withLowNames } from '../lib/outageNames';
import type { LowNameMap } from '../lib/outageNames';
import { toast as notify } from '../lib/toast';
import { pad2 as p2 } from '../lib/format';
import { TOAST_TITLE } from '../lib/toast';


const TYPE_LABEL: Record<PowerOutage['type'], string> = {
  emergency: 'Khẩn cấp',
  planned: 'Theo kế hoạch',
};

/* ── helpers ── */
const todayStr = () => {
  const t = new Date();
  return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
};
const fmtNoticeDateSave = (s: string) => {
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return s;
  return `Ngày ${Number(d)} tháng ${Number(m)} năm ${y}`;
};
const parseNoticeDateEdit = (text: string) => {
  const match = text.match(/Ngày\s+(\d+)\s+tháng\s+(\d+)\s+năm\s+(\d+)/);
  if (!match) return todayStr();
  const [, d, m, y] = match;
  return `${y}-${p2(Number(m))}-${p2(Number(d))}`;
};
const splitDT = (dt: string) => {
  if (!dt) return { date: todayStr(), time: '00:00' };
  const parts = dt.includes('T') ? dt.split('T') : dt.split(' ');
  return { date: parts[0] || todayStr(), time: (parts[1] || '00:00').substring(0, 5) };
};
const joinDT = (date: string, time: string) => `${date} ${time}:00`;
const fmtFull = (dt: string) => {
  if (!dt) return '---';
  const d = new Date(dt.includes('Z') ? dt : dt + 'Z');
  if (isNaN(d.getTime())) return '---';
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} ${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};
const fmtDate = (dt: string) => {
  if (!dt) return '---';
  const d = new Date(dt.includes('Z') ? dt : dt + 'Z');
  if (isNaN(d.getTime())) return '---';
  return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};

type ToastType = 'success' | 'error' | 'warning' | 'info';

/* ── slot form ── */
interface SlotForm {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  scope: string;
  appendixIndex: number;
  /** Chữ cột Khu vực đã sửa. Rỗng = theo chữ mặc định của KCN đang chọn. */
  areaText: string;
}
const emptySlot = (): SlotForm => ({
  startDate: todayStr(), startTime: '08:00',
  endDate: todayStr(),   endTime: '12:00',
  scope: '', appendixIndex: 0, areaText: '',
});

/* ── appendix form ── */
interface AppendixForm {
  selectedIds: string[];
  search: string;
}
const emptyAppendix = (): AppendixForm => ({ selectedIds: [], search: '' });

export default function PowerOutageManager() {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [notices, setNotices] = useState<PowerOutage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [filterArea, setFilterArea] = useState('');
  const [filterMonth, setFilterMonth] = useState(() => {
    const t = new Date();
    return `${t.getFullYear()}-${p2(t.getMonth() + 1)}`;
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  /* meta */
  const [noticeDate, setNoticeDate] = useState(todayStr());
  const [type, setType] = useState<PowerOutage['type']>('planned');
  const [area, setArea] = useState('');
  const [reason, setReason] = useState('');
  const [addLegal, setAddLegal] = useState('');

  /* slots & appendices */
  const [slots, setSlots] = useState<SlotForm[]>([emptySlot()]);
  const [appendices, setAppendices] = useState<AppendixForm[]>([emptyAppendix()]);

  /**
   * `mkh` → tên viết thường, nạp một lần khi mở màn. Dùng cho CẢ hiển thị lẫn
   * xuất Word, kể cả thông báo cũ đã lưu tên viết hoa trong phụ lục.
   */
  const [lowNames, setLowNames] = useState<LowNameMap>(() => new Map());
  const [customerList, setCustomerList] = useState<OutageCustomer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  /* khách hàng nhập tay (ngoài danh sách CSV) */
  const [manualCustomers, setManualCustomers] = useState<OutageCustomer[]>([]);
  const [manualForm, setManualForm] = useState<{ appIdx: number; MKH: string; Name: string } | null>(null);

  const allCustomers = React.useMemo(() => {
    const map = new Map<string, OutageCustomer>();
    customerList.forEach(c => map.set(c.id, c));
    manualCustomers.forEach(c => map.set(c.id, c));
    return Array.from(map.values());
  }, [customerList, manualCustomers]);

  const showToast = useCallback((message: string, t: ToastType = 'info') => {
    notify.show(t, TOAST_TITLE[t], message);
  }, []);

  const userAreas = React.useMemo(() => {
    const raw = (pb.authStore.model as any)?.areas || pb.authStore.model?.area;
    const items = Array.isArray(raw)
      ? raw
      : (typeof raw === 'string' ? raw.split(',').map((s: string) => s.trim()).filter(Boolean) : []);
    return items.map((item: string) => ID_TO_AREA[item] || item);
  }, [JSON.stringify((pb.authStore.model as any)?.areas), JSON.stringify(pb.authStore.model?.area)]);

  const effectiveAreas = React.useMemo(
    () => (userAreas.length > 0 ? userAreas : AREAS),
    [userAreas],
  );

  /* load notices */
  const loadNotices = useCallback(async () => {
    setIsLoading(true);
    try {
      const parts: string[] = [];
      if (filterArea) {
        parts.push(`area = '${filterArea.replace(/'/g, "\\'")}'`);
      } else if (userAreas.length > 0) {
        parts.push(`(${userAreas.map((a: string) => `area = '${a.replace(/'/g, "\\'")}'`).join(' || ')})`);
      }
      const result = await pb.collection('PowerOutage').getFullList<PowerOutage>({
        filter: parts.join(' && '),
        sort: '-created',
        requestKey: null,
      });
      setNotices(result);
    } catch (err: any) {
      showToast(`Lỗi tải thông báo: ${err?.data?.message || err?.message || ''}`, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [filterArea, userAreas, showToast]);

  useEffect(() => { loadNotices(); }, [loadNotices]);

  /* Bảng tra tên viết thường — hỏng thì bỏ qua, màn vẫn chạy với tên CSV. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const map = await loadLowNameMap();
        if (!cancelled) setLowNames(map);
      } catch {
        showToast('Không tải được tên viết thường, đang dùng tên viết hoa từ metterinfo.csv', 'warning');
      }
    })();
    return () => { cancelled = true; };
  }, [showToast]);

  /**
   * load customers — từ DANH MỤC khách hàng (`dm_customer`), lọc theo KCN.
   * KHÔNG lấy từ metterinfo.csv (HES): mã KH bên HES lệch Danh mục ở vài khách
   * (vd KCNTH-019 bên HES là RICO, bên Danh mục là Thành An — 03/11/2026), ghép
   * tên theo mã thì RICO biến mất và văn bản in nhầm tên. User chốt: mọi thứ
   * theo Danh mục, HES chỉ để đối chiếu công tơ.
   *
   * CHỈ khách ĐANG VẬN HÀNH (user chốt 17/11/2026): có ≥1 điểm đo chính/phụ
   * `active` — xem `operatingCustomerIds`. Khách đã tháo gỡ / chưa đóng điện
   * không hiện để chọn mới; thông báo cũ đã chọn họ thì vẫn giữ (bản chụp
   * `manualCustomers` khôi phục lúc mở sửa).
   */
  const loadCustomers = useCallback(async (a: string) => {
    if (!a) { setCustomerList([]); return; }
    setLoadingCustomers(true);
    try {
      const { zones: zs, customers: cs, points: ps } = await getTables(['zones', 'customers', 'points']);
      const zoneIds = new Set(zs.filter(z => z.name === a).map(z => z.id));
      const operating = operatingCustomerIds(ps);
      setCustomerList(
        cs.filter(c => c.active !== false && c.zone && zoneIds.has(c.zone) && operating.has(c.id))
          .map(c => ({ id: c.mkh || c.id, MKH: c.mkh || '?', Name: (c.low_name || '').trim() || c.name || '?' }))
          .sort((x, y) => x.MKH.localeCompare(y.MKH)));
    } catch {
      showToast('Lỗi tải danh sách khách hàng từ Danh mục', 'error');
      setCustomerList([]);
    } finally {
      setLoadingCustomers(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (isModalOpen && area) loadCustomers(area);
  }, [isModalOpen, area, loadCustomers]);

  /* ── slot helpers ── */
  const updateSlot = (i: number, patch: Partial<SlotForm>) =>
    setSlots(prev => prev.map((s, idx) => idx === i ? { ...s, ...patch } : s));
  const addSlot = () => setSlots(prev => [...prev, { ...emptySlot(), appendixIndex: appendices.length - 1 }]);
  const removeSlot = (i: number) => setSlots(prev => prev.filter((_, idx) => idx !== i));

  /* ── appendix helpers ── */
  const updateAppendix = (i: number, patch: Partial<AppendixForm>) =>
    setAppendices(prev => prev.map((a, idx) => idx === i ? { ...a, ...patch } : a));

  const addAppendix = () => setAppendices(prev => [...prev, emptyAppendix()]);

  const removeAppendix = (i: number) => {
    if (appendices.length <= 1) return;
    setAppendices(prev => prev.filter((_, idx) => idx !== i));
    setSlots(prev => prev.map(s => ({
      ...s,
      appendixIndex: s.appendixIndex >= i
        ? Math.max(0, s.appendixIndex - 1)
        : s.appendixIndex,
    })));
  };

  const toggleCustomer = (appIdx: number, id: string) => {
    const a = appendices[appIdx];
    const next = a.selectedIds.includes(id)
      ? a.selectedIds.filter(x => x !== id)
      : [...a.selectedIds, id];
    updateAppendix(appIdx, { selectedIds: next });
  };

  const getFiltered = (a: AppendixForm) => {
    const q = a.search.trim().toLowerCase();
    return q
      ? allCustomers.filter(c => c.Name.toLowerCase().includes(q) || c.MKH.toLowerCase().includes(q))
      : allCustomers;
  };

  const addManualCustomer = () => {
    if (!manualForm) return;
    const MKH = manualForm.MKH.trim();
    const Name = manualForm.Name.trim();
    if (!Name) { showToast('Vui lòng nhập tên khách hàng', 'warning'); return; }
    const id = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setManualCustomers(prev => [...prev, { id, MKH: MKH || '—', Name }]);
    updateAppendix(manualForm.appIdx, { selectedIds: [...appendices[manualForm.appIdx].selectedIds, id] });
    setManualForm(null);
  };

  const toggleAll = (appIdx: number) => {
    const a = appendices[appIdx];
    const filtered = getFiltered(a);
    const allSel = filtered.length > 0 && filtered.every(c => a.selectedIds.includes(c.id));
    const next = allSel
      ? a.selectedIds.filter(id => !filtered.some(c => c.id === id))
      : [...new Set([...a.selectedIds, ...filtered.map(c => c.id)])];
    updateAppendix(appIdx, { selectedIds: next });
  };

  /* ── open / close modal ── */
  const startAdd = () => {
    setEditingId(null);
    setNoticeDate(todayStr());
    setType('planned');
    setArea(effectiveAreas[0] || AREAS[0]);
    setReason('');
    setAddLegal('');
    setSlots([emptySlot()]);
    setAppendices([emptyAppendix()]);
    setManualCustomers([]);
    setManualForm(null);
    setIsModalOpen(true);
  };

  const startEdit = (n: PowerOutage) => {
    setEditingId(n.id);
    setNoticeDate(parseNoticeDateEdit(n.noticeDate));
    setType(n.type);
    setArea(n.area);
    setReason(n.reason || '');
    setAddLegal(n.addLegal || '');
    setSlots((n.slots || []).map(s => {
      const st = splitDT(s.startTime);
      const et = splitDT(s.endTime);
      return {
        startDate: st.date, startTime: st.time,
        endDate: et.date,   endTime: et.time,
        scope: s.scope || '',
        appendixIndex: s.appendixIndex ?? 0,
        areaText: s.areaText || '',
      };
    }));
    setAppendices((n.appendices || []).map(a => ({
      selectedIds: (a.customers || []).map(c => c.id),
      search: '',
    })));
    /* khôi phục snapshot khách hàng đã lưu (gồm cả khách hàng nhập tay trước đó) để hiển thị đúng khi sửa */
    const snapshot = new Map<string, OutageCustomer>();
    (n.appendices || []).forEach(a => (a.customers || []).forEach(c => snapshot.set(c.id, c)));
    /* Thông báo cũ lưu tên VIẾT HOA từ CSV — tra lại sang tên viết thường để
       sửa xong lưu lại là dữ liệu tự chuẩn hoá theo. */
    setManualCustomers(withLowNames(Array.from(snapshot.values()), lowNames));
    setManualForm(null);
    setIsModalOpen(true);
  };

  const closeModal = () => { setIsModalOpen(false); setEditingId(null); };
  const { track, requestClose, dialog: discardDialog } = useDiscardGuard(isModalOpen, closeModal);

  /* ── save ── */
  const saveNotice = async () => {
    if (isSaving) return;
    if (!area) { showToast('Vui lòng chọn khu vực', 'warning'); return; }
    if (slots.length === 0) { showToast('Cần ít nhất một khung giờ', 'warning'); return; }
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (new Date(joinDT(s.endDate, s.endTime)) <= new Date(joinDT(s.startDate, s.startTime))) {
        showToast(`Khung giờ ${i + 1}: thời gian cấp lại phải sau thời gian ngừng`, 'warning');
        return;
      }
    }
    // Văn bản gửi khách: thiếu một trong các mục này là in ra thông báo trống chỗ.
    const nth = (list: number[]) => (list.length ? ` ${list.join(', ')}` : '');
    const noScope = slots.flatMap((s, i) => (s.scope.trim() ? [] : [i + 1]));
    const noCustomer = appendices.flatMap((a, i) =>
      (allCustomers.some(c => a.selectedIds.includes(c.id)) ? [] : [i + 1]));
    const missing = [
      noScope.length ? `phạm vi ngừng điện (khung giờ${nth(noScope)})` : '',
      reason.trim() ? '' : 'lý do ngừng cấp điện',
      noCustomer.length ? `khách hàng (phụ lục${nth(noCustomer)})` : '',
    ].filter(Boolean);
    if (missing.length) { showToast(`Còn thiếu: ${missing.join('; ')}`, 'warning'); return; }
    setIsSaving(true);
    try {
      const outageSlots: OutageSlot[] = slots.map(s => ({
        startTime: joinDT(s.startDate, s.startTime),
        endTime:   joinDT(s.endDate, s.endTime),
        scope:     s.scope,
        appendixIndex: s.appendixIndex,
        // Chỉ lưu khi khác chữ mặc định — để đổi KCN thì cột tự theo KCN mới.
        ...(s.areaText.trim() && s.areaText.trim() !== defaultAreaText(area)
          ? { areaText: s.areaText.trim() } : {}),
      }));
      const outageAppendices: OutageAppendix[] = appendices.map(a => ({
        customers: allCustomers.filter(c => a.selectedIds.includes(c.id)),
      }));
      const data = {
        noticeDate: fmtNoticeDateSave(noticeDate),
        type, area, reason, addLegal,
        slots: outageSlots,
        appendices: outageAppendices,
      };
      if (editingId) await pb.collection('PowerOutage').update(editingId, data);
      else await pb.collection('PowerOutage').create(data);
      closeModal();
      loadNotices();
      showToast(editingId ? 'Đã cập nhật thông báo' : 'Đã tạo thông báo ngừng cấp điện', 'success');
    } catch (err: any) {
      showToast(`Lỗi khi lưu: ${err?.data?.message || err?.message || ''}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      title: 'Xóa thông báo?',
      message: 'Thao tác này không thể hoàn tác. Thông báo sẽ bị xóa vĩnh viễn.',
      confirmLabel: 'Xóa',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await pb.collection('PowerOutage').delete(id);
      loadNotices();
      showToast('Đã xóa thông báo', 'success');
    } catch {
      showToast('Lỗi khi xóa thông báo', 'error');
    }
  };

  const exportDocx = async (n: PowerOutage) => {
    setIsExporting(true);
    try {
      /* Tra tên viết thường ngay lúc xuất, KHÔNG dựa vào tên đã lưu trong phụ
         lục — nhờ vậy thông báo lưu từ trước cũng in ra tên đúng dạng. */
      const blob = await generateOutageDocx({
        ...n,
        appendices: (n.appendices || []).map(a => ({
          ...a,
          customers: withLowNames(a.customers || [], lowNames),
        })),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const firstSlot = n.slots?.[0];
      a.download = `TBCD_${n.area}_${firstSlot ? fmtDate(firstSlot.startTime).replace(/\//g, '-') : n.noticeDate}.docx`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export DOCX error:', err);
      showToast('Lỗi khi xuất file Word', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 bg-surface border border-[var(--border)] rounded outline-none focus:ring-2 focus:ring-accent text-sm';

  const appendixOptions = appendices.map((_, i) => ({
    value: String(i),
    label: `Phụ lục ${String(i + 1).padStart(2, '0')}`,
  }));

  /* ── filtered + stats ── */
  const filteredNotices = React.useMemo(() => {
    if (!filterMonth) return notices;
    return notices.filter(n => {
      // match against noticeDate text "Ngày D tháng M năm YYYY"
      const match = n.noticeDate?.match(/tháng\s+(\d+)\s+năm\s+(\d+)/);
      if (match) {
        const [, m, y] = match;
        return `${y}-${p2(Number(m))}` === filterMonth;
      }
      // fallback: match against first slot startTime
      const st = n.slots?.[0]?.startTime;
      if (st) return st.startsWith(filterMonth.replace('-', '-').substring(0, 7) + '-') || st.substring(0, 7) === filterMonth;
      return false;
    });
  }, [notices, filterMonth]);

  const stats = React.useMemo(() => {
    const list = filteredNotices;
    return {
      total:     list.length,
      planned:   list.filter(n => n.type === 'planned').length,
      emergency: list.filter(n => n.type === 'emergency').length,
      totalKH:   list.reduce((s, n) => s + (n.appendices || []).reduce((a, ap) => a + (ap.customers?.length || 0), 0), 0),
    };
  }, [filteredNotices]);

  return (
    <div className="space-y-8 relative">
      {confirmDialog}
      {discardDialog}

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-ink">Thông báo ngừng cấp điện</h2>
          <p className="text-soft text-sm mt-1">Soạn, lưu và phát hành thông báo ngừng cấp điện tới khách hàng</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <MonthPicker value={filterMonth} onChange={setFilterMonth} className="min-w-[150px]" />
          <Select value={filterArea} onChange={setFilterArea}
            options={[{ value: '', label: 'Tất cả khu vực' }, ...effectiveAreas.map((a: string) => ({ value: a, label: a }))]}
            className="min-w-[160px]" />
          <button onClick={startAdd}
            className="vl-btn vl-btn-primary flex-1 md:flex-none px-6 py-2.5 font-medium text-[13px] flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition-all active:scale-95">
            <Plus className="w-5 h-5" /> Thêm thông báo
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Tổng thông báo', value: stats.total, color: 'bg-blue-600', light: 'bg-accent-soft text-blue-700', icon: ZapOff },
          { label: 'Theo kế hoạch', value: stats.planned, color: 'bg-accent', light: 'bg-indigo-50 text-indigo-700', icon: CalendarClock },
          { label: 'Khẩn cấp', value: stats.emergency, color: 'bg-red-500', light: 'bg-[var(--danger-soft)] text-bad', icon: AlertTriangle },
          { label: 'Khách hàng', value: stats.totalKH, color: 'bg-emerald-500', light: 'bg-[var(--success-soft)] text-ok', icon: Users },
        ].map(({ label, value, light, icon: Icon }) => (
          <div key={label} className="vl-card px-5 py-4 flex items-center gap-4">
            <div className={`p-2.5 rounded-xl ${light}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-ink leading-none">{value}</div>
              <div className="text-xs text-soft mt-0.5">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* List */}
      {isLoading ? (
        <div className="vl-card flex flex-col items-center justify-center p-20 text-faint">
          <RefreshCw className="w-10 h-10 animate-spin mb-4" />
          <p className="text-sm">Đang tải thông báo...</p>
        </div>
      ) : filteredNotices.length === 0 ? (
        <div className="vl-card flex flex-col items-center justify-center p-20 text-faint">
          <ZapOff className="w-16 h-16 opacity-20 mb-4" />
          <p className="text-sm font-semibold">Không có thông báo nào trong khoảng thời gian này</p>
        </div>
      ) : (
        <div className="vl-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="vl-table w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="px-6 py-4 text-[11px] font-bold text-faint uppercase tracking-widest">Ngày TB</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-faint uppercase tracking-widest">Loại</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-faint uppercase tracking-widest">Khung giờ đầu</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-faint uppercase tracking-widest">Khu vực</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-faint uppercase tracking-widest text-center">Khung / Phụ lục / KH</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-faint uppercase tracking-widest text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredNotices.map(n => {
                  const first = n.slots?.[0];
                  const totalKH = (n.appendices || []).reduce((acc, a) => acc + (a.customers?.length || 0), 0);
                  return (
                    <tr key={n.id} className="hover:bg-accent-soft transition-colors">
                      <td className="px-6 py-4 text-sm font-semibold text-dim whitespace-nowrap">{n.noticeDate || '---'}</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold ${n.type === 'emergency' ? 'vl-badge-danger' : 'vl-badge-primary'}`}>
                          {n.type === 'emergency' ? <AlertTriangle className="w-3.5 h-3.5" /> : <CalendarClock className="w-3.5 h-3.5" />}
                          {TYPE_LABEL[n.type]}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-dim whitespace-nowrap">
                        {first ? (
                          <>
                            <div className="font-semibold text-dim">{fmtFull(first.startTime)}</div>
                            <div className="text-faint">→ {fmtFull(first.endTime)}</div>
                          </>
                        ) : '---'}
                      </td>
                      <td className="px-6 py-4 text-xs">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-accent-soft text-blue-600 rounded-full font-bold text-[11px] uppercase tracking-wide">
                          <MapPin className="w-3 h-3" /> {n.area}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="flex flex-col items-center gap-0.5 text-xs text-soft">
                          <span className="font-bold">{(n.slots || []).length} khung</span>
                          <span>{(n.appendices || []).length} phụ lục</span>
                          <span className="inline-flex items-center gap-1 text-faint">
                            <Users className="w-3 h-3" />{totalKH} KH
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => exportDocx(n)} disabled={isExporting}
                            className="p-2 hover:bg-subtle hover:text-blue-600 text-faint rounded border border-[var(--border)] transition-all disabled:opacity-75"
                            title="Tải file Word"><Download className="w-4 h-4" /></button>
                          <button onClick={() => startEdit(n)}
                            className="p-2 hover:bg-subtle hover:text-blue-600 text-faint rounded border border-[var(--border)] transition-all"
                            title="Chỉnh sửa"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDelete(n.id)}
                            className="p-2 hover:bg-subtle hover:text-red-500 text-faint rounded border border-[var(--border)] transition-all"
                            title="Xóa"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => void requestClose()} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-5xl max-h-[96vh] bg-surface rounded-lg shadow-2xl overflow-hidden flex flex-col">

              {/* Modal header */}
              <div className="px-6 py-5 border-b border-[var(--border)] flex items-center justify-between bg-subtle/50 shrink-0">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-600 rounded-2xl shadow-lg shadow-blue-600/20">
                    <ZapOff className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-ink">{editingId ? 'Sửa thông báo' : 'Thêm thông báo ngừng cấp điện'}</h3>
                    <p className="text-soft text-xs mt-0.5">Điền thông tin, phân khung giờ và chọn khách hàng theo phụ lục</p>
                  </div>
                </div>
                <button aria-label="Đóng" onClick={() => void requestClose()} className="p-2 hover:bg-subtle rounded transition-colors">
                  <X className="w-6 h-6 text-faint" />
                </button>
              </div>

              {/* Modal body */}
              <div className="flex-1 overflow-y-auto bg-subtle p-4 space-y-4" {...track}>

                {/* KCN + Ngày TB */}
                <div className="mx-auto max-w-3xl grid grid-cols-2 gap-4">
                  <div className="flex items-center gap-3">
                    <label className="text-[11px] font-bold text-soft uppercase shrink-0">Khu vực</label>
                    <Select value={area} onChange={setArea}
                      options={effectiveAreas.map((a: string) => ({ value: a, label: a }))}
                      placeholder="Chọn khu vực" />
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="text-[11px] font-bold text-soft uppercase shrink-0">Ngày TB</label>
                    <DatePicker value={noticeDate} onChange={setNoticeDate} />
                  </div>
                </div>

                {/* ── Tờ văn bản ── */}
                <div className="bg-surface shadow rounded-sm mx-auto max-w-3xl px-12 py-8 space-y-3 text-[13px] leading-relaxed" style={{ fontFamily: 'Times New Roman, serif' }}>

                  {/* Tiêu đề */}
                  <div className="text-center space-y-1">
                    <div className="font-bold text-base uppercase tracking-wide">THÔNG BÁO</div>
                    <div className="font-bold uppercase text-[13px]">
                      TẠM NGỪNG CẤP ĐIỆN {type === 'planned' ? 'THEO KẾ HOẠCH' : 'KHẨN CẤP'}
                    </div>
                    <div className="flex justify-center gap-2 pt-1">
                      {(['emergency', 'planned'] as const).map(t => (
                        <button key={t} type="button" onClick={() => setType(t)}
                          className={`flex items-center gap-1 text-[11px] px-3 py-1 rounded border font-bold transition-all ${type === t
                            ? t === 'emergency' ? 'bg-[var(--danger-soft)] border-red-300 text-bad' : 'bg-accent-soft border-blue-300 text-blue-600'
                            : 'border-[var(--border)] text-faint hover:border-[var(--border-strong)]'}`}>
                          {t === 'emergency' ? <AlertTriangle className="w-3 h-3" /> : <CalendarClock className="w-3 h-3" />}
                          {TYPE_LABEL[t]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="text-center font-bold italic text-[13px] pt-1">Kính gửi: Quý khách hàng</div>

                  {/* Căn cứ */}
                  <div className="space-y-0.5 text-[12px]">
                    <div>- Căn cứ Khoản 2 điều 49 của Luật điện lực 2024, số 61/2024/QH15 ngày 30/11/2024;</div>
                    <div>- Căn cứ Thông tư số 04/2025/TT-BCT ngày 01 tháng 02 năm 2025 của Bộ Công Thương;</div>
                    <div className="flex items-start gap-1">
                      <span className="shrink-0 mt-1">-</span>
                      <textarea value={addLegal} onChange={e => setAddLegal(e.target.value)}
                        placeholder="Căn cứ bổ sung (để trống để bỏ dòng này)" rows={2}
                        className="flex-1 border border-dashed border-blue-300 bg-accent-soft/40 px-2 py-1 text-[12px] outline-none focus:border-blue-500 rounded-sm placeholder:text-faint placeholder:italic resize-none" />
                    </div>
                    <div>- Căn cứ Hợp đồng mua bán điện đã ký kết.</div>
                  </div>

                  <div className="text-[12px] text-justify indent-6">
                    Công ty CP Mua bán điện Gelex tạm ngừng cấp điện cho Quý khách hàng tại điểm mua điện TBA cấp điện, cụ thể:
                  </div>

                  {/* ── Bảng khung giờ ── */}
                  <table className="w-full border border-black border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th className="border border-black px-2 py-2 text-center font-bold w-[6%]">STT</th>
                        <th className="border border-black px-2 py-2 text-center font-bold w-[40%]">Thời gian</th>
                        <th className="border border-black px-2 py-2 text-center font-bold w-[18%]">Khu vực</th>
                        <th className="border border-black px-2 py-2 text-center font-bold w-[27%]">Phạm vi</th>
                        <th className="border border-black px-1 py-2 w-[20px]"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {slots.map((s, i) => (
                        <tr key={i} className="align-top">
                          <td className="border border-black px-2 py-3 text-center font-bold">{i + 1}</td>
                          <td className="border border-black px-2 py-3">
                            <div className="space-y-2">
                              <div>
                                <div className="text-[11px] font-bold text-faint uppercase mb-1">Bắt đầu ngừng</div>
                                <div className="flex items-center gap-1.5">
                                  <DatePicker value={s.startDate} onChange={v => updateSlot(i, { startDate: v })} />
                                  <TimePicker value={s.startTime} onChange={v => updateSlot(i, { startTime: v })} />
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-bold text-faint uppercase mb-1">Cấp điện trở lại</div>
                                <div className="flex items-center gap-1.5">
                                  <DatePicker value={s.endDate} onChange={v => updateSlot(i, { endDate: v })} />
                                  <TimePicker value={s.endTime} onChange={v => updateSlot(i, { endTime: v })} />
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="border border-black px-2 py-3 align-middle">
                            {/* Sửa được (17/11/2026); xoá hết chữ = quay về chữ mặc định của KCN. */}
                            <textarea value={s.areaText || defaultAreaText(area)}
                              onChange={e => updateSlot(i, { areaText: e.target.value })}
                              placeholder="Khu vực..." rows={4}
                              className="w-full text-center text-[12px] font-medium bg-accent-soft/40 border border-dashed border-blue-200 rounded outline-none resize-none focus:border-blue-400 p-1.5 placeholder:text-faint placeholder:italic" />
                          </td>
                          <td className="border border-black px-2 py-3">
                            <div className="space-y-1.5">
                              <textarea value={s.scope} onChange={e => updateSlot(i, { scope: e.target.value })}
                                placeholder="Phạm vi..." rows={4}
                                className="w-full text-[12px] bg-accent-soft/40 border border-dashed border-blue-200 rounded outline-none resize-none focus:border-blue-400 p-1.5 placeholder:text-faint placeholder:italic" />
                              <Select
                                value={String(s.appendixIndex)}
                                onChange={v => updateSlot(i, { appendixIndex: Number(v) })}
                                options={appendixOptions} />
                            </div>
                          </td>
                          <td className="border border-black px-1 py-3 text-center align-top">
                            {slots.length > 1 && (
                              <button type="button" onClick={() => removeSlot(i)}
                                className="p-1 text-faint hover:text-red-500 transition-colors mt-1">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button type="button" onClick={addSlot}
                    className="flex items-center gap-2 text-[12px] text-blue-600 hover:text-blue-700 font-bold transition-colors">
                    <Plus className="w-4 h-4" /> Thêm khung giờ
                  </button>

                  {/* Lý do */}
                  <div className="text-[12px] space-y-1">
                    <span className="font-bold">Lý do ngừng cấp điện:</span>
                    <textarea value={reason} onChange={e => setReason(e.target.value)}
                      placeholder="Nhập lý do..." rows={3}
                      className="w-full border border-dashed border-blue-300 bg-accent-soft/40 px-2 py-1 text-[12px] outline-none focus:border-blue-500 rounded-sm placeholder:text-faint placeholder:italic resize-none" />
                  </div>
                </div>

                {/* ── Phụ lục cards ── */}
                {appendices.map((app, ai) => {
                  const filtered = getFiltered(app);
                  const allSel = filtered.length > 0 && filtered.every(c => app.selectedIds.includes(c.id));
                  const refSlots = slots
                    .map((s, si) => s.appendixIndex === ai ? si + 1 : null)
                    .filter((x): x is number => x !== null);

                  return (
                    <div key={ai} className="bg-surface shadow rounded-sm mx-auto max-w-3xl px-12 py-6 space-y-3" style={{ fontFamily: 'Times New Roman, serif' }}>
                      {/* Header */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <BookOpen className="w-4 h-4 text-blue-500 shrink-0" />
                          <span className="text-[13px] font-bold uppercase">
                            Phụ lục {String(ai + 1).padStart(2, '0')}: Danh sách khách hàng
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {refSlots.length > 0 && (
                            <span className="text-[11px] text-faint italic">
                              Khung giờ: {refSlots.join(', ')}
                            </span>
                          )}
                          <span className="text-xs font-bold text-blue-600 bg-accent-soft px-2 py-0.5 rounded-full">
                            {app.selectedIds.length} KH
                          </span>
                          {appendices.length > 1 && (
                            <button type="button" onClick={() => removeAppendix(ai)}
                              className="p-1 text-faint hover:text-red-500 transition-colors"
                              title="Xóa phụ lục">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Search + toggle all */}
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
                          <input type="text" value={app.search}
                            onChange={e => updateAppendix(ai, { search: e.target.value })}
                            placeholder="Tìm theo tên hoặc mã khách hàng..."
                            className={`${inputCls} pl-9`} />
                        </div>
                        <button type="button" onClick={() => toggleAll(ai)} disabled={filtered.length === 0}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-[var(--border)] text-dim rounded text-xs font-bold hover:bg-subtle transition-all disabled:opacity-75 shrink-0">
                          {allSel ? <Square className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                          {allSel ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                        </button>
                        <button type="button"
                          onClick={() => setManualForm(manualForm?.appIdx === ai ? null : { appIdx: ai, MKH: '', Name: '' })}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-[var(--border)] text-blue-600 rounded text-xs font-bold hover:bg-accent-soft transition-all shrink-0">
                          <UserPlus className="w-3.5 h-3.5" /> Thêm KH ngoài danh sách
                        </button>
                      </div>

                      {/* Form thêm khách hàng ngoài danh sách */}
                      {manualForm?.appIdx === ai && (
                        <div className="flex items-center gap-2 bg-accent-soft/60 border border-dashed border-blue-300 rounded p-2.5">
                          <input type="text" placeholder="Mã KH (tùy chọn)" value={manualForm.MKH}
                            onChange={e => setManualForm({ ...manualForm, MKH: e.target.value })}
                            className="w-32 px-2 py-1.5 bg-surface border border-[var(--border)] rounded outline-none focus:ring-2 focus:ring-accent text-sm" />
                          <input type="text" placeholder="Tên khách hàng" value={manualForm.Name}
                            onChange={e => setManualForm({ ...manualForm, Name: e.target.value })}
                            className="flex-1 px-2 py-1.5 bg-surface border border-[var(--border)] rounded outline-none focus:ring-2 focus:ring-accent text-sm" autoFocus />
                          <button type="button" onClick={addManualCustomer}
                            className="vl-btn vl-btn-primary vl-btn-sm">Thêm</button>
                          <button type="button" onClick={() => setManualForm(null)}
                            className="p-1.5 text-faint hover:bg-subtle rounded"><X className="w-4 h-4" /></button>
                        </div>
                      )}

                      {/* Customer list */}
                      <div className="border border-[var(--border)] rounded max-h-52 overflow-y-auto divide-y divide-[var(--border)]">
                        {loadingCustomers ? (
                          <div className="flex items-center justify-center gap-2 p-6 text-faint text-sm">
                            <RefreshCw className="w-4 h-4 animate-spin" /> Đang tải khách hàng...
                          </div>
                        ) : filtered.length === 0 ? (
                          <div className="p-6 text-center text-faint text-sm italic">
                            {area ? 'Không có khách hàng phù hợp' : 'Vui lòng chọn khu vực trước'}
                          </div>
                        ) : (
                          filtered.map(c => {
                            const checked = app.selectedIds.includes(c.id);
                            return (
                              <label key={c.id} className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${checked ? 'bg-accent-soft/50' : 'hover:bg-subtle'}`}>
                                <input type="checkbox" checked={checked}
                                  onChange={() => toggleCustomer(ai, c.id)}
                                  className="w-4 h-4 rounded border-[var(--border-strong)] text-blue-600" />
                                <span className="text-xs font-bold text-faint w-24 shrink-0">{c.MKH}</span>
                                <span className="text-sm text-dim font-medium">{c.Name}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Add appendix button */}
                <div className="mx-auto max-w-3xl">
                  <button type="button" onClick={addAppendix}
                    className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-[var(--border-strong)] text-soft hover:border-blue-400 hover:text-blue-600 rounded-sm text-[13px] font-bold transition-colors">
                    <Plus className="w-4 h-4" /> Thêm phụ lục
                  </button>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-[var(--border)] flex justify-end gap-3 bg-subtle/50 shrink-0">
                <button onClick={() => void requestClose()} disabled={isSaving}
                  className="vl-btn vl-btn-secondary px-6 py-2.5 font-bold disabled:opacity-75">
                  Hủy bỏ
                </button>
                <button onClick={saveNotice} disabled={isSaving}
                  className="vl-btn vl-btn-primary px-6 py-2.5 font-bold shadow-lg shadow-blue-600/20 disabled:opacity-75 flex items-center gap-2">
                  {isSaving ? (<><RefreshCw className="w-5 h-5 animate-spin" /> Đang lưu...</>) : 'Lưu thông báo'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
