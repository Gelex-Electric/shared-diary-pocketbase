/**
 * Module QLVH — tầng dữ liệu (PocketBase).
 *
 * Luật nghiệp vụ nằm ở `qlvhRules.ts` (module thuần, chạy được bằng tsx).
 * File này chỉ lo đọc/ghi và ghép dữ liệu.
 *
 * Hai collection (tạo 21/08/2026 bằng `scripts/qlvh_migrate.mjs`):
 *   qlvh_contract  pbc_1503353560 — quan hệ tới dm_customer + dm_zone
 *   qlvh_payment   pbc_2848073591 — n đợt / hợp đồng, cascade delete
 */

import { pb } from './pocketbase';
import { zoneRank } from './kcnColors';
import {
  dayOf, summarize,
  type ContractTotals, type PaymentLike,
} from './qlvhRules';

export * from './qlvhRules';

/**
 * Thứ tự chuẩn của MỌI bảng trong module: **KCN → MKH** (user chốt 08/10/2026).
 *
 * Dùng chung một hàm cho cả màn Tổng hợp lẫn Danh sách, để đọc song song hai màn
 * không phải dò lại thứ tự. Khách chưa có mã xuống cuối nhóm KCN của mình (xếp
 * theo tên) thay vì lẫn vào giữa.
 *
 * Hàm này CHỈ so hai khoá đó; nơi gọi tự thêm khoá phụ (ngày đến hạn, ngày hết
 * hiệu lực…) khi hai dòng cùng khách.
 */
export function byZoneThenCustomer(
  a: { zoneCode: string; customerCode: string; customerName: string },
  b: { zoneCode: string; customerCode: string; customerName: string },
): number {
  const z = zoneRank(a.zoneCode) - zoneRank(b.zoneCode);
  if (z !== 0) return z;
  if (!a.customerCode !== !b.customerCode) return a.customerCode ? -1 : 1;
  return a.customerCode.localeCompare(b.customerCode, 'vi', { numeric: true })
    || a.customerName.localeCompare(b.customerName, 'vi');
}

export const C_CONTRACT = 'qlvh_contract';
export const C_PAYMENT = 'qlvh_payment';
/** Đánh dấu văn bản đi kèm ĐÃ GỬI (user chốt 17/12/2026): có bản ghi = đã gửi. */
export const C_SENT = 'qlvh_sent';
export const C_ITEM = 'qlvh_item';

/* ------------------------------------------------------------------ Kiểu */

export type ContractStatus = 'du_thao' | 'dang_hieu_luc' | 'tam_dung' | 'da_thanh_ly';

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  du_thao:       'Dự thảo (chưa ký)',
  dang_hieu_luc: 'Đang hiệu lực',
  tam_dung:      'Tạm dừng',
  da_thanh_ly:   'Đã thanh lý',
};

/**
 * Hợp đồng dự thảo KHÔNG tính vào công nợ và các ô số liệu — chưa ký thì chưa
 * có nghĩa vụ thu tiền. Vẫn hiện trong danh sách để giữ chỗ.
 */
export const isDraft = (c: { status_manual?: ContractStatus }) => c.status_manual === 'du_thao';

/** Nhãn màu cho trạng thái pháp lý — dùng lớp badge chung của app. */
const BADGE_BASE = 'inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded';

export const CONTRACT_STATUS_BADGE: Record<ContractStatus, string> = {
  du_thao:       `${BADGE_BASE} vl-badge-info`,
  dang_hieu_luc: `${BADGE_BASE} vl-badge-success`,
  tam_dung:      `${BADGE_BASE} vl-badge-warning`,
  da_thanh_ly:   `${BADGE_BASE} bg-subtle text-faint`,
};

/** 3 trạng thái dùng thật (bỏ 'tam_dung' theo yêu cầu user 21/08/2026). */
/* Bỏ 'du_thao' khỏi ô chọn (user 30/11/2026: không lưu dự thảo nữa; PB lúc đó 0
   bản ghi dự thảo). Kiểu + nhãn GIỮ để bản ghi cũ (nếu có) vẫn hiện đúng chữ. */
export const CONTRACT_STATUS_OPTIONS = (['dang_hieu_luc', 'da_thanh_ly'] as ContractStatus[])
  .map(v => ({ value: v, label: CONTRACT_STATUS_LABEL[v] }));

/** Đổi riêng trạng thái pháp lý — sửa nhanh ngay trên thẻ, không mở hộp thoại. */
export async function updateContractStatus(id: string, status: ContractStatus): Promise<void> {
  await pb.collection(C_CONTRACT).update(id, { status_manual: status });
}

/** Bản ghi danh mục dùng lại — CHỈ ĐỌC, module này không sửa dm_*. */
export interface DmCustomer {
  id: string;
  mkh: string;
  name: string;
  short_name?: string;
  /** Tên viết thường soạn tay ("Công ty cổ phần ABC") — dùng cho văn bản gửi khách. */
  low_name?: string;
  address?: string;
  zone?: string;
  active?: boolean;
}

export interface DmZone {
  id: string;
  code: string;
  name: string;
  active?: boolean;
}

/**
 * Trạm biến áp — danh mục của module Vật tư thiết bị điện (`dm_station`).
 * CHỈ ĐỌC ở module này: hợp đồng trỏ quan hệ tới trạm, không tạo/sửa trạm.
 */
export interface DmStation {
  id: string;
  code: string;
  zone?: string;
  /** Chủ trạm — khoá để lọc trạm theo khách hàng của hợp đồng. */
  customer?: string;
  /** Định danh trong khuôn viên khách: T1, T2, NX1… */
  ident?: string;
  sdm_kva?: number;
}

export interface Contract {
  id: string;
  contract_no: string;
  /** id của dm_customer */
  customer: string;
  /** id của dm_zone */
  zone: string;
  /** id các dm_station hợp đồng này nhận vận hành (nhiều trạm / hợp đồng). */
  stations?: string[];
  sign_date: string;
  effective_from: string;
  effective_to: string;
  value_before_vat: number;
  vat_rate: number;
  value_vat: number;
  value_total: number;
  /** Tên khách chụp lại lúc nhập — dùng khi chưa có trong dm_customer. */
  customer_name?: string;
  che_xuat?: boolean;
  payment_terms?: string;
  status_manual: ContractStatus;
  note?: string;
  created?: string;
  updated?: string;
  /* `stations` KHÔNG expand — mã trạm tra riêng, xem stationCodeMap(). */
  expand?: {
    customer?: DmCustomer;
    zone?: DmZone;
  };
}

export interface Payment extends PaymentLike {
  id: string;
  contract: string;
  /** Ngày xuất hoá đơn — Điều 3.3 hợp đồng: hoá đơn phát hành SAU khi nhận được
   *  thanh toán, nên đây là mốc riêng, không trùng `paid_date`. */
  invoice_date?: string;
  invoice_no?: string;
  note?: string;
}

/**
 * Một dòng khối lượng & đơn giá — đúng "Phụ lục 01" của hợp đồng.
 * Đơn giá tính theo NĂM (ĐVT dạng `m/năm`, `máy/năm`).
 */
export interface ContractItem {
  id: string;
  contract: string;
  seq: number;
  content: string;
  unit: string;
  qty: number;
  unit_price: number;
  amount: number;
  note?: string;
}

export type ItemInput = Omit<ContractItem, 'id' | 'contract'>;

/** Tổng chi phí MỘT NĂM theo bảng khối lượng. */
export const yearlyTotal = (items: { qty: number; unit_price: number }[]) =>
  items.reduce((s, i) => s + Math.round((i.qty || 0) * (i.unit_price || 0)), 0);

/**
 * Giá trị hợp đồng trước thuế suy từ bảng khối lượng:
 *   tổng/năm × (thời hạn tính bằng tháng / 12)
 * Đúng cách Phụ lục 01 làm: 19.285.715 × 1,5 = 28.928.573 cho hợp đồng 18 tháng.
 */
export const valueFromItems = (
  items: { qty: number; unit_price: number }[],
  months: number,
) => Math.round((yearlyTotal(items) * (months || 12)) / 12);

/** Hợp đồng kèm lịch đợt và số liệu tổng hợp — thứ các màn hình thật sự dùng. */
export interface ContractWithSchedule {
  contract: Contract;
  payments: Payment[];
  totals: ContractTotals;
  customerName: string;
  /** Mã khách hàng (dm_customer.mkh) — khoá sắp xếp và nhãn hiển thị. */
  customerCode: string;
  zoneName: string;
  /** Mã KCN (dm_zone.code) — khoá tra màu, xem lib/kcnColors. */
  zoneCode: string;
  /**
   * Mã các trạm hợp đồng nhận vận hành, tra từ danh mục `dm_station`.
   *
   * Rỗng có HAI nghĩa khác nhau: hợp đồng chưa gắn trạm, HOẶC không đọc được
   * danh mục trạm. Dùng `contract.stations.length` để phân biệt khi cần.
   */
  stationCodes: string[];
  /** Văn bản đi kèm đã gửi (ĐNTT theo đợt, BBNT theo kỳ). Rỗng nếu chưa nạp/chưa gửi. */
  sent?: SentMark[];
}

export interface SentMark {
  id: string;
  contract: string;
  kind: 'dntt' | 'bbnt';
  /** id qlvh_payment — MỖI ĐỢT một ĐNTT + một BBNT (user chốt 17/12/2026). */
  payment?: string;
  /** Không dùng nữa (bản đầu đánh dấu BBNT theo kỳ 12 tháng) — giữ field trong PB, bỏ qua khi đọc. */
  period?: number;
}

/** Đợt này đã gửi đề nghị thanh toán chưa. */
export const dnttSent = (r: Pick<ContractWithSchedule, 'sent'>, paymentId: string) =>
  Boolean(r.sent?.some(m => m.kind === 'dntt' && m.payment === paymentId));
/** Đợt này đã gửi biên bản nghiệm thu chưa. */
export const bbntSent = (r: Pick<ContractWithSchedule, 'sent'>, paymentId: string) =>
  Boolean(r.sent?.some(m => m.kind === 'bbnt' && m.payment === paymentId));

/** Nạp đánh dấu đã gửi, gom theo hợp đồng. Lỗi (chưa có collection, mất mạng) ⇒ rỗng — không chặn màn hình. */
async function fetchSentMap(filter?: string): Promise<Map<string, SentMark[]>> {
  const m = new Map<string, SentMark[]>();
  try {
    const all = await pb.collection(C_SENT).getFullList<SentMark>(filter ? { filter } : {});
    for (const x of all) (m.get(x.contract) || m.set(x.contract, []).get(x.contract)!).push(x);
  } catch { /* để trống */ }
  return m;
}

/** Đánh dấu / bỏ đánh dấu đã gửi. Trả về danh sách đánh dấu mới của hợp đồng. */
export async function setSent(
  r: ContractWithSchedule, mark: { kind: 'dntt' | 'bbnt'; payment: string }, on: boolean,
): Promise<SentMark[]> {
  const cur = r.sent || [];
  const same = (x: SentMark) => x.kind === mark.kind && x.payment === mark.payment;
  if (on) {
    if (cur.some(same)) return cur;
    const rec = await pb.collection(C_SENT).create<SentMark>({ contract: r.contract.id, ...mark });
    return [...cur, rec];
  }
  for (const x of cur.filter(same)) await pb.collection(C_SENT).delete(x.id);
  return cur.filter(x => !same(x));
}

/* ------------------------------------------------------------------- Đọc */

/** Danh mục khách hàng (dm_customer) để chọn trong form. Chỉ đọc. */
export async function fetchCustomers(): Promise<DmCustomer[]> {
  const items = await pb.collection('dm_customer').getFullList<DmCustomer>({
    sort: 'mkh',
    filter: 'active = true',
  });
  return items;
}

/** Danh mục KCN (dm_zone). Chỉ đọc. */
export async function fetchZones(): Promise<DmZone[]> {
  return pb.collection('dm_zone').getFullList<DmZone>({ sort: 'code' });
}

/**
 * Danh mục trạm (dm_station) của module Vật tư thiết bị điện. Chỉ đọc.
 *
 * Nạp TOÀN BỘ một lần rồi lọc theo khách ở phía giao diện: form đổi khách hàng
 * liên tục lúc nhập, gọi lại server mỗi lần đổi là chớp nháy và tốn vòng mạng
 * cho một danh mục nhỏ, ít đổi.
 */
export async function fetchStations(): Promise<DmStation[]> {
  return pb.collection('dm_station').getFullList<DmStation>({ sort: 'code' });
}

/**
 * Bảng tra id trạm → mã trạm, dùng khi ghép hợp đồng với trạm.
 *
 * Tra bằng truy vấn RIÊNG, cố ý KHÔNG dùng `expand: 'stations'`. Hai lý do, lý
 * do sau mới là lý do chính:
 *   1. `dm_station` là danh mục của module khác, quyền đọc có thể khác — expand
 *      hỏng là hỏng luôn lời gọi hợp đồng, tức mất trắng màn hình.
 *   2. Trường quan hệ `stations` chỉ tồn tại SAU khi chạy `qlvh_migrate.mjs`.
 *      Expand một trường chưa có là đánh cược vào cách PocketBase xử lý; tra
 *      riêng thì trước hay sau di trú đều chạy, chỉ là chưa có trạm nào.
 *
 * Lỗi được NUỐT có chủ ý: thiếu chip trạm còn hơn mất cả danh sách hợp đồng.
 */
/**
 * Ép `stations` về MẢNG.
 *
 * PocketBase trả quan hệ `maxSelect <= 1` dưới dạng **chuỗi**, chỉ quan hệ nhiều
 * giá trị mới ra mảng. Ngày 17/09/2026 trường `stations` trót tạo với
 * `maxSelect: 0` nên toàn bộ màn hợp đồng chết vì `.map is not a function` —
 * một sai sót schema làm sập cả màn hình. Schema đã sửa, nhưng chuẩn hoá ở đây
 * để hình dạng dữ liệu của PocketBase không bao giờ đánh sập giao diện nữa.
 */
const asIds = (v: unknown): string[] =>
  Array.isArray(v) ? (v as string[]) : (typeof v === 'string' && v ? [v] : []);

async function stationCodeMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    for (const s of await fetchStations()) map.set(s.id, s.code);
  } catch {
    /* không đọc được danh mục trạm — hợp đồng vẫn hiện, chỉ thiếu mã trạm */
  }
  return map;
}

/**
 * Toàn bộ hợp đồng + lịch đợt.
 *
 * Nạp đợt bằng MỘT truy vấn cho tất cả hợp đồng rồi gom theo `contract`, thay vì
 * gọi lần lượt từng hợp đồng (n+1 truy vấn) — số hợp đồng sẽ tăng dần theo năm.
 */
export async function fetchContracts(zoneName?: string): Promise<ContractWithSchedule[]> {
  const contracts = await pb.collection(C_CONTRACT).getFullList<Contract>({
    sort: '-sign_date',
    expand: 'customer,zone',
  });

  const stationCodeById = await stationCodeMap();

  const filtered = zoneName
    ? contracts.filter(c => c.expand?.zone?.name === zoneName)
    : contracts;
  if (filtered.length === 0) return [];

  const ids = new Set(filtered.map(c => c.id));
  const [allPayments, sentBy] = await Promise.all([
    pb.collection(C_PAYMENT).getFullList<Payment>({ sort: 'seq' }),
    fetchSentMap(),
  ]);

  const byContract = new Map<string, Payment[]>();
  for (const p of allPayments) {
    if (!ids.has(p.contract)) continue;
    const list = byContract.get(p.contract) || [];
    list.push(p);
    byContract.set(p.contract, list);
  }

  return filtered.map(raw => {
    const contract = { ...raw, stations: asIds(raw.stations) };
    const payments = (byContract.get(contract.id) || []).sort((a, b) => a.seq - b.seq);
    return {
      contract,
      payments,
      totals: summarize(payments),
      customerName: contract.expand?.customer?.name || contract.customer_name || '—',
      customerCode: contract.expand?.customer?.mkh || '',
      zoneName: contract.expand?.zone?.name || '—',
      zoneCode: contract.expand?.zone?.code || '',
      stationCodes: contract.stations
        .map(id => stationCodeById.get(id) || '')
        .filter(Boolean),
      sent: sentBy.get(contract.id) || [],
    };
  });
}

/**
 * Hợp đồng của MỘT khách, kèm lịch đợt — dùng khi thêm hợp đồng mới để dò xem
 * khách còn bản cũ nào chưa thanh lý.
 *
 * Lọc ở server theo `customer` thay vì nạp cả 78 hợp đồng rồi lọc ở máy: hộp
 * thoại chạy lại mỗi lần đổi khách hàng.
 */
export async function fetchContractsOfCustomer(customerId: string): Promise<ContractWithSchedule[]> {
  if (!customerId) return [];
  const contracts = await pb.collection(C_CONTRACT).getFullList<Contract>({
    filter: `customer = "${customerId}"`,
    sort: '-effective_from',
  });
  if (contracts.length === 0) return [];

  const ids = new Set(contracts.map(c => c.id));
  const allPayments = await pb.collection(C_PAYMENT).getFullList<Payment>({ sort: 'seq' });
  const byContract = new Map<string, Payment[]>();
  for (const p of allPayments) {
    if (!ids.has(p.contract)) continue;
    (byContract.get(p.contract) || byContract.set(p.contract, []).get(p.contract)!).push(p);
  }

  const stationCodeById = await stationCodeMap();
  return contracts.map(raw => {
    const contract = { ...raw, stations: asIds(raw.stations) };
    const payments = (byContract.get(contract.id) || []).sort((a, b) => a.seq - b.seq);
    return {
      contract,
      payments,
      totals: summarize(payments),
      customerName: contract.customer_name || '—',
      customerCode: '',
      zoneName: '—',
      zoneCode: '',
      stationCodes: contract.stations.map(id => stationCodeById.get(id) || '').filter(Boolean),
    };
  });
}

/** Bảng khối lượng & đơn giá của một hợp đồng. */
export async function fetchItems(contractId: string): Promise<ContractItem[]> {
  return pb.collection(C_ITEM).getFullList<ContractItem>({
    filter: `contract = "${contractId}"`, sort: 'seq',
  });
}

export async function fetchContract(id: string): Promise<ContractWithSchedule> {
  const raw = await pb.collection(C_CONTRACT).getOne<Contract>(id, { expand: 'customer,zone' });
  const contract = { ...raw, stations: asIds(raw.stations) };
  const payments = await pb.collection(C_PAYMENT).getFullList<Payment>({
    filter: `contract = "${id}"`,
    sort: 'seq',
  });
  const stationCodeById = await stationCodeMap();
  const sentBy = await fetchSentMap(`contract = "${id}"`);
  return {
    contract,
    sent: sentBy.get(id) || [],
    payments,
    totals: summarize(payments),
    customerName: contract.expand?.customer?.name || contract.customer_name || '—',
    customerCode: contract.expand?.customer?.mkh || '',
    zoneName: contract.expand?.zone?.name || '—',
    zoneCode: contract.expand?.zone?.code || '',
    stationCodes: contract.stations
      .map(sid => stationCodeById.get(sid) || '')
      .filter(Boolean),
  };
}

/* ------------------------------------------------------------------- Ghi */

export type ContractInput = Omit<Contract, 'id' | 'expand' | 'created' | 'updated'>;
export type PaymentInput = Omit<Payment, 'id' | 'contract'>;

/**
 * Lưu hợp đồng kèm lịch đợt.
 *
 * Thứ tự: ghi hợp đồng trước, rồi đồng bộ các đợt (thêm/sửa/xoá theo `seq`).
 * Đợt đã ghi nhận thu tiền thì **không xoá** — nếu bản nháp mới bỏ đợt đó đi,
 * ném lỗi để người nhập tự xử lý, thay vì âm thầm xoá mất phiếu thu đã đối
 * chiếu với kế toán.
 */
export async function saveContract(
  input: ContractInput,
  schedule: PaymentInput[],
  contractId?: string,
  items?: ItemInput[],
): Promise<string> {
  const saved = contractId
    ? await pb.collection(C_CONTRACT).update<Contract>(contractId, input)
    : await pb.collection(C_CONTRACT).create<Contract>(input);

  const existing = contractId
    ? await pb.collection(C_PAYMENT).getFullList<Payment>({
        filter: `contract = "${saved.id}"`, sort: 'seq',
      })
    : [];

  const keepSeq = new Set(schedule.map(s => s.seq));
  for (const old of existing) {
    if (keepSeq.has(old.seq)) continue;
    if ((old.amount_paid || 0) > 0 || dayOf(old.paid_date)) {
      throw new Error(
        `Đợt ${old.seq} đã ghi nhận thu tiền nên không xoá được. ` +
        `Xoá phiếu thu của đợt đó trước, rồi hãy sửa lịch thanh toán.`
      );
    }
    await pb.collection(C_PAYMENT).delete(old.id);
  }

  for (const row of schedule) {
    const old = existing.find(e => e.seq === row.seq);
    const body = { ...row, contract: saved.id };
    if (old) await pb.collection(C_PAYMENT).update(old.id, body);
    else await pb.collection(C_PAYMENT).create(body);
  }

  /* Bảng khối lượng: thay nguyên bảng (không có ràng buộc lịch sử như đợt thu). */
  if (items) {
    const oldItems = contractId ? await fetchItems(saved.id) : [];
    for (const o of oldItems) await pb.collection(C_ITEM).delete(o.id);
    for (const it of items) {
      await pb.collection(C_ITEM).create({
        ...it, contract: saved.id, amount: Math.round((it.qty || 0) * (it.unit_price || 0)),
      });
    }
  }

  return saved.id;
}

/**
 * Sửa thẳng số đã thu / ngày thu của từng đợt (sửa nhanh ngay trên thẻ hợp đồng).
 *
 * Khác `recordPayment`: ở đây người dùng tự quyết đợt nào bao nhiêu, không rải
 * tự động — dùng khi chỉnh lại số liệu cũ chứ không phải ghi nhận khoản thu mới.
 */
export async function savePaymentEdits(
  edits: { id: string; amount_paid?: number; paid_date?: string; invoice_date?: string }[],
): Promise<void> {
  for (const e of edits) {
    /* CHỈ ghi đúng ô người dùng đã đụng. Gửi mọi ô kèm giá trị mặc định thì sửa
       một ô sẽ xoá các ô còn lại — đã dính đúng lỗi này khi thử. */
    const body: Record<string, unknown> = {};
    if ('amount_paid' in e) body.amount_paid = e.amount_paid ?? 0;
    if ('paid_date' in e) body.paid_date = e.paid_date || '';
    if ('invoice_date' in e) body.invoice_date = e.invoice_date || '';
    if (Object.keys(body).length === 0) continue;
    await pb.collection(C_PAYMENT).update(e.id, body);
  }
}

export async function deleteContract(id: string): Promise<void> {
  // qlvh_payment.contract có cascadeDelete → các đợt tự xoá theo.
  await pb.collection(C_CONTRACT).delete(id);
}
