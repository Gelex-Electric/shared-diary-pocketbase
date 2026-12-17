/**
 * Luật nghiệp vụ module QLVH (hợp đồng quản lý vận hành) — MODULE THUẦN.
 *
 * KHÔNG import PocketBase / React ở đây: để chạy được bằng `npx tsx` trong bộ
 * test (`scripts/qlvh_test.ts`). Mọi luật về lịch thanh toán, trạng thái thu
 * tiền và phân bổ tiền thu nằm ở file này — sửa luật thì sửa một chỗ, đừng rải
 * điều kiện ra giao diện.
 */

/* ------------------------------------------------------------------ Kiểu */

/** Một đợt thanh toán, ở dạng tối giản mà các luật cần biết. */
export interface PaymentLike {
  id?: string;
  seq: number;
  /** 'YYYY-MM-DD' */
  due_date: string;
  /** % giá trị hợp đồng — chỉ để nhớ cách người dùng nhập; tiền luôn lưu ở `amount_due`. */
  pct?: number;
  amount_due: number;
  /** 'YYYY-MM-DD' — rỗng = chưa thu đồng nào */
  paid_date?: string;
  amount_paid?: number;
}

export type PaymentStatus =
  | 'da_thu'
  | 'thu_thieu'
  | 'qua_han'
  | 'sap_den_han'
  | 'chua_den_han';

export const STATUS_LABEL: Record<PaymentStatus, string> = {
  da_thu:        'Đã thu',
  thu_thieu:     'Thu thiếu',
  qua_han:       'Quá hạn',
  sap_den_han:   'Sắp đến hạn',
  chua_den_han:  'Chưa đến hạn',
};

/**
 * Lớp badge dùng chung của app — không tự đặt màu.
 * `vl-badge-*` trong index.css CHỈ cấp màu, phần hình dạng do nơi gọi thêm vào
 * (xem CustomerManager/PowerOutageManager), nên gói sẵn cả hai ở đây để mọi màn
 * hình của module hiện giống nhau.
 */
const BADGE_BASE = 'inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded';

export const STATUS_BADGE: Record<PaymentStatus, string> = {
  da_thu:        `${BADGE_BASE} vl-badge-success`,
  thu_thieu:     `${BADGE_BASE} vl-badge-warning`,
  qua_han:       `${BADGE_BASE} vl-badge-danger`,
  sap_den_han:   `${BADGE_BASE} vl-badge-warning`,
  chua_den_han:  `${BADGE_BASE} vl-badge-info`,
};

/** Số ngày trước hạn thì coi là "sắp đến hạn" (user chốt 21/08/2026). */
export const SOON_DAYS = 15;

/* ------------------------------------------- Hiệu lực hợp đồng (thời hạn) */

/**
 * HAI TRỤC KHÁC NHAU, KHÔNG ĐƯỢC TRỘN (user yêu cầu tách bạch 08/10/2026):
 *
 *   | | Hiệu lực hợp đồng | Thu tiền |
 *   |---|---|---|
 *   | Mốc    | `effective_to`        | `due_date` / `paid_date` |
 *   | Hỏi gì | hợp đồng còn giá trị? | khách trả tiền chưa?     |
 *   | Xử lý  | tái ký / thanh lý     | đòi nợ                   |
 *
 * Hai trục ĐỘC LẬP: hợp đồng có thể **thu đủ tiền mà vẫn hết hiệu lực** (JOHNSON1
 * — thu từ 10/2025, hết hiệu lực 05/10/2026), và ngược lại còn hiệu lực mà đang
 * nợ. Trước 08/10/2026 cả hai dùng chung nhãn "Quá hạn" nên không phân biệt được
 * trên thẻ hợp đồng.
 *
 * Quy ước hiển thị để không bao giờ lẫn nữa:
 *   - chữ có **"hiệu lực"** + biểu tượng LỊCH  → chuyện thời hạn
 *   - chữ có **"thanh toán"** + biểu tượng VÍ  → chuyện tiền
 */
export type ContractValidity = 'con_hieu_luc' | 'sap_het_hieu_luc' | 'het_hieu_luc';

/** Hết hiệu lực trong ngần này ngày thì nhắc chuẩn bị tái ký. */
export const RENEW_DAYS = 30;

export const VALIDITY_LABEL: Record<ContractValidity, string> = {
  con_hieu_luc:     'Còn hiệu lực',
  sap_het_hieu_luc: 'Sắp hết hiệu lực',
  het_hieu_luc:     'Hết hiệu lực',
};

/**
 * Màu chỉ nói MỨC ĐỘ GẤP (dùng chung thang với thu tiền); phân biệt LOẠI việc là
 * nhờ chữ và biểu tượng. Tô hợp đồng hết hiệu lực bằng màu dịu hơn chỉ để khác
 * màu nợ quá hạn sẽ là nói dối về mức độ nghiêm trọng.
 */
export const VALIDITY_BADGE: Record<ContractValidity, string> = {
  con_hieu_luc:     `${BADGE_BASE} vl-badge-success`,
  sap_het_hieu_luc: `${BADGE_BASE} vl-badge-warning`,
  het_hieu_luc:     `${BADGE_BASE} vl-badge-danger`,
};

export function contractValidity(
  effectiveTo: string | undefined,
  today: string = todayStr(),
  renewDays: number = RENEW_DAYS,
): ContractValidity {
  const to = dayOf(effectiveTo);
  if (!to) return 'con_hieu_luc';           // chưa ghi hạn thì không kết luận
  const left = daysBetween(today, to);
  if (left < 0) return 'het_hieu_luc';
  if (left <= renewDays) return 'sap_het_hieu_luc';
  return 'con_hieu_luc';
}

/**
 * Nhãn đầy đủ kèm số ngày: "Hết hiệu lực 3 ngày" / "Sắp hết hiệu lực · còn 12 ngày".
 * Luôn ghi rõ chữ "hiệu lực" — số âm trần ("−3 ngày") đọc lướt không ai nhận ra.
 */
export function validityText(
  effectiveTo: string | undefined,
  today: string = todayStr(),
): string {
  const v = contractValidity(effectiveTo, today);
  const left = daysBetween(today, dayOf(effectiveTo));
  if (!dayOf(effectiveTo)) return VALIDITY_LABEL.con_hieu_luc;
  if (v === 'het_hieu_luc') return `Hết hiệu lực ${-left} ngày`;
  if (v === 'sap_het_hieu_luc') return `Sắp hết hiệu lực · còn ${left} ngày`;
  return `Còn hiệu lực · ${left} ngày`;
}

/* ------------------------------------ Hợp đồng cũ bị thay thế khi tái ký */

/** Hợp đồng cũ ở dạng tối giản mà luật nhận diện cần biết. */
export interface SupersedeCandidate {
  id: string;
  contract_no: string;
  effective_from: string;
  effective_to: string;
  status_manual: string;
  stations?: string[];
}

/**
 * `thay_the`      — chắc chắn là bản bị tái ký (nối tiếp ngày + trùng trạm).
 * `can_kiem_tra`  — nối tiếp ngày nhưng KHÔNG đối chiếu được trạm vì một trong
 *                   hai bên chưa gắn trạm. Không tự đề nghị thanh lý, chỉ báo.
 */
export type SupersedeMatch = 'thay_the' | 'can_kiem_tra';

/**
 * Tìm hợp đồng cũ có khả năng bị hợp đồng mới thay thế.
 *
 * ⚠️ VÌ SAO KHÔNG CHỈ DỰA VÀO "KHÁCH CÒN HỢP ĐỒNG CHƯA THANH LÝ":
 * đếm trên dữ liệu thật 21/10/2026, **6/8 khách có nhiều hợp đồng là chạy SONG
 * SONG** — mỗi hợp đồng một trạm/cơ sở khác nhau (JOHNSON có 2 nhà máy, LOGOS 4
 * trạm, IP 3 trạm). Coi mọi hợp đồng chưa thanh lý là "bản cũ" sẽ báo nhầm ở
 * phần lớn trường hợp, và nếu chặn lưu thì chặn nhầm luôn.
 *
 * Hai điều kiện BẮT BUỘC (user chốt 21/10/2026):
 *   1. bản cũ kết thúc VÀO hoặc TRƯỚC ngày bản mới bắt đầu — dấu hiệu tái ký
 *      (LOGOS/SINHER/LIHUA đều nối tiếp không hở một ngày);
 *   2. trùng ít nhất MỘT trạm — chặn nhầm với khách nhiều cơ sở.
 *
 * Trạm rỗng ở một trong hai bên thì KHÔNG kết luận được: trả `can_kiem_tra` để
 * giao diện vẫn liệt kê ra. Im lặng bỏ qua sẽ giấu mất 19 hợp đồng chưa gắn trạm.
 */
export function findSuperseded(
  olds: SupersedeCandidate[],
  newFrom: string,
  newStations: string[] = [],
  newId?: string,
): { contract: SupersedeCandidate; match: SupersedeMatch }[] {
  const from = dayOf(newFrom);
  if (!from) return [];

  const out: { contract: SupersedeCandidate; match: SupersedeMatch }[] = [];
  for (const c of olds) {
    if (newId && c.id === newId) continue;                 // đang sửa chính nó
    if (c.status_manual !== 'dang_hieu_luc') continue;      // đã thanh lý/dự thảo
    const to = dayOf(c.effective_to);
    if (!to || to > from) continue;                         // chưa kết thúc ⇒ song song

    const oldSt = c.stations || [];
    if (oldSt.length === 0 || newStations.length === 0) {
      out.push({ contract: c, match: 'can_kiem_tra' });
      continue;
    }
    if (oldSt.some(s => newStations.includes(s))) {
      out.push({ contract: c, match: 'thay_the' });
    }
    /* Có trạm cả hai bên mà không trùng cái nào ⇒ cơ sở khác, KHÔNG phải tái ký. */
  }
  return out;
}

/* ------------------------------------------------------------- Ngày tháng */

/**
 * Cắt lấy phần ngày 'YYYY-MM-DD'. PocketBase trả date dạng
 * '2026-08-21 00:00:00.000Z', còn <input type=date>/DatePicker trả 'YYYY-MM-DD'
 * — gom về một dạng để so sánh bằng chuỗi (an toàn hơn so Date vì không dính
 * múi giờ).
 */
export function dayOf(value: string | undefined | null): string {
  if (!value) return '';
  return String(value).slice(0, 10);
}

export function todayStr(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * Cộng thêm `years` năm, kẹp ngày khi tháng đích ngắn hơn:
 * 29/02/2028 + 1 năm = 28/02/2029 (không nhảy sang 01/03).
 */
export function addYears(day: string, years: number): string {
  const [y, m, d] = dayOf(day).split('-').map(Number);
  if (!y || !m || !d) return '';
  const targetYear = y + years;
  const lastDay = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${targetYear}-${p(m)}-${p(Math.min(d, lastDay))}`;
}

/** Cộng thêm `days` ngày. */
export function addDays(day: string, days: number): string {
  const d = dayOf(day);
  if (!d) return '';
  const t = Date.parse(`${d}T00:00:00Z`);
  if (Number.isNaN(t)) return '';
  return new Date(t + days * 86400000).toISOString().slice(0, 10);
}

/** Số ngày từ `from` đến `to` (âm = đã qua). Chỉ dùng để hiển thị "quá N ngày". */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${dayOf(from)}T00:00:00Z`);
  const b = Date.parse(`${dayOf(to)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

/**
 * Thời hạn hợp đồng tính theo tháng — chỉ để HIỂN THỊ, không dùng chia đợt.
 *
 * Tính theo số ngày rồi quy về tháng trung bình (30,4375 ngày) thay vì trừ chỉ
 * số tháng: hai cách ghi hạn đều rất phổ biến và cách trừ tháng chỉ đúng một
 * trong hai.
 *   01/01/2026 → 31/12/2026 (ghi tới ngày cuối)     = 365 ngày → 12 tháng
 *   17/07/2025 → 17/07/2028 (ghi tới ngày kỷ niệm)  = 1096 ngày → 36 tháng
 * Cách trừ tháng cộng 1 cho ca đầu thì ca sau thành 37 tháng — sai một tháng.
 */
export function durationMonths(from: string, to: string): number {
  const f = dayOf(from);
  const t = dayOf(to);
  if (!f || !t) return 0;
  const days = daysBetween(f, t);
  if (days <= 0) return 0;
  return Math.round(days / 30.4375);
}

/* --------------------------------------------------- Sinh lịch thanh toán */

export interface ScheduleRow {
  seq: number;
  due_date: string;
  amount_due: number;
  /** Số tháng đợt này phủ — để giao diện giải thích được vì sao đợt cuối ít hơn. */
  months: number;
}

/**
 * Số ngày ân hạn của đợt 1 — điều khoản chung của hợp đồng QLVH: đợt đầu đến
 * hạn sau ngày hiệu lực 7 ngày (user xác nhận 21/08/2026; đúng 70/70 hợp đồng
 * trong file theo dõi đang dùng). Các đợt sau rơi đúng mốc kỷ niệm năm.
 *
 * ⚠️ Văn bản hợp đồng thường ghi "07 ngày LÀM VIỆC" (vd một HĐ ký 11/2026)
 * và đợt sau "trong 10 ngày làm việc của tháng đầu năm thứ k". User chốt
 * 30/11/2026: VẪN GIỮ +7 ngày LỊCH và mốc kỷ niệm — đừng "sửa cho đúng văn bản".
 */
export const GRACE_DAYS = 7;

/**
 * Sinh lịch thanh toán: **thu 1 lần/năm**, tiền tính theo **ĐƠN GIÁ THÁNG**.
 *
 *   đơn giá tháng = giá trị (trước thuế) / thời hạn tính bằng tháng
 *   đợt k phủ min(12, số tháng còn lại) tháng → tiền = số tháng đó × đơn giá
 *   đợt 1 đến hạn = ngày hiệu lực + GRACE_DAYS; đợt k≥2 = mốc kỷ niệm năm
 *
 * Vì sao KHÔNG chia đều cho số đợt: với 12/24/36 tháng hai cách cho cùng kết
 * quả, nhưng thời hạn lẻ thì khác hẳn. Hợp đồng 18 tháng phải là 12 tháng +
 * 6 tháng (đợt 2 bằng nửa đợt 1), chia đôi là sai. Đối chiếu 70 hợp đồng thật:
 * quy luật đơn giá tháng khớp 68/70, hai ca lệch đúng là hai dòng gõ nhầm
 * trong bảng tính (một hợp đồng 18 tháng ghi đợt 2 bằng cả năm → thừa 9,6 tr;
 * một hợp đồng 7 tháng chỉ ghi 6 tháng → thiếu 1 tháng tiền).
 *
 * Tiền tính trên **giá trị TRƯỚC THUẾ** — đây là con số hợp đồng và bảng theo
 * dõi đang dùng cho từng đợt. Phần lẻ dồn vào đợt cuối để tổng khớp tuyệt đối.
 *
 * Kết quả chỉ là BẢN NHÁP: form vẫn cho sửa tay từng dòng, vì hợp đồng thật hay
 * có điều khoản riêng ("đợt 1 thu 30% ngay khi ký").
 */
export function buildSchedule(
  effectiveFrom: string,
  effectiveTo: string,
  valueBeforeVat: number,
  graceDays: number = GRACE_DAYS,
): ScheduleRow[] {
  const from = dayOf(effectiveFrom);
  if (!from) return [];

  const months = durationMonths(from, effectiveTo) || 12;

  /** Mỗi đợt phủ bao nhiêu tháng: 18 → [12, 6]; 36 → [12, 12, 12]; 7 → [7]. */
  const chunks: number[] = [];
  for (let left = months; left > 0; left -= Math.min(12, left)) {
    chunks.push(Math.min(12, left));
  }

  const total = Math.round(valueBeforeVat || 0);
  let acc = 0;
  return chunks.map((m, i) => {
    const last = i === chunks.length - 1;
    const amount = last ? total - acc : Math.round((total * m) / months);
    acc += amount;
    return {
      seq: i + 1,
      due_date: i === 0 ? addDays(from, graceDays) : addYears(from, i),
      amount_due: amount,
      months: m,
    };
  });
}

/* ------------------------------------------------------ Trạng thái thu tiền */

/**
 * Trạng thái một đợt — **TÍNH TẠI CHỖ, KHÔNG LƯU DB**.
 *
 * Lưu vào DB thì phải có ai đó chạy định kỳ cập nhật, không có thì sai vĩnh
 * viễn: đã thấy đúng cái bẫy này trong `morghim/contract-payment` — schema có
 * cờ `is_late` nhưng không dòng code nào set, cờ nằm chết ở 0.
 */
export function paymentStatus(
  p: PaymentLike,
  today: string = todayStr(),
  soonDays: number = SOON_DAYS,
): PaymentStatus {
  const due = dayOf(p.due_date);

  /* NGÀY THANH TOÁN quyết định tất cả (user chốt 21/08/2026): có ngày = đã thu,
     chưa có ngày = chưa thu. Trước đây còn so số tiền đã thu với công nợ, nhưng
     thực tế khách trả trọn đợt nên một mốc ngày là đủ và đỡ nhập liệu. */
  if (dayOf(p.paid_date)) return 'da_thu';

  if (due && due < today) return 'qua_han';
  if (due && daysBetween(today, due) <= soonDays) return 'sap_den_han';
  return 'chua_den_han';
}

/**
 * Số tiền còn phải thu của một đợt — cũng theo ngày thanh toán: đã có ngày thì
 * hết nợ, chưa có ngày thì nợ trọn đợt. Không lấy hiệu công nợ − đã thu, để con
 * số công nợ không mâu thuẫn với trạng thái đang hiện.
 */
export function remainingOf(p: PaymentLike): number {
  return dayOf(p.paid_date) ? 0 : (p.amount_due || 0);
}

/** Số ngày quá hạn (0 nếu chưa quá hạn). */
export function overdueDays(p: PaymentLike, today: string = todayStr()): number {
  if (paymentStatus(p, today) !== 'qua_han') return 0;
  return daysBetween(dayOf(p.due_date), today);
}

/* ---------------------------------------------------------------- Tuổi nợ */

/**
 * Khung tuổi nợ (số ngày quá hạn) — thang chuẩn của các phần mềm công nợ
 * (Invoice Ninja, InvoicePlane…): 1–30, 31–60, 61–90, trên 90 ngày.
 * `max` = Infinity cho khung cuối.
 */
export const AGING_BUCKETS = [
  { key: 'd30',  label: '1–30 ngày',    min: 1,  max: 30 },
  { key: 'd60',  label: '31–60 ngày',   min: 31, max: 60 },
  { key: 'd90',  label: '61–90 ngày',   min: 61, max: 90 },
  { key: 'd90p', label: 'Trên 90 ngày', min: 91, max: Infinity },
] as const;

export type AgingKey = typeof AGING_BUCKETS[number]['key'];

/** Khung tuổi nợ của một số ngày quá hạn; `null` nếu chưa quá hạn. */
export function agingBucketOf(days: number): AgingKey | null {
  if (days < 1) return null;
  return AGING_BUCKETS.find(b => days >= b.min && days <= b.max)!.key;
}

export interface AgingCell { amount: number; count: number }
export type AgingRow = Record<AgingKey, AgingCell> & { total: AgingCell };

const emptyAgingRow = (): AgingRow => ({
  d30: { amount: 0, count: 0 }, d60: { amount: 0, count: 0 },
  d90: { amount: 0, count: 0 }, d90p: { amount: 0, count: 0 },
  total: { amount: 0, count: 0 },
});

/**
 * Gom các đợt QUÁ HẠN chưa thu theo nhóm (thường là KCN) × khung tuổi nợ.
 *
 * `amountOf` cho nơi gọi tự quyết trước/sau thuế — luật không biết thuế suất.
 * Trả về Map theo thứ tự gặp nhóm + dòng tổng riêng.
 */
export function agingBuckets<T extends { payment: PaymentLike; group: string }>(
  rows: T[],
  amountOf: (r: T) => number,
  today: string = todayStr(),
): { byGroup: Map<string, AgingRow>; total: AgingRow } {
  const byGroup = new Map<string, AgingRow>();
  const total = emptyAgingRow();
  for (const r of rows) {
    const key = agingBucketOf(overdueDays(r.payment, today));
    if (!key) continue;
    const amt = amountOf(r);
    const row = byGroup.get(r.group) || byGroup.set(r.group, emptyAgingRow()).get(r.group)!;
    for (const target of [row, total]) {
      target[key].amount += amt; target[key].count++;
      target.total.amount += amt; target.total.count++;
    }
  }
  return { byGroup, total };
}

/* ------------------------------------------------------------- Tổng hợp KPI */

export interface ContractTotals {
  valueTotal: number;
  paid: number;
  remaining: number;
  overdueCount: number;
  overdueAmount: number;
  dueSoonCount: number;
  dueSoonAmount: number;
}

export function summarize(
  payments: PaymentLike[],
  today: string = todayStr(),
): ContractTotals {
  const t: ContractTotals = {
    valueTotal: 0, paid: 0, remaining: 0,
    overdueCount: 0, overdueAmount: 0, dueSoonCount: 0, dueSoonAmount: 0,
  };
  for (const p of payments) {
    t.valueTotal += p.amount_due || 0;
    /* Đã thu = trọn đợt khi có ngày thanh toán, khớp luật ở `paymentStatus`. */
    t.paid += dayOf(p.paid_date) ? (p.amount_due || 0) : 0;
    const st = paymentStatus(p, today);
    if (st === 'qua_han') { t.overdueCount++; t.overdueAmount += remainingOf(p); }
    if (st === 'sap_den_han') { t.dueSoonCount++; t.dueSoonAmount += remainingOf(p); }
  }
  t.remaining = Math.max(0, t.valueTotal - t.paid);
  return t;
}

/* ----------------------------------------------------------- Kiểm tra nhập */

/** Lệch cho phép giữa Σ đợt và giá trị hợp đồng — hợp đồng thật hay làm tròn. */
export const TOLERANCE_VND = 1000;

/**
 * Cảnh báo mềm, KHÔNG chặn lưu: trả về chuỗi mô tả nếu lệch quá ngưỡng.
 * (Cố ý khác `morghim/contract-payment` — họ chặn cứng bằng exception.)
 */
export function scheduleWarning(payments: PaymentLike[], valueTotal: number): string {
  const sum = payments.reduce((s, p) => s + (p.amount_due || 0), 0);
  const diff = Math.round(sum - (valueTotal || 0));
  if (Math.abs(diff) <= TOLERANCE_VND) return '';
  const fmt = (n: number) => n.toLocaleString('vi-VN');
  return diff > 0
    ? `Tổng các đợt (${fmt(sum)}đ) LỚN HƠN giá trị hợp đồng ${fmt(diff)}đ.`
    : `Tổng các đợt (${fmt(sum)}đ) THIẾU ${fmt(-diff)}đ so với giá trị hợp đồng.`;
}

/* ------------------------------------------- Ghi một khoản thu cho nhiều đợt */

export interface AllocationResult {
  /** Các đợt khoản tiền PHỦ ĐỦ, theo thứ tự đến hạn. `gross` = số sau thuế. */
  covered: { id?: string; seq: number; gross: number }[];
  /** Tiền còn dư sau khi phủ (sau thuế); 0 nếu vừa khít (trong ngưỡng làm tròn). */
  leftover: number;
  /** Đợt kế tiếp KHÔNG phủ đủ — thiếu bao nhiêu. Không có = đã phủ hết các đợt chưa thu. */
  next?: { id?: string; seq: number; gross: number; short: number };
}

/**
 * Phân bổ một khoản khách chuyển (SAU THUẾ) vào các đợt CHƯA THU, theo thứ tự
 * đến hạn — mục 2.1 plan 30/11/2026, ý tưởng từ `morghim/contract-payment`.
 *
 * Luật user chốt (Q2, 30/11/2026): GIỮ "có ngày thu = thu đủ đợt". Vì vậy chỉ
 * đánh dấu những đợt tiền PHỦ ĐỦ; phần dư hoặc đợt kế bị thiếu chỉ trả về để
 * giao diện CẢNH BÁO — không có trạng thái "thu thiếu", không tự ghi gì.
 *
 * Lệch ≤ `tolerance` (mặc định TOLERANCE_VND = 1.000đ) coi như đủ: số sau thuế
 * làm tròn từng đợt nên khách chuyển tổng có thể lệch vài đồng.
 */
export function allocatePayment(
  payments: PaymentLike[],
  amountGross: number,
  vatRate: number,
  tolerance: number = TOLERANCE_VND,
): AllocationResult {
  const open = payments
    .filter(p => remainingOf(p) > 0)
    .sort((a, b) => dayOf(a.due_date).localeCompare(dayOf(b.due_date)) || a.seq - b.seq);

  let left = Math.round(amountGross || 0);
  const covered: AllocationResult['covered'] = [];
  for (const p of open) {
    const gross = withVat(p.amount_due, vatRate);
    if (left + tolerance >= gross) {
      covered.push({ id: p.id, seq: p.seq, gross });
      left -= gross;
      continue;
    }
    return { covered, leftover: 0, next: { id: p.id, seq: p.seq, gross, short: gross - Math.max(0, left) } };
  }
  return { covered, leftover: left > tolerance ? left : 0 };
}

/** Đợt đã ghi nhận thu tiền thì khoá sửa ngày/số tiền — không sửa hồi tố. */
export function isLocked(p: PaymentLike): boolean {
  return Boolean(dayOf(p.paid_date)) || (p.amount_paid || 0) > 0;
}

/**
 * Quy đổi giữa trước thuế và sau thuế.
 *
 * Các đợt LƯU theo giá trị TRƯỚC THUẾ (khớp bảng theo dõi và hợp đồng), nhưng
 * số khách hàng thực trả là số SAU THUẾ — nên màn hình hiển thị sau thuế còn
 * dưới CSDL vẫn giữ nguyên gốc. Đổi ở tầng hiển thị thay vì đổi dữ liệu để
 * không phải nhân/chia lại toàn bộ 130 đợt đã nhập.
 */
export const withVat = (amount: number, rate: number) =>
  Math.round((amount || 0) * (1 + (rate || 0) / 100));

export const withoutVat = (amount: number, rate: number) =>
  Math.round((amount || 0) / (1 + (rate || 0) / 100));

/** Tính VAT — form gọi hàm này, không cho gõ tay hai ô dẫn xuất. */
export function computeVat(valueBeforeVat: number, vatRate: number) {
  const before = Math.round(valueBeforeVat || 0);
  const vat = Math.round((before * (vatRate || 0)) / 100);
  return { value_vat: vat, value_total: before + vat };
}

/* ------------------------------------------- Đề nghị thanh toán (ĐNTT) */

/**
 * Đọc số tiền thành chữ đúng kiểu văn bản ĐNTT của GETC/GETCHY (đối chiếu 4
 * mẫu thật 30/11/2026): các nhóm cách nhau bằng dấu phẩy, viết hoa chữ đầu.
 *   37.798.188 → "Ba mươi bảy triệu, bảy trăm chín mươi tám nghìn, một trăm tám mươi tám đồng"
 *   38.964.122 → "…, chín trăm sáu mươi tư nghìn, …"  (tư sau "mươi")
 *   31.865.956 → "Ba mươi mốt triệu, tám trăm sáu mươi lăm nghìn, …" (mốt/lăm)
 * Nhóm 000 bị bỏ qua; nhóm sau nhóm đầu có trăm = 0 đọc "không trăm (linh)".
 */
export function vndToWords(amount: number): string {
  const n = Math.round(Math.abs(amount || 0));
  if (n === 0) return 'Không đồng';
  const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const UNIT = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

  const read3 = (g: number, full: boolean): string => {
    const tr = Math.floor(g / 100), ch = Math.floor((g % 100) / 10), dv = g % 10;
    const w: string[] = [];
    if (tr > 0 || full) w.push(D[tr], 'trăm');
    if (ch > 1) {
      w.push(D[ch], 'mươi');
      if (dv === 1) w.push('mốt');
      else if (dv === 4) w.push('tư');
      else if (dv === 5) w.push('lăm');
      else if (dv > 0) w.push(D[dv]);
    } else if (ch === 1) {
      w.push('mười');
      if (dv === 5) w.push('lăm');
      else if (dv > 0) w.push(D[dv]);
    } else if (dv > 0) {
      if (tr > 0 || full) w.push('linh');
      w.push(D[dv]);
    }
    return w.join(' ');
  };

  const groups: number[] = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) groups.push(x % 1000);
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue;
    const full = i < groups.length - 1;        // không phải nhóm cao nhất ⇒ đọc đủ "không trăm"
    words.push([read3(groups[i], full), UNIT[i]].filter(Boolean).join(' '));
  }
  const s = words.join(', ') + ' đồng';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Đơn vị bên B của hợp đồng — suy từ đuôi số hợp đồng ("…-GETCHY" / "…-GETC"). */
export type DnttEntity = 'GETC' | 'GETCHY';
export const dnttEntityOf = (contractNo: string): DnttEntity =>
  /-GETCHY\s*$/i.test(contractNo || '') ? 'GETCHY' : 'GETC';

const ORDINAL = ['nhất', 'hai', 'ba', 'tư', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười'];

/**
 * Câu nội dung đề nghị: hợp đồng chỉ có MỘT đợt ⇒ "100% giá trị Hợp đồng" (mẫu
 * 1); nhiều đợt ⇒ "giá trị quản lý vận hành năm thứ hai" (mẫu 2–4),
 * đợt k = năm thứ k (luật 1 đợt/năm, xem buildSchedule).
 */
export function dnttContent(seq: number, totalInstallments: number): string {
  if (totalInstallments <= 1) return '100% giá trị Hợp đồng';
  return `giá trị quản lý vận hành năm thứ ${ORDINAL[seq - 1] || String(seq)}`;
}

/* ------------------------------------------- Biên bản nghiệm thu (BBNT) */

export const ordinalVi = (k: number) => ORDINAL[k - 1] || String(k);

export interface BbntPeriod {
  /** Kỳ số (1…n). */
  k: number;
  /** Tổng số kỳ của hợp đồng. */
  n: number;
  from: string;
  to: string;
  /** Số tháng hoàn thành kỳ này / lũy kế đến hết kỳ / tổng theo HĐ. */
  months: number;
  cumulative: number;
  total: number;
}

/**
 * Chia hợp đồng thành các KỲ NGHIỆM THU 12 tháng tính từ ngày hiệu lực; kỳ cuối
 * lấy số tháng còn lại (đúng cách bộ 144 BBNT + file theo dõi đã làm; user chốt
 * 02/12/2026). Ngày cuối kỳ = ngày trước mốc kỷ niệm, kỳ cuối không vượt ngày
 * hết hiệu lực (HĐ ghi hạn tới đúng ngày kỷ niệm thì lùi 1 ngày như kỳ thường).
 * Tổng số tháng dùng `durationMonths` (đỡ cả 2 cách ghi ngày hết hạn).
 */
export function bbntPeriods(from: string, to: string): BbntPeriod[] {
  const f = dayOf(from);
  const total = durationMonths(from, to);
  if (!f || total <= 0) return [];
  const n = Math.ceil(total / 12);
  const out: BbntPeriod[] = [];
  for (let k = 1; k <= n; k++) {
    const dayBeforeNext = addDays(addYears(f, k), -1);
    const end = k < n ? dayBeforeNext : (dayOf(to) < dayBeforeNext ? dayOf(to) : dayBeforeNext);
    out.push({
      k, n, from: addYears(f, k - 1), to: end,
      months: k < n ? 12 : total - 12 * (n - 1),
      cumulative: Math.min(12 * k, total),
      total,
    });
  }
  return out;
}

/**
 * Trạng thái HIỂN THỊ của đợt, có tính đánh dấu "đã gửi đề nghị thanh toán"
 * (user chốt 17/12/2026): đã gửi mà chưa có ngày thu ⇒ "Chờ thanh toán"
 * (quá hạn thì nối thêm " · quá hạn N ngày", giữ màu đỏ); đã thu thì vẫn "Đã thu".
 */
export function paymentDisplay(p: PaymentLike, dnttSent: boolean, today: string = todayStr()) {
  const status = paymentStatus(p, today);
  const late = overdueDays(p, today);
  const tail = late > 0 ? ` ${late} ngày` : '';
  if (status !== 'da_thu' && dnttSent) {
    return {
      status, waiting: true,
      label: `Chờ thanh toán${late > 0 ? ` · quá hạn${tail}` : ''}`,
      badge: late > 0 ? STATUS_BADGE.qua_han : `${BADGE_BASE} vl-badge-primary`,
    };
  }
  return { status, waiting: false, label: `${STATUS_LABEL[status]}${tail}`, badge: STATUS_BADGE[status] };
}
