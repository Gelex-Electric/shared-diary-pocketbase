/**
 * Lịch tháng có gắn sự kiện theo ngày — component dùng chung (nguyên tắc 16).
 *
 * Thêm 30/11/2026 cho tab "Lịch" của QLVH; làm lại cùng ngày theo góp ý user
 * ("sơ sài"), tham khảo mẫu month view + panel ngữ cảnh của SAP Fiori Planning
 * Calendar, ServiceNow Horizon `now-calendar`, Framer Calendar Pro:
 *   - luôn 6 tuần (lưới không nhảy chiều cao khi đổi tháng), ngày tháng kề hiện mờ
 *   - cuối tuần nền khác, hôm nay số tròn đặc, NGÀY ĐANG CHỌN viền nhấn
 *   - mỗi ô có dòng tóm tắt góc phải (`dayMeta`, vd tổng tiền trong ngày)
 *   - sự kiện là viên có vạch màu trái, tối đa `maxPerDay`, còn lại "+N"
 *
 * Không biết gì về nghiệp vụ: nơi gọi truyền sự kiện đã tô bằng tone của bộ
 * badge chung (`vl-badge-*`), lưới chỉ lo xếp ngày và chọn ngày.
 * Tuần bắt đầu thứ Hai (thói quen VN).
 */

import React, { useMemo } from 'react';
import { MonthPicker } from './DateTimePickers';

export type CalendarTone = 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface CalendarEvent {
  id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  label: string;
  tone: CalendarTone;
  icon?: React.ComponentType<{ className?: string }>;
  /** Chú thích khi rê chuột. */
  title?: string;
}

const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function MonthCalendar({
  month, onMonthChange, events, today,
  selectedDate, onSelectDate, onEventClick,
  dayMeta, subtitle, toolbar, legend, maxPerDay = 3,
}: {
  /** 'YYYY-MM' */
  month: string;
  onMonthChange: (m: string) => void;
  events: CalendarEvent[];
  /** 'YYYY-MM-DD' — tô ô hôm nay. */
  today: string;
  selectedDate?: string;
  /** Bấm vào ô ngày (cả ngày tháng kề — lịch tự chuyển tháng). */
  onSelectDate?: (date: string) => void;
  onEventClick?: (e: CalendarEvent) => void;
  /** Chữ nhỏ góc phải ô ngày, vd tổng tiền. Trả '' để bỏ trống. */
  dayMeta?: (date: string, events: CalendarEvent[]) => string;
  /** Dòng phụ dưới tiêu đề tháng. */
  subtitle?: React.ReactNode;
  /** Ô lọc… đặt bên phải thanh tiêu đề. */
  toolbar?: React.ReactNode;
  /** Chú giải màu dưới lưới. */
  legend?: React.ReactNode;
  maxPerDay?: number;
}) {
  const [y, m] = month.split('-').map(Number);

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(y, m - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => iso(new Date(Date.UTC(y, m - 1, 1 - lead + i))));
  }, [y, m]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) (map.get(e.date) || map.set(e.date, []).get(e.date)!).push(e);
    return map;
  }, [events]);

  const pick = (date: string) => {
    if (!date.startsWith(month)) onMonthChange(date.slice(0, 7));
    onSelectDate?.(date);
  };

  return (
    <div className="vl-card overflow-hidden">
      {/* Thanh tiêu đề */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-[var(--border)]">
        <div className="min-w-0 mr-auto">
          <div className="text-lg font-extrabold text-ink leading-tight">
            Tháng {m} <span className="font-semibold text-faint">{y}</span>
          </div>
          {subtitle && <div className="text-xs text-faint mt-0.5">{subtitle}</div>}
        </div>
        {toolbar}
        {/* Chỉ một bộ chọn tháng (user chốt 30/11/2026: bỏ ‹ › và "Hôm nay"). */}
        <div className="w-[150px]">
          <MonthPicker value={month} onChange={onMonthChange} usePortal />
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-0 sm:min-w-[600px]">
          <div className="grid grid-cols-7 border-b border-[var(--border)]">
            {WEEKDAYS.map((w, i) => (
              <div key={w}
                className={`py-2 px-1 sm:px-2 text-center sm:text-left text-[11px] font-bold uppercase tracking-wider ${i >= 5 ? 'text-accent bg-subtle/40' : 'text-faint'}`}>
                {/* Điện thoại: "T2"… cho khỏi xuống dòng; màn rộng: "Thứ 2". */}
                <span className="sm:hidden">{w === 'CN' ? 'CN' : w.replace('Thứ ', 'T')}</span>
                <span className="hidden sm:inline">{w}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map((date, i) => {
              const inMonth = date.startsWith(month);
              const weekend = i % 7 >= 5;
              const isToday = date === today;
              const selected = date === selectedDate;
              const list = byDay.get(date) || [];
              const more = list.length - maxPerDay;
              const meta = dayMeta?.(date, list) || '';
              return (
                <div key={date}
                  role="button" tabIndex={0}
                  onClick={() => pick(date)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(date); } }}
                  className={[
                    'relative min-h-[64px] sm:min-h-[112px] p-1 sm:p-1.5 border-b border-r border-[var(--border)] cursor-pointer transition-colors outline-none',
                    i % 7 === 6 ? 'border-r-0' : '',
                    i >= 35 ? 'border-b-0' : '',
                    weekend ? 'bg-subtle/40' : 'bg-surface',
                    'hover:bg-accent-soft/30 focus-visible:bg-accent-soft/30',
                    selected ? 'ring-2 ring-inset ring-accent bg-accent-soft/40' : '',
                    inMonth ? '' : 'opacity-45',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums ${
                      isToday ? 'bg-accent text-white shadow-sm' : selected ? 'text-accent' : 'text-soft'}`}>
                      {Number(date.slice(8))}
                    </span>
                    {meta && <span className="hidden sm:inline text-[10px] font-semibold text-faint tabular-nums truncate">{meta}</span>}
                  </div>
                  <div className="space-y-1">
                    {list.slice(0, maxPerDay).map(e => {
                      const Icon = e.icon;
                      return (
                        <button key={e.id} type="button" title={e.title || e.label}
                          onClick={ev => { ev.stopPropagation(); pick(date); onEventClick?.(e); }}
                          style={{ borderLeft: '3px solid currentColor' }}
                          className={`vl-badge-${e.tone} w-full flex items-center gap-1 rounded-[4px] pl-1.5 pr-1 py-[3px] text-[11px] font-semibold text-left hover:brightness-95`}>
                          {Icon && <Icon className="w-3 h-3 shrink-0" />}
                          <span className="truncate hidden sm:inline">{e.label}</span>
                        </button>
                      );
                    })}
                    {more > 0 && (
                      <span className="block px-1.5 text-[11px] font-semibold text-accent">+{more} mục khác</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {legend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 border-t border-[var(--border)] text-[11px] text-soft">
          {legend}
        </div>
      )}
    </div>
  );
}
