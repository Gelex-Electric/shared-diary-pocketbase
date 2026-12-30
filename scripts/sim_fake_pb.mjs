/**
 * Máy chủ dữ liệu GIẢ để thử màn "Thời hạn SIM" — chạy trong bộ nhớ, tắt là mất, KHÔNG đụng dữ liệu thật.
 * Dùng lại `lib/fake_pb.mjs`, thêm đăng nhập và các luật của `sim_schema.mjs`: chỉ Kinh Doanh / Vật Tư đọc ghi
 * lịch sử gia hạn, gia hạn trùng thì từ chối, đã ghi chỉ được hủy, không xoá.
 *
 *   node scripts/sim_fake_pb.mjs 4191        rồi mở app với VITE_PB_URL=http://localhost:4191
 * Tài khoản thử (chỉ có ở đây): kinhdoanh, vattu, vanhanh — mật khẩu đều là `thu12345`.
 */
import { createFakePb } from './lib/fake_pb.mjs';

const PASSWORD = 'thu12345';
const USERS = [
  { id: 'u00000000000kd1', username: 'kinhdoanh', name: 'Kinh Doanh (thử)', nhom: '', area: '' },
  { id: 'u00000000000vk1', username: 'vattu', name: 'Vật Tư (thử)', nhom: 'vat_tu', area: '' },
  { id: 'u00000000000vh1', username: 'vanhanh', name: 'Vận Hành (thử)', nhom: '', area: 'KCN Yên Mỹ' },
].map(u => ({ collectionId: 'users', collectionName: 'users', ...u }));
const REN = 'dm_sim_renewal';

/** Ngày cách hôm nay `n` ngày, lùi / tiến `y` năm. */
const day = (n, y = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() + y); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const ZONES = [['z1', 'KCNYM', 'KCN Yên Mỹ'], ['z2', 'KCN03', 'KCN Số 3'], ['z3', 'KCNTH', 'KCN Tiền Hải']];
const NAMES = ['ANPHA', 'BETA', 'GAMMA', 'DELTA', 'SIGMA', 'OMEGA'];
const points = NAMES.map((n, i) => ({
  id: `p${i + 1}`, code: `${ZONES[i % 3][1].slice(3)}.${n}.T1.1000kVA`, line_name: n, role: 'chinh', station: `s${i % 3 + 1}`, customer: `c${i + 1}`,
  zone: ZONES[i % 3][0], connection: 'gian_tiep', hsn: 300, status: 'active', need: [],
}));
/** [ngày kích hoạt, hạn đầu, điểm đo, KCN giữ hàng] — đủ bốn trạng thái, có SIM chưa lắp. */
const SIMS = [
  [day(-20, -1), '', 'p1'], [day(-3, -1), '', 'p2'], [day(0, -1), '', 'p3'], [day(12, -1), '', 'p4'], [day(30, -1), '', 'p5'],
  [day(31, -1), '', 'p6'], [day(-40), '', '', 'z1'], [day(-200), '', '', 'z2'], [day(15, -3), day(15), '', ''], [day(-100, -3), '', '', 'z3'],
  ['', '', '', 'z1'], ['', '', '', ''], [day(60, -2), '', '', ''],
];
const devices = SIMS.map(([sim_activated, sim_first_expiry, , hold_zone = ''], i) => ({
  id: `sim${i + 1}`, serial: `89840000000000000${String(i + 1).padStart(2, '0')}`, type: 'SIM', sim_activated, sim_first_expiry, hold_zone, hold_point: '', liquidated_at: '', date_in: day(-60),
}));
devices.push({ id: 'simx', serial: '8984000000000000099', type: 'SIM', sim_activated: day(0, -4), sim_first_expiry: '', liquidated_at: day(-5) });
const meters = points.map((p, i) => ({ id: `m${i + 1}`, serial: `26100000${i + 10}`, type: 'CONGTO', meter_kind: 'gian_tiep', hold_point: '', liquidated_at: '', sim_activated: '', sim_first_expiry: '' }));
const hang = (d, point, i) => ({ id: `a${d.id}`, serial: d.serial, type: d.type, device: d.id, point, date_on: day(-50 - i), date_off: '', active: true, status: 'dang_treo' });

const f = createFakePb({
  dm_zone: ZONES.map(([id, code, name]) => ({ id, code, name, active: true })),
  dm_line: ZONES.map(([zone], i) => ({ id: `l${i + 1}`, code: `47${i + 1}-THU`, name: `Lộ ${i + 1}`, zone, active: true })),
  dm_station: ZONES.map(([zone, code], i) => ({ id: `s${i + 1}`, code: `${code.slice(3)}.THU.T1`, zone, line: `l${i + 1}`, customer: `c${i + 1}`, ident: 'T1', sdm_kva: 1000 })),
  dm_customer: NAMES.map((n, i) => ({ id: `c${i + 1}`, mkh: `KH00${i + 1}`, name: `CÔNG TY ${n}`, short_name: n, low_name: `Công ty ${n}`, zone: ZONES[i % 3][0], active: true })),
  dm_point: points, dm_device: [...devices, ...meters],
  dm_asset: [...SIMS.flatMap(([, , p], i) => (p ? [hang(devices[i], p, i)] : [])), ...points.map((p, i) => hang(meters[i], p.id, i))],
  dm_borrow: [],
  [REN]: [{ id: 'ren1', device: 'sim13', old_expiry: day(60, -1), new_expiry: day(60), renewed_on: day(30, -1), by_name: 'Kinh Doanh (thử)', note: 'Hóa đơn thử', cancelled_at: '' }],
});

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = u => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ id: u.id, type: 'auth', collectionId: 'users', exp: Math.floor(Date.now() / 1000) + 86400 })}.gia`;
const caller = q => { try { const { id } = JSON.parse(Buffer.from(String(q.headers.authorization).split('.')[1], 'base64url')); return USERS.find(u => u.id === id); } catch { return undefined; } };
const allowed = u => !!u && (u.nhom === 'kinh_doanh' || u.nhom === 'vat_tu' || (!u.nhom && !u.area));

/* Chặn trước phần cần luật riêng, còn lại để máy chủ giả chung trả lời. */
const [base] = f.server.listeners('request');
f.server.removeAllListeners('request');
f.server.on('request', async (q, s) => {
  const { pathname } = new URL(q.url, 'http://x');
  const auth = pathname.startsWith('/api/collections/users/auth-');
  const ren = pathname.match(new RegExp(`^/api/collections/${REN}/records(?:/([^/]+))?$`));
  if (q.method === 'OPTIONS' || (!auth && !(ren && (q.method !== 'GET' || !allowed(caller(q)))))) return base(q, s);
  s.setHeader('Access-Control-Allow-Origin', '*');
  let body = ''; for await (const c of q) body += c;
  const d = body ? JSON.parse(body) : {};
  const json = (o, st = 200) => { s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
  const no = (st, message, data = {}) => json({ status: st, message, data }, st);

  if (pathname.endsWith('auth-with-password')) {
    const u = USERS.find(x => x.username === d.identity);
    return u && d.password === PASSWORD ? json({ token: token(u), record: u }) : no(400, 'Failed to authenticate.');
  }
  if (auth) { const u = caller(q); return u ? json({ token: token(u), record: u }) : no(401, 'Chưa đăng nhập'); }
  if (q.method === 'GET') return json({ page: 1, perPage: 30, totalItems: 0, totalPages: 0, items: [] });
  if (!allowed(caller(q)) || q.method === 'DELETE') return no(403, 'Only superusers can perform this action.');
  if (q.method === 'POST') {
    if (d.cancelled_at) return no(400, 'Failed to create record.');
    if (f.db[REN].some(r => r.device === d.device && r.old_expiry === d.old_expiry && !r.cancelled_at)) {
      return no(400, 'Failed to create record.', { old_expiry: { code: 'validation_not_unique', message: 'Value must be unique.' } });
    }
    return json(f.create(REN, d));
  }
  const r = f.db[REN].find(x => x.id === ren[1]);
  if (!r || r.cancelled_at || !d.cancelled_at || ['device', 'old_expiry', 'new_expiry', 'renewed_on', 'by_name', 'note'].some(k => k in d)) return no(404, 'The requested resource wasn\'t found.');
  return json(f.update(REN, r.id, d));
});
console.log('PocketBase GIẢ (Thời hạn SIM) ở cổng', await f.listen(Number(process.argv[2]) || 4191));
