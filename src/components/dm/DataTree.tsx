/**
 * Màn "Tra cứu điểm đo & công tơ" — cây ĐƠN VỊ theo DỮ LIỆU THẬT trong PocketBase:
 *
 *   KCN (dm_zone)
 *    └── Lộ đường dây (dm_line)
 *         └── Trạm (dm_station)
 *              └── Điểm đo (dm_point)  — kèm khách hàng, chính/phụ, đấu nối, HSN
 *
 * Không mô tả schema — mỗi nút là một BẢN GHI thật. Bản ghi mất cha (trạm không
 * còn KCN, điểm đo không còn trạm) gom vào nhánh "Chưa gắn" ở cuối để không bị
 * khuất — quan hệ đặt `cascadeDelete=false` nên tình huống này có thể xảy ra.
 *
 * "CHƯA GẮN LỘ" KHÁC "CHƯA GẮN CHA" (thêm 22/09/2026). Trạm chưa khai lộ là
 * chuyện BÌNH THƯỜNG — 133 trạm hiện đều vậy — nên nhánh đó nằm TRONG KCN, mang
 * màu KCN, không có biểu tượng cảnh báo. Còn "Chưa gắn cha" là hỏng dữ liệu
 * thật (trạm trỏ tới KCN đã xoá) nên vẫn nằm riêng ở cuối với dấu cảnh báo.
 *
 * BỐ CỤC: hai card cạnh nhau — cây chiếm 1/3 bên TRÁI, chi tiết chiếm 2/3 bên
 * PHẢI. Bấm một nút bên cây thì card chi tiết đổi nội dung theo (`TreeDetail`).
 * Bản đầu 25/08 đặt ngược lại (cây bên phải) theo đúng nguyên văn yêu cầu,
 * nhưng user xem thực tế rồi chốt để cây bên trái cho dễ nhìn — mắt đọc từ
 * trái sang, chỗ CHỌN nên đứng trước chỗ XEM.
 *
 * Dưới 1024px không xếp chồng hai card mà cho chi tiết TRƯỢT LÊN từ dưới dạng
 * drawer, vì panel chi tiết dài, xếp dọc thì mỗi lần bấm lại phải cuộn đi tìm.
 *
 * MÀU KCN chạy suốt cả nhánh (user chốt 25/08/2026): đường dẫn hướng dọc và
 * biểu tượng trạm đều lấy màu của KCN cha, nhạt dần theo từng cấp. Cuộn tới
 * giữa danh sách 45 điểm đo mà đầu KCN đã trôi khỏi màn hình thì màu là thứ
 * duy nhất còn nói cho biết đang đứng ở KCN nào.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Building2, Factory, Gauge, ChevronRight, RefreshCw, Search,
  FoldVertical, UnfoldVertical, AlertTriangle, CornerDownRight, Cable,
} from 'lucide-react';
import { isAbortError, pbErrorMessage } from '../../lib/dm/repo';
import { freshCatalog, getCatalog, useCatalogSync } from '../../lib/dm/catalogStore';
import type { CatalogData } from '../../lib/dm/repo';
import type { Line, Point, Station, Zone } from '../../lib/dm/types';
import { isHeadPoint, pointZoneId } from '../../lib/dm/pointScope';
import { useScopeAreas, type Scope } from '../../lib/scope';
import { kcnColorOf } from '../../lib/kcnColors';
import { PointBadgeIcon, StatusIcon } from './pointIcons';
import { TreeDetail } from './TreeDetail';
import type { Sel } from './TreeDetail';

/**
 * Xếp điểm đo trong một trạm theo phân cấp: mỗi điểm chính kéo theo các điểm
 * phụ của nó (thụt lề). Điểm phụ chưa gán cha xếp cuối để không bị mất.
 */
function orderPoints(list: Point[]): { point: Point; isChild: boolean }[] {
  const rows: { point: Point; isChild: boolean }[] = [];
  const placed = new Set<string>();
  for (const p of list.filter(x => x.role === 'chinh')) {
    rows.push({ point: p, isChild: false });
    placed.add(p.id);
    for (const child of list.filter(x => x.parent_point === p.id)) {
      rows.push({ point: child, isChild: true });
      placed.add(child.id);
    }
  }
  for (const p of list) if (!placed.has(p.id)) rows.push({ point: p, isChild: false });
  return rows;
}

/** Nút bấm mở/đóng — mũi tên xoay, vùng bấm rộng cả hàng. */
function Caret({ open, hidden }: { open: boolean; hidden?: boolean }) {
  if (hidden) return <span className="w-4 shrink-0" />;
  return (
    <ChevronRight
      className={`h-4 w-4 shrink-0 text-faint transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
    />
  );
}

function Count({ n, label, hex }: { n: number; label: string; hex: string }) {
  return (
    <span
      className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold"
      style={{ backgroundColor: `${hex}1f`, color: hex }}
    >
      {n} {label}
    </span>
  );
}

/**
 * Thu danh mục về các KCN được xem. Điểm đo tính KCN theo TRẠM/LỘ (`pointZoneId`); khách khai ở
 * KCN khác mà có điểm đo trong phạm vi thì vẫn giữ, không thì điểm đo đó hiện "chưa có khách".
 * `devices`/`assets` giữ nguyên: chỉ hiện qua điểm đo đang chọn.
 */
function catalogInAreas(d: CatalogData, areas: string[]): CatalogData {
  const zones = d.zones.filter(z => areas.includes(z.name));
  const ids = new Set(zones.map(z => z.id));
  const stationById = new Map(d.stations.map(s => [s.id, s]));
  const points = d.points.filter(p => ids.has(pointZoneId(p, stationById, d.lines) ?? ''));
  const owners = new Set(points.map(p => p.customer));
  return {
    ...d, zones, points,
    lines: d.lines.filter(l => ids.has(l.zone)),
    stations: d.stations.filter(s => ids.has(s.zone)),
    customers: d.customers.filter(c => ids.has(c.zone ?? '') || owners.has(c.id)),
  };
}

export default function DataTree({ scope = 'vanphong' }: { scope?: Scope }) {
  const { areas, isOffice } = useScopeAreas(scope);
  /** Danh mục đầy đủ; màn hình chỉ dùng `data` đã thu theo phạm vi của khối. */
  const [all, setData] = useState<CatalogData | null>(null);
  const data = useMemo(() => (all && !isOffice ? catalogInAreas(all, areas) : all), [all, isOffice, areas]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  /** Phần tử đang chọn — quyết định nội dung card chi tiết. */
  const [sel, setSel] = useState<Sel>(null);
  /** Drawer chi tiết ở màn nhỏ. Màn lớn không dùng biến này. */
  const [drawer, setDrawer] = useState(false);

  /** Bấm một nút cây: vừa chọn (đổi card chi tiết) vừa đóng/mở nhánh như cũ. */
  const pick = (kind: NonNullable<Sel>['kind'], id: string) => {
    setSel({ kind, id });
    setDrawer(true);
  };
  const isSel = (kind: NonNullable<Sel>['kind'], id: string) =>
    sel?.kind === kind && sel.id === id;

  /** `force`: nút Tải lại — đọc mới từ máy chủ; còn lại lấy từ kho chung. */
  const load = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const d = await (force ? freshCatalog() : getCatalog());
      setData(d);
      // Mở sẵn cấp KCN để nhìn thấy ngay có gì.
      setOpenIds(new Set(d.zones.map(z => z.id)));
    } catch (e) {
      // Request bị huỷ giữa chừng thì giữ nguyên màn hình cũ: lần nạp mới đang
      // chạy sẽ đổ dữ liệu vào, hiện lỗi đỏ ở đây chỉ làm người dùng hoang mang.
      if (isAbortError(e)) return;
      setError(pbErrorMessage(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);
  useCatalogSync(setData);

  const toggle = (id: string) =>
    setOpenIds(s => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const customerOf = (p: Point) => data?.customers.find(c => c.id === p.customer);

  /* --------- lọc theo ô tìm kiếm, giữ nguyên cấu trúc cha-con --------- */
  const q = query.trim().toLowerCase();
  /**
   * Số chế tạo mọi vật tư từng treo ở điểm đo (cả đã tháo) — để tra "công tơ này của ai"
   * ngay trên cây, thay màn "Thông tin khách hàng & Công tơ" đã xoá (22/12/2026).
   */
  const serialsOf = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const a of data?.assets ?? []) {
      if (!a.point || !a.serial) continue;
      const list = m.get(a.point);
      if (list) list.push(a.serial.toLowerCase()); else m.set(a.point, [a.serial.toLowerCase()]);
    }
    return m;
  }, [data]);
  const matchPoint = (p: Point) => {
    if (!q) return true;
    const c = customerOf(p);
    return [p.line_id, p.line_name, c?.mkh, c?.name].some(x => x?.toLowerCase().includes(q))
      || (serialsOf.get(p.id) ?? []).some(x => x.includes(q));
  };
  /** Nhánh đang mở TRƯỚC khi tìm — xoá ô tìm thì trả cây về như cũ. */
  const openBeforeSearch = useRef<Set<string> | null>(null);
  /* Gõ tìm thì tự mở tới điểm đo khớp: lọc xong mà nhánh vẫn đóng thì không thấy kết quả đâu. */
  useEffect(() => {
    if (!data) return;
    if (!q) {
      if (openBeforeSearch.current) setOpenIds(openBeforeSearch.current);
      openBeforeSearch.current = null;
      return;
    }
    openBeforeSearch.current ??= openIds;
    const next = new Set(openBeforeSearch.current);
    const lineById = new Map(data.lines.map(l => [l.id, l]));
    const stationById = new Map(data.stations.map(s => [s.id, s]));
    for (const p of data.points) {
      if (!matchPoint(p)) continue;
      const st = p.station ? stationById.get(p.station) : undefined;
      const line = lineById.get((isHeadPoint(p) ? p.line : st?.line) ?? '');
      const zone = st?.zone ?? line?.zone;
      if (zone) next.add(zone);
      if (st) next.add(st.id);
      if (line) next.add(line.id);
      else if (zone) next.add(`loose-${zone}`);
    }
    setOpenIds(next);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data]);
  const matchStation = (s: Station) => !q || s.code.toLowerCase().includes(q);
  const matchLine = (l: Line) =>
    !q || l.code.toLowerCase().includes(q) || (l.name ?? '').toLowerCase().includes(q);
  const matchZone = (z: Zone) =>
    !q || z.code.toLowerCase().includes(q) || z.name.toLowerCase().includes(q);

  /*
    Cây 4 cấp. Trạm gom theo LỘ, phần còn lại rơi vào `loose` — nhánh "Chưa gắn
    lộ" của chính KCN đó.

    `loose` xét theo LỘ CÓ THẬT chứ không chỉ theo ô trống: trạm trỏ tới một lộ
    đã bị xoá cũng phải hiện ra, không thì nó biến mất khỏi cây mà không ai biết.
  */
  const withPoints = (s: Station) => ({
    station: s,
    points: data ? data.points.filter(p => p.station === s.id) : [],
  });

  const tree = useMemo(() => {
    if (!data) return [];
    return data.zones.map(z => {
      const zoneStations = data.stations.filter(s => s.zone === z.id);
      const zoneLines = data.lines.filter(l => l.zone === z.id);
      const lineIds = new Set(zoneLines.map(l => l.id));
      return {
        zone: z,
        lines: zoneLines.map(l => ({
          line: l,
          /* Điểm ĐẦU NGUỒN nằm thẳng dưới lộ — nó đo tổng lộ, không thuộc trạm nào. */
          heads: data.points.filter(p => isHeadPoint(p) && p.line === l.id),
          stations: zoneStations.filter(s => s.line === l.id).map(withPoints),
        })),
        loose: zoneStations.filter(s => !s.line || !lineIds.has(s.line)).map(withPoints),
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  /** Nhánh giữ lại khi lọc: khớp chính nó, hoặc có con khớp. */
  const visibleTree = useMemo(() => {
    const filterStations = (
      list: { station: Station; points: Point[] }[], inherited: boolean,
    ) => list
      .map(({ station, points }) => {
        const hit = inherited || matchStation(station);
        const pts = points.filter(p => hit || matchPoint(p));
        return { station, points: pts, keep: hit || pts.length > 0 };
      })
      .filter(s => s.keep);

    return tree
      .map(({ zone, lines, loose }) => {
        const zoneHit = matchZone(zone);
        const ls = lines
          .map(({ line, heads, stations }) => {
            const lineHit = zoneHit || matchLine(line);
            const sts = filterStations(stations, lineHit);
            const hs = heads.filter(p => lineHit || matchPoint(p));
            return { line, heads: hs, stations: sts, keep: lineHit || sts.length > 0 || hs.length > 0 };
          })
          .filter(l => l.keep);
        const lo = filterStations(loose, zoneHit);
        return { zone, lines: ls, loose: lo, keep: zoneHit || ls.length > 0 || lo.length > 0 };
      })
      .filter(z => z.keep);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, q, data]);

  /* ------------------------ bản ghi mất cha ------------------------ */
  const orphanStations = useMemo(
    () => (data?.stations ?? []).filter(s => !data?.zones.some(z => z.id === s.zone)), [data]);
  const orphanPoints = useMemo(
    /* Điểm đầu nguồn không có trạm là ĐÚNG thiết kế (nằm dưới lộ) — không phải mồ côi. */
    () => (data?.points ?? []).filter(p => !isHeadPoint(p) && !data?.stations.some(s => s.id === p.station)), [data]);

  const totalPoints = data?.points.length ?? 0;
  const isEmpty = !loading && !error && (data?.zones.length ?? 0) === 0
    && orphanStations.length === 0 && orphanPoints.length === 0;

  /* -------------------------- hàng điểm đo -------------------------- */
  const PointRow = ({ p, isChild, hex }: { p: Point; isChild?: boolean; hex: string }) => {
    const c = customerOf(p);
    return (
      <button type="button" onClick={() => pick('point', p.id)}
        className={`flex w-full flex-wrap items-center gap-2 rounded-lg border-l-2 py-2 pr-3 text-left transition-colors ${
          isSel('point', p.id) ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-subtle'
        } ${isChild ? 'pl-9' : 'pl-3'}`}>
        {isChild && <CornerDownRight className="h-3.5 w-3.5 shrink-0" style={{ color: `${hex}99` }} />}
        <PointBadgeIcon point={p} />
        <span className={`min-w-0 flex-1 truncate text-[13px] ${isChild ? 'text-dim' : 'font-semibold text-ink'}`}
          title={c ? `${c.mkh} · ${c.name}` : 'chưa gắn khách hàng'}>
          {p.code || p.line_name || p.line_id}
        </span>
        <StatusIcon status={p.status} />
      </button>
    );
  };

  /*
    Khối TRẠM + ĐIỂM ĐO. Tách riêng vì dùng ở HAI chỗ giống hệt nhau: dưới một
    lộ, và dưới nhánh "Chưa gắn lộ". Chép đôi thì sửa một chỗ quên chỗ kia.
  */
  const StationBlock = ({ list, hex }: {
    list: { station: Station; points: Point[] }[]; hex: string;
  }) => (<>
    {list.map(({ station, points }) => {
      const sOpen = openIds.has(station.id);
      return (
        <div key={station.id}>
          {/* --- Cấp 3: Trạm --- */}
          <button onClick={() => { toggle(station.id); pick('station', station.id); }}
            className={`flex w-full items-center gap-2.5 rounded-lg border-l-2 px-2 py-2 text-left transition-colors ${
              isSel('station', station.id) ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-subtle'
            }`}>
            <Caret open={sOpen} hidden={points.length === 0} />
            <Factory className="h-4 w-4 shrink-0" style={{ color: hex }} />
            <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-bold text-dim">
              {station.code}
            </span>
            {station.sdm_kva != null && (
              <span className="shrink-0 text-[11px] font-semibold text-faint">
                {station.sdm_kva} kVA
              </span>
            )}
            <Count n={points.length} label="điểm đo" hex={hex} />
          </button>

          {/* --- Cấp 4: Điểm đo --- */}
          {sOpen && points.length > 0 && (
            <div className="ml-[9px] border-l-2 pl-4" style={{ borderColor: `${hex}40` }}>
              {orderPoints(points).map(({ point, isChild }) => (
                <PointRow key={point.id} p={point} isChild={isChild} hex={hex} />
              ))}
            </div>
          )}
        </div>
      );
    })}
  </>);

  return (
    <div className="space-y-4">
      {/* Thanh công cụ */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Tìm KCN, lộ, trạm, điểm đo, khách hàng, số công tơ…"
            className="w-full rounded-lg border border-[var(--border)] bg-surface py-2.5 pl-10 pr-3 text-sm outline-none transition-all focus:border-accent focus:ring-2 focus:ring-accent placeholder:text-faint"
          />
        </div>
        {/* Mở hết phải gồm cả cấp LỘ và các nhánh "Chưa gắn lộ", không thì bấm
            xong vẫn còn hai cấp đóng. */}
        <button onClick={() => setOpenIds(new Set([
          ...(data?.zones ?? []).map(z => z.id),
          ...(data?.zones ?? []).map(z => `loose-${z.id}`),
          ...(data?.lines ?? []).map(l => l.id),
          ...(data?.stations ?? []).map(s => s.id),
        ]))} className="vl-btn vl-btn-secondary vl-btn-sm">
          <UnfoldVertical className="h-3.5 w-3.5" /> <span>Mở hết</span>
        </button>
        <button onClick={() => setOpenIds(new Set())} className="vl-btn vl-btn-secondary vl-btn-sm">
          <FoldVertical className="h-3.5 w-3.5" /> <span>Thu hết</span>
        </button>
        <button onClick={() => void load(true)} className="vl-btn vl-btn-secondary vl-btn-sm" disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Tải lại</span>
        </button>
      </div>

      {error && <div className="vl-alert vl-alert-light-danger">Không đọc được dữ liệu: {error}</div>}

      {/* Tổng quan */}
      {data && !isEmpty && (
        <div className="flex flex-wrap gap-2 text-[12px] text-soft">
          <span><b className="text-ink">{data.zones.length}</b> KCN</span>·
          <span><b className="text-ink">{data.lines.length}</b> lộ</span>·
          <span><b className="text-ink">{data.stations.length}</b> trạm</span>·
          <span><b className="text-ink">{totalPoints}</b> điểm đo</span>·
          <span><b className="text-ink">{data.customers.length}</b> khách hàng</span>
        </div>
      )}

      {isEmpty ? (
        <div className="vl-card py-16 text-center">
          <Building2 className="mx-auto h-10 w-10 text-faint" />
          <p className="mt-3 text-[15px] font-bold text-dim">Chưa có dữ liệu để vẽ cây</p>
          <p className="mt-1 text-[13px] text-faint">
            {isOffice
              ? <>Vào mục <b>Quản lý chung</b> khai khu công nghiệp, trạm và khách hàng trước.</>
              : 'Khối Kinh Doanh chưa khai trạm và điểm đo cho khu công nghiệp của bạn.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* ---- Card chi tiết (2/3, bên PHẢI) — chỉ từ lg trở lên ---- */}
          <div className="hidden lg:order-2 lg:col-span-2 lg:block">
            <div className="vl-card max-h-[calc(100vh-12rem)] overflow-y-auto p-5">
              <TreeDetail sel={sel} d={data} showSimTerm={isOffice} />
            </div>
          </div>

          {/* ---- Card sơ đồ cây (1/3, bên TRÁI) ---- */}
          <div className="vl-card max-h-[calc(100vh-12rem)] space-y-1 overflow-y-auto lg:order-1 lg:col-span-1">
          {visibleTree.length === 0 && !!q && (
            <p className="py-10 text-center text-[13px] italic text-faint">
              Không có kết quả cho “{query}”.
            </p>
          )}

          {visibleTree.map(({ zone, lines, loose }) => {
            const color = kcnColorOf(zone.name);
            const zOpen = openIds.has(zone.id);
            const allStations = [...lines.flatMap(l => l.stations), ...loose];
            const zPoints = allStations.reduce((n, s) => n + s.points.length, 0);

            return (
              <div key={zone.id}>
                {/* --- Cấp 1: KCN --- */}
                <button onClick={() => { toggle(zone.id); pick('zone', zone.id); }}
                  className={`flex w-full items-center gap-2.5 rounded-lg border-l-2 px-2 py-2.5 text-left transition-colors ${
                    isSel('zone', zone.id) ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-subtle'
                  }`}>
                  <Caret open={zOpen} />
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color.hex }} />
                  <Building2 className="h-4 w-4 shrink-0" style={{ color: color.hex }} />
                  <span className="font-mono text-[11px] font-bold text-faint">{zone.code}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-ink">{zone.name}</span>
                  <Count n={allStations.length} label="trạm" hex={color.hex} />
                  <Count n={zPoints} label="điểm đo" hex={color.hex} />
                </button>

                {zOpen && (
                  <div className="ml-[13px] border-l-2 pl-4"
                    style={{ borderColor: `${color.hex}59` }}>
                    {lines.length === 0 && loose.length === 0 ? (
                      <p className="px-3 py-2 text-[12px] italic text-faint">Chưa có trạm nào trong KCN này.</p>
                    ) : (<>
                      {/* --- Cấp 2: Lộ đường dây --- */}
                      {lines.map(({ line, heads, stations }) => {
                        const lOpen = openIds.has(line.id);
                        const lPoints = stations.reduce((n, x) => n + x.points.length, 0);
                        return (
                          <div key={line.id}>
                            <button onClick={() => { toggle(line.id); pick('line', line.id); }}
                              className={`flex w-full items-center gap-2.5 rounded-lg border-l-2 px-2 py-2 text-left transition-colors ${
                                isSel('line', line.id) ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-subtle'
                              }`}>
                              <Caret open={lOpen} hidden={stations.length === 0 && heads.length === 0} />
                              <Cable className="h-4 w-4 shrink-0" style={{ color: color.hex }} />
                              <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-bold text-dim"
                                title={line.name || line.code}>
                                {line.code}
                              </span>
                              {/* Lộ đã cắt/bỏ vẫn hiện, chỉ ghi rõ — trạm dưới nó không tự biến mất. */}
                              {line.active === false && (
                                <span className="shrink-0 text-[11px] font-bold uppercase text-faint">ngưng</span>
                              )}
                              <Count n={stations.length} label="trạm" hex={color.hex} />
                              <Count n={lPoints} label="điểm đo" hex={color.hex} />
                            </button>
                            {lOpen && (stations.length > 0 || heads.length > 0) && (
                              <div className="ml-[9px] border-l-2 pl-4" style={{ borderColor: `${color.hex}4d` }}>
                                {/* Đầu nguồn đứng TRƯỚC các trạm: nó đo tổng của cả nhánh bên dưới. */}
                                {heads.map(p => <PointRow key={p.id} p={p} hex={color.hex} />)}
                                <StationBlock list={stations} hex={color.hex} />
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/*
                        Trạm CHƯA GẮN LỘ — trạng thái bình thường, không phải lỗi.
                        Nằm trong KCN, mang màu KCN, không có dấu cảnh báo.
                      */}
                      {loose.length > 0 && (
                        <div>
                          <button onClick={() => toggle(`loose-${zone.id}`)}
                            className="flex w-full items-center gap-2.5 rounded-lg border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:bg-subtle">
                            <Caret open={openIds.has(`loose-${zone.id}`)} />
                            <Cable className="h-4 w-4 shrink-0 text-faint" />
                            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold italic text-faint">
                              Chưa gắn lộ
                            </span>
                            <Count n={loose.length} label="trạm" hex={color.hex} />
                          </button>
                          {openIds.has(`loose-${zone.id}`) && (
                            <div className="ml-[9px] border-l-2 border-dashed pl-4"
                              style={{ borderColor: `${color.hex}4d` }}>
                              <StationBlock list={loose} hex={color.hex} />
                            </div>
                          )}
                        </div>
                      )}
                    </>)}
                  </div>
                )}
              </div>
            );
          })}

          {/* --- Bản ghi mất cha --- */}
          {(orphanStations.length > 0 || orphanPoints.length > 0) && (
            <div className="mt-3 rounded-xl border border-dashed border-[var(--border)] p-3">
              <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-warn">
                <AlertTriangle className="h-4 w-4" /> Chưa gắn cha
              </p>
              <p className="mt-1 text-[11px] text-faint">
                Xóa KCN/trạm không xóa con của nó, nên các bản ghi này còn treo lại.
              </p>
              {orphanStations.map(s => (
                <div key={s.id} className="mt-2 flex items-center gap-2 px-1 text-[13px]">
                  <Factory className="h-4 w-4 shrink-0 text-faint" />
                  <span className="font-mono font-bold text-dim">{s.code}</span>
                  <span className="text-[11px] text-faint">không thuộc KCN nào</span>
                </div>
              ))}
              {orphanPoints.map(p => (
                <div key={p.id} className="mt-2 flex items-center gap-2 px-1 text-[13px]">
                  <Gauge className="h-4 w-4 shrink-0 text-faint" />
                  <span className="font-semibold text-dim">{p.line_name}</span>
                  <span className="text-[11px] text-faint">không thuộc trạm nào</span>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      )}

      {/* ---- Màn nhỏ: chi tiết trượt lên từ dưới ---- */}
      <AnimatePresence>
        {drawer && sel && (
          <motion.div className="fixed inset-0 z-40 flex items-end lg:hidden"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
            <motion.div
              className="relative max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-5 pt-6 shadow-2xl"
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'tween', duration: 0.25, ease: 'easeOut' }}
            >
              {/* Tay nắm — dấu hiệu quen thuộc rằng tấm này kéo/đóng được. */}
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--border)]" />
              <TreeDetail sel={sel} d={data} showSimTerm={isOffice} onClose={() => setDrawer(false)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
