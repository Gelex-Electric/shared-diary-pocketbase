/**
 * Máy chủ dữ liệu GIẢ cho màn Văn thư — chạy trong bộ nhớ, tắt là mất, KHÔNG đụng dữ liệu thật.
 * Giữ đúng các luật của `vt_schema.mjs` mà app dựa vào: trùng số thì từ chối, chỉ nhóm Văn Thư đọc/ghi,
 * đã cấp không đổi số, đã hủy thì khoá, không xoá.
 *
 *   node scripts/vt_fake_pb.mjs 4190        rồi mở app với VITE_PB_URL=http://localhost:4190
 * Tài khoản thử (chỉ có ở đây): vanthu, vanthu2, kinhdoanh, vanhanh, vattu — mật khẩu đều là `thu12345`.
 */
import http from 'node:http';
import { randomBytes } from 'node:crypto';

const MAT_KHAU = 'thu12345';
const USERS = [
  { id: 'u00000000000vt1', username: 'vanthu', name: 'Văn thư (thử)', nhom: 'van_thu', area: '' },
  { id: 'u00000000000vt2', username: 'vanthu2', name: 'Văn thư 2 (thử)', nhom: 'van_thu', area: '' },
  { id: 'u00000000000kd1', username: 'kinhdoanh', name: 'Kinh Doanh (thử)', nhom: '', area: '' },
  { id: 'u00000000000vh1', username: 'vanhanh', name: 'Vận Hành (thử)', nhom: '', area: 'KCN Yên Mỹ' },
  { id: 'u00000000000vk1', username: 'vattu', name: 'Vật Tư (thử)', nhom: 'vat_tu', area: '' },
].map(u => ({ collectionId: 'users', collectionName: 'users', ...u }));
const SO = 'vt_van_ban_di';
const KHOA = ['cong_ty', 'nam', 'day_so', 'so', 'so_ky_hieu', 'loai', 'don_vi', 'ma_yc', 'nguoi_cap'];
const db = [];

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = u => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ id: u.id, type: 'auth', collectionId: 'users', exp: Math.floor(Date.now() / 1000) + 86400 })}.gia`;
const aiGoi = q => { try { const { id } = JSON.parse(Buffer.from(String(q.headers.authorization).split('.')[1], 'base64url')); return USERS.find(u => u.id === id); } catch { return undefined; } };

/** Bộ lọc tối giản: `a = 'x' && b < 3` (đủ cho `src/lib/vanThu.ts`). */
const loc = f => r => !f || f.split('&&').every(ve => {
  const m = ve.trim().match(/^(\w+)\s*(=|<|>)\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|(-?\d+))$/);
  if (!m) throw new Error(`Bộ lọc lạ: ${ve}`);
  const x = r[m[1]], y = m[5] !== undefined ? Number(m[5]) : (m[3] ?? m[4]).replace(/\\(.)/g, '$1');
  return m[2] === '=' ? x === y : m[2] === '<' ? x < y : x > y;
});
const xep = sort => (a, b) => {
  for (const k of (sort || '').split(',').filter(Boolean)) {
    const n = k.replace(/^-/, ''), d = a[n] < b[n] ? -1 : a[n] > b[n] ? 1 : 0;
    if (d) return k[0] === '-' ? -d : d;
  }
  return 0;
};

const server = http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x');
  for (const h of ['Origin', 'Headers', 'Methods']) s.setHeader(`Access-Control-Allow-${h}`, h === 'Methods' ? 'GET,POST,PATCH,DELETE,OPTIONS' : '*');
  s.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,Accept-Language');
  if (q.method === 'OPTIONS') { s.writeHead(204).end(); return; }
  let body = ''; for await (const d of q) body += d;
  const json = (o, st = 200) => { s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
  const tuChoi = (st, message, data = {}) => json({ status: st, message, data }, st);
  let d = {}; try { d = body ? JSON.parse(body) : {}; } catch { return tuChoi(400, 'Body lỗi'); }

  if (u.pathname === '/api/health') return json({ code: 200, message: 'PB giả' });
  if (u.pathname === '/api/collections/users/auth-with-password') {
    const x = USERS.find(r => r.username === d.identity);
    return x && d.password === MAT_KHAU ? json({ token: token(x), record: x }) : tuChoi(400, 'Failed to authenticate.');
  }
  const toi = aiGoi(q);
  if (u.pathname === '/api/collections/users/auth-refresh') return toi ? json({ token: token(toi), record: toi }) : tuChoi(401, 'Chưa đăng nhập');

  const m = u.pathname.match(/^\/api\/collections\/([^/]+)\/records(?:\/([^/]+))?$/);
  if (!m) return tuChoi(404, 'not found');
  const [, col, id] = m;
  /* Dữ liệu vận hành không có ở đây: trả rỗng để các khối kia mở được màn đầu. */
  if (col !== SO) return q.method === 'GET' && !id ? json({ page: 1, perPage: 30, totalItems: 0, totalPages: 0, items: [] }) : tuChoi(404, 'not found');

  const laVT = toi?.nhom === 'van_thu';
  if (q.method === 'GET') {
    let r; try { r = laVT ? db.filter(loc(u.searchParams.get('filter'))) : []; } catch (e) { return tuChoi(400, e.message); }
    r.sort(xep(u.searchParams.get('sort')));
    if (id) { const x = r.find(y => y.id === id); return x ? json(x) : tuChoi(404, 'not found'); }
    const per = Number(u.searchParams.get('perPage')) || 30, p = Number(u.searchParams.get('page')) || 1;
    return json({ page: p, perPage: per, totalItems: r.length, totalPages: Math.ceil(r.length / per), items: r.slice((p - 1) * per, p * per) });
  }
  const now = new Date().toISOString().replace('T', ' ');
  if (q.method === 'POST') {
    if (!laVT || d.trang_thai !== 'da_cap') return tuChoi(400, 'Failed to create record.');
    if (db.some(r => r.ma_yc === d.ma_yc || ['cong_ty', 'nam', 'day_so', 'so'].every(k => r[k] === d[k])))
      return tuChoi(400, 'Failed to create record.', { so: { code: 'validation_not_unique', message: 'Value must be unique.' } });
    const r = { id: randomBytes(8).toString('hex').slice(0, 15), collectionId: SO, collectionName: SO, ...d, created: now, updated: now };
    db.push(r); return json(r);
  }
  if (q.method === 'PATCH') {
    const r = db.find(x => x.id === id);
    if (!laVT || !r || r.trang_thai !== 'da_cap' || KHOA.some(k => k in d)) return tuChoi(404, 'The requested resource wasn\'t found.');
    return json(Object.assign(r, d, { updated: now }));
  }
  return tuChoi(403, 'Only superusers can perform this action.');
});
server.listen(Number(process.argv[2]) || 4190, '127.0.0.1', () => console.log('PocketBase GIẢ (Văn thư) ở cổng', server.address().port));
