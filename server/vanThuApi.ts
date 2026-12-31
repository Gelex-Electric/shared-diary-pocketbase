/**
 * Đồng bộ sổ văn bản đi (`vt_van_ban_di`) sang list SharePoint qua Power Automate — cùng cách với hóa đơn
 * (`sharepointPush.ts`): server đẩy sang flow, flow KHÔNG giữ tài khoản PocketBase.
 *
 *   POST /api/vanthu/:id/dong-bo   body { loai_ten }   gọi sau mỗi lần cấp số / sửa / hủy (`src/lib/vanThu.ts`)
 *
 * Biến môi trường:
 *   FLOW_VANTHU_URL  URL trigger "When an HTTP request is received" (có chữ ký `sig`, coi như bí mật: chỉ đặt ở
 *                    Railway, KHÔNG ghi vào repo/log). Không đặt ⇒ không đẩy (localhost).
 *
 * Đọc bản ghi bằng CHÍNH token người dùng ⇒ rule PocketBase vẫn áp. Flow phải upsert theo `PB_Id`.
 * ⚠️ Dockerfile chỉ chép `server/`, không chép `src/` ⇒ KHÔNG import `src/` ở đây; tên loại văn bản do app gửi kèm.
 */
import express from 'express';
import { ID_RE, allow, pb, requireAuth, type Authed } from './einvoiceApi';
import { postFlow } from './sharepointPush';

const FIELDS =
  'id,cong_ty,nam,day_so,so,so_ky_hieu,loai,don_vi,ngay_vb,trich_yeu,nguoi_ky,noi_nhan,nguoi_nhan_luu,so_ban,' +
  'ngay_chuyen,ky_nhan,link,ghi_chu,trang_thai,ly_do_huy,nguoi_huy,ly_do_bu,nguoi_cap,created,updated';

/** Nối tiếp từng lượt, và chỉ đọc bản ghi KHI TỚI LƯỢT ⇒ sửa rồi hủy liền tay thì flow vẫn nhận bản mới nhất sau cùng. */
let chain: Promise<unknown> = Promise.resolve();

async function push(url: string, id: string, token: string, loaiTen: string): Promise<void> {
  const r = await pb(`/api/collections/vt_van_ban_di/records/${id}?fields=${FIELDS}`, token);
  if (!r.ok) throw new Error(`không đọc được văn bản (HTTP ${r.status})`);
  const { id: PB_Id, ...v } = r.body;
  await postFlow(url, JSON.stringify({ PB_Id, ...v, loai_ten: loaiTen || v.loai }));
}

export function vanThuRouter() {
  const r = express.Router();
  r.use(requireAuth, allow(['van_thu'], 'Chỉ Nhóm Văn Thư đồng bộ được sổ văn bản.'), express.json({ limit: '2kb' }));

  r.post('/:id/dong-bo', async (req: Authed, res) => {
    const { id } = req.params;
    if (!ID_RE.test(id)) { res.status(400).json({ message: 'Mã văn bản không hợp lệ.' }); return; }
    const url = process.env.FLOW_VANTHU_URL;
    if (!url) { res.json({ ok: true, boQua: true }); return; }
    const viec = chain.then(() => push(url, id, req.pbToken!, String(req.body?.loai_ten ?? '').slice(0, 100)));
    chain = viec.catch(() => undefined);
    try {
      await viec;
      console.log('[vanthu] đã đẩy', id);
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[vanthu] lỗi', id, err?.message || err);
      res.status(502).json({ message: 'Chưa đồng bộ được sang SharePoint.' });
    }
  });
  return r;
}
