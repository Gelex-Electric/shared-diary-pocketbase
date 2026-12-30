/**
 * THỜI HẠN SIM — ngày kích hoạt, ngày hết hạn, gia hạn mặc định 1 năm (30/12/2026,
 * plan `2026-12-30-thoi-han-sim.md`). Dùng chung cho Kinh Doanh và Vật Tư, nằm trong
 * "Quản lý vật tư thiết bị điện"; Vận Hành không có màn này (user chốt).
 *
 * Luật tính hạn ở `lib/dm/simTerm.ts`. Cảnh báo tính trực tiếp, KHÔNG ghi vào `alerts`:
 * bảng đó không tự xoá, còn SIM gia hạn xong thì cảnh báo phải tự hết.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CalendarClock, CalendarPlus, CheckCircle2, Edit2, HelpCircle, RefreshCw, Search, Undo2,
} from 'lucide-react';
import { StatTile } from '../ui/dashboard';
import { Select } from '../ui/Select';
import { DatePicker } from '../ui/DateTimePickers';
import { SideSheet } from '../ui/SideSheet';
import { DerivedValue, Field, FormModal, TextInput, TH_CLS } from './entryUi';
import { ZoneTables } from './ZoneTables';
import { groupByZone } from './groupByZone';
import { SimTermTag } from './pointIcons';
import { pb } from '../../lib/pocketbase';
import { toast } from '../../lib/toast';
import { today } from '../../lib/format';
import { dmy } from '../../lib/dm/lifecycle';
import { buildTerms, matchesTerms } from '../../lib/dm/search';
import {
  devices as deviceRepo, isAbortError, pbErrorMessage, simRenewals as renewalRepo, type CatalogData,
} from '../../lib/dm/repo';
import { freshCatalog, getCatalog, useCatalogSync } from '../../lib/dm/catalogStore';
import {
  addYears, checkSimDates, countStates, planRenew, simRows, SIM_STATE_LABEL, SIM_WARN_DAYS, type SimRow, type SimState,
} from '../../lib/dm/simTerm';

export const SIM_TERMS_LABEL = 'Thời hạn SIM';

const TILES: { state: SimState; icon: typeof AlertTriangle; tone: 'bad' | 'warn' | 'ok' | 'neutral'; sub: string }[] = [
  { state: 'over', icon: AlertTriangle, tone: 'bad', sub: 'đã qua ngày hết hạn' },
  { state: 'soon', icon: CalendarClock, tone: 'warn', sub: `còn ${SIM_WARN_DAYS} ngày trở xuống` },
  { state: 'ok', icon: CheckCircle2, tone: 'ok', sub: `còn hơn ${SIM_WARN_DAYS} ngày` },
  { state: 'none', icon: HelpCircle, tone: 'neutral', sub: 'chưa nhập ngày kích hoạt' },
];
const NO_ZONE = '__none';

const daysText = (days: number | null) =>
  days === null ? '—' : days < 0 ? `quá ${-days} ngày` : days === 0 ? 'hết hạn hôm nay' : `còn ${days} ngày`;
const placeOf = (r: SimRow) =>
  r.atPoint ? (r.atPoint.code ?? '(không rõ)')
    : r.holdingPoint ? `Trong kho, dành cho ${r.holdingPoint.code ?? '(không rõ)'}` : 'Trong kho';

type Modal =
  | { kind: 'renew'; rows: SimRow[] }
  | { kind: 'dates'; rows: SimRow[] }
  | { kind: 'cancel'; row: SimRow };

export default function SimTerms() {
  const [d, setD] = useState<CatalogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState<SimState | ''>('');
  const [zone, setZone] = useState('');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState('');
  const [modal, setModal] = useState<Modal | null>(null);
  /* Ô nhập của các hộp; đặt lại mỗi lần mở. */
  const [note, setNote] = useState('');
  /** Hạn mới đã sửa tay, theo id SIM; chưa sửa thì cộng 1 năm từ hạn cũ. */
  const [newExpiry, setNewExpiry] = useState<Record<string, string>>({});
  /** Ngày áp chung khi gia hạn nhiều SIM. */
  const [sameDay, setSameDay] = useState('');
  const [activated, setActivated] = useState('');
  const [firstExpiry, setFirstExpiry] = useState('');

  const now = today();

  const load = async (force = false) => {
    setLoading(true); setError('');
    try { setD(await (force ? freshCatalog() : getCatalog())); } catch (e) {
      if (!isAbortError(e)) setError(pbErrorMessage(e));
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  useCatalogSync(setD, modal !== null || saving);

  const rows = useMemo(() => (d ? simRows(d, now) : []), [d, now]);
  const terms = useMemo(() => buildTerms(search), [search]);
  /** Lọc KCN + ô tìm trước; số trên bốn ô đếm trong phạm vi đó. */
  const scoped = useMemo(() => rows.filter(r =>
    (!zone || (zone === NO_ZONE ? !r.zoneId : r.zoneId === zone))
    && matchesTerms([r.device.serial, placeOf(r), r.device.batch, r.device.note], terms)), [rows, zone, terms]);
  const counts = useMemo(() => countStates(scoped), [scoped]);
  const shown = useMemo(() => (state ? scoped.filter(r => r.term.state === state) : scoped), [scoped, state]);
  const groups = useMemo(() => groupByZone(shown, r => r.zoneId, d?.zones ?? []), [shown, d]);

  const pickedRows = rows.filter(r => picked.has(r.device.id));
  const renewable = pickedRows.filter(r => r.term.expiry);
  const open = rows.find(r => r.device.id === openId);

  const openRenew = (list: SimRow[]) => { setNote(''); setNewExpiry({}); setSameDay(''); setModal({ kind: 'renew', rows: list }); };
  const openDates = (list: SimRow[]) => {
    const one = list.length === 1 ? list[0].device : undefined;
    setActivated((one?.sim_activated ?? '').slice(0, 10));
    setFirstExpiry((one?.sim_first_expiry ?? '').slice(0, 10));
    setModal({ kind: 'dates', rows: list });
  };
  const openCancel = (row: SimRow) => { setNote(''); setModal({ kind: 'cancel', row }); };

  /**
   * Đọc mới rồi so với số đang hiện NGAY TRƯỚC KHI GHI: người khác có thể vừa gia hạn
   * hoặc sửa ngày. Lệch thì nạp số mới, đóng hộp, không ghi gì.
   */
  const unchanged = async (list: SimRow[]): Promise<boolean> => {
    const cur = await freshCatalog(['devices', 'assets', 'simRenewals']);
    const byId = new Map(simRows(cur, now).map(r => [r.device.id, r]));
    const moved = list.filter(r => {
      const c = byId.get(r.device.id);
      return !c || c.term.expiry !== r.term.expiry || c.term.latest?.id !== r.term.latest?.id || c.term.activated !== r.term.activated;
    });
    if (!moved.length) return true;
    setD(cur); setModal(null);
    toast.warning('Chưa ghi', `${moved.length} SIM vừa được người khác thay đổi. Đã nạp số mới, hãy xem lại rồi làm lại.`);
    return false;
  };

  /** Khung chung cho ba việc ghi: khoá nút, báo dừng ở đâu nếu lỗi giữa chừng, nạp lại. */
  const run = async (list: SimRow[], write: (tick: () => void) => Promise<void>, done: string) => {
    setSaving(true);
    let n = 0;
    try {
      if (!(await unchanged(list))) return;
      await write(() => { n++; });
      toast.success(done, list.length === 1 ? list[0].device.serial : `${n} SIM`);
      setModal(null); setPicked(new Set());
    } catch (e) {
      toast.error(n ? `Dừng sau ${n}/${list.length} SIM` : 'Không lưu được', pbErrorMessage(e));
      setModal(null);
    } finally {
      setSaving(false);
      // Ghi xong mới nạp lại; lỗi đọc ở đây không được che kết quả ghi ở trên.
      await getCatalog().then(setD).catch(() => {});
    }
  };

  const who = () => String(pb.authStore.record?.name ?? '').trim();

  const plans = modal?.kind === 'renew' ? planRenew(modal.rows, now, newExpiry) : [];
  const badPlans = plans.filter(p => p.problem).length;
  const saveRenew = () => {
    if (modal?.kind !== 'renew') return;
    if (badPlans) return toast.warning('Hạn mới chưa hợp lệ', `${badPlans} SIM cần sửa lại ngày hết hạn mới.`);
    void run(modal.rows, async tick => {
      for (const p of plans) {
        await renewalRepo.create({
          device: p.device.id, old_expiry: p.oldExpiry, new_expiry: p.newExpiry,
          renewed_on: now, by_name: who(), note: note.trim(), cancelled_at: '',
        });
        tick();
      }
    }, 'Đã gia hạn');
  };

  /** Đã có lần gia hạn còn hiệu lực thì hạn tính theo lần đó — không cho sửa hạn đầu nữa. */
  const expiryLocked = modal?.kind === 'dates' && modal.rows.some(r => r.term.latest);
  const overwrites = modal?.kind === 'dates' && modal.rows.length > 1
    ? modal.rows.filter(r => r.term.activated).length : 0;
  const saveDates = () => {
    if (modal?.kind !== 'dates') return;
    if (!activated && modal.rows.length > 1) return toast.warning('Thiếu ngày kích hoạt', 'Chọn ngày trước khi lưu.');
    const problem = checkSimDates(activated, expiryLocked ? '' : firstExpiry, now);
    if (problem) return toast.warning('Ngày chưa hợp lệ', problem);
    // Trùng "kích hoạt + 1 năm" thì để trống: sau này sửa ngày kích hoạt, hạn tự đi theo.
    const first = activated && firstExpiry === addYears(activated) ? '' : firstExpiry;
    void run(modal.rows, async tick => {
      for (const r of modal.rows) {
        await deviceRepo.update(r.device.id, {
          sim_activated: activated, ...(expiryLocked ? {} : { sim_first_expiry: first }),
        });
        tick();
      }
    }, 'Đã lưu ngày kích hoạt');
  };

  const saveCancel = () => {
    if (modal?.kind !== 'cancel') return;
    const { latest } = modal.row.term;
    if (!latest) return;
    if (!note.trim()) return toast.warning('Thiếu lý do', 'Ghi lý do thu hồi để người sau biết.');
    void run([modal.row], async tick => {
      await renewalRepo.cancel(latest.id, { cancelled_at: now, cancelled_by: who(), cancel_reason: note.trim() });
      tick();
    }, 'Đã thu hồi lần gia hạn');
  };

  const zoneOpts = [
    { value: '', label: 'Tất cả KCN' },
    ...(d?.zones ?? []).map(z => ({ value: z.id, label: z.name })),
    { value: NO_ZONE, label: 'Chưa gắn KCN' },
  ];

  return (
    <div className="space-y-6">
      {/* ---------------------- Đầu trang ---------------------- */}
      <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2 className="text-2xl font-bold text-ink">{SIM_TERMS_LABEL}</h2>
          <p className="mt-1 text-sm text-soft">
            Gia hạn mặc định thêm 1 năm từ hạn cũ, sửa được ngày. Báo trước {SIM_WARN_DAYS} ngày khi SIM sắp hết hạn.
          </p>
        </div>
        <button onClick={() => void load(true)} disabled={loading}
          className="vl-btn vl-btn-secondary flex items-center gap-2">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Tải lại
        </button>
      </div>

      {error && <div className="vl-alert vl-alert-light-danger text-[12px]"><b>Không đọc được dữ liệu:</b> {error}</div>}

      {/* ------------- Bốn ô số liệu, bấm để lọc ------------- */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {TILES.map(t => (
          <button key={t.state} type="button" id={`sim-tile-${t.state}`} aria-pressed={state === t.state}
            onClick={() => setState(s => (s === t.state ? '' : t.state))}
            className={`rounded-[var(--radius)] text-left outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
              state === t.state ? 'ring-2 ring-accent' : ''}`}>
            <StatTile label={t.state === 'none' ? 'Chưa có ngày' : SIM_STATE_LABEL[t.state]} value={counts[t.state]} unit="SIM" icon={t.icon}
              tone={counts[t.state] ? t.tone : 'neutral'} sub={t.sub} loading={!d && !error} />
          </button>
        ))}
      </div>

      {/* ---------------------- Bộ lọc ---------------------- */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-[240px]">
          <Select label="Khu công nghiệp" value={zone} onChange={setZone} options={zoneOpts} />
        </div>
        <div className="relative w-full sm:w-[280px]">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Tìm số SIM, điểm đo..." aria-label="Tìm SIM"
            className="w-full rounded-lg border border-[var(--border)] bg-surface py-2 pl-10 pr-4 text-sm text-dim
              focus:outline-none focus:ring-1 focus:ring-accent" />
        </div>
        {state && (
          <button onClick={() => setState('')} className="vl-btn vl-btn-secondary vl-btn-sm">
            Bỏ lọc “{SIM_STATE_LABEL[state]}”
          </button>
        )}
      </div>

      {/* ---------------- Thao tác hàng loạt ---------------- */}
      {pickedRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-accent-soft px-4 py-3">
          <span className="text-[13px] font-bold text-accent">Đã chọn {pickedRows.length} SIM</span>
          <button onClick={() => openRenew(renewable)} disabled={!renewable.length}
            className="vl-btn vl-btn-primary vl-btn-sm flex items-center gap-2">
            <CalendarPlus className="h-4 w-4" /> Gia hạn
          </button>
          <button onClick={() => openDates(pickedRows)} className="vl-btn vl-btn-outline-primary vl-btn-sm flex items-center gap-2">
            <Edit2 className="h-4 w-4" /> Nhập ngày kích hoạt
          </button>
          <button onClick={() => setPicked(new Set())} className="vl-btn vl-btn-secondary vl-btn-sm">Bỏ chọn</button>
          {renewable.length < pickedRows.length && (
            <span className="text-[12px] text-soft">
              {pickedRows.length - renewable.length} SIM chưa có ngày kích hoạt nên chưa gia hạn được.
            </span>
          )}
        </div>
      )}

      {/* ------------------------ Bảng ------------------------ */}
      <ZoneTables groups={groups} unit="SIM" loading={loading && !d} minWidth={1000}
        empty={rows.length ? 'Không có SIM nào khớp bộ lọc.' : 'Chưa khai SIM nào.'}
        rowKey={r => r.device.id}
        columns={<>
          <th className={`${TH_CLS} w-[5%] pl-8`}>
            <input type="checkbox" aria-label="Chọn tất cả SIM đang hiện"
              checked={shown.length > 0 && shown.every(r => picked.has(r.device.id))}
              onChange={e => setPicked(new Set(e.target.checked ? shown.map(r => r.device.id) : []))} />
          </th>
          <th className={`${TH_CLS} w-[21%]`}>Số SIM</th>
          <th className={`${TH_CLS} w-[24%]`}>Đang ở</th>
          <th className={`${TH_CLS} w-[12%]`}>Kích hoạt</th>
          <th className={`${TH_CLS} w-[14%]`}>Hết hạn</th>
          <th className={`${TH_CLS} w-[12%]`}>Trạng thái</th>
          <th className={`${TH_CLS} w-[12%] pr-8 text-right`}>Thao tác</th>
        </>}
        renderRow={r => (
          <tr className="transition-colors hover:bg-subtle/50">
            <td className="px-6 py-4 pl-8">
              <input type="checkbox" aria-label={`Chọn ${r.device.serial}`} checked={picked.has(r.device.id)}
                onChange={e => setPicked(s => {
                  const next = new Set(s);
                  if (e.target.checked) next.add(r.device.id); else next.delete(r.device.id);
                  return next;
                })} />
            </td>
            <td className="truncate px-6 py-4">
              <button type="button" onClick={() => setOpenId(r.device.id)} title="Xem lịch sử gia hạn"
                className="font-mono text-sm font-bold text-ink hover:text-accent hover:underline">
                {r.device.serial}
              </button>
            </td>
            <td className="truncate px-6 py-4 text-[12px] text-soft" title={placeOf(r)}>
              {r.atPoint ? <span className="font-mono text-dim">{placeOf(r)}</span> : placeOf(r)}
            </td>
            <td className="px-6 py-4 text-sm tabular-nums text-soft">{dmy(r.term.activated) || '—'}</td>
            <td className="px-6 py-4 text-sm tabular-nums text-dim">
              {dmy(r.term.expiry) || '—'}
              {r.term.expiry && <div className="text-[11px] text-faint">{daysText(r.term.days)}</div>}
            </td>
            <td className="px-6 py-4"><SimTermTag state={r.term.state} /></td>
            <td className="px-6 py-4 pr-8 text-right">
              <div className="flex justify-end gap-2">
                <button onClick={() => openRenew([r])} disabled={!r.term.expiry} aria-label={`Gia hạn ${r.device.serial}`}
                  title={r.term.expiry ? 'Gia hạn' : 'Nhập ngày kích hoạt trước'}
                  className="rounded p-2 text-soft transition-colors hover:bg-accent-soft hover:text-accent disabled:cursor-not-allowed disabled:opacity-75">
                  <CalendarPlus className="h-5 w-5" />
                </button>
                <button onClick={() => openDates([r])} title="Sửa ngày kích hoạt" aria-label={`Sửa ngày ${r.device.serial}`}
                  className="rounded p-2 text-soft transition-colors hover:bg-accent-soft hover:text-accent">
                  <Edit2 className="h-5 w-5" />
                </button>
              </div>
            </td>
          </tr>
        )} />

      {/* ---------------- Chi tiết + lịch sử gia hạn ---------------- */}
      {/* Hộp nhập nằm DƯỚI panel trượt, nên mở hộp thì panel tạm ẩn, đóng hộp lại hiện. */}
      <SideSheet open={!!open && !modal} onClose={() => setOpenId('')} width={520}
        title={<span className="font-mono">{open?.device.serial}</span>} subtitle={open && placeOf(open)}
        headerExtra={open && <SimTermTag state={open.term.state} />}
        footer={open && <>
          <button className="vl-btn vl-btn-secondary" onClick={() => openDates([open])}>Sửa ngày kích hoạt</button>
          <button className="vl-btn vl-btn-primary" disabled={!open.term.expiry} onClick={() => openRenew([open])}>Gia hạn</button>
        </>}>
        {open && (
          <div className="space-y-5 p-5">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-[11px] font-bold uppercase text-faint">Kích hoạt</dt>
                <dd className="mt-1 font-bold text-ink">{dmy(open.term.activated) || 'chưa nhập'}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-faint">Hết hạn</dt>
                <dd className="mt-1 font-bold text-ink">{dmy(open.term.expiry) || 'chưa tính được'}</dd>
                {open.term.expiry && <dd className="text-[12px] text-soft">{daysText(open.term.days)}</dd>}</div>
            </dl>
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-faint">Lịch sử gia hạn</p>
              {open.term.history.length === 0
                ? <p className="text-[13px] italic text-faint">Chưa gia hạn lần nào.</p>
                : (
                  <ul className="space-y-2">
                    {open.term.history.map(h => (
                      <li key={h.id} className="rounded-xl border border-[var(--border)] px-4 py-3 text-[13px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`font-bold tabular-nums ${h.cancelled_at ? 'text-faint line-through' : 'text-ink'}`}>
                            {dmy(h.old_expiry)} → {dmy(h.new_expiry)}
                          </span>
                          {h.cancelled_at ? <span className="vl-badge vl-badge-neutral">Đã thu hồi</span>
                            : h.id === open.term.latest?.id && (
                              <button onClick={() => openCancel(open)} className="vl-btn vl-btn-secondary vl-btn-sm flex items-center gap-1.5">
                                <Undo2 className="h-3.5 w-3.5" /> Thu hồi lần này
                              </button>
                            )}
                        </div>
                        <p className="mt-1 text-[12px] text-soft">
                          Gia hạn ngày {dmy(h.renewed_on)}{h.by_name ? ` · ${h.by_name}` : ''}{h.note ? ` · ${h.note}` : ''}
                        </p>
                        {h.cancelled_at && (
                          <p className="mt-0.5 text-[12px] text-soft">
                            Thu hồi ngày {dmy(h.cancelled_at)}{h.cancelled_by ? ` · ${h.cancelled_by}` : ''}{h.cancel_reason ? ` · ${h.cancel_reason}` : ''}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          </div>
        )}
      </SideSheet>

      {/* ------------------------- Gia hạn ------------------------- */}
      <FormModal open={modal?.kind === 'renew'} title={`Gia hạn ${plans.length} SIM`} saving={saving}
        onClose={() => setModal(null)} onSubmit={saveRenew} submitLabel="Gia hạn">
        <p className="text-[13px] text-soft">Hạn mới điền sẵn là hạn cũ cộng 1 năm. Thời hạn khác thì sửa ngày ở cột “Hạn mới”.</p>
        {plans.length > 1 && (
          <Field label="Đặt cùng một hạn mới cho tất cả" hint="Không bắt buộc. Chọn ngày ở đây sẽ thay ngày của mọi SIM bên dưới">
            <DatePicker value={sameDay} usePortal onChange={v => {
              // Ô ngày báo lại cả khi chỉ bấm vào rồi rời đi — không đổi thì đừng đè các dòng đã sửa riêng.
              if (v === sameDay) return;
              setSameDay(v);
              if (v) setNewExpiry(Object.fromEntries(plans.map(p => [p.device.id, v])));
            }} />
          </Field>
        )}
        <div className="max-h-[45vh] overflow-y-auto rounded-lg border border-[var(--border)]">
          <table className="vl-table w-full table-fixed text-left text-sm">
            <thead><tr className="border-b border-[var(--border)]">
              <th className="w-[40%] px-3 py-3 sm:w-1/2 sm:px-4">Số SIM</th><th className="px-3 py-3 sm:px-4">Hạn mới</th>
            </tr></thead>
            <tbody className="divide-y divide-[var(--border)]">
              {plans.map(p => (
                <tr key={p.device.id}>
                  <td className="px-3 py-2 sm:px-4">
                    <span className="block break-all font-mono text-[13px] font-bold text-ink">{p.device.serial}</span>
                    <span className="text-[12px] tabular-nums text-soft">Hạn cũ {dmy(p.oldExpiry)}</span>
                  </td>
                  <td className="px-3 py-2 sm:px-4">
                    <DatePicker value={p.newExpiry} usePortal
                      onChange={v => setNewExpiry(s => ({ ...s, [p.device.id]: v }))} />
                    {p.problem && <p className="mt-1 text-[11px] font-semibold text-bad">Hạn mới {p.problem}</p>}
                    {p.stillOver && <p className="mt-1"><span className="vl-badge vl-badge-danger">vẫn quá hạn</span></p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {plans.some(p => p.stillOver) && (
          <div className="vl-alert vl-alert-light-warning text-[12px]">
            Có SIM sau lần gia hạn này vẫn quá hạn. Sửa hạn mới, hoặc gia hạn thêm lần nữa.
          </div>
        )}
        <Field label="Ghi chú" hint="Không bắt buộc, ví dụ số hóa đơn của nhà mạng">
          <TextInput value={note} onChange={setNote} />
        </Field>
      </FormModal>

      {/* ---------------------- Ngày kích hoạt ---------------------- */}
      <FormModal open={modal?.kind === 'dates'} saving={saving} onClose={() => setModal(null)} onSubmit={saveDates}
        title={modal?.kind === 'dates' && modal.rows.length > 1 ? `Ngày kích hoạt của ${modal.rows.length} SIM` : 'Ngày kích hoạt SIM'}>
        {modal?.kind === 'dates' && (
          <p className="break-words font-mono text-[12px] text-soft">
            {modal.rows.slice(0, 6).map(r => r.device.serial).join(', ')}
            {modal.rows.length > 6 && ` và ${modal.rows.length - 6} SIM khác`}
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Ngày kích hoạt" required={modal?.kind === 'dates' && modal.rows.length > 1}>
            <DatePicker value={activated} onChange={setActivated} usePortal />
          </Field>
          {expiryLocked ? (
            <Field label="Ngày hết hạn" hint="Đã có lần gia hạn nên hạn tính theo lần đó. Muốn sửa thì thu hồi lần gia hạn trước.">
              <DerivedValue value={modal?.kind === 'dates' && modal.rows.length === 1 ? dmy(modal.rows[0].term.expiry) : ''}
                placeholder="theo lần gia hạn" />
            </Field>
          ) : (
            <Field label="Ngày hết hạn"
              hint={`Để trống = kích hoạt + 1 năm${activated ? ` (${dmy(addYears(activated))})` : ''}. Chỉ nhập khi SIM đã gia hạn từ trước.`}>
              <DatePicker value={firstExpiry} onChange={setFirstExpiry} usePortal />
            </Field>
          )}
        </div>
        {overwrites > 0 && (
          <div className="vl-alert vl-alert-light-warning text-[12px]">
            {overwrites} SIM đã có ngày kích hoạt, lưu sẽ thay bằng ngày ở trên.
          </div>
        )}
      </FormModal>

      {/* --------------------- Thu hồi lần gia hạn -------------------- */}
      <FormModal open={modal?.kind === 'cancel'} title="Thu hồi lần gia hạn" saving={saving}
        onClose={() => setModal(null)} onSubmit={saveCancel} submitLabel="Thu hồi">
        {modal?.kind === 'cancel' && modal.row.term.latest && (
          <p className="text-sm text-soft">
            SIM <b className="font-mono text-ink">{modal.row.device.serial}</b> trở về hạn{' '}
            <b className="text-ink">{dmy(modal.row.term.latest.old_expiry)}</b>. Dòng đã thu hồi vẫn nằm trong lịch sử.
          </p>
        )}
        <Field label="Lý do thu hồi" required>
          <TextInput value={note} onChange={setNote} placeholder="Ví dụ: bấm nhầm SIM" />
        </Field>
      </FormModal>
    </div>
  );
}
