/**
 * Văn bản đi kèm #2 của hợp đồng QLVH: BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG HOÀN
 * THÀNH (BBNT) — tự điền theo kỳ 12 tháng và tải bản Word (user yêu cầu
 * 02/12/2026).
 *
 * Template: public/QLVH-template/BBNT.docx, dựng bằng
 * `scripts/qlvh_build_bbnt_template.mjs` từ bộ 144 BBNT mẫu (cùng một bố cục).
 * Chia kỳ ở `bbntPeriods` (qlvhRules, có test).
 *
 * User chốt 02/12/2026: đại diện bên B LUÔN là người hiện tại (không tra theo
 * ngày như file theo dõi); chỉ sinh Word, không lưu trạng thái ký vào CSDL.
 */

import {
  bbntPeriods, dayOf, dnttEntityOf, ordinalVi,
  type BbntPeriod, type ContractWithSchedule, type DmStation,
} from './qlvh';
import { DNTT_ENTITY, renderQlvhTemplate } from './qlvhDntt';

const DOTS = '..............................';

/** Đại diện bên B MẶC ĐỊNH (bộ BBNT mẫu, từ 01/01/2025) — sửa được trên panel (user 02/12/2026). */
export const BBNT_REP_B = {
  b1_ten: 'Vũ Đức Tùng', b1_cv: 'Giám đốc',
  b2_ten: 'Lê Trọng Hà', b2_cv: 'Trưởng phòng Kỹ thuật – Kinh doanh',
};

/** Tên phòng của đại diện thứ hai theo NGÀY LẬP biên bản (user 03/12/2026):
 *  từ 01/01/2025 là phòng Kỹ thuật – Kinh doanh (KT–KD), trước đó Kỹ thuật – Vận hành (KT–VH). */
export const BBNT_PHONG_DOI = '2025-01-01';
export const bbntB2CvOn = (onDate: string) =>
  onDate && onDate < BBNT_PHONG_DOI ? 'Trưởng phòng Kỹ thuật – Vận hành' : BBNT_REP_B.b2_cv;
/** Chữ ký tắt ở chân biên bản ("P. KT – KD"), theo chức vụ đang điền; chức vụ khác thì theo ngày lập. */
export function bbntB2Ky(cv: string, onDate: string) {
  if (/kinh doanh/i.test(cv)) return 'P. KT – KD';
  if (/vận hành/i.test(cv)) return 'P. KT – VH';
  return onDate && onDate < BBNT_PHONG_DOI ? 'P. KT – VH' : 'P. KT – KD';
}

interface ZoneDoc { noiLap: string; diaDiem: string; to: string; nguoi?: string; khu: string }

/**
 * Nơi lập, địa điểm, tổ vận hành theo KCN — chép từ bộ BBNT mẫu (tên tỉnh sau
 * sáp nhập 2025). Theo MÃ KCN (dm_zone.code, xem KCN_CODE_TO_NAME).
 */
const ZONE_DOC: Record<string, ZoneDoc> = {
  KCNTH: { noiLap: 'Hưng Yên', diaDiem: 'KCN Tiền Hải, tỉnh Hưng Yên', to: 'Tiền Hải', nguoi: 'Lê Đức Tuân', khu: 'Tiền Hải' },
  KCNYM: { noiLap: 'Hưng Yên', diaDiem: 'KCN Yên Mỹ, tỉnh Hưng Yên', to: 'Hưng Yên', nguoi: 'Đinh Mạnh Đàn', khu: 'Yên Mỹ' },
  KCN03: { noiLap: 'Hưng Yên', diaDiem: 'KCN số 3, tỉnh Hưng Yên', to: 'KCN số 3', nguoi: 'Đinh Mạnh Đàn', khu: 'KCN số 3' },
  KCNTTI: { noiLap: 'Bắc Ninh', diaDiem: 'KCN Thuận Thành I, tỉnh Bắc Ninh', to: 'Bắc Ninh', nguoi: 'Lê Văn Đức Nhật', khu: 'Thuận Thành I' },
  KCNPĐ: { noiLap: 'Huế', diaDiem: 'KCN Phong Điền - Viglacera, thành phố Huế', to: 'Phong Điền', nguoi: 'Nguyễn Ngọc Chánh', khu: 'Phong Điền' },
};

/**
 * Tên tỉnh TRƯỚC sắp xếp đơn vị hành chính, theo ngày lập biên bản (user yêu cầu
 * 02/12/2026 — điền đúng tên tại thời điểm lập):
 *  - Tiền Hải: tỉnh Thái Bình → tỉnh Hưng Yên từ 01/07/2025 (NQ 202/2025/QH15,
 *    chính quyền tỉnh mới hoạt động từ 01/07/2025).
 *  - Phong Điền: tỉnh Thừa Thiên Huế → thành phố Huế từ 01/01/2025 (NQ 175/2024/QH15).
 * Bộ BBNT mẫu khớp đúng hai mốc này (Tiền Hải 04/06/2025 còn "Thái Bình",
 * 12/09/2025 đã "Hưng Yên"; Phong Điền 14/12/2024 "Thừa Thiên Huế", 2025 "Huế").
 * Tổ vận hành Tiền Hải ghi "Tiền Hải" (mẫu cũ ghi "Thái Bình" — user đổi 02/12/2026).
 */
const ZONE_DOC_BEFORE: Record<string, { until: string; noiLap: string; diaDiem: string }> = {
  KCNTH: { until: '2025-07-01', noiLap: 'Thái Bình', diaDiem: 'KCN Tiền Hải, tỉnh Thái Bình' },
  KCNPĐ: { until: '2025-01-01', noiLap: 'Thừa Thiên Huế', diaDiem: 'KCN Phong Điền - Viglacera, tỉnh Thừa Thiên Huế' },
};

/** `onDate` = ngày lập biên bản ('YYYY-MM-DD'); bỏ trống ⇒ tên hiện tại. */
export function zoneDocOf(row: ContractWithSchedule, onDate = ''): ZoneDoc {
  const code = (row.zoneCode || '').normalize('NFC');
  const old = ZONE_DOC_BEFORE[code];
  if (ZONE_DOC[code] && old && onDate && dayOf(onDate) < old.until) {
    return { ...ZONE_DOC[code], noiLap: old.noiLap, diaDiem: old.diaDiem };
  }
  return ZONE_DOC[code] || {
    noiLap: 'Hưng Yên',
    /* KCN chưa có trong bảng: chỉ ghi tên KCN, KHÔNG đoán tỉnh (người dùng bổ sung). */
    diaDiem: row.zoneName && row.zoneName !== '—' ? row.zoneName : 'KCN …',
    to: 'Hưng Yên', khu: row.zoneName || '',
  };
}

/**
 * Cụm trạm theo mẫu: "trạm biến áp 2x800kVA – 22/0,4kV",
 * "trạm biến áp (6x400+2x750+1x630)kVA – 22/0,4kV". Lấy công suất từ các trạm
 * gắn với hợp đồng (dm_station.sdm_kva).
 */
export function bbntTba(row: ContractWithSchedule, stations: DmStation[]): string {
  const kvas = stations.filter(s => (row.contract.stations || []).includes(s.id))
    .map(s => s.sdm_kva).filter((v): v is number => Boolean(v));
  if (kvas.length === 0) return 'trạm biến áp …kVA – 22/0,4kV';
  const groups = [...new Set(kvas)].map(k => ({ k, n: kvas.filter(x => x === k).length }));
  const cap = groups.length === 1
    ? `${groups[0].n > 1 ? `${groups[0].n}x` : ''}${groups[0].k}kVA`
    : `(${groups.map(g => `${g.n}x${g.k}`).join('+')})kVA`;
  return `trạm biến áp ${cap} – 22/0,4kV`;
}

/** Đuôi câu "về việc quản lý vận hành …" ở mục căn cứ (sửa được trên panel). */
export function bbntDefaultVeViec(row: ContractWithSchedule, tba: string): string {
  const short = row.contract.expand?.customer?.short_name?.trim() || row.customerCode || '';
  const khu = zoneDocOf(row).khu;
  return `tuyến cáp ngầm trung thế và ${tba}${short ? ` ${short}` : ''}${khu ? ` – ${khu}` : ''}`;
}

/** Tên khách viết thường (danh mục, như ĐNTT). */
export const bbntCustomerName = (row: ContractWithSchedule) =>
  row.contract.expand?.customer?.low_name?.trim() || row.customerName;

/** Kỳ mặc định: kỳ đang chạy hôm nay; chưa tới kỳ nào thì kỳ 1; đã hết hạn thì kỳ cuối. */
export function defaultPeriod(periods: BbntPeriod[], today: string): BbntPeriod | undefined {
  return periods.find(p => p.from <= today && today <= p.to)
    || (periods[0] && today < periods[0].from ? periods[0] : periods[periods.length - 1]);
}

export interface BbntForm {
  k: number;
  /** Ngày lập 'YYYY-MM-DD'; bỏ trống ⇒ để chấm "......" như mẫu, năm = năm cuối kỳ. */
  date: string;
  tba: string;
  veViec: string;
  /** Các dòng "- Phụ lục Hợp đồng số …" (mỗi dòng một căn cứ). */
  phuLuc: string;
  /* Đại diện bên B: tên + chức vụ (mặc định BBNT_REP_B; bỏ trống ⇒ để chấm điền tay). */
  b1Ten: string; b1Cv: string;
  b2Ten: string; b2Cv: string;
  b3Ten: string;
}

const vnDate = (d: string) => { const [y, m, dd] = dayOf(d).split('-'); return `${dd}/${m}/${y}`; };

export function bbntFields(row: ContractWithSchedule, form: BbntForm) {
  const c = row.contract;
  const p = bbntPeriods(c.effective_from, c.effective_to).find(x => x.k === form.k);
  if (!p) throw new Error('Chưa chọn kỳ nghiệm thu.');
  const dv = DNTT_ENTITY[dnttEntityOf(c.contract_no)].name;
  /* Ngày lập: ngày chọn trên panel, bỏ trống thì ngày cuối kỳ (ngày biên bản dự kiến). */
  const z = zoneDocOf(row, form.date || p.to);
  const kh = bbntCustomerName(row);
  const up = (s: string) => s.toLocaleUpperCase('vi');
  const [y, m, d] = form.date ? dayOf(form.date).split('-') : [p.to.slice(0, 4), '......', '......'];
  const many = p.n > 1;
  const canCu = [
    `- Hợp đồng số ${c.contract_no} ngày ${vnDate(c.sign_date || c.effective_from)} giữa ${kh} và ${dv} về việc quản lý vận hành ${form.veViec.trim().replace(/\.$/, '')}.`,
    ...form.phuLuc.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
      .map(s => (s.startsWith('-') ? s : `- ${s}`)),
  ];
  return {
    noi_lap: z.noiLap, dd: d, mm: m, yyyy: y,
    tieu_de_ky: many ? ` NĂM THỨ ${up(ordinalVi(p.k))}` : '',
    cum_ky: many ? ` trong năm thứ ${ordinalVi(p.k)} của hợp đồng` : '',
    /* Viết hoa chữ, GIỮ NGUYÊN cụm có số ("2x800kVA", "22/0,4kV") như mẫu. */
    tba: form.tba.trim(), tba_hoa: form.tba.trim().split(/(\s+)/).map(w => (/\d/.test(w) ? w : up(w))).join(''),
    ten_kh: kh, ten_kh_hoa: up(kh),
    dia_diem: z.diaDiem, ten_dv: dv,
    b1_ten: form.b1Ten.trim() || DOTS, b1_cv: form.b1Cv.trim() || DOTS,
    b2_ten: form.b2Ten.trim() || DOTS, b2_cv: form.b2Cv.trim() || DOTS,
    b1_cv_hoa: form.b1Cv.trim() ? up(form.b1Cv.trim()) : "",
    b2_ky: bbntB2Ky(form.b2Cv.trim(), form.date || p.to),
    b3_ten: form.b3Ten.trim() || DOTS,
    b3_cv: `Tổ vận hành ${z.to}`,
    tvh: `TVH ${z.to}`,
    can_cu: canCu,
    tu_ngay: vnDate(p.from), den_ngay: vnDate(p.to),
    so_thang: String(p.total), ky_nay: String(p.months), luy_ke: String(p.cumulative),
  };
}

export const generateBbntDocx = (fields: ReturnType<typeof bbntFields>) =>
  renderQlvhTemplate('BBNT.docx', fields);

/** Tên file như bộ mẫu: "BBNT_<số HĐ>_Nam<k>.docx" (HĐ 1 kỳ bỏ đuôi Nam). */
export const bbntFileName = (contractNo: string, p: { k: number; n: number }) =>
  `BBNT_${contractNo.replace(/[\\/:*?"<>|]+/g, '-')}${p.n > 1 ? `_Nam${p.k}` : ''}.docx`;

/**
 * Ghép ĐỢT thanh toán ↔ KỲ nghiệm thu (mỗi đợt một BBNT — user chốt 17/12/2026):
 * số đợt = số kỳ ⇒ đợt thứ k ứng kỳ k; không thì kỳ chứa hạn thanh toán của đợt.
 * Không ghép được ⇒ undefined (đợt đó không soạn được BBNT tự động).
 */
export function bbntPeriodOfPayment(row: ContractWithSchedule, paymentId: string): number | undefined {
  const periods = bbntPeriods(row.contract.effective_from, row.contract.effective_to);
  const pays = [...row.payments].sort((a, b) => a.seq - b.seq);
  const i = pays.findIndex(p => p.id === paymentId);
  if (i < 0 || periods.length === 0) return undefined;
  if (pays.length === periods.length) return periods[i].k;
  const d = dayOf(pays[i].due_date);
  return periods.find(p => d >= p.from && d <= p.to)?.k;
}

/** Ngược lại: đợt ứng với kỳ k (dùng cho công tắc "đã gửi" trong panel BBNT). */
export function bbntPaymentOfPeriod(row: ContractWithSchedule, k: number) {
  return row.payments.find(p => bbntPeriodOfPayment(row, p.id) === k);
}
