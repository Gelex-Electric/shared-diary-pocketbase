/**
 * PocketBase GIẢ trong bộ nhớ — chỉ để THỬ, không đụng dữ liệu thật.
 * Đủ cho SDK: danh sách / thêm / sửa / xoá + realtime (SSE). Bộ lọc `filter` bị bỏ qua.
 *
 * Chạy riêng để thử bằng trình duyệt:
 *   node scripts/lib/fake_pb.mjs 4190     rồi mở app với VITE_PB_URL=http://localhost:4190
 *   GET  /_stats            số lần tải từng bảng      GET /_reset   về 0
 *   POST /_other            {col,id,data}: sửa như một NGƯỜI KHÁC   GET /_drop  cắt mọi kênh realtime
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

/** Hai collection thật KHÔNG có trường `updated`. */
const NO_UPDATED = new Set(['dm_line', 'dm_device']);

export function createFakePb(seed) {
  const db = Object.fromEntries(Object.entries(seed).map(([c, rows]) => [c, rows.map(r => stamp(c, r))]));
  const stats = {};
  const clients = new Map();
  let seq = 0, delay = 0, failNext = 0;

  function stamp(col, r) {
    const now = new Date(Date.now() + (stamp.n = (stamp.n ?? 0) + 1)).toISOString().replace('T', ' ');
    return { collectionId: col, collectionName: col, created: now, ...r, ...(NO_UPDATED.has(col) ? {} : { updated: now }) };
  }
  const count = k => { stats[k] = (stats[k] ?? 0) + 1; };
  function emit(col, action, record) {
    for (const c of clients.values()) {
      if (c.subs.includes(`${col}/*`)) c.res.write(`id:${c.id}\nevent:${col}/*\ndata:${JSON.stringify({ action, record })}\n\n`);
    }
  }
  const api = {
    db, stats,
    reset: () => { for (const k of Object.keys(stats)) delete stats[k]; },
    setDelay: ms => { delay = ms; },
    failNext: n => { failNext = n; },
    drop: () => { for (const c of clients.values()) c.res.destroy(); clients.clear(); },
    /** `silent`: đổi dữ liệu mà KHÔNG báo realtime (giả lập lúc mất kênh). */
    create(col, data, silent) { const r = stamp(col, { id: `new${++seq}`, ...data }); (db[col] ??= []).push(r); if (!silent) emit(col, 'create', r); return r; },
    update(col, id, data, silent) {
      const i = (db[col] ?? []).findIndex(x => x.id === id); if (i < 0) return null;
      const { created } = db[col][i];
      db[col][i] = { ...stamp(col, { ...db[col][i], ...data }), created }; if (!silent) emit(col, 'update', db[col][i]); return db[col][i];
    },
    remove(col, id, silent) { const r = (db[col] ?? []).find(x => x.id === id); if (!r) return null; db[col] = db[col].filter(x => x !== r); if (!silent) emit(col, 'delete', r); return r; },
  };

  const server = http.createServer(async (q, s) => {
    const u = new URL(q.url, 'http://x');
    s.setHeader('Access-Control-Allow-Origin', '*'); s.setHeader('Access-Control-Allow-Headers', '*'); s.setHeader('Access-Control-Allow-Methods', '*');
    if (q.method === 'OPTIONS') { s.writeHead(204).end(); return; }
    let body = ''; for await (const d of q) body += d;
    const json = (o, st = 200) => { s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
    const data = body ? JSON.parse(body) : {};

    if (u.pathname === '/_stats') return json(stats);
    if (u.pathname === '/_reset') { api.reset(); return json({}); }
    if (u.pathname === '/_drop') { api.drop(); return json({}); }
    if (u.pathname === '/_other') return json(api.update(data.col, data.id, data.data, data.silent) ?? {});

    if (u.pathname === '/api/realtime') {
      if (q.method === 'GET') {
        const id = `c${++seq}`; count('realtime');
        s.writeHead(200, { 'Content-Type': 'text/event-stream' });
        s.write(`id:${id}\nevent:PB_CONNECT\ndata:{"clientId":"${id}"}\n\n`);
        clients.set(id, { id, res: s, subs: [] }); q.on('close', () => clients.delete(id)); s.on('close', () => clients.delete(id));
        return;
      }
      const c = clients.get(data.clientId); if (!c) return json({ message: 'no client' }, 404);
      c.subs = data.subscriptions.map(x => x.split('?')[0]); s.writeHead(204).end(); return;
    }
    const m = u.pathname.match(/^\/api\/collections\/([^/]+)\/records(?:\/([^/]+))?$/);
    if (!m) return json({ message: 'not found' }, 404);
    const [, col, id] = m;
    if (q.method === 'GET' && id) { const r = (db[col] ?? []).find(x => x.id === id); return r ? json(r) : json({ message: 'nf' }, 404); }
    if (q.method === 'GET') {
      const per = Number(u.searchParams.get('perPage')) || 30, page = Number(u.searchParams.get('page')) || 1, sort = u.searchParams.get('sort') || '';
      count(per === 1 ? `check:${col}` : `load:${col}`);
      let rows = [...(db[col] ?? [])];
      if (delay) await new Promise(r => setTimeout(r, delay));
      if (failNext > 0) { failNext--; return json({ message: 'giả lỗi' }, 500); }
      const key = sort.replace(/^-/, '').split(',')[0];
      if (key === 'updated' && NO_UPDATED.has(col)) return json({ message: 'invalid sort' }, 400);
      if (key) rows.sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (sort[0] === '-' ? -1 : 1));
      return json({ page, perPage: per, totalItems: rows.length, totalPages: Math.ceil(rows.length / per), items: rows.slice((page - 1) * per, page * per) });
    }
    count(`write:${col}`);
    const r = q.method === 'POST' ? api.create(col, data) : q.method === 'PATCH' ? api.update(col, id, data) : api.remove(col, id);
    if (!r) return json({ message: 'nf' }, 404);
    return q.method === 'DELETE' ? void s.writeHead(204).end() : json(r);
  });
  return { ...api, server, listen: port => new Promise(r => server.listen(port, () => r(server.address().port))) };
}

/** Danh mục nhỏ, tên bịa: 1 KCN, 1 lộ, 1 trạm, 2 khách, 2 điểm đo, 3 công tơ trong kho. */
export const SEED = {
  dm_zone: [{ id: 'z1', code: 'KCNX', name: 'KCN Thử', active: true }],
  dm_line: [{ id: 'l1', code: '471-TEST', name: 'Lộ thử', zone: 'z1', active: true }],
  dm_station: [{ id: 's1', code: 'THU.T1', zone: 'z1', line: 'l1', customer: 'c1', ident: 'T1', sdm_kva: 1000 }],
  dm_customer: [
    { id: 'c1', mkh: 'KH001', name: 'CÔNG TY THỬ MỘT', short_name: 'THU1', low_name: 'Công ty Thử Một', zone: 'z1', active: true },
    { id: 'c2', mkh: 'KH002', name: 'CÔNG TY THỬ HAI', short_name: 'THU2', low_name: 'Công ty Thử Hai', zone: 'z1', active: true },
  ],
  dm_point: [
    { id: 'p1', code: 'THU1.T1', line_name: 'THU1.T1', role: 'chinh', station: 's1', customer: 'c1', zone: 'z1', connection: 'truc_tiep', hsn: 1, status: 'du_kien', need: [{ type: 'CONGTO', qty: 1 }] },
    { id: 'p2', code: 'THU2.T1', line_name: 'THU2.T1', role: 'chinh', station: 's1', customer: 'c2', zone: 'z1', connection: 'truc_tiep', hsn: 1, status: 'du_kien', need: [{ type: 'CONGTO', qty: 1 }] },
  ],
  dm_device: ['A001', 'A002', 'A003'].map((serial, i) => ({ id: `d${i + 1}`, serial, type: 'CONGTO', meter_kind: 'truc_tiep', hold_point: '', liquidated_at: '' })),
  dm_asset: [], dm_borrow: [], dm_sim_renewal: [],
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = createFakePb(SEED);
  console.log('PocketBase giả ở cổng', await f.listen(Number(process.argv[2]) || 4190));
}
