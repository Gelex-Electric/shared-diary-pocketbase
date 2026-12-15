/**
 * Đánh giá công tơ đã chạy khung giờ mua bán điện MỚI (QĐ 963/QĐ-BCT) hay còn
 * khung CŨ (TT 16/2014), dựa trên chỉ số 30 phút của MỘT ngày.
 *
 * File này cố ý KHÔNG có import chạy được (chỉ có hàm thuần) để
 * `scripts/test_tou_check.mjs` nạp thẳng bằng esbuild mà kiểm trên file CSV thật.
 *
 * Cách làm (cùng luật với các đợt kiểm tay 11–12/2026,
 * `10. App - Du lieu phu tro/05.ChuyendoiKhungGio/_scripts/classify_all.py`):
 * xét từng chu kỳ giữa hai bản ghi liền nhau, chỉ giữ chu kỳ mà hai khung giờ
 * tính vào HAI BIỂU KHÁC NHAU ("chu kỳ phân biệt"), rồi xem thanh ghi nào tăng.
 * Chỉ cần biết thanh ghi nào tăng nên dùng số RAW, không nhân HSN.
 */

export type Rate = 'BT' | 'CD' | 'TD';
export const RATES: Rate[] = ['BT', 'CD', 'TD'];
export const RATE_LABEL: Record<Rate, string> = { BT: 'BT', CD: 'CĐ', TD: 'TĐ' };

/** [phút bắt đầu trong ngày, biểu] — đoạn kéo dài tới mốc kế tiếp. */
type Frame = ReadonlyArray<readonly [number, Rate]>;

/** TT 16/2014: TĐ 22h–4h · BT 4h–9h30, 11h30–17h, 20h–22h · CĐ 9h30–11h30, 17h–20h. */
export const OLD_FRAME: Frame = [[0, 'TD'], [240, 'BT'], [570, 'CD'], [690, 'BT'], [1020, 'CD'], [1200, 'BT'], [1320, 'TD']];
/** QĐ 963: TĐ 0h–6h · BT 6h–17h30, 22h30–24h · CĐ 17h30–22h30. */
export const NEW_FRAME: Frame = [[0, 'TD'], [360, 'BT'], [1050, 'CD'], [1350, 'BT']];

/** Biểu tại một phút trong ngày. Chủ nhật không có CĐ ở cả hai khung (tính BT). */
export function rateAt(frame: Frame, minute: number, sunday: boolean): Rate {
  let cur: Rate = frame[0][1];
  for (const [m, r] of frame) if (minute >= m) cur = r;
  return sunday && cur === 'CD' ? 'BT' : cur;
}

/** Một dòng chỉ số tối thiểu — khớp `Hes30Row` của `hes30min.ts`. */
export interface TouRow { DATE_TIME: string; BT?: string; CD?: string; TD?: string; [k: string]: string | undefined }

export interface TouCycle {
  /** "HH:mm" đầu và cuối chu kỳ. */
  from: string;
  to: string;
  /** Thanh ghi tăng (chiếm ≥ 85% mức tăng của chu kỳ). */
  rate: Rate;
  delta: number;
  oldRate: Rate;
  newRate: Rate;
  frame: 'old' | 'new';
}

/**
 * `old`      mọi chu kỳ phân biệt đều theo khung cũ
 * `new`      mọi chu kỳ phân biệt đều theo khung mới
 * `switched` cũ trước, mới sau — đổi trong ngày (coi như đã sang mới)
 * `mixed`    cũ và mới xen nhau — cần xem lại
 * `unknown`  có tiêu thụ nhưng không có chu kỳ phân biệt (tải quá nhỏ / mất bản ghi)
 * `idle`     chỉ số không tăng cả ngày
 */
export type TouVerdict = 'old' | 'new' | 'switched' | 'mixed' | 'unknown' | 'idle';

export interface TouMeterResult {
  verdict: TouVerdict;
  cycles: TouCycle[];
  oldCount: number;
  newCount: number;
  /** Tổng mức tăng BT+CĐ+TĐ (RAW) trong ngày. */
  consumed: number;
  /** "HH:mm" bản ghi đầu / cuối trong ngày. */
  firstAt: string;
  lastAt: string;
  records: number;
}

const toNum = (v: string | undefined): number | null => {
  if (v === undefined || v === '') return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

/** "YYYY-MM-DD HH:mm:ss" → [ngày, phút trong ngày]. */
const parseStamp = (s: string): [string, number] =>
  [s.slice(0, 10), Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16))];

/** Chủ nhật? Tính theo lịch thuần (UTC) để không lệch múi giờ máy. */
const isSunday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

/** Chu kỳ dài hơn 35 phút = thiếu bản ghi ở giữa, không biết thanh ghi tăng lúc nào. */
const MAX_GAP = 35;
/** Thanh ghi tăng nhiều nhất phải chiếm ≥ 85% — dưới mức đó là chu kỳ vắt qua mốc chuyển. */
const DOMINANCE = 0.85;

/** Phân loại khung giờ của MỘT công tơ trong MỘT ngày. `rows` không cần sắp sẵn. */
export function classifyMeterDay(rows: TouRow[]): TouMeterResult {
  const rs = [...rows].filter(r => r.DATE_TIME).sort((a, b) => a.DATE_TIME.localeCompare(b.DATE_TIME));
  const cycles: TouCycle[] = [];
  let consumed = 0;

  for (let i = 1; i < rs.length; i++) {
    const a = rs[i - 1], b = rs[i];
    const [da, t0] = parseStamp(a.DATE_TIME);
    const [db, t1] = parseStamp(b.DATE_TIME);
    if (da !== db || t1 <= t0 || t1 - t0 > MAX_GAP) continue;

    const dl = {} as Record<Rate, number>;
    let ok = true;
    for (const k of RATES) {
      const x = toNum(a[k]), y = toNum(b[k]);
      if (x === null || y === null) { ok = false; break; }
      dl[k] = y - x;
    }
    if (!ok) continue;
    const sum = RATES.reduce((s, k) => s + Math.max(0, dl[k]), 0);
    consumed += sum;
    if (sum <= 1e-6) continue;

    const top = RATES.reduce((m, k) => (dl[k] > dl[m] ? k : m), RATES[0]);
    if (dl[top] < DOMINANCE * sum) continue;

    /* Chu kỳ chứa mốc chuyển của một trong hai khung thì không kết luận được. */
    const sun = isSunday(da);
    const o = rateAt(OLD_FRAME, t0 + 1, sun), n = rateAt(NEW_FRAME, t0 + 1, sun);
    if (o !== rateAt(OLD_FRAME, t1 - 1, sun) || n !== rateAt(NEW_FRAME, t1 - 1, sun)) continue;
    if (o === n) continue;
    if (top !== o && top !== n) continue;

    cycles.push({
      from: a.DATE_TIME.slice(11, 16), to: b.DATE_TIME.slice(11, 16),
      rate: top, delta: Math.round(dl[top] * 1000) / 1000,
      oldRate: o, newRate: n, frame: top === o ? 'old' : 'new',
    });
  }

  const oldCount = cycles.filter(c => c.frame === 'old').length;
  const newCount = cycles.length - oldCount;
  let verdict: TouVerdict;
  if (consumed <= 1e-6) verdict = 'idle';
  else if (!cycles.length) verdict = 'unknown';
  else if (!newCount) verdict = 'old';
  else if (!oldCount) verdict = 'new';
  else {
    /* Cũ hết rồi mới hết = đổi trong ngày; xen nhau thì để người xem lại. */
    const lastOld = cycles.map(c => c.frame).lastIndexOf('old');
    const firstNew = cycles.findIndex(c => c.frame === 'new');
    verdict = lastOld < firstNew ? 'switched' : 'mixed';
  }

  return {
    verdict, cycles, oldCount, newCount,
    consumed: Math.round(consumed * 1000) / 1000,
    firstAt: rs[0]?.DATE_TIME.slice(11, 16) ?? '',
    lastAt: rs[rs.length - 1]?.DATE_TIME.slice(11, 16) ?? '',
    records: rs.length,
  };
}

/** Câu bằng chứng ngắn cho một chu kỳ, vd "05:00–05:30 BT +0,01 (khung mới phải là TĐ)". */
export function describeCycle(c: TouCycle): string {
  const other = c.frame === 'old' ? `khung mới phải là ${RATE_LABEL[c.newRate]}` : `khung cũ phải là ${RATE_LABEL[c.oldRate]}`;
  const d = c.delta.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
  return `${c.from}–${c.to} ${RATE_LABEL[c.rate]} +${d} (${other})`;
}
