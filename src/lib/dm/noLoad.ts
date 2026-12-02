/**
 * "Vận hành không tải" — TAG RIÊNG đi kèm trạng thái điểm đo (user chốt 02/12/2026).
 *
 * KHÔNG phải một giá trị của `dm_point.status`: trạng thái vẫn suy từ vật tư +
 * hóa đơn (`pointStatus.ts`). Tag này chỉ nói lên tình trạng ĐIỆN tại thời điểm
 * đo gần nhất: đã có điện áp mà không có dòng điện ⇒ đã đóng điện, chưa có tải.
 *
 * Luật (user chốt 02/12/2026 — xét CẢ NGÀY, không chỉ bản ghi cuối, vì bản ghi
 * cuối ~23:30 làm xưởng nghỉ đêm cũng lên tag): lấy file
 * `public/ThongSo_30min/<ngày cuối trong index.json>.csv`, với mỗi công tơ:
 *   - bản ghi GẦN NHẤT có max(U_A, U_B, U_C) > 0 (đang có điện), và
 *   - có ít nhất một bản ghi đo đủ I_A, I_B, I_C, và MỌI bản ghi đo đủ ba dòng
 *     trong ngày đều có I_A = I_B = I_C = 0. Bản ghi thiếu ô dòng điện bỏ qua.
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

/**
 * Công tơ nào "không tải" trong `rows` (các bản ghi của MỘT ngày): đang có điện
 * ở bản ghi gần nhất và dòng điện bằng 0 suốt ngày. Hàm thuần.
 */
export function noLoadBySerial(rows: RawRow[]): Map<string, NoLoadHit> {
  const bySerial = new Map<string, RawRow[]>();
  for (const r of rows) {
    const s = String(r.METER_NO ?? '').trim();
    if (!s) continue;
    const list = bySerial.get(s);
    if (list) list.push(r); else bySerial.set(s, [r]);
  }
  const out = new Map<string, NoLoadHit>();
  for (const [serial, list] of bySerial) {
    const last = list.reduce((a, b) => (String(b.DATE_TIME) > String(a.DATE_TIME) ? b : a));
    const us = [last.U_A, last.U_B, last.U_C].map(num).filter((v): v is number => v !== null);
    const u = us.length ? Math.max(...us) : 0;
    if (u <= 0) continue;
    const measured = list
      .map(r => [r.I_A, r.I_B, r.I_C].map(num))
      .filter((is): is is number[] => is.every(v => v !== null));
    if (measured.length && measured.every(is => is.every(v => v === 0))) {
      out.set(serial, { serial, at: String(last.DATE_TIME), u });
    }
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
