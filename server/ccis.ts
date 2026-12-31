/**
 * Dựng BILLVAL của một hóa đơn NGAY TỪ XML (không gọi CCIS — user chốt 31/12/2026) và tải PDF
 * giấy báo / hóa đơn từ CCIS cho luồng SharePoint (`sharepointPush.ts`).
 *
 * Biến môi trường:
 *   CCIS_BILLVAL_KEY  (bắt buộc) khóa mã hóa BILLVAL — xem `billval.ts`.
 *   CCIS_HOST         máy để KẾT NỐI. Mặc định 1.55.17.129 (01/10/2026 tên miền đang bảo trì).
 *   CCIS_SNI          tên miền để KIỂM CHỨNG CHỈ + header Host. Mặc định muabandien.gelex-electric.com.
 * Kết nối IP nhưng kiểm chứng chỉ theo tên miền ⇒ KHÔNG phải tắt kiểm tra TLS.
 * Hết bảo trì thì đặt CCIS_HOST = tên miền, không sửa code.
 */
import https from 'node:https';
import { billvalPlain, encryptBillval, type BillvalFields } from './billval';

const HOST = () => process.env.CCIS_HOST || '1.55.17.129';
const SNI = () => process.env.CCIS_SNI || 'muabandien.gelex-electric.com';

export function billvalKey(): string {
  const k = process.env.CCIS_BILLVAL_KEY;
  if (!k) throw new CcisError('Server chưa cấu hình CCIS_BILLVAL_KEY.', 500);
  return k;
}

export class CcisError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

function request(path: string): Promise<{ status: number; type: string; data: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: HOST(), servername: SNI(), port: 443, method: 'GET', path,
      headers: { Host: SNI() },
      timeout: 90_000,
    }, res => {
      const chunks: Buffer[] = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? ''), data: Buffer.concat(chunks),
      }));
    });
    req.on('timeout', () => req.destroy(new Error('CCIS quá thời gian chờ')));
    req.on('error', err => reject(new CcisError(`Không kết nối được CCIS (${HOST()}): ${err.message}`)));
    req.end();
  });
}

/**
 * Mã sổ (FigureBookId) theo MST bên bán + BookCode trong XML. XML không có mã đơn vị / mã sổ, nhưng cặp
 * BookCode → FigureBookId cố định (CCIS `GetFigureBook` 12/2025–12/2026; đối chiếu 340/340 BILLVAL cũ, 31/12/2026).
 * CCIS mở sổ mới ⇒ thêm vào đây. KHÔNG đoán: sổ lạ thì báo lỗi, vì sai sổ là mở không ra giấy báo.
 */
const CCIS_BOOKS: Record<string, { departmentId: number; books: Record<string, number> }> = {
  '0109975082': { // GELEX
    departmentId: 2,
    books: {
      TH1K: 1, TH2K: 33, TH3K: 3, 'PĐ1K': 22, '03.1K': 29, S32K: 40, S33K: 37,
      TTI1K: 38, TTI2K: 35, TTI3K: 34, SDP: 26,
    },
  },
  '0110199765': { // GELEX Hưng Yên
    departmentId: 12,
    books: { YM1K: 27, YM2K: 24, YM3K: 23, 'Sổ dự phòng': 32, JOINT: 39, FM: 41 },
  },
};

/** Các giá trị khác nhau của một `TTin` (TTruong → DLieu) trong XML hóa đơn. */
function ttin(xml: string, name: string): string[] {
  const re = new RegExp(`<TTruong>${name}</TTruong>\\s*<KDLieu>[^<]*</KDLieu>\\s*<DLieu>([^<]*)</DLieu>`, 'g');
  return [...new Set([...xml.matchAll(re)].map(m => m[1].trim()).filter(Boolean))];
}

/** BookCode của các công tơ trong XML hóa đơn. */
export const bookCodesOfXml = (xml: string): string[] => ttin(xml, 'BookCode');

/** 8 trường BILLVAL lấy từ XML hóa đơn gốc. Thiếu trường hoặc sổ lạ ⇒ lỗi 422, không đoán. */
export function billvalFieldsOfXml(xml: string): BillvalFields {
  const inBlock = (block: string, name: string) =>
    (xml.match(new RegExp(`<${block}>[\\s\\S]*?</${block}>`))?.[0].match(new RegExp(`<${name}>([^<]*)</${name}>`)) || [])[1]?.trim() ?? '';
  const mst = inBlock('NBan', 'MST');
  const seller = CCIS_BOOKS[mst];
  if (!seller) throw new CcisError(`Chưa khai mã đơn vị CCIS cho bên bán MST ${mst || '(trống)'}.`, 422);
  const codes = bookCodesOfXml(xml).map(c => c.normalize('NFC'));
  if (codes.length !== 1) throw new CcisError(`XML phải có đúng một mã sổ (BookCode), đang có ${codes.length}.`, 422);
  const figureBookId = seller.books[codes[0]];
  if (!figureBookId) throw new CcisError(`Sổ "${codes[0]}" chưa có trong bảng mã sổ CCIS — cần bổ sung vào server/ccis.ts.`, 422);
  const fields: BillvalFields = {
    departmentId: seller.departmentId, month: Number(ttin(xml, 'Month')[0]), year: Number(ttin(xml, 'Year')[0]),
    billType: ttin(xml, 'BillType')[0] ?? '', status: 0, billId: ttin(xml, 'BillId')[0] ?? '',
    figureBookId, customerCode: inBlock('NMua', 'MKHang'),
  };
  if (!fields.month || !fields.year || !fields.billType || !fields.billId || !fields.customerCode) {
    throw new CcisError('XML thiếu tháng, năm, loại hóa đơn, BillId hoặc mã khách hàng.', 422);
  }
  return fields;
}

export interface ResolvedBillval { fields: BillvalFields; billval: string }

/** Dựng BILLVAL từ XML. `billId` là BillId đã lưu ở `einvoice`, phải khớp XML. */
export function resolveBillval(billId: string, xml: string): ResolvedBillval {
  const fields = billvalFieldsOfXml(xml);
  if (fields.billId !== billId) throw new CcisError(`BillId trong XML (${fields.billId}) khác hóa đơn (${billId}).`, 422);
  return { fields, billval: encryptBillval(billvalPlain(fields), billvalKey()) };
}

export type PdfViewType = 'NOTI' | 'BILLPDF';

/** Tải PDF giấy báo (NOTI) hoặc hóa đơn (BILLPDF). Không phải PDF ⇒ lỗi (thường là trang lỗi/đăng nhập). */
export async function fetchCcisPdf(billval: string, viewType: PdfViewType): Promise<Buffer> {
  const r = await request(
    `/ReportViewer/BillViewer.aspx?viewType=${viewType}&BILLVAL=${encodeURIComponent(billval)}`);
  if (r.status !== 200 || r.data.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new CcisError(`CCIS không trả PDF ${viewType} (HTTP ${r.status}, ${r.type || 'không rõ kiểu'}).`);
  }
  return r.data;
}
