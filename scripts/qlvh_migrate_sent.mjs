#!/usr/bin/env node
/**
 * Tạo collection `qlvh_sent` — đánh dấu văn bản đi kèm ĐÃ GỬI khách
 * (user chốt 17/12/2026, plan plans/2026-12-17-qlvh-danh-dau-da-gui.md):
 *   kind = 'dntt' + payment  → đề nghị thanh toán của đợt đã gửi (đợt chưa thu ⇒ "Chờ thanh toán")
 *   kind = 'bbnt' + payment  → biên bản nghiệm thu của đợt đã gửi (mỗi đợt 1 ĐNTT + 1 BBNT —
 *                              user 17/12/2026; field `period` của bản đầu để lại, không dùng)
 * Có bản ghi = đã gửi; xoá bản ghi = bỏ đánh dấu (chỉ có/không, không lưu ngày).
 *
 * Tách bảng riêng thay vì thêm trường vào qlvh_payment: khối Vận hành được TỰ BẤM
 * đánh dấu, mà rule PB không khoá được từng trường — cho Vận hành sửa qlvh_payment
 * là cho sửa cả tiền/ngày thu.
 *
 *   node scripts/qlvh_migrate_sent.mjs            # DRY-RUN
 *   node scripts/qlvh_migrate_sent.mjs --commit   # ghi thật
 * Biến môi trường: PB_URL (mặc định production), PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD.
 *
 * Chỉ TẠO collection tiền tố `qlvh_`; không sửa collection/dữ liệu sẵn có.
 */

const PB_URL = (process.env.PB_URL || 'https://getc.up.railway.app/pb').replace(/\/$/, '');
const COMMIT = process.argv.includes('--commit');
const NAME = 'qlvh_sent';
if (!NAME.startsWith('qlvh_')) throw new Error('CHẶN: chỉ được tạo collection qlvh_*');

let token = '';
async function api(path, init = {}) {
  const res = await fetch(`${PB_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
  });
  const text = await res.text();
  let body; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${path} → ${res.status}\n${JSON.stringify(body, null, 2)}`);
  return body;
}

/** Cả hai khối: đăng nhập VÀ (Văn phòng — area rỗng — hoặc hợp đồng thuộc KCN của tài khoản). */
const SAME_AREA = '@request.auth.id != "" && (@request.auth.area = "" || @request.auth.area ~ contract.zone.name)';

async function main() {
  console.log(`PocketBase: ${PB_URL}\n${COMMIT ? 'CHẾ ĐỘ: GHI THẬT' : 'CHẾ ĐỘ: DRY-RUN (thêm --commit để ghi)'}`);
  const { PB_ADMIN_EMAIL: identity, PB_ADMIN_PASSWORD: password } = process.env;
  if (!identity || !password) throw new Error('Thiếu PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD.');
  token = (await api('/api/collections/_superusers/auth-with-password', {
    method: 'POST', body: JSON.stringify({ identity, password }),
  })).token;

  const all = (await api('/api/collections?perPage=200&fields=id,name')).items;
  const before = all.map(c => c.name).sort();
  const idOf = n => { const c = all.find(x => x.name === n); if (!c) throw new Error(`Thiếu collection ${n}`); return c.id; };
  if (all.some(c => c.name === NAME)) { console.log(`✓ ${NAME} đã có — không làm gì.`); return; }

  const def = {
    name: NAME, type: 'base',
    fields: [
      { name: 'contract', type: 'relation', required: true, maxSelect: 1, cascadeDelete: true, collectionId: idOf('qlvh_contract') },
      { name: 'kind', type: 'select', required: true, maxSelect: 1, values: ['dntt', 'bbnt'] },
      { name: 'payment', type: 'relation', maxSelect: 1, cascadeDelete: true, collectionId: idOf('qlvh_payment') },
      { name: 'period', type: 'number', onlyInt: true },
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
    ],
    indexes: [`CREATE INDEX idx_qlvh_sent_contract ON ${NAME} (contract)`],
    listRule: SAME_AREA, viewRule: SAME_AREA, createRule: SAME_AREA, deleteRule: SAME_AREA,
    updateRule: null,
  };
  if (!COMMIT) { console.log(`+ [dry-run] sẽ tạo ${NAME}:`, JSON.stringify(def, null, 1)); return; }
  const out = await api('/api/collections', { method: 'POST', body: JSON.stringify(def) });
  console.log(`+ đã tạo ${out.name} (${out.id})`);
  const after = (await api('/api/collections?perPage=200&fields=id,name')).items.map(c => c.name);
  const lost = before.filter(n => !after.includes(n));
  if (lost.length) throw new Error(`BÁO ĐỘNG: mất collection ${lost.join(', ')}`);
  console.log(`Đối chiếu: ${before.length} collection cũ còn nguyên ✓; tổng ${after.length}`);
}
main().catch(e => { console.error(e.message); process.exit(1); });
