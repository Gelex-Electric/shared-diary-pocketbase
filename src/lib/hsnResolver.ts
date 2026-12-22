/**
 * Lấy Danh mục về để tra HSN theo (công tơ, thời điểm) cho màn hình.
 *
 * Tách khỏi `thongso.ts` có chủ ý: file kia phải KHÔNG có import chạy được, để
 * `scripts/check_thongso_parity.mjs` nạp nó độc lập mà đối chiếu với bản Node.
 * Thêm một `import { pb }` vào đó là phép đối chiếu hai bản gãy ngay.
 *
 * Đọc từ kho danh mục chung (22/12/2026) — thường đã có sẵn trong bộ nhớ.
 */
import { useEffect, useState } from 'react';
import { getTables } from './dm/catalogStore';
import { buildHsnResolver, type HsnResult } from './thongso';

export type HsnAt = (serial: string, dateTime: string) => HsnResult;

/** Không tra được thì nói KHÔNG BIẾT, đừng lẳng lặng coi HSN = 1. */
const UNKNOWN: HsnAt = () => ({ reason: 'KHONG_CO_TRONG_DANH_MUC' });

/** Hàm tra HSN — dựng từ kho danh mục chung. */
export async function loadHsnResolver(): Promise<HsnAt> {
  try {
    const { assets, points } = await getTables(['assets', 'points']);
    return buildHsnResolver(assets.filter(a => a.type === 'CONGTO'), points);
  } catch (err) {
    /* Lỗi mạng: lần sau thử lại. Lần này KHÔNG nhân bừa — màn hình sẽ báo thiếu
       HSN thay vì hiện công suất nhỏ đi vài trăm lần mà trông vẫn như thật. */
    console.error('Không tải được Danh mục để tra HSN:', err);
    return UNKNOWN;
  }
}

/** Hook: hàm tra HSN, và cờ báo đã nạp xong Danh mục hay chưa. */
export function useHsnResolver(): { hsnAt: HsnAt; ready: boolean } {
  const [state, setState] = useState<{ hsnAt: HsnAt; ready: boolean }>({ hsnAt: UNKNOWN, ready: false });
  useEffect(() => {
    let alive = true;
    loadHsnResolver().then(fn => { if (alive) setState({ hsnAt: fn, ready: true }); });
    return () => { alive = false; };
  }, []);
  return state;
}
