import { useCallback, useEffect, useState } from 'react';
import { pb } from '../../lib/pocketbase';
import { fetchHes30Days, fetchHes30Index } from '../../lib/hes30min';
import { classifyMeterDay, type TouMeterResult } from '../../lib/touCheck';

/* ================================================================
   Dữ liệu cho mục "Cài đặt khung giờ công tơ" (Cảnh báo).

   - Chỉ số: file `ChiSo_30min` của NGÀY CUỐI trong index (= hôm qua nếu
     pipeline đêm chạy đều). Không ghi gì vào PocketBase.
   - Danh mục (KCN, điểm đo, khách hàng): lấy từ app — luật NGUỒN DỮ LIỆU,
     HES chỉ cho số công tơ.
   - Sidebar và màn hình dùng CHUNG một lượt tải (promise cấp module).
================================================================ */

export interface TouRowView extends TouMeterResult {
  serial: string;
  zone: string;
  point: string;
  customer: string;
  /** Đầu nguồn / đầu lộ, hoặc công tơ chưa có trong Danh mục ⇒ chỉ nhắc nhẹ. */
  soft: boolean;
  inCatalog: boolean;
}

export interface TouData {
  day: string;
  /** Số ngày dữ liệu chậm so với hôm qua (0 = đúng hôm qua). */
  lagDays: number;
  rows: TouRowView[];
}

const ymd = (v?: string) => String(v ?? '').slice(0, 10);

async function loadCatalog() {
  const opt = { requestKey: null } as const;
  const [assets, points, customers, stations, lines, zones] = await Promise.all([
    pb.collection('dm_asset').getFullList({ ...opt, filter: 'type = "CONGTO"', fields: 'serial,point,date_on,date_off' }),
    pb.collection('dm_point').getFullList({ ...opt, fields: 'id,code,role,customer,station,line,zone' }),
    pb.collection('dm_customer').getFullList({ ...opt, fields: 'id,name,short_name' }),
    pb.collection('dm_station').getFullList({ ...opt, fields: 'id,zone' }),
    pb.collection('dm_line').getFullList({ ...opt, fields: 'id,zone' }),
    pb.collection('dm_zone').getFullList({ ...opt, fields: 'id,name' }),
  ]);
  return { assets, points, customers, stations, lines, zones } as Record<string, any[]>;
}

async function load(): Promise<TouData> {
  const index = await fetchHes30Index();
  const day = index.last;
  if (!day) return { day: '', lagDays: 0, rows: [] };
  const [data, cat] = await Promise.all([fetchHes30Days([day]), loadCatalog()]);

  const byId = (list: any[]) => new Map(list.map(x => [x.id, x]));
  const pointById = byId(cat.points), custById = byId(cat.customers), stationById = byId(cat.stations);
  const lineById = byId(cat.lines), zoneName = new Map(cat.zones.map(z => [z.id, z.name as string]));

  /* Lần treo chứa ngày xét; không có thì lấy lần treo gần nhất của số đó. */
  const assetOf = (serial: string) => {
    const list = cat.assets.filter(a => String(a.serial ?? '').trim() === serial);
    return list.find(a => ymd(a.date_on) && ymd(a.date_on) <= day && (!ymd(a.date_off) || ymd(a.date_off) > day))
      ?? list.sort((a, b) => ymd(b.date_on).localeCompare(ymd(a.date_on)))[0];
  };

  const rows: TouRowView[] = [];
  for (const [serial, byStamp] of data.byMeter) {
    const res = classifyMeterDay([...byStamp.values()]);
    const p = pointById.get(assetOf(serial)?.point);
    /* KCN theo TRẠM (khách thuê có thể khai KCN khác), đầu nguồn không có trạm ⇒ zone của điểm/lộ. */
    const zoneId = stationById.get(p?.station)?.zone || p?.zone || lineById.get(p?.line)?.zone;
    const c = custById.get(p?.customer);
    rows.push({
      ...res, serial,
      zone: zoneName.get(zoneId) ?? '',
      point: p?.code ?? '',
      customer: c?.short_name || c?.name || '',
      soft: !p || p.role === 'dau_nguon',
      inCatalog: !!p,
    });
  }

  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  const lagDays = Math.max(0, Math.round((Date.parse(y) - Date.parse(day)) / 86_400_000));
  return { day, lagDays, rows };
}

let shared: Promise<TouData> | null = null;
const getShared = (force = false) => {
  if (!shared || force) shared = load().catch(err => { shared = null; throw err; });
  return shared;
};

/** Kết quả đánh giá khung giờ ngày gần nhất. `reload()` tải lại cả chỉ số lẫn danh mục. */
export function useTouCheck() {
  const [data, setData] = useState<TouData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const run = useCallback((force: boolean) => {
    setLoading(true); setError('');
    getShared(force)
      .then(setData)
      .catch(e => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { run(false); }, [run]);
  return { data, error, loading, reload: () => run(true) };
}

/** Số công tơ KHÁCH HÀNG còn khung cũ — số đỏ trên sidebar (đầu nguồn không tính). */
export const countOldStrict = (d: TouData | null): number =>
  d ? d.rows.filter(r => r.verdict === 'old' && !r.soft).length : 0;
