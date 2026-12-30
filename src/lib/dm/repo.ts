/**
 * Tầng truy cập PocketBase DUY NHẤT cho nhóm collection danh mục `dm_*`.
 *
 * Vì sao có file này: rà soát 14/08 chỉ ra 22/32 component gọi thẳng
 * `pb.collection(...)` (42 chỗ) nên đổi schema là phải sửa rải rác. Module mới
 * đi qua đây, không gọi `pb` trực tiếp từ component.
 *
 * Quy mô danh mục nhỏ (vài trăm bản ghi) nên nạp toàn bộ một lần là hợp lý.
 * KHÔNG áp cách này cho dữ liệu đo đếm — bulk data phải query theo filter.
 */
import type { RecordService } from 'pocketbase';
import { pb } from '../pocketbase';
import type {
  Asset, Borrow, Customer, Device, Line, Point, SimRenewal, Station, Zone,
} from './types';
import { toLowName } from './lowName';

/**
 * Nạp hết một collection, sắp xếp theo `sort`. PocketBase batch tối đa 500/lần.
 *
 * `requestKey: null` TẮT tự huỷ (auto-cancellation). SDK mặc định gộp request
 * theo "phương thức + đường dẫn", nên hai lần nạp cùng một collection chồng
 * nhau — hai màn cùng mở, bấm tải lại khi lần trước chưa xong — thì lần trước
 * bị huỷ và ném lỗi "The request was aborted". Ở đây mỗi lần gọi là một việc
 * độc lập, không có gì để gộp.
 */
async function all<T>(collection: string, sort: string): Promise<T[]> {
  const items = await pb.collection(collection).getFullList({ sort, batch: 500, requestKey: null });
  return items as unknown as T[];
}

/**
 * Báo "vừa ghi bảng X" cho kho dùng chung (`catalogStore.ts`) để nó bỏ bản cũ.
 * Đăng ký ngược chiều vì kho import file này — import lại là vòng tròn.
 */
let writeListener: ((collection: string) => void) | null = null;
export const onCatalogWrite = (fn: (collection: string) => void) => { writeListener = fn; };

/** Mọi lần ghi `dm_*` đi qua đây. Báo cả khi lỗi: hết giờ chờ thì máy chủ vẫn có thể đã ghi. */
async function write<R>(collection: string, run: (c: RecordService) => Promise<R>): Promise<R> {
  try { return await run(pb.collection(collection)); } finally { writeListener?.(collection); }
}

export const zones = {
  list: () => all<Zone>('dm_zone', 'code'),
  create: (data: Partial<Zone>) => write('dm_zone', c => c.create(data)),
  update: (id: string, data: Partial<Zone>) => write('dm_zone', c => c.update(id, data)),
  remove: (id: string) => write('dm_zone', c => c.delete(id)),
};

/**
 * Lộ đường dây. Sắp theo `code` như mọi danh mục khác — mã lộ là thứ người dùng
 * đọc và tìm, không phải tên.
 */
export const lines = {
  list: () => all<Line>('dm_line', 'code'),
  create: (data: Partial<Line>) => write('dm_line', c => c.create(data)),
  update: (id: string, data: Partial<Line>) => write('dm_line', c => c.update(id, data)),
  remove: (id: string) => write('dm_line', c => c.delete(id)),
};

export const stations = {
  list: () => all<Station>('dm_station', 'code'),
  create: (data: Partial<Station>) => write('dm_station', c => c.create(data)),
  update: (id: string, data: Partial<Station>) => write('dm_station', c => c.update(id, data)),
  remove: (id: string) => write('dm_station', c => c.delete(id)),
};

/**
 * Điền `low_name` khi ghi `name` mà caller KHÔNG tự truyền giá trị.
 *
 * Không ghi đè khi caller đã truyền: form Khách hàng cho phép sửa tay ô tên
 * viết thường, ghi đè ở đây thì bản sửa tay bị xóa ngay lúc lưu.
 */
const withLowName = (data: Partial<Customer>): Partial<Customer> =>
  data.name === undefined || data.low_name !== undefined
    ? data
    : { ...data, low_name: toLowName(data.name) };

export const customers = {
  list: () => all<Customer>('dm_customer', 'mkh'),
  create: (data: Partial<Customer>) => write('dm_customer', c => c.create(withLowName(data))),
  update: (id: string, data: Partial<Customer>) =>
    write('dm_customer', c => c.update(id, withLowName(data))),
  remove: (id: string) => write('dm_customer', c => c.delete(id)),
};

export const points = {
  list: () => all<Point>('dm_point', 'line_name'),
  create: (data: Partial<Point>) => write('dm_point', c => c.create(data)),
  update: (id: string, data: Partial<Point>) => write('dm_point', c => c.update(id, data)),
  remove: (id: string) => write('dm_point', c => c.delete(id)),
};

export const assets = {
  list: () => all<Asset>('dm_asset', 'type'),
  create: (data: Partial<Asset>) => write('dm_asset', c => c.create(data)),
  update: (id: string, data: Partial<Asset>) => write('dm_asset', c => c.update(id, data)),
  remove: (id: string) => write('dm_asset', c => c.delete(id)),
};

/**
 * Thiết bị vật lý — mỗi số No một bản ghi. Xếp theo `serial` để bảng kho có
 * thứ tự ổn định; lọc/nhóm làm ở tầng trên.
 */
export const devices = {
  list: () => all<Device>('dm_device', 'serial'),
  create: (data: Partial<Device>) => write('dm_device', c => c.create(data)),
  update: (id: string, data: Partial<Device>) => write('dm_device', c => c.update(id, data)),
  remove: (id: string) => write('dm_device', c => c.delete(id)),
};

/** Sổ mượn — KHÔNG có `remove`: sổ chỉ ghi thêm và đóng, không xoá. */
export const borrows = {
  list: () => all<Borrow>('dm_borrow', '-created'),
  create: (data: Partial<Borrow>) => write('dm_borrow', c => c.create(data)),
  update: (id: string, data: Partial<Borrow>) => write('dm_borrow', c => c.update(id, data)),
};

/**
 * Lịch sử gia hạn SIM — KHÔNG có `remove`. Chỉ Kinh Doanh, Vật Tư đọc được; nhóm khác
 * nhận danh sách rỗng (rule của bảng), không phải lỗi.
 */
export const simRenewals = {
  list: () => all<SimRenewal>('dm_sim_renewal', 'new_expiry'),
  create: (data: Partial<SimRenewal>) => write('dm_sim_renewal', c => c.create(data)),
  cancel: (id: string, data: Pick<SimRenewal, 'cancelled_at' | 'cancelled_by' | 'cancel_reason'>) =>
    write('dm_sim_renewal', c => c.update(id, data)),
};

export interface CatalogData {
  zones: Zone[];
  lines: Line[];
  stations: Station[];
  customers: Customer[];
  points: Point[];
  assets: Asset[];
  devices: Device[];
  borrows: Borrow[];
  simRenewals: SimRenewal[];
}

/**
 * Nạp cả 9 bảng song song, KHÔNG qua bộ nhớ. Màn hình dùng `getCatalog` / `freshCatalog`
 * ở `catalogStore.ts`, đừng gọi thẳng hàm này (mỗi lần là ~1 MB).
 * (Đơn mua `dm_purchase*` thôi nạp — tính năng đặt mua đã gỡ 27/10/2026.)
 */
export async function loadCatalog(): Promise<CatalogData> {
  const [z, l, s, c, p, a, d, b, r] = await Promise.all([
    zones.list(), lines.list(), stations.list(), customers.list(),
    points.list(), assets.list(), devices.list(), borrows.list(), simRenewals.list(),
  ]);
  return { zones: z, lines: l, stations: s, customers: c, points: p, assets: a, devices: d, borrows: b, simRenewals: r };
}

/**
 * Thông điệp lỗi đọc được từ lỗi PocketBase.
 * PB trả 400 kèm `data.<field>.message` khi vi phạm ràng buộc (vd trùng mã) —
 * lấy đúng thông điệp đó thay vì hiện "Something went wrong".
 */
/**
 * Lỗi này là do request bị HUỶ giữa chừng, không phải hỏng dữ liệu.
 * Gọi lại lần sau sẽ có kết quả, nên màn hình không được hiện nó thành lỗi đỏ.
 */
export function isAbortError(err: unknown): boolean {
  const e = err as { isAbort?: boolean; name?: string; message?: string };
  return e?.isAbort === true || e?.name === 'AbortError' || /autocancell?ed|was aborted/i.test(e?.message ?? '');
}

export function pbErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: Record<string, { message?: string }>; message?: string }; message?: string };
  const fields = e?.response?.data;
  if (fields) {
    const parts = Object.entries(fields)
      .map(([k, v]) => (v?.message ? `${k}: ${v.message}` : ''))
      .filter(Boolean);
    if (parts.length) return parts.join('; ');
  }
  return e?.response?.message || e?.message || 'Lỗi không xác định';
}
