/**
 * Văn bản đi kèm #1 của hợp đồng QLVH: ĐỀ NGHỊ THANH TOÁN (ĐNTT) — tự điền và
 * tải bản Word (user yêu cầu 30/11/2026).
 *
 * Template: public/QLVH-template/DNTT.docx, dựng bằng
 * `scripts/qlvh_build_dntt_template.mjs` từ file ĐNTT mẫu thật của GETCHY. Một
 * template cho cả GETC và GETCHY: hai mẫu chỉ khác tên đơn vị + số tài khoản.
 * Cách mở template giống `bbxnDocx.ts` (docxtemplater + pizzip).
 *
 * Luật thuần (đọc số thành chữ, chọn đơn vị, câu nội dung) ở `qlvhRules.ts` —
 * có ca kiểm thử khớp đúng câu chữ 4 file mẫu.
 */

import PizZip from 'pizzip';
import { zoneDocOf } from './qlvhBbnt';
import Docxtemplater from 'docxtemplater';
import {
  dayOf, dnttContent, dnttEntityOf, vndToWords, withVat,
  type ContractWithSchedule, type DmStation, type DnttEntity, type Payment,
} from './qlvh';

/** Thông tin bên B theo đơn vị — chép đúng từ các file ĐNTT mẫu. */
export const DNTT_ENTITY: Record<DnttEntity, { header: string; name: string; account: string }> = {
  GETC: {
    header: 'CÔNG TY CỔ PHẦN\nMUA BÁN ĐIỆN GELEX',
    name: 'Công ty Cổ phần Mua bán điện GELEX',
    account: '8600319999',
  },
  GETCHY: {
    header: 'CÔNG TY CP MUA BÁN ĐIỆN GELEX HƯNG YÊN',
    name: 'Công ty Cổ phần Mua bán điện GELEX Hưng Yên',
    account: '8668669999',
  },
};

export interface DnttForm {
  /** 'YYYY-MM-DD' — ngày ghi trên văn bản ("Hà Nội, ngày … tháng … năm …"). */
  date: string;
  /** "Kính gửi" = tên khách đầy đủ (bên A). */
  kinhGui: string;
  /** Câu "về việc …" — phạm vi QLVH (cáp ngầm, TBA … kVA, KCN …). */
  veViec: string;
  /** Đợt đề nghị thanh toán. */
  paymentId: string;
}

const vnDate = (d: string) => { const [y, m, dd] = dayOf(d).split('-'); return `${dd}/${m}/${y}`; };
const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * "Kính gửi" mặc định. Danh mục lưu tên khách VIẾT HOA ("CÔNG TY TNHH …"), văn
 * bản mẫu viết thường kiểu câu ("Công ty TNHH …") — chuyển về kiểu câu, giữ các
 * chữ viết tắt hay gặp. Người dùng vẫn sửa tay được trước khi tải.
 */
export function defaultKinhGui(name: string, shortName = ''): string {
  const raw = (name || '').trim().replace(/\s+/g, ' ');
  if (!raw || raw !== raw.toUpperCase()) return raw;          // đã viết thường kiểu câu thì giữ
  /* Loại hình doanh nghiệp viết kiểu câu như mẫu ("Công ty TNHH", "Công ty Cổ phần");
     phần TÊN RIÊNG phía sau viết hoa chữ đầu mỗi từ ("Tôn Thép ABC"). */
  const PREFIX: [RegExp, string][] = [
    [/^CÔNG TY TNHH\s*/u, 'Công ty TNHH '],
    [/^CÔNG TY CỔ PHẦN\s*/u, 'Công ty Cổ phần '],
    [/^CÔNG TY CP\s*/u, 'Công ty CP '],
    [/^CÔNG TY\s*/u, 'Công ty '],
  ];
  let head = '', rest = raw;
  for (const [re, label] of PREFIX) if (re.test(rest)) { head = label; rest = rest.replace(re, ''); break; }
  /* Giữ HOA: chữ viết tắt hay gặp + các từ của tên viết tắt khách (ABC, XYZ…). */
  const KEEP = new Set(['TNHH', 'CP', 'MTV', 'KCN', 'VN', 'IP', 'FDI', 'JSC', 'LTD', 'II', 'III',
    ...shortName.toUpperCase().split(/[^p{L}d]+/u).filter(Boolean)]);
  const title = rest.split(/(\s+|\(|\)|-|–)/).map(w => {
    if (!w.trim() || /^[()\-–]$/.test(w)) return w;
    if (KEEP.has(w)) return w;
    const lw = w.toLocaleLowerCase('vi');
    return lw.charAt(0).toLocaleUpperCase('vi') + lw.slice(1);
  }).join('');
  return (head + title).trim();
}

/**
 * "Về việc …" mặc định, theo đúng khuôn câu mẫu GETCHY:
 *   "Quản lý vận hành tuyến cáp ngầm trung thế và Trạm biến áp 2000kVA - 22/0,4kV
 *    ABC tại KCN Yên Mỹ, tỉnh Hưng Yên."
 * Công suất lấy từ trạm gắn với hợp đồng (dm_station.sdm_kva); nhiều trạm thì
 * liệt kê. Đây chỉ là gợi ý — phạm vi thật ghi trong hợp đồng, người dùng sửa.
 */
export function defaultVeViec(row: ContractWithSchedule, stations: DmStation[], onDate = ''): string {
  const mine = stations.filter(s => (row.contract.stations || []).includes(s.id));
  const kvas = mine.map(s => s.sdm_kva).filter((v): v is number => Boolean(v));
  /* Tên ngắn: tên viết tắt của khách trong danh mục; không có thì đoạn thứ 2
     của mã trạm "YM.ABC.T1.1000kVA" → "ABC". */
  const short = row.contract.expand?.customer?.short_name?.trim()
    || mine[0]?.code.split('.')[1] || row.customerCode || '';
  const tba = kvas.length === 0 ? 'Trạm biến áp'
    : kvas.length === 1 ? `Trạm biến áp ${kvas[0]}kVA - 22/0,4kV`
      : `${kvas.length} Trạm biến áp ${kvas.map(k => `${k}kVA`).join(', ')} - 22/0,4kV`;
  /* Địa điểm theo MÃ KCN (bảng chung với BBNT — zoneDocOf): Phong Điền ⇒ "thành phố Huế",
     Thuận Thành I ⇒ "tỉnh Bắc Ninh"… Trước đây gắn cứng ", tỉnh Hưng Yên" (sai với Phong
     Điền, Thuận Thành — user báo 17/12/2026). */
  const place = zoneDocOf(row, onDate).diaDiem;
  return `Quản lý vận hành tuyến cáp ngầm trung thế và ${tba}${short ? ` ${short}` : ''}${place ? ` tại ${place}` : ''}.`;
}

/** Đợt mặc định: đợt CHƯA THU đến hạn sớm nhất; thu hết rồi thì đợt cuối. */
export function defaultPayment(row: ContractWithSchedule): Payment | undefined {
  const open = row.payments.filter(p => !dayOf(p.paid_date))
    .sort((a, b) => dayOf(a.due_date).localeCompare(dayOf(b.due_date)));
  return open[0] || row.payments[row.payments.length - 1];
}

/** Dữ liệu điền vào template — tách riêng để xem trước trên màn hình. */
export function dnttFields(row: ContractWithSchedule, form: DnttForm) {
  const c = row.contract;
  const p = row.payments.find(x => x.id === form.paymentId);
  if (!p) throw new Error('Chưa chọn đợt thanh toán.');
  const entity = DNTT_ENTITY[dnttEntityOf(c.contract_no)];
  const rate = c.vat_rate || 0;
  const before = Math.round(p.amount_due || 0);
  const after = withVat(before, rate);
  const [y, m, d] = dayOf(form.date).split('-');
  return {
    ten_dv_dau: entity.header,
    ten_dv: entity.name,
    so_tk: entity.account,
    dd: d, mm: m, yyyy: y,
    kinh_gui: form.kinhGui.trim(),
    so_hd: c.contract_no,
    ngay_ky: vnDate(c.sign_date),
    ve_viec: form.veViec.trim(),
    noi_dung: dnttContent(p.seq, row.payments.length),
    tien_truoc: fmt(before),
    vat: String(rate),
    tien_thue: fmt(after - before),
    tien_sau: fmt(after),
    bang_chu: vndToWords(after),
  };
}

export const generateDnttDocx = (fields: Record<string, string>) => renderQlvhTemplate('DNTT.docx', fields);

/** Điền một template Word trong public/QLVH-template (dùng chung ĐNTT, BBNT…). */
export async function renderQlvhTemplate(file: string, fields: Record<string, unknown>): Promise<Blob> {
  const res = await fetch(`/QLVH-template/${file}`);
  if (!res.ok) throw new Error(`Không tìm thấy template ${file}`);
  const buf = await res.arrayBuffer();
  const sig = new Uint8Array(buf.slice(0, 2));
  if (sig[0] !== 0x50 || sig[1] !== 0x4b) throw new Error(`Server không trả về file .docx hợp lệ cho template ${file}`);
  const doc = new Docxtemplater(new PizZip(buf), {
    paragraphLoop: true,                     // BBNT: {#can_cu} lặp theo đoạn
    linebreaks: true,                        // tên đơn vị GETC 2 dòng
    delimiters: { start: '{', end: '}' },
  });
  doc.render(fields);
  return doc.getZip().generate({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

/** Tên file: "DNTT_<số HĐ>_Dot<k>.docx" (bỏ ký tự cấm trong tên file). */
export const dnttFileName = (contractNo: string, seq: number) =>
  `DNTT_${contractNo.replace(/[\\/:*?"<>|]+/g, '-')}_Dot${seq}.docx`;
