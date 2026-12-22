/**
 * Màn "Tra cứu điểm đo & công tơ" — mục đầu nhóm "Thông số vận hành" ở CẢ BA khối
 * (user chốt 22/12/2026; trước đó tên "Danh mục vật tư theo điểm đo", nằm trong
 * "Quản lý vật tư thiết bị điện" và Vận Hành không có).
 *
 * Chỉ một việc: vẽ cây đơn vị theo DỮ LIỆU THẬT (KCN → Lộ → Trạm → Điểm đo), CHỈ XEM.
 * Nhập liệu ở màn "Quản lý chung" (`CatalogEntry`).
 *
 * `scope='doi'` (Vận Hành) chỉ thấy KCN của tài khoản; `'vanphong'` thấy toàn bộ.
 */
import type { Scope } from '../../lib/scope';
import DataTree from './DataTree';

/** Tên màn — một chỗ duy nhất cho menu và thanh trên của cả ba khối. */
export const POINT_TREE_LABEL = 'Tra cứu điểm đo & công tơ';

export default function GeneralManagement({ scope = 'vanphong' }: { scope?: Scope }) {
  return <DataTree scope={scope} />;
}
