/**
 * KHO DANH MỤC DÙNG CHUNG — một bản `dm_*` trong bộ nhớ, mọi màn đọc ở đây
 * (22/12/2026, plan `2026-12-22-toi-uu-tai-du-lieu-va-railway.md` đợt 2).
 *
 * Vì sao: trước đây mỗi màn mở ra tự nạp cả 8 bảng (~1 MB); trong 6,5 ngày có
 * ~4.150 lượt nạp bảng mà chỉ 12 lần dữ liệu thật sự đổi.
 *
 * Khi nào một bảng được tải lại:
 *   - máy này vừa ghi bảng đó (`onCatalogWrite` ở `repo.ts`);
 *   - realtime báo người khác vừa ghi;
 *   - nối lại sau khi mất mạng / máy ngủ / rời tab lâu: HỎI NHẸ trước (số bản ghi
 *     + lần sửa cuối), khác mới tải. PocketBase tự đóng kênh im lặng quá 5 phút
 *     nên nối lại là chuyện thường ngày — tải lại hết mỗi lần là tốn y như cũ.
 *
 * LUẬT: bước kiểm tra NGAY TRƯỚC KHI GHI phải dùng `freshCatalog`, không dùng
 * `getCatalog` — nếu không hai người có thể treo trùng một thiết bị.
 * Dữ liệu trả về là bản DÙNG CHUNG: không sửa tại chỗ (sort/push/gán), hãy chép ra.
 */
import { useEffect, useRef } from 'react';
import { pb } from '../pocketbase';
import {
  assets, borrows, customers, devices, lines, onCatalogWrite, points, simRenewals, stations, zones, type CatalogData,
} from './repo';

export type CatalogTable = keyof CatalogData;

/** `updated: false` = collection KHÔNG có trường `updated` (kiểm tra 22/12/2026) ⇒ chỉ so được số bản ghi. */
const TABLES: Record<CatalogTable, { col: string; list: () => Promise<unknown[]>; updated: boolean }> = {
  zones: { col: 'dm_zone', list: zones.list, updated: true },
  lines: { col: 'dm_line', list: lines.list, updated: false },
  stations: { col: 'dm_station', list: stations.list, updated: true },
  customers: { col: 'dm_customer', list: customers.list, updated: true },
  points: { col: 'dm_point', list: points.list, updated: true },
  assets: { col: 'dm_asset', list: assets.list, updated: true },
  devices: { col: 'dm_device', list: devices.list, updated: false },
  borrows: { col: 'dm_borrow', list: borrows.list, updated: true },
  simRenewals: { col: 'dm_sim_renewal', list: simRenewals.list, updated: true },
};
const ALL = Object.keys(TABLES) as CatalogTable[];
const TABLE_OF = new Map(ALL.map(t => [TABLES[t].col, t]));

/** Gom các báo đổi dồn dập (gắn 20 thiết bị = 40 lần ghi) thành một lần tải. */
const SETTLE_MS = 800;
const TICK_MS = 60_000;
/** Mất kênh realtime thì cứ chừng này hỏi nhẹ một lần. */
const OFFLINE_CHECK_MS = 5 * 60_000;
/** Mất liên lạc lâu hơn mức này ⇒ bảng không có `updated` phải tải lại hẳn. */
const LONG_GAP_MS = 10_000;

type Row = Record<string, unknown> & { id: string; updated?: string };
interface Slot {
  rows: Row[] | null;
  /** Phiên bản cần có / đang có. `got < want` = bản đang giữ đã cũ. */
  want: number;
  got: number;
  inflight: { ver: number; p: Promise<void> } | null;
}

let slots = {} as Record<CatalogTable, Slot>;
let snapshot: CatalogData | null = null;
/** Đổi mỗi lần xoá kho — kết quả của phiên đăng nhập trước về muộn thì bỏ. */
let epoch = 0;
let user = '';
const listeners = new Set<() => void>();
let settle: ReturnType<typeof setTimeout> | null = null;
/** Bản ghi realtime vừa báo, chờ so với bản đang giữ. */
const events = new Map<string, { t: CatalogTable; action: string; record: Row }>();
let lastCheck = 0;
let lostAt = 0;
let pendingCheck: '' | 'light' | 'full' = '';
let checking: Promise<void> | null = null;
let stopLive: (() => void) | null = null;
let liveReady = false;

const freshSlots = () => Object.fromEntries(
  ALL.map(t => [t, { rows: null, want: 1, got: 0, inflight: null }])) as unknown as Record<CatalogTable, Slot>;
slots = freshSlots();

const currentUser = () => (pb.authStore.isValid ? String(pb.authStore.record?.id ?? '') : '');
const hidden = () => typeof document !== 'undefined' && document.hidden;
const isStale = (t: CatalogTable) => slots[t].got < slots[t].want;
const loadedTables = () => ALL.filter(t => slots[t].rows);

/** Xoá bản nhớ — đăng xuất / đổi tài khoản. */
function clearCatalog() {
  epoch++;
  slots = freshSlots();
  snapshot = null;
  events.clear();
  pendingCheck = '';
  checking = null;
  lastCheck = 0; lostAt = 0;
  if (settle) { clearTimeout(settle); settle = null; }
  stopLive?.(); stopLive = null;
}

function syncUser() {
  const u = currentUser();
  if (u !== user) { user = u; clearCatalog(); }
}
pb.authStore.onChange(syncUser);

const invalidate = (ts: CatalogTable[]) => { for (const t of ts) slots[t].want++; };

/** Có bản ít nhất mới bằng lúc gọi. Nhiều nơi gọi cùng lúc ⇒ một request. */
async function ensure(t: CatalogTable): Promise<void> {
  const s = slots[t];
  const target = s.want;
  if (s.got >= target) return;
  if (!s.inflight || s.inflight.ver < target) {
    const ver = target;
    const job = {
      ver,
      p: TABLES[t].list().then(rows => {
        // `slots` đã thay (đăng xuất) hoặc bản mới hơn đã về trước ⇒ bỏ.
        if (slots[t] !== s || ver <= s.got) return;
        s.rows = rows as Row[];
        s.got = ver;
        snapshot = null;
      }).finally(() => { if (s.inflight === job) s.inflight = null; }),
    };
    s.inflight = job;
  }
  await s.inflight.p;
}

/** Lỗi "bị huỷ" — các màn đã bỏ qua loại này (`isAbortError`), không hiện báo đỏ. */
const aborted = () => Object.assign(new Error('Đổi phiên đăng nhập giữa chừng'), { isAbort: true });

/**
 * Lấy vài bảng từ kho chung. Dùng khi màn không cần cả danh mục.
 * Chưa đăng nhập thì PocketBase trả rỗng — trả về nhưng KHÔNG giữ lại.
 */
export async function getTables<K extends CatalogTable>(ts: readonly K[]): Promise<Pick<CatalogData, K>> {
  syncUser();
  const e = epoch;
  const live = goLive();
  lastCheck ||= Date.now();
  // Kênh realtime đang mất: bản nhớ có thể cũ, hỏi nhẹ trước khi dùng.
  if (user && !live && ts.some(t => slots[t].rows) && Date.now() - lastCheck > TICK_MS) await check('full');
  if (epoch !== e) throw aborted();
  await Promise.all(ts.map(ensure));
  if (epoch !== e) throw aborted();
  const out = Object.fromEntries(ts.map(t => [t, slots[t].rows])) as unknown as Pick<CatalogData, K>;
  if (!user) invalidate([...ts]);
  return out;
}

/** Cả danh mục, từ kho chung. Không đổi gì thì trả ĐÚNG đối tượng cũ. */
export async function getCatalog(): Promise<CatalogData> {
  const all = await getTables(ALL);
  if (!user) return all;
  if (!snapshot) snapshot = all;
  return snapshot;
}

/** Đọc MỚI từ máy chủ rồi trả cả danh mục — nút "Nạp lại" và bước kiểm tra trước khi ghi. */
export async function freshCatalog(ts: readonly CatalogTable[] = ALL): Promise<CatalogData> {
  syncUser();
  invalidate([...ts]);
  const d = await getCatalog();
  notify();
  return d;
}

let notified: CatalogData | null = null;
function notify() {
  if (loadedTables().length < ALL.length || ALL.some(isStale)) return;
  snapshot ??= Object.fromEntries(ALL.map(t => [t, slots[t].rows])) as unknown as CatalogData;
  if (snapshot === notified) return;
  notified = snapshot;
  for (const fn of [...listeners]) fn();
}

/* ------------------------------ tải lại nền ------------------------------ */

/** Bản đang giữ đã có đúng thay đổi này chưa — chính máy này ghi thì thường là rồi. */
function alreadyHas({ t, action, record }: { t: CatalogTable; action: string; record: Row }): boolean {
  const cur = slots[t].rows?.find(r => r.id === record.id);
  if (action === 'delete') return !cur;
  return !!cur && Object.keys(record).every(k => JSON.stringify(cur[k]) === JSON.stringify(record[k]));
}

function schedule() {
  if (settle) clearTimeout(settle);
  settle = setTimeout(() => { settle = null; void flush(); }, SETTLE_MS);
}

/** Tải lại đúng bảng đã đổi. Tab đang ẩn thì để dành tới lúc hiện lại. */
async function flush(): Promise<void> {
  if (hidden() || !user || currentUser() !== user) return;
  const e = epoch;
  try {
    if (pendingCheck) await check(pendingCheck);
    // Chờ lượt tải đang chạy xong rồi mới so, khỏi tải hai lần cùng một thay đổi.
    await Promise.all(ALL.map(t => slots[t].inflight?.p.catch(() => {})));
    if (epoch !== e) return;
    const evs = [...events.values()]; events.clear();
    // Bảng đang cũ sẵn thì đằng nào cũng tải ở dưới; bản vá chỉ cần cho bảng tưởng là mới.
    invalidate([...new Set(evs.filter(x => !isStale(x.t) && !alreadyHas(x)).map(x => x.t))]);
    await Promise.all(loadedTables().filter(isStale).map(ensure));
    if (epoch === e) notify();
  } catch (err) {
    // Nền — giữ bản cũ, bảng vẫn bị đánh dấu cũ nên lượt đọc sau tự tải lại.
    console.warn('[catalogStore]', err);
  }
}

/**
 * Hỏi nhẹ từng bảng đang giữ: số bản ghi + lần sửa cuối. Khác thì đánh dấu cũ.
 * `full`: mất liên lạc lâu ⇒ bảng không có `updated` coi như đã đổi.
 */
function check(mode: 'light' | 'full'): Promise<void> {
  if (checking) return checking;
  const e = epoch;
  pendingCheck = '';
  const job = Promise.all(loadedTables().filter(t => !isStale(t)).map(async t => {
    const { col, updated } = TABLES[t];
    if (!updated && mode === 'full') { invalidate([t]); return; }
    const res = await pb.collection(col).getList(1, 1, {
      fields: updated ? 'id,updated' : 'id', sort: updated ? '-updated' : '', requestKey: null,
    });
    const rows = slots[t].rows;
    if (epoch !== e || !rows) return;
    const last = rows.reduce((m, r) => ((r.updated ?? '') > m ? r.updated! : m), '');
    if (res.totalItems !== rows.length || (updated && String(res.items[0]?.updated ?? '') !== last)) invalidate([t]);
  })).then(() => { lastCheck = Date.now(); }, err => {
    if (epoch === e) pendingCheck = mode;
    throw err;
  }).finally(() => { if (checking === job) checking = null; });
  checking = job;
  return job;
}

const askCheck = (mode: 'light' | 'full') => {
  if (pendingCheck !== 'full') pendingCheck = mode;
  schedule();
};

onCatalogWrite(col => {
  const t = TABLE_OF.get(col);
  if (!t) return;
  // Kể cả ghi LỖI: hết giờ chờ thì máy chủ vẫn có thể đã ghi xong.
  invalidate([t]);
  schedule();
});

/* -------------------------------- realtime -------------------------------- */

/** Mở kênh theo dõi (một lần mỗi phiên đăng nhập). Trả `true` khi kênh đang thông. */
function goLive(): boolean {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined' || !user) return false;
  if (stopLive) return liveReady && pb.realtime.isConnected;

  let stopped = false;
  /** Đã đăng ký xong (được hay hỏng) — hỏng thì `tick` thử lại. */
  let settled = false;
  const offs: (() => void)[] = [];
  const e = epoch;
  liveReady = false;

  const subscribe = async () => {
    // Báo mỗi lần kênh nối (lại) xong: khoảng đứt có thể đã lỡ thay đổi.
    const subs = [
      pb.realtime.subscribe('PB_CONNECT', () => {
        const gap = lostAt ? Date.now() - lostAt : 0;
        lostAt = 0;
        if (epoch === e) askCheck(gap > LONG_GAP_MS ? 'full' : 'light');
      }),
      ...ALL.map(t => pb.collection(TABLES[t].col).subscribe('*', ev => {
        if (epoch !== e) return;
        // Một bản ghi báo nhiều lần liên tiếp thì chỉ lần cuối đáng so.
        const record = ev.record as unknown as Row;
        events.set(t + record.id, { t, action: ev.action, record });
        schedule();
      })),
    ];
    const res = await Promise.allSettled(subs);
    for (const r of res) if (r.status === 'fulfilled') offs.push(() => { r.value().catch(() => {}); });
    settled = true;
    if (stopped) { for (const off of offs) off(); return; }
    liveReady = res.every(r => r.status === 'fulfilled');
    // Bảng tải xong TRƯỚC khi đăng ký xong thì đã có thể lỡ thay đổi ở giữa.
    askCheck('light');
  };
  void subscribe();

  const lost = () => { lostAt ||= Date.now(); };
  pb.realtime.onDisconnect = lost;

  let lastTick = Date.now();
  let hiddenAt = hidden() ? Date.now() : 0;
  const tick = () => {
    const now = Date.now();
    // Nhịp trễ hẳn = máy vừa ngủ dậy: kênh có thể đã chết mà trình duyệt chưa biết.
    if (now - lastTick > 3 * TICK_MS) askCheck('full');
    else if (!(liveReady && pb.realtime.isConnected) && now - lastCheck > OFFLINE_CHECK_MS && !hidden()) {
      askCheck('full');
      if (settled && !liveReady) { stopLive?.(); stopLive = null; goLive(); return; }
    }
    // Lượt trước lỗi mạng thì việc còn dở — thử lại.
    if (!hidden() && (pendingCheck || loadedTables().some(isStale))) schedule();
    lastTick = now;
  };
  const onVisible = () => {
    if (hidden()) { hiddenAt = Date.now(); return; }
    // Rời tab quá 30 phút: tải lại chắc chắn cả hai bảng không có `updated`.
    if (hiddenAt && Date.now() - hiddenAt > 30 * 60_000) askCheck('full');
    hiddenAt = 0;
    if (pendingCheck || events.size || loadedTables().some(isStale)) schedule();
  };
  const timer = setInterval(tick, TICK_MS);
  document.addEventListener('visibilitychange', onVisible);

  stopLive = () => {
    stopped = true;
    liveReady = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    if (pb.realtime.onDisconnect === lost) pb.realtime.onDisconnect = undefined;
    for (const off of offs) off();
  };
  return false;
}

/* ---------------------------------- hook ---------------------------------- */

/**
 * Màn đang mở tự nhận danh mục mới khi có thay đổi, không quay vòng tải.
 * `paused` khi người dùng đang nhập dở (hộp mở, đang ghi): giữ nguyên số trên
 * màn, xong việc mới nhận — đổi dữ liệu dưới tay người đang gõ là mất chỗ.
 */
export function useCatalogSync(apply: (d: CatalogData) => void, paused = false): void {
  const fn = useRef(apply);
  fn.current = apply;
  const waiting = useRef(false);
  const isPaused = useRef(paused);
  isPaused.current = paused;

  useEffect(() => {
    let alive = true;
    const run = () => {
      if (isPaused.current) { waiting.current = true; return; }
      waiting.current = false;
      getCatalog().then(d => {
        if (!alive) return;
        if (isPaused.current) waiting.current = true; else fn.current(d);
      }).catch(() => { /* nền — giữ số đang hiện */ });
    };
    listeners.add(run);
    if (!paused && waiting.current) run();
    return () => { alive = false; listeners.delete(run); };
  }, [paused]);
}
