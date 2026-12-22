import { Fragment, useMemo, useState } from 'react';
import { Clock, RefreshCw, MapPin, Filter, AlertTriangle } from 'lucide-react';
import { Select } from '../ui/Select';
import { describeCycle, type TouVerdict } from '../../lib/touCheck';
import type { TouData, TouRowView } from './useTouCheck';

/* ================================================================
   Cảnh báo › "Cài đặt khung giờ công tơ".

   Đánh giá từng công tơ đã chạy khung giờ QĐ 963 hay còn khung TT 16/2014,
   theo chỉ số 30 phút của ngày gần nhất (xem `lib/touCheck.ts`).

   Công tơ đầu nguồn / đầu lộ (và công tơ chưa có trong Danh mục) VẪN hiện
   nhưng ở MỨC NHẮC NHẸ (user chốt 15/12/2026): badge info, xếp sau khung cũ
   của khách, không cộng vào số đỏ trên sidebar.
================================================================ */

type Level = 'old' | 'old-soft' | 'mixed' | 'unknown' | 'switched' | 'new' | 'idle';

const LEVEL: Record<Level, { label: string; badge: string; order: number }> = {
  old:        { label: 'Khung cũ',             badge: 'vl-badge-danger',  order: 0 },
  'old-soft': { label: 'Khung cũ · nhắc nhẹ',  badge: 'vl-badge-info',    order: 1 },
  mixed:      { label: 'Lẫn lộn — cần xem',    badge: 'vl-badge-warning', order: 2 },
  unknown:    { label: 'Chưa đủ dữ liệu',      badge: 'vl-badge-warning', order: 3 },
  switched:   { label: 'Đổi trong ngày',        badge: 'vl-badge-success', order: 4 },
  new:        { label: 'Khung mới',             badge: 'vl-badge-success', order: 5 },
  idle:       { label: 'Không tiêu thụ',        badge: 'vl-badge-neutral', order: 6 },
};

const levelOf = (r: TouRowView): Level =>
  r.verdict === 'old' && r.soft ? 'old-soft' : (r.verdict as Exclude<TouVerdict, never>);

const fmtDay = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

/** Bằng chứng: số chu kỳ cũ/mới + 2 chu kỳ tiêu biểu (ưu tiên chu kỳ khớp kết luận). */
function evidence(r: TouRowView): string {
  if (r.verdict === 'idle') return `Chỉ số không tăng (${r.records} bản ghi ${r.firstAt}–${r.lastAt})`;
  if (r.verdict === 'unknown') return `Có tiêu thụ nhưng không có chu kỳ phân biệt cũ/mới (tải nhỏ hoặc thiếu bản ghi), ${r.records} bản ghi`;
  const want = r.verdict === 'new' ? 'new' : r.verdict === 'old' ? 'old' : null;
  const pick = (want ? r.cycles.filter(c => c.frame === want) : r.cycles).slice(-2);
  return `${r.oldCount} chu kỳ cũ / ${r.newCount} chu kỳ mới — ${pick.map(describeCycle).join('; ')}`;
}

export default function TouCheck({ tou }: {
  tou: { data: TouData | null; error: string; loading: boolean; reload: () => void };
}) {
  const { data, error, loading, reload } = tou;
  const [zone, setZone] = useState('');
  const [level, setLevel] = useState('');

  const rows = useMemo(() => (data?.rows ?? [])
    .map(r => ({ r, lv: levelOf(r) }))
    .sort((a, b) => LEVEL[a.lv].order - LEVEL[b.lv].order
      || a.r.zone.localeCompare(b.r.zone) || a.r.point.localeCompare(b.r.point) || a.r.serial.localeCompare(b.r.serial)),
  [data]);

  const zones = useMemo(() => [...new Set(rows.map(x => x.r.zone).filter(Boolean))].sort(), [rows]);
  const inZone = rows.filter(x => !zone || x.r.zone === zone);
  const counts = useMemo(() => {
    const c = {} as Record<Level, number>;
    for (const x of inZone) c[x.lv] = (c[x.lv] ?? 0) + 1;
    return c;
  }, [inZone]);
  const shown = inZone.filter(x => !level || x.lv === level);
  const levels = (Object.keys(LEVEL) as Level[]).filter(l => counts[l]);

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-surface rounded-xl border border-[var(--border)] shadow-sm">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Clock className="w-4 h-4 text-accent shrink-0" />
            <span className="truncate">Cài đặt khung giờ công tơ</span>
            {(counts.old ?? 0) > 0 && (
              <span className="shrink-0 rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[11px] font-black text-[var(--danger)]">
                {counts.old} công tơ khách còn khung cũ
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[12px] text-soft">
            Theo chỉ số 30 phút ngày <b>{fmtDay(data?.day ?? '') || '…'}</b>: thanh ghi BT/CĐ/TĐ tăng theo khung QĐ 963 (mới) hay TT 16/2014 (cũ),
            chỉ xét các chu kỳ hai khung tính khác biểu.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {zones.length > 1 && (
            <Select value={zone} onChange={setZone} icon={MapPin} className="min-w-[10rem]"
              options={[{ value: '', label: 'Tất cả KCN' }, ...zones.map(z => ({ value: z, label: z }))]} />
          )}
          <Select value={level} onChange={setLevel} icon={Filter} className="min-w-[11rem]"
            options={[{ value: '', label: 'Mọi kết luận' }, ...levels.map(l => ({ value: l, label: `${LEVEL[l].label} (${counts[l]})` }))]} />
          <button onClick={reload} disabled={loading} className="vl-btn vl-btn-secondary vl-btn-sm gap-1.5 disabled:opacity-75">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>
        </div>
      </div>

      {data && data.lagDays > 0 && (
        <div className="vl-card flex items-start gap-2 px-4 py-3 border-l-2 border-l-[var(--warning)] text-[12px] text-soft">
          <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
          <span>
            Dữ liệu chỉ số mới nhất là ngày {fmtDay(data.day)}, chậm {data.lagDays} ngày so với hôm qua — pipeline lấy số đêm có thể chưa chạy.
            Kết quả dưới đây là trạng thái của ngày {fmtDay(data.day)}.
          </span>
        </div>
      )}

      {levels.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {levels.map(l => (
            <button key={l} onClick={() => setLevel(level === l ? '' : l)}
              className={`vl-badge ${LEVEL[l].badge} ${level === l ? 'ring-2 ring-[var(--accent)]' : ''}`}>
              {LEVEL[l].label}: {counts[l]}
            </button>
          ))}
        </div>
      )}

      {error ? (
        <div className="vl-card px-6 py-8 text-center text-[var(--danger)] text-sm">Không tải được dữ liệu: {error}</div>
      ) : loading && !data ? (
        <div className="vl-card px-6 py-12 text-center text-faint">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto" />
        </div>
      ) : !shown.length ? (
        <div className="vl-card px-6 py-12 text-center text-faint text-sm">
          {data?.day ? 'Không có công tơ nào khớp bộ lọc' : 'Chưa có file chỉ số 30 phút nào'}
        </div>
      ) : (
        /* Cuộn ngang trong hộp riêng để thân trang không cuộn ngang trên máy hẹp. */
        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-surface">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-subtle text-faint">
                <th className="px-2.5 py-1.5 text-left font-bold w-10">STT</th>
                <th className="px-2.5 py-1.5 text-left font-bold">Số công tơ</th>
                <th className="px-2.5 py-1.5 text-left font-bold">Điểm đo / Khách hàng</th>
                <th className="px-2.5 py-1.5 text-left font-bold">KCN</th>
                <th className="px-2.5 py-1.5 text-left font-bold">Kết luận</th>
                <th className="px-2.5 py-1.5 text-left font-bold">Bằng chứng</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ r, lv }, i) => (
                <Fragment key={r.serial}>
                  <tr className="border-t border-[var(--border)] align-top">
                    <td className="px-2.5 py-1.5 text-faint">{i + 1}</td>
                    <td className="px-2.5 py-1.5 font-mono font-bold text-ink whitespace-nowrap">{r.serial}</td>
                    <td className="px-2.5 py-1.5">
                      <div className="font-medium text-ink">
                        {r.point || <span className="text-faint italic">chưa có trong Danh mục</span>}
                      </div>
                      {r.customer && <div className="text-[11px] text-faint">{r.customer}</div>}
                      {r.soft && r.inCatalog && <div className="text-[11px] text-soft">Đầu nguồn / đầu lộ</div>}
                    </td>
                    <td className="px-2.5 py-1.5 text-soft whitespace-nowrap">{r.zone || '—'}</td>
                    <td className="px-2.5 py-1.5"><span className={`vl-badge ${LEVEL[lv].badge}`}>{LEVEL[lv].label}</span></td>
                    <td className="px-2.5 py-1.5 text-soft min-w-[18rem]">{evidence(r)}</td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
