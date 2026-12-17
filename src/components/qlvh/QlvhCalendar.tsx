/**
 * Tab "Lịch" của QLVH (mục 2.3 + 2.4 plan, 30/11/2026).
 *
 * Bố cục HAI CỘT (user yêu cầu 30/11/2026 — không dùng panel trượt đè):
 *   trái  = lịch tháng (`ui/MonthCalendar`)
 *   phải  = cột chi tiết, hai chế độ:
 *           · NGÀY đang chọn: danh sách mốc trong ngày (+ "Sắp tới" nếu trống)
 *           · HỢP ĐỒNG đang chọn: chi tiết (`ContractDetailBody`), có nút quay lại
 * Màn hẹp (< xl) cột chi tiết xuống dưới lịch.
 *
 * Hai loại mốc — đúng quy ước "hai trục" của qlvhRules:
 *   VÍ   = hạn thanh toán một đợt (màu theo trạng thái thu)
 *   LỊCH = ngày hết hiệu lực hợp đồng đang hiệu lực
 * Hợp đồng dự thảo không lên lịch (chưa có nghĩa vụ thu).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Building2, CalendarClock, CalendarX2, ChevronLeft, ChevronRight, Filter,
  RefreshCw, Wallet,
} from 'lucide-react';
import { Select } from '../ui/Select';
import { EmptyState, StatTile } from '../ui/dashboard';
import { MonthCalendar, type CalendarEvent, type CalendarTone } from '../ui/MonthCalendar';
import { SideSheet } from '../ui/SideSheet';
import { SentFlags } from './SentFlags';
import { ContractBadges, ContractDetailBody } from './ContractSheet';
import { toast as notify } from '../../lib/toast';
import { useScopeAreas, type Scope } from '../../lib/scope';
import { money } from '../../lib/format';
import {
  STATUS_BADGE, STATUS_LABEL, VALIDITY_BADGE, contractValidity, dayOf, fetchContracts, isDraft,
  bbntSent, dnttSent, paymentDisplay, paymentStatus, remainingOf, todayStr, validityText, withVat,
  type ContractWithSchedule, type PaymentStatus,
} from '../../lib/qlvh';

const WIDE_QUERY = '(min-width: 1280px)';

/** true khi màn đủ rộng cho bố cục 2 cột; tự cập nhật khi đổi cỡ cửa sổ. */
function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof window === 'undefined' || window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

const TONE: Record<PaymentStatus, CalendarTone> = {
  qua_han: 'danger', thu_thieu: 'warning', sap_den_han: 'warning', chua_den_han: 'info', da_thu: 'success',
};

type Kind = 'all' | 'pay' | 'validity';
const KIND_OPTIONS = [
  { value: 'all',      label: 'Tất cả mốc' },
  { value: 'pay',      label: 'Hạn thanh toán' },
  { value: 'validity', label: 'Hết hiệu lực' },
];

interface Ev extends CalendarEvent {
  kind: 'pay' | 'validity';
  row: ContractWithSchedule;
  paymentId?: string;
  /** Tiền SAU THUẾ của đợt (mốc thanh toán). */
  amount: number;
  status?: PaymentStatus;
  seq?: number;
}

const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const dateVN = (d: string) => { const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };
const longDate = (d: string) => `${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]}, ${dateVN(d)}`;

/** Tiền gọn cho ô lịch: 21,6tr · 1,2 tỷ. */
const shortMoney = (v: number) =>
  v >= 1e9 ? `${(v / 1e9).toFixed(1).replace('.', ',')} tỷ`
    : v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')}tr`
      : v > 0 ? `${Math.round(v / 1e3)}k` : '';

/** Một dòng mốc trong cột chi tiết. */
function EventCard({ e, onOpen }: { e: Ev; onOpen: () => void }) {
  const c = e.row.contract;
  return (
    <button type="button" onClick={onOpen}
      className="w-full text-left vl-card p-3 hover:ring-2 hover:ring-accent/40 transition-shadow flex gap-3">
      <span className={`vl-badge-${e.tone} shrink-0 w-8 h-8 rounded-lg flex items-center justify-center`}>
        {e.kind === 'pay' ? <Wallet className="w-4 h-4" /> : <CalendarX2 className="w-4 h-4" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold text-ink truncate">{e.row.customerName}</span>
        <span className="block text-[11px] text-faint font-mono truncate">
          {e.row.customerCode && `${e.row.customerCode} · `}{c.contract_no}
        </span>
        <span className="mt-1.5 flex items-center gap-1.5 flex-wrap">
          {e.kind === 'pay' && e.status ? (
            <>
              <span className="text-xs font-semibold text-ink">Đợt {e.seq} · {money(e.amount)}đ</span>
              {(() => {
                const p = e.row.payments.find(x => x.id === e.paymentId);
                const d = p ? paymentDisplay(p, dnttSent(e.row, p.id)) : null;
                return d ? <span className={d.badge}>{d.label}</span>
                  : <span className={STATUS_BADGE[e.status]}>{STATUS_LABEL[e.status]}</span>;
              })()}
              {e.paymentId && <SentFlags row={e.row} paymentId={e.paymentId} hideEmpty />}
            </>
          ) : (
            <span className={VALIDITY_BADGE[contractValidity(c.effective_to)]}>
              <CalendarX2 className="w-3 h-3" />{validityText(c.effective_to)}
            </span>
          )}
        </span>
      </span>
      <ChevronRight className="w-4 h-4 text-faint self-center shrink-0" />
    </button>
  );
}

/** Yêu cầu mở sẵn một hợp đồng khi vào tab (từ Tổng hợp / Danh sách). */
export interface CalendarFocus {
  contractId: string;
  paymentId?: string;
  /** Đổi mỗi lần bấm — bấm lại cùng hợp đồng vẫn mở lại. */
  nonce: number;
}

export default function QlvhCalendar({ scope, focus }: { scope: Scope; focus?: CalendarFocus }) {
  const { areas, canPickArea, allLabel } = useScopeAreas(scope);
  const today = todayStr();
  const [rows, setRows] = useState<ContractWithSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [area, setArea] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selDate, setSelDate] = useState(today);
  /** Mốc đang mở chi tiết (null = đang xem danh sách của ngày). */
  const [selEvent, setSelEvent] = useState<Ev | null>(null);
  /** Đủ chỗ cho 2 cột (≥ xl = 1280px). Hẹp hơn (máy tính bảng, điện thoại):
   *  chi tiết mở bằng PANEL TRƯỢT — user chốt 30/11/2026. */
  const wide = useWide();
  /** Màn hẹp: panel trượt đang mở (bấm ngày hoặc mốc mới mở). */
  const [narrowOpen, setNarrowOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchContracts()
      .then(d => { if (alive) setRows(d); })
      .catch(err => { if (alive) notify.error(`Không tải được hợp đồng: ${err.message}`); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const visible = useMemo(
    () => rows.filter(r => !isDraft(r.contract)
      && (areas.length === 0 || areas.includes(r.zoneName)) && (!area || r.zoneName === area)),
    [rows, areas, area],
  );

  const allEvents = useMemo<Ev[]>(() => {
    const out: Ev[] = [];
    for (const r of visible) {
      /* Ô lịch chỉ rộng ~50–100px: dùng phần SỐ của MKH ("KCNYM-043" → "043");
         tiền tố KCN đã thấy ở bộ lọc/chú thích, tên đầy đủ ở tooltip + cột phải. */
      const who = r.customerCode ? r.customerCode.split('-').pop()! : r.customerName.slice(0, 12);
      const rate = r.contract.vat_rate || 0;
      for (const p of r.payments) {
        const d = dayOf(p.due_date);
        if (!d) continue;
        const st = paymentStatus(p, today);
        const amount = withVat(p.amount_due, rate);
        /* Cờ đã gửi (chỉ hiện — user 17/12/2026): ĐNTT đã gửi mà chưa thu ⇒ "Chờ thanh toán". */
        const dn = dnttSent(r, p.id), bb = bbntSent(r, p.id);
        const flags = [dn && 'ĐNTT', bb && 'BBNT'].filter(Boolean).join(' + ');
        out.push({
          id: `p-${p.id}`, kind: 'pay', row: r, paymentId: p.id, date: d, tone: dn && st !== 'da_thu' && st !== 'qua_han' ? 'primary' : TONE[st], icon: Wallet,
          amount, status: st, seq: p.seq,
          /* Ô lịch hẹp: nhãn ngắn "MKH Đ1", đầy đủ ở chú thích + cột chi tiết. */
          label: `${who} Đ${p.seq}${dn ? ' ✉' : ''}${bb ? ' ✓' : ''}`,
          title: `${r.customerCode ? `${r.customerCode} · ` : ''}${r.customerName} — ${r.contract.contract_no}\nĐợt ${p.seq}: ${money(amount)}đ · ${paymentDisplay(p, dn, today).label}${flags ? `\nĐã gửi: ${flags}` : ''}`,
        });
      }
      const to = dayOf(r.contract.effective_to);
      if (to && r.contract.status_manual === 'dang_hieu_luc') {
        const v = contractValidity(to, today);
        out.push({
          id: `v-${r.contract.id}`, kind: 'validity', row: r, date: to, icon: CalendarX2, amount: 0,
          tone: v === 'het_hieu_luc' ? 'danger' : v === 'sap_het_hieu_luc' ? 'warning' : 'neutral',
          label: `${who} hết HL`,
          title: `${r.customerName} — ${r.contract.contract_no}\nHết hiệu lực ${dateVN(to)}`,
        });
      }
    }
    /* Trong một ngày: quá hạn/khẩn lên trước. */
    const rank: Record<CalendarTone, number> = { danger: 0, warning: 1, primary: 2, info: 3, neutral: 4, success: 5 };
    return out.sort((a, b) => a.date.localeCompare(b.date) || rank[a.tone] - rank[b.tone]);
  }, [visible, today]);

  const events = useMemo(
    () => (kind === 'all' ? allEvents : allEvents.filter(e => e.kind === kind)),
    [allEvents, kind],
  );

  /* Số liệu tháng đang xem — tiền SAU THUẾ. */
  const stats = useMemo(() => {
    const s = { due: 0, dueN: 0, paid: 0, open: 0, overdue: 0, overdueN: 0, expiring: 0 };
    for (const e of allEvents) {
      if (!e.date.startsWith(month)) continue;
      if (e.kind === 'validity') { s.expiring++; continue; }
      s.dueN++; s.due += e.amount;
      const p = e.row.payments.find(x => x.id === e.paymentId)!;
      if (remainingOf(p) > 0) s.open += e.amount; else s.paid += e.amount;
      if (e.status === 'qua_han') { s.overdue += e.amount; s.overdueN++; }
    }
    return s;
  }, [allEvents, month]);

  const dayEvents = useMemo(() => events.filter(e => e.date === selDate), [events, selDate]);
  const dayTotal = dayEvents.reduce((s, e) => s + e.amount, 0);
  const upcoming = useMemo(
    () => (dayEvents.length > 0 ? [] : events.filter(e => e.date > selDate && !(e.kind === 'pay' && e.status === 'da_thu')).slice(0, 6)),
    [events, dayEvents, selDate],
  );

  /* Dữ liệu tải lại / đổi lọc thì mốc đang mở có thể không còn — quay về danh sách ngày. */
  useEffect(() => {
    if (selEvent && !events.some(e => e.id === selEvent.id)) setSelEvent(null);
  }, [events, selEvent]);

  /*
   * Mở từ màn khác (bấm số hợp đồng ở Tổng hợp / Danh sách). Mốc được chọn:
   *   1. đúng đợt vừa bấm (`paymentId`), nếu có;
   *   2. không thì đợt CHƯA THU đến hạn sớm nhất — thứ người bấm thường cần;
   *   3. không thì mốc hết hiệu lực; 4. không thì mốc bất kỳ của hợp đồng.
   * Bỏ lọc KCN / loại mốc trước để mốc chắc chắn hiện. Mỗi `nonce` xử lý MỘT lần.
   */
  const handledFocus = useRef(0);
  useEffect(() => {
    if (!focus || loading || handledFocus.current === focus.nonce) return;
    if (area || kind !== 'all') { setArea(''); setKind('all'); return; }  // render lại rồi xử lý
    handledFocus.current = focus.nonce;

    const mine = allEvents.filter(e => e.row.contract.id === focus.contractId);
    const target = (focus.paymentId && mine.find(e => e.paymentId === focus.paymentId))
      || mine.find(e => e.kind === 'pay' && e.status !== 'da_thu')
      || mine.find(e => e.kind === 'validity')
      || mine[0];
    if (!target) {
      const r = rows.find(x => x.contract.id === focus.contractId);
      notify.info(r && isDraft(r.contract)
        ? 'Hợp đồng dự thảo chưa có mốc trên lịch.'
        : 'Hợp đồng này chưa có mốc nào trên lịch (chưa có đợt thanh toán / ngày hết hiệu lực).');
      return;
    }
    setMonth(target.date.slice(0, 7));
    setSelDate(target.date);
    setSelEvent(target);
    setNarrowOpen(true);
  }, [focus, loading, allEvents, area, kind, rows]);

  const areaOptions = useMemo(
    () => [{ value: '', label: allLabel }, ...areas.map(a => ({ value: a, label: a }))],
    [areas, allLabel],
  );

  /**
   * Cùng MỘT nội dung chi tiết, hai cái vỏ: màn rộng = cột phải dính khi cuộn;
   * màn hẹp = panel trượt. Gọi như HÀM (không phải component) để React không
   * dựng lại cây con mỗi lần render — dựng lại là Phụ lục 01 tải lại liên tục.
   */
  const wrapPanel = (content: React.ReactNode) => wide ? (
    <aside className="vl-card overflow-hidden sticky top-4 max-h-[calc(100vh-2rem)] flex flex-col">{content}</aside>
  ) : (
    <SideSheet open={narrowOpen} width={520}
      onClose={() => { setNarrowOpen(false); setSelEvent(null); }}
      title={selEvent ? 'Chi tiết hợp đồng' : 'Mốc trong ngày'}>
      <div className="flex flex-col">{content}</div>
    </SideSheet>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-faint gap-2">
        <RefreshCw className="w-5 h-5 animate-spin" /> Đang tải hợp đồng…
      </div>
    );
  }

  const [, mm, yy] = [0, month.slice(5), month.slice(0, 4)];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-ink">Lịch thanh toán & hiệu lực</h2>
          <p className="text-sm text-faint mt-1">Chọn một ngày để xem các mốc; chọn một mốc để xem chi tiết hợp đồng.</p>
        </div>
        {canPickArea && (
          <Select value={area} onChange={setArea} options={areaOptions} icon={Building2} className="sm:w-[240px]" />
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatTile label={`Phải thu tháng ${mm}/${yy}`} value={money(stats.due)} unit="đ" icon={CalendarClock}
          sub={`${stats.dueN} đợt · số sau thuế`} />
        <StatTile label="Đã thu" value={money(stats.paid)} unit="đ" icon={Wallet} tone="ok"
          sub={stats.due > 0 ? `${Math.round((stats.paid / stats.due) * 100)}% kế hoạch tháng` : '—'} subTone="ok" />
        <StatTile label="Quá hạn trong tháng" value={money(stats.overdue)} unit="đ" icon={AlertTriangle}
          tone={stats.overdueN > 0 ? 'bad' : 'ok'} sub={stats.overdueN > 0 ? `${stats.overdueN} đợt chưa thu` : 'Không có'}
          subTone={stats.overdueN > 0 ? 'bad' : 'ok'} />
        <StatTile label="Hết hiệu lực trong tháng" value={stats.expiring} unit="hợp đồng" icon={CalendarX2}
          tone={stats.expiring > 0 ? 'warn' : 'ok'} sub={stats.expiring > 0 ? 'Chuẩn bị tái ký / thanh lý' : 'Không có'} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* ------------------------------ Cột trái: lịch */}
        <MonthCalendar
          month={month} onMonthChange={setMonth} events={events} today={today}
          selectedDate={selDate}
          onSelectDate={d => { setSelDate(d); setSelEvent(null); setNarrowOpen(true); }}
          onEventClick={e => { setSelEvent(e as Ev); setNarrowOpen(true); }}
          subtitle={`${stats.dueN} đợt thanh toán · ${stats.expiring} hợp đồng hết hiệu lực`}
          dayMeta={(_, list) => shortMoney(list.reduce((s, e) => s + (e as Ev).amount, 0))}
          toolbar={
            <Select value={kind} onChange={v => setKind(v as Kind)} options={KIND_OPTIONS}
              icon={Filter} className="w-[180px]" />
          }
          legend={<>
            <span className="font-semibold text-faint uppercase tracking-wider">Chú giải</span>
            <span className="inline-flex items-center gap-1.5"><span className="vl-badge-danger w-3 h-3 rounded-sm" />Quá hạn</span>
            <span className="inline-flex items-center gap-1.5"><span className="vl-badge-warning w-3 h-3 rounded-sm" />Sắp đến hạn / sắp hết HL</span>
            <span className="inline-flex items-center gap-1.5"><span className="vl-badge-info w-3 h-3 rounded-sm" />Chưa đến hạn</span>
            <span className="inline-flex items-center gap-1.5"><span className="vl-badge-success w-3 h-3 rounded-sm" />Đã thu</span>
            <span className="inline-flex items-center gap-1.5"><Wallet className="w-3 h-3" />hạn thanh toán</span>
            <span className="inline-flex items-center gap-1.5"><CalendarX2 className="w-3 h-3" />hết hiệu lực</span>
            <span className="hidden sm:inline ml-auto text-faint">Số góc ô = tổng phải thu trong ngày (sau thuế)</span>
          </>}
        />

        {/* ------------------------------ Cột phải: chi tiết */}
        {wrapPanel(<>
          {selEvent ? (
            <>
              <div className="px-4 py-3 border-b border-[var(--border)] space-y-2">
                <button type="button" onClick={() => setSelEvent(null)} className="vl-btn vl-btn-secondary vl-btn-sm">
                  <ChevronLeft className="w-3.5 h-3.5" /> {longDate(selDate)}
                </button>
                <div>
                  <div className="font-mono font-bold text-ink">{selEvent.row.contract.contract_no}</div>
                  <div className="text-xs text-faint mt-0.5">
                    {selEvent.row.customerCode && `${selEvent.row.customerCode} · `}{selEvent.row.customerName}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap"><ContractBadges row={selEvent.row} /></div>
              </div>
              <div className="overflow-y-auto">
                <ContractDetailBody row={selEvent.row} compact highlightPaymentId={selEvent.paymentId} />
              </div>
              <p className="px-4 py-2.5 border-t border-[var(--border)] text-[11px] text-faint">
                Ghi ngày thu / sửa hợp đồng ở tab <b>Danh sách hợp đồng</b>.
              </p>
            </>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-[var(--border)]">
                <div className="font-bold text-ink">{longDate(selDate)}</div>
                <div className="text-xs text-faint mt-0.5">
                  {dayEvents.length > 0
                    ? `${dayEvents.length} mốc${dayTotal > 0 ? ` · phải thu ${money(dayTotal)}đ` : ''}`
                    : 'Không có mốc nào'}
                  {selDate === today && ' · hôm nay'}
                </div>
              </div>
              <div className="p-3 space-y-2 overflow-y-auto">
                {dayEvents.map(e => <EventCard key={e.id} e={e} onOpen={() => setSelEvent(e)} />)}
                {dayEvents.length === 0 && (
                  <>
                    <EmptyState icon={CalendarClock} title="Ngày này không có mốc nào" hint="Chọn ngày khác trên lịch, hoặc xem các mốc sắp tới bên dưới." />
                    {upcoming.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold text-faint uppercase tracking-wider px-1">Sắp tới</div>
                        {upcoming.map(e => (
                          <div key={e.id}>
                            <div className="text-[11px] text-soft px-1 mb-1">{longDate(e.date)}</div>
                            <EventCard e={e} onOpen={() => { setMonth(e.date.slice(0, 7)); setSelDate(e.date); setSelEvent(e); }} />
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </>)}
      </div>
    </div>
  );
}
