/**
 * THỜI HẠN SIM — luật thuần, không mạng, không JSX (30/12/2026,
 * plan `2026-12-30-thoi-han-sim.md`). Thử: `npx tsx scripts/sim_test.ts`.
 *
 * Hạn hiện tại luôn SUY RA, không lưu cột riêng:
 *   lần gia hạn chưa hủy mới nhất → `sim_first_expiry` → ngày kích hoạt + 1 năm.
 * Gia hạn mặc định cộng 1 năm TỪ HẠN CŨ, không phải từ ngày bấm; người dùng sửa được
 * ngày hết hạn mới vì nhà mạng có thể cho thời hạn khác (user chốt 30/12/2026).
 */
import type { Asset, Device, Line, Point, SimRenewal, Station } from './types';
import { buildStock, type StockRow } from './stock';
import { pointZoneId } from './pointScope';

/** Còn chừng này ngày trở xuống là "sắp hết hạn". */
export const SIM_WARN_DAYS = 30;

/** `none` = chưa có ngày kích hoạt nên chưa tính được hạn. */
export type SimState = 'over' | 'soon' | 'ok' | 'none';

export const SIM_STATE_LABEL: Record<SimState, string> = {
  over: 'Quá hạn',
  soon: 'Sắp hết hạn',
  ok: 'Còn hạn',
  none: 'Chưa có ngày kích hoạt',
};

const ymd = (v?: string) => String(v ?? '').slice(0, 10);
const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Cộng năm; 29/02 rơi vào năm thường thì về 28/02. */
export function addYears(day: string, years = 1): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y + years, m, 0)).getUTCDate();
  return `${String(y + years).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Số ngày từ `from` tới `to` (âm = đã qua). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface SimTerm {
  activated: string;
  /** Hạn hiện tại; rỗng = chưa tính được. */
  expiry: string;
  /** Còn mấy ngày (âm = quá hạn); `null` khi chưa có hạn. */
  days: number | null;
  state: SimState;
  /** Mọi lần gia hạn của SIM, mới nhất trước, gồm cả lần đã hủy. */
  history: SimRenewal[];
  /** Lần gia hạn đang có hiệu lực mới nhất — chỉ lần này mới hủy được. */
  latest?: SimRenewal;
}

/** Hạn đầu: ô nhập tay (SIM đã gia hạn từ trước khi có app) hoặc kích hoạt + 1 năm. */
export function firstExpiryOf(d: Pick<Device, 'sim_activated' | 'sim_first_expiry'>): string {
  const typed = ymd(d.sim_first_expiry);
  if (isYmd(typed)) return typed;
  const on = ymd(d.sim_activated);
  return isYmd(on) ? addYears(on) : '';
}

/** Ngày hết hạn vẫn tính là còn dùng được, hôm sau mới là quá hạn. */
export function stateOf(expiry: string, today: string): { state: SimState; days: number | null } {
  if (!isYmd(expiry)) return { state: 'none', days: null };
  const days = daysBetween(today, expiry);
  return { days, state: days < 0 ? 'over' : days <= SIM_WARN_DAYS ? 'soon' : 'ok' };
}

/** `renewals`: các lần gia hạn CỦA CHÍNH SIM này. */
export function simTerm(device: Device, renewals: SimRenewal[], today: string): SimTerm {
  const history = [...renewals].sort((a, b) =>
    b.new_expiry.localeCompare(a.new_expiry) || String(b.created ?? '').localeCompare(String(a.created ?? '')));
  const latest = history.find(r => !r.cancelled_at);
  const expiry = latest ? ymd(latest.new_expiry) : firstExpiryOf(device);
  return { activated: ymd(device.sim_activated), expiry, ...stateOf(expiry, today), history, latest };
}

export interface SimRow extends StockRow { term: SimTerm }

interface SimSource {
  devices: Device[]; assets: Asset[]; points: Point[]; stations: Station[]; lines: Line[]; simRenewals: SimRenewal[];
}

const byDevice = (list: SimRenewal[]) => {
  const m = new Map<string, SimRenewal[]>();
  for (const r of list) m.set(r.device, [...(m.get(r.device) ?? []), r]);
  return m;
};

/** Mọi SIM còn dùng, kể cả chưa lắp; SIM đã thanh lý không theo dõi hạn nữa. */
export function simRows(d: SimSource, today: string): SimRow[] {
  const renew = byDevice(d.simRenewals);
  const sims = d.devices.filter(x => x.type === 'SIM' && !ymd(x.liquidated_at));
  return buildStock(sims, d.assets.filter(a => a.type === 'SIM'), d.points, p => pointZoneId(p, d.stations, d.lines))
    .map(r => ({ ...r, term: simTerm(r.device, renew.get(r.device.id) ?? [], today) }))
    .sort((a, b) => (a.term.expiry || '9999').localeCompare(b.term.expiry || '9999')
      || a.device.serial.localeCompare(b.device.serial));
}

export function countStates(rows: SimRow[]): Record<SimState, number> {
  const n: Record<SimState, number> = { over: 0, soon: 0, ok: 0, none: 0 };
  for (const r of rows) n[r.term.state]++;
  return n;
}

/** Số đỏ ở menu: quá hạn + sắp hết hạn. Thiếu ngày kích hoạt chỉ nhắc, không tính. */
export function simAlertCount(d: SimSource | null | undefined, today: string): number {
  if (!d) return 0;
  const n = countStates(simRows(d, today));
  return n.over + n.soon;
}

export interface RenewPlan {
  device: Device;
  oldExpiry: string;
  newExpiry: string;
  /** Hạn mới vẫn ở quá khứ — phải gia hạn thêm lần nữa. */
  stillOver: boolean;
  /** Vì sao ngày mới không dùng được; rỗng = hợp lệ. */
  problem: string;
}

/** Hạn mới cách hạn cũ quá chừng này năm thì coi là gõ nhầm năm. */
export const SIM_MAX_YEARS = 10;

export function checkNewExpiry(oldExpiry: string, newExpiry: string): string {
  if (!isYmd(newExpiry)) return 'chưa có ngày';
  if (newExpiry <= oldExpiry) return 'phải sau hạn cũ';
  if (newExpiry > addYears(oldExpiry, SIM_MAX_YEARS)) return `quá ${SIM_MAX_YEARS} năm, kiểm tra lại`;
  return '';
}

/**
 * SIM chưa có hạn thì không gia hạn được — bỏ khỏi kế hoạch.
 * `edited`: hạn mới người dùng sửa tay, theo id SIM; không có thì cộng 1 năm.
 */
export function planRenew(rows: SimRow[], today: string, edited: Record<string, string> = {}): RenewPlan[] {
  return rows.filter(r => r.term.expiry).map(r => {
    const oldExpiry = r.term.expiry;
    const newExpiry = edited[r.device.id] ?? addYears(oldExpiry);
    const problem = checkNewExpiry(oldExpiry, newExpiry);
    return { device: r.device, oldExpiry, newExpiry, stillOver: !problem && newExpiry < today, problem };
  });
}

/** Lỗi khi nhập ngày; rỗng = hợp lệ. Hai ô đều được để trống. */
export function checkSimDates(activated: string, firstExpiry: string, today: string): string {
  if (firstExpiry && !activated) return 'Có ngày hết hạn thì phải có ngày kích hoạt.';
  if (activated && activated > today) return 'Ngày kích hoạt đang ở tương lai.';
  if (firstExpiry && firstExpiry <= activated) return 'Ngày hết hạn phải sau ngày kích hoạt.';
  return '';
}
