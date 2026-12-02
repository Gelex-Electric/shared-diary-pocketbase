/**
 * "Vận hành không tải" — TAG RIÊNG đi kèm trạng thái điểm đo (user chốt 02/12/2026).
 *
 * KHÔNG phải một giá trị của `dm_point.status`: trạng thái vẫn suy từ vật tư +
 * hóa đơn (`pointStatus.ts`). Tag này chỉ nói lên tình trạng ĐIỆN tại thời điểm
 * đo gần nhất: đã có điện áp mà không có dòng điện ⇒ đã đóng điện, chưa có tải.
 *
 * Luật: lấy file `public/ThongSo_30min/<ngày cuối trong index.json>.csv`, mỗi
 * công tơ lấy BẢN GHI GẦN NHẤT (DATE_TIME lớn nhất) trong file đó; gắn tag khi
 *   - max(U_A, U_B, U_C) > 0, và
 *   - I_A, I_B, I_C đều đo được (ô không rỗng) và đều = 0.
 * File lưu RAW (chưa nhân HSN) — I = 0 thì nhân HSN vẫn bằng 0, nên không cần HSN.
 * Ô rỗng là KHÔNG đo được, khác 0 — thiếu dòng điện thì không kết luận "không tải".
 *
 * Chỉ ĐỌC file tĩnh, không gọi HES, không ghi PocketBase.
 */
import { useEffect, useState } from 'react';
import { loadThongSoDay, loadThongSoIndex, type RawRow } from '../thongso';
import { ymd } from './lifecycle';
import type { Asset, Point } from './types';

export interface NoLoadHit {
  serial: string;
  /** DATE_TIME của bản ghi gần nhất. */
  at: string;
  /** Điện áp pha lớn nhất của bản ghi đó (V). */
  u: number;
}

const num = (s: string | undefined): number | null => {
  if (s == null || s.trim() === '') return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

/** Công tơ nào đang "không tải" theo bản ghi gần nhất của nó trong `rows`. Hàm thuần. */
export function noLoadBySerial(rows: RawRow[]): Map<string, NoLoadHit> {
  const latest = new Map<string, RawRow>();
  for (const r of rows) {
    const s = String(r.METER_NO ?? '').trim();
    if (!s) continue;
    const cur = latest.get(s);
    if (!cur || String(r.DATE_TIME) > String(cur.DATE_TIME)) latest.set(s, r);
  }
  const out = new Map<string, NoLoadHit>();
  for (const [serial, r] of latest) {
    const us = [r.U_A, r.U_B, r.U_C].map(num).filter((v): v is number => v !== null);
    const is = [r.I_A, r.I_B, r.I_C].map(num);
    const u = us.length ? Math.max(...us) : 0;
    if (u > 0 && is.every(v => v === 0)) out.set(serial, { serial, at: String(r.DATE_TIME), u });
  }
  return out;
}

/** Nạp MỘT lần cho cả app — mọi tag dùng chung kết quả. Lỗi ⇒ coi như không có tag nào. */
let _shared: Promise<Map<string, NoLoadHit>> | null = null;
function loadNoLoad(): Promise<Map<string, NoLoadHit>> {
  if (!_shared) {
    _shared = loadThongSoIndex()
      .then(ix => (ix.last ? loadThongSoDay(ix.last) : []))
      .then(noLoadBySerial)
      .catch(err => {
        console.error('Không tải được thông số 30 phút cho tag "Vận hành không tải":', err);
        _shared = null;
        return new Map<string, NoLoadHit>();
      });
  }
  return _shared;
}

/** Bản đồ số công tơ → bản ghi không tải; `null` khi còn đang tải. */
export function useNoLoadSerials(): Map<string, NoLoadHit> | null {
  const [map, setMap] = useState<Map<string, NoLoadHit> | null>(null);
  useEffect(() => {
    let alive = true;
    void loadNoLoad().then(m => { if (alive) setMap(m); });
    return () => { alive = false; };
  }, []);
  return map;
}

/** Công tơ ĐANG TREO ở điểm đo (có ngày treo, chưa tháo) mà đang không tải. */
export function noLoadOfPoint(
  point: Pick<Point, 'id'>, assets: Asset[], map: Map<string, NoLoadHit> | null,
): NoLoadHit | undefined {
  if (!map?.size) return undefined;
  for (const a of assets) {
    if (a.point !== point.id || a.type !== 'CONGTO' || !ymd(a.date_on) || ymd(a.date_off)) continue;
    const hit = map.get(String(a.serial ?? '').trim());
    if (hit) return hit;
  }
  return undefined;
}
