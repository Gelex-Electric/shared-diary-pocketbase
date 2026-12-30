#!/usr/bin/env node
/**
 * Bảng cho thời hạn SIM — plan `plans/2026-12-30-thoi-han-sim.md`.
 *
 *  1. `dm_device`: THÊM hai trường ngày `sim_activated`, `sim_first_expiry` (không đổi trường, rule, dữ liệu nào khác).
 *  2. Tạo `dm_sim_renewal` (lịch sử gia hạn):
 *     - index duy nhất (device, old_expiry) trên các dòng chưa hủy ⇒ hai người cùng bấm chỉ tính một lần;
 *     - chỉ Kinh Doanh và Vật Tư đọc / ghi; dòng đã ghi chỉ được HỦY, không sửa ngày; không ai xoá qua app.
 *
 * Phải chạy TRƯỚC khi phát hành: bản app mới đọc `dm_sim_renewal` cùng cả danh mục, thiếu bảng là mọi màn danh mục lỗi.
 *
 * Mặc định XEM TRƯỚC. Tài khoản quản trị chỉ lấy từ biến môi trường, không in ra.
 *   PB_ADMIN_EMAIL=… PB_ADMIN_PASSWORD=… node scripts/sim_schema.mjs            # xem trước
 *   … node scripts/sim_schema.mjs --apply --backup <thư mục>                      # ghi thật, lưu schema cũ trước
 * ⚠️ localhost và production DÙNG CHUNG một PocketBase — chạy một lần là áp cho cả hai.
 */
import fs from 'node:fs';
import path from 'node:path';

const PB = (process.env.PB_URL || 'https://getc.up.railway.app/pb').replace(/\/$/, '');
const APPLY = process.argv.includes('--apply');
const BACKUP = process.argv.includes('--backup') ? process.argv[process.argv.indexOf('--backup') + 1] : '';
const NAME = 'dm_sim_renewal';
const DEVICE = 'dm_device';
const DEVICE_FIELDS = [{ name: 'sim_activated', type: 'date' }, { name: 'sim_first_expiry', type: 'date' }];

/* Cùng luật `userGroupOf`: `nhom` trống thì `area` trống = Kinh Doanh. */
const ALLOW = '@request.auth.id != "" && (@request.auth.nhom = "kinh_doanh" || @request.auth.nhom = "vat_tu"'
  + ' || (@request.auth.nhom = "" && @request.auth.area = ""))';
const LOCKED = ['device', 'old_expiry', 'new_expiry', 'renewed_on', 'by_name', 'note'];
const text = (name, extra = {}) => ({ name, type: 'text', required: false, max: 500, ...extra });
const day = (name, required) => text(name, { required, max: 10, pattern: required ? '^\\d{4}-\\d{2}-\\d{2}$' : '^(\\d{4}-\\d{2}-\\d{2})?$' });

const define = deviceId => ({
  name: NAME, type: 'base',
  fields: [
    { name: 'device', type: 'relation', required: true, collectionId: deviceId, cascadeDelete: false, maxSelect: 1 },
    day('old_expiry', true), day('new_expiry', true), day('renewed_on', true),
    text('by_name', { max: 200 }), text('note'),
    day('cancelled_at', false), text('cancelled_by', { max: 200 }), text('cancel_reason'),
    { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ],
  indexes: [`CREATE UNIQUE INDEX \`idx_sim_renewal_once\` ON \`${NAME}\` (\`device\`, \`old_expiry\`) WHERE \`cancelled_at\` = ''`],
  listRule: ALLOW, viewRule: ALLOW,
  createRule: `${ALLOW} && @request.body.cancelled_at = ""`,
  updateRule: `${ALLOW} && cancelled_at = "" && @request.body.cancelled_at != "" && ${LOCKED.map(k => `@request.body.${k}:isset = false`).join(' && ')}`,
  deleteRule: null,
});

let token = '';
async function api(p, init = {}) {
  const res = await fetch(`${PB}${p}`, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${p} → ${res.status} ${JSON.stringify(body)?.slice(0, 600)}`);
  return body;
}
const readAll = async () => (await api('/api/collections?perPage=500')).items;
/** Ảnh chụp mọi collection cũ, bỏ phần được phép đổi. */
const snap = cols => Object.fromEntries(cols.filter(c => c.name !== NAME).map(c => [c.name, JSON.stringify({
  ...c, updated: undefined,
  fields: c.name === DEVICE ? c.fields.filter(f => !DEVICE_FIELDS.some(x => x.name === f.name)) : c.fields,
})]));

async function main() {
  const { PB_ADMIN_EMAIL: identity, PB_ADMIN_PASSWORD: password } = process.env;
  if (!identity || !password) throw new Error('Thiếu PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD.');
  if (APPLY && !BACKUP) throw new Error('Ghi thật phải kèm --backup <thư mục>.');
  console.log(`PocketBase: ${PB}\n${APPLY ? 'GHI THẬT' : 'XEM TRƯỚC (thêm --apply --backup <thư mục> để ghi)'}`);
  token = (await api('/api/collections/_superusers/auth-with-password', { method: 'POST', body: JSON.stringify({ identity, password }) })).token;

  const cols = await readAll();
  const before = snap(cols);
  const device = cols.find(c => c.name === DEVICE);
  if (!device) throw new Error(`Không thấy ${DEVICE}.`);
  const missing = DEVICE_FIELDS.filter(f => !device.fields.some(x => x.name === f.name));
  const def = define(device.id);
  const needTable = !cols.some(c => c.name === NAME);
  console.log(missing.length ? `SẼ THÊM vào ${DEVICE}: ${missing.map(f => f.name).join(', ')}` : `${DEVICE} đã đủ trường, bỏ qua`);
  console.log(needTable ? `SẼ TẠO ${NAME}:\n${JSON.stringify(def, null, 1)}` : `${NAME} đã có, bỏ qua`);
  if (!APPLY || (!missing.length && !needTable)) return;

  const file = path.join(BACKUP, `schema-truoc-sim-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.mkdirSync(BACKUP, { recursive: true });
  /* `cols` có thể kèm khoá ký token và cấu hình đăng nhập của collection tài khoản: không ghi ra file. */
  fs.writeFileSync(file, JSON.stringify(cols, (k, v) => (/secret|token|oauth2|otp|mfa|password/i.test(k) ? undefined : v), 1));
  console.log(`Đã lưu schema cũ: ${file}`);

  /* PATCH phải gửi đủ danh sách trường cũ (kèm id) — thiếu trường nào là PocketBase xoá trường đó. */
  if (missing.length) await api(`/api/collections/${device.id}`, { method: 'PATCH', body: JSON.stringify({ fields: [...device.fields, ...missing] }) });
  if (needTable) await api('/api/collections', { method: 'POST', body: JSON.stringify(def) });

  const nowCols = await readAll(), after = snap(nowCols);
  const drift = Object.keys(before).filter(n => before[n] !== after[n]);
  if (drift.length) throw new Error(`BÁO ĐỘNG: collection cũ bị đổi ngoài dự kiến: ${drift.join(', ')}`);
  const dev = nowCols.find(c => c.name === DEVICE), made = nowCols.find(c => c.name === NAME);
  if (DEVICE_FIELDS.some(f => dev.fields.find(x => x.name === f.name)?.type !== f.type)) throw new Error(`${DEVICE} còn thiếu trường.`);
  if (!made || made.indexes.length !== 1 || made.deleteRule !== null
    || ['listRule', 'viewRule', 'createRule', 'updateRule'].some(k => made[k] !== def[k])
    || def.fields.some(f => made.fields.find(x => x.name === f.name)?.type !== f.type)) throw new Error(`${NAME} tạo chưa đúng.`);
  console.log(`XONG: ${Object.keys(before).length} collection cũ còn nguyên; đã có ${NAME} (${made.fields.length} trường).`);
}
main().catch(e => { console.error(e.message); process.exit(1); });
