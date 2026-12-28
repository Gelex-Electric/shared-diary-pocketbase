#!/usr/bin/env node
/**
 * Schema Nhóm Văn Thư — plan `plans/2026-12-22-van-thu-cap-so-van-ban.md`.
 *
 *  1. `users.nhom`: thêm ĐÚNG MỘT giá trị `van_thu` (không đổi trường, rule, dữ liệu nào khác).
 *  2. Tạo collection `vt_van_ban_di` (sổ văn bản đi); đã có rồi thì chỉ THÊM trường / lựa chọn còn thiếu và bỏ bắt buộc ô nào không còn bắt buộc, không đổi rule:
 *     - index duy nhất (cong_ty, nam, day_so, so) ⇒ hai người bấm cùng lúc không thể trùng số;
 *     - index duy nhất (ma_yc) ⇒ gửi lại vì rớt mạng không mất thêm số;
 *     - chỉ `nhom = van_thu` đọc/tạo/sửa; đã cấp thì không đổi được số; đã hủy thì khoá; không ai xoá qua app.
 *
 * Mặc định XEM TRƯỚC. Tài khoản quản trị chỉ lấy từ biến môi trường, không in ra.
 *   PB_ADMIN_EMAIL=… PB_ADMIN_PASSWORD=… node scripts/vt_schema.mjs            # xem trước
 *   … node scripts/vt_schema.mjs --apply --backup <thư mục>                      # ghi thật, lưu schema cũ trước
 * ⚠️ localhost và production DÙNG CHUNG một PocketBase — chạy một lần là áp cho cả hai.
 */
import fs from 'node:fs';
import path from 'node:path';

const PB = (process.env.PB_URL || 'https://getc.up.railway.app/pb').replace(/\/$/, '');
const APPLY = process.argv.includes('--apply');
const BACKUP = process.argv.includes('--backup') ? process.argv[process.argv.indexOf('--backup') + 1] : '';
const NAME = 'vt_van_ban_di';

const VT = '@request.auth.id != "" && @request.auth.nhom = "van_thu"';
const KHOA = ['cong_ty', 'nam', 'day_so', 'so', 'so_ky_hieu', 'loai', 'don_vi', 'ma_yc', 'nguoi_cap'];
const text = (name, extra = {}) => ({ name, type: 'text', required: false, max: 500, ...extra });
const DEF = {
  name: NAME, type: 'base',
  fields: [
    { name: 'cong_ty', type: 'select', required: true, maxSelect: 1, values: ['GETC', 'GETCHY', 'CĐGETC'] },
    { name: 'nam', type: 'number', required: true, onlyInt: true, min: 2020, max: 2100 },
    text('day_so', { required: true, max: 20 }),
    { name: 'so', type: 'number', required: true, onlyInt: true, min: 1 },
    text('so_ky_hieu', { required: true, max: 80 }),
    text('loai', { required: true, max: 20 }),
    text('don_vi', { max: 40 }),
    text('ngay_vb', { required: true, max: 10, pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
    text('trich_yeu', { required: true, max: 1000 }),
    text('nguoi_ky', { max: 100 }),
    text('noi_nhan', { max: 1000 }),
    text('nguoi_nhan_luu', { max: 200 }),
    { name: 'so_ban', type: 'number', required: true, onlyInt: true, min: 1 },
    text('ngay_chuyen', { max: 10, pattern: '^(\\d{4}-\\d{2}-\\d{2})?$' }),
    text('ky_nhan', { max: 200 }),
    text('link', { max: 2000 }),
    text('ghi_chu'),
    { name: 'trang_thai', type: 'select', required: true, maxSelect: 1, values: ['da_cap', 'huy'] },
    text('ly_do_huy'),
    text('nguoi_huy', { max: 200 }),
    text('ly_do_bu'),
    text('nguoi_cap', { max: 200 }),
    text('ma_yc', { required: true, max: 60 }),
    { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ],
  indexes: [
    `CREATE UNIQUE INDEX \`idx_vt_so\` ON \`${NAME}\` (\`cong_ty\`, \`nam\`, \`day_so\`, \`so\`)`,
    `CREATE UNIQUE INDEX \`idx_vt_ma_yc\` ON \`${NAME}\` (\`ma_yc\`)`,
  ],
  listRule: VT, viewRule: VT,
  createRule: `${VT} && @request.body.trang_thai = "da_cap"`,
  updateRule: `${VT} && trang_thai = "da_cap" && ${KHOA.map(k => `@request.body.${k}:isset = false`).join(' && ')}`,
  deleteRule: null,
};

let token = '';
async function api(p, init = {}) {
  const res = await fetch(`${PB}${p}`, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${p} → ${res.status} ${JSON.stringify(body)?.slice(0, 600)}`);
  return body;
}
const docHet = async () => (await api('/api/collections?perPage=500')).items;
/** Ảnh chụp mọi collection cũ, bỏ phần được phép đổi. */
const anh = cols => Object.fromEntries(cols.filter(c => c.name !== NAME).map(c => [c.name, JSON.stringify({
  ...c, updated: undefined,
  fields: c.fields.map(f => (c.name === 'users' && f.name === 'nhom' ? { ...f, values: f.values.filter(v => v !== 'van_thu') } : f)),
})]));

async function main() {
  const { PB_ADMIN_EMAIL: identity, PB_ADMIN_PASSWORD: password } = process.env;
  if (!identity || !password) throw new Error('Thiếu PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD.');
  if (APPLY && !BACKUP) throw new Error('Ghi thật phải kèm --backup <thư mục>.');
  console.log(`PocketBase: ${PB}\n${APPLY ? 'GHI THẬT' : 'XEM TRƯỚC (thêm --apply --backup <thư mục> để ghi)'}`);
  token = (await api('/api/collections/_superusers/auth-with-password', { method: 'POST', body: JSON.stringify({ identity, password }) })).token;

  const cols = await docHet();
  const truoc = anh(cols);
  const users = cols.find(c => c.name === 'users');
  const nhom = users?.fields.find(f => f.name === 'nhom');
  if (!nhom || nhom.type !== 'select') throw new Error('Không thấy trường users.nhom kiểu select.');
  const canNhom = !nhom.values.includes('van_thu');
  const canBang = !cols.some(c => c.name === NAME);
  console.log(`users.nhom hiện có [${nhom.values.join(', ')}] → ${canNhom ? 'SẼ THÊM van_thu' : 'đã có van_thu, bỏ qua'}`);
  /* Rule này cho biết người dùng có tự đổi được nhóm của chính mình qua API hay không. */
  console.log(`users.updateRule hiện tại: ${JSON.stringify(users.updateRule)} (script KHÔNG đổi)`);
  console.log(canBang ? `SẼ TẠO ${NAME}: ${DEF.fields.length} trường, 2 index duy nhất\n${JSON.stringify(DEF, null, 1)}` : `${NAME} đã có, bỏ qua`);
  /* Bảng đã có: thêm trường mới + lựa chọn select mới, giữ nguyên mọi trường cũ (kèm id) và rule. */
  const bang = cols.find(c => c.name === NAME);
  const them = bang ? DEF.fields.filter(f => !bang.fields.some(x => x.name === f.name)) : [];
  const luaChon = bang ? DEF.fields.filter(f => f.type === 'select' && f.values.some(v => !bang.fields.find(x => x.name === f.name)?.values?.includes(v))).filter(f => !them.includes(f)) : [];
  const boBatBuoc = bang ? bang.fields.filter(f => f.required && DEF.fields.some(x => x.name === f.name && !x.required)).map(f => f.name) : [];
  const canThem = them.length + luaChon.length + boBatBuoc.length > 0;
  if (canThem) console.log(`SẼ THÊM vào ${NAME}: trường [${them.map(f => f.name)}], lựa chọn mới ở [${luaChon.map(f => `${f.name}: ${f.values}`)}]; bỏ bắt buộc ở [${boBatBuoc}]`);
  if (!APPLY || (!canNhom && !canBang && !canThem)) return;

  const file = path.join(BACKUP, `schema-truoc-vt-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.mkdirSync(BACKUP, { recursive: true });
  /* `cols` có thể kèm khoá ký token và cấu hình đăng nhập của collection tài khoản: không ghi ra file. */
  fs.writeFileSync(file, JSON.stringify(cols, (k, v) => (/secret|token|oauth2|otp|mfa|password/i.test(k) ? undefined : v), 1));
  console.log(`Đã lưu schema cũ: ${file}`);

  /* PATCH phải gửi đủ danh sách trường cũ (kèm id) — thiếu trường nào là PocketBase xoá trường đó. */
  if (canNhom) await api(`/api/collections/${users.id}`, { method: 'PATCH', body: JSON.stringify({
    fields: users.fields.map(f => (f.name === 'nhom' ? { ...f, values: [...f.values, 'van_thu'] } : f)) }) });
  if (canBang) await api('/api/collections', { method: 'POST', body: JSON.stringify(DEF) });
  if (canThem) await api(`/api/collections/${bang.id}`, { method: 'PATCH', body: JSON.stringify({ fields: [
    ...bang.fields.map(f => {
      const m = luaChon.find(x => x.name === f.name);
      return { ...f, ...(m ? { values: [...new Set([...f.values, ...m.values])] } : {}), ...(boBatBuoc.includes(f.name) ? { required: false } : {}) };
    }), ...them] }) });

  const sauCols = await docHet(), sau = anh(sauCols);
  const lech = Object.keys(truoc).filter(n => truoc[n] !== sau[n]);
  if (lech.length) throw new Error(`BÁO ĐỘNG: collection cũ bị đổi ngoài dự kiến: ${lech.join(', ')}`);
  const moi = sauCols.find(c => c.name === NAME);
  if (!sauCols.find(c => c.name === 'users').fields.find(f => f.name === 'nhom').values.includes('van_thu')) throw new Error('users.nhom chưa có van_thu.');
  if (DEF.fields.some(f => { const x = moi?.fields.find(y => y.name === f.name); return !x || x.type !== f.type || !!x.required !== !!f.required || f.values?.some(v => !x.values.includes(v)); })) throw new Error(`${NAME} còn thiếu trường hoặc lựa chọn.`);
  if (!moi || moi.indexes.length !== 2 || moi.updateRule !== DEF.updateRule || moi.deleteRule !== null) throw new Error(`${NAME} tạo chưa đúng.`);
  console.log(`XONG: ${Object.keys(truoc).length} collection cũ còn nguyên; đã có ${NAME} (${moi.fields.length} trường).`);
}
main().catch(e => { console.error(e.message); process.exit(1); });
