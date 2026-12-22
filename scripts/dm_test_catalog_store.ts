/**
 * Thử kho danh mục dùng chung (`src/lib/dm/catalogStore.ts`) với PocketBase GIẢ.
 * Chạy: npx tsx scripts/dm_test_catalog_store.ts      (không cần mạng, không đụng dữ liệu thật)
 */
import http from 'node:http';
import { createFakePb, SEED } from './lib/fake_pb.mjs';

const f = createFakePb(SEED);
const port = await f.listen(0);
process.env.VITE_PB_URL = `http://localhost:${port}`;

/* --- trình duyệt giả: EventSource, document, window --- */
class FakeEventSource {
  onerror: ((e: unknown) => void) | null = null;
  private map: Record<string, ((e: unknown) => void)[]> = {};
  private req: http.ClientRequest;
  private closed = false;
  constructor(url: string) {
    const fail = () => { if (!this.closed) { this.closed = true; this.onerror?.({}); } };
    this.req = http.get(url, res => {
      let buf = '';
      res.on('data', d => {
        buf += d; let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const o: Record<string, string> = {};
          for (const l of buf.slice(0, i).split('\n')) o[l.slice(0, l.indexOf(':'))] = l.slice(l.indexOf(':') + 1);
          buf = buf.slice(i + 2);
          for (const fn of this.map[o.event] ?? []) fn({ data: o.data, lastEventId: o.id });
        }
      });
      res.on('close', fail);
    });
    this.req.on('error', fail);
  }
  addEventListener(t: string, fn: (e: unknown) => void) { (this.map[t] ??= []).push(fn); }
  removeEventListener(t: string, fn: (e: unknown) => void) { this.map[t] = (this.map[t] ?? []).filter(x => x !== fn); }
  close() { this.closed = true; this.req.destroy(); }
}
const doc = Object.assign(new EventTarget(), { hidden: false });
Object.assign(globalThis, { EventSource: FakeEventSource, document: doc, window: globalThis });

const { pb } = await import('../src/lib/pocketbase');
const { getCatalog, freshCatalog, getTables } = await import('../src/lib/dm/catalogStore');
const repo = await import('../src/lib/dm/repo');
const { recheckAttach, runAttach } = await import('../src/lib/dm/attachRun');

const jwt = (id: string) => `x.${btoa(JSON.stringify({ id, exp: 4e9, type: 'auth' }))}.x`;
const login = (id: string) => pb.authStore.save(jwt(id), { id, collectionId: 'u', collectionName: 'users' } as never);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const loads = () => Object.entries(f.stats).filter(([k]) => k.startsWith('load:')).map(([k, n]) => `${k.slice(8)}×${n}`).sort().join(' ');
let bad = 0;
const ok = (name: string, cond: boolean, extra: unknown = '') => { if (!cond) bad++; console.log(`${cond ? '✓' : '✗ HỎNG'} ${name}`, cond ? '' : extra); };

login('u1');

const [a, b] = await Promise.all([getCatalog(), getCatalog()]);
ok('hai nơi gọi cùng lúc: mỗi bảng tải một lần, cùng một bản', a === b && Object.values(f.stats).every(n => n === 1), f.stats);
await sleep(1500);
f.reset();
ok('gọi lại không tốn request, trả đúng bản cũ', (await getCatalog()) === a && loads() === '', loads());

await repo.customers.update('c1', { address: 'mới' });
const d1 = await getCatalog();
ok('ghi xong đọc ra ngay giá trị mới', d1.customers.find(c => c.id === 'c1')!.address === 'mới');
await sleep(1500);
ok('…và chỉ tải đúng bảng vừa ghi, một lần', loads() === 'customer×1', loads());

f.reset(); f.update('dm_device', 'd1', { note: 'người khác' });
await sleep(1500);
ok('người khác sửa (realtime): tải đúng bảng đó', loads() === 'device×1', loads());
ok('…bản nhớ có giá trị mới', (await getCatalog()).devices.find(x => x.id === 'd1')!.note === 'người khác');

f.reset(); f.drop(); f.update('dm_customer', 'c2', { address: 'lúc mất kênh' }, true);
await sleep(3000);
ok('kênh đứt rồi nối lại: hỏi nhẹ, tải đúng bảng đã đổi', loads() === 'customer×1' && f.stats['check:dm_point'] >= 1, f.stats);
f.reset(); f.drop(); await sleep(3000);
ok('nối lại mà không đổi gì: không tải bảng nào', loads() === '' && f.stats['check:dm_point'] >= 1, f.stats);

f.reset(); doc.hidden = true; f.update('dm_point', 'p2', { note: 'khi ẩn' }); await sleep(1500);
ok('tab ẩn: chưa tải', loads() === '', loads());
doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); await sleep(1500);
ok('tab hiện lại: tải bù đúng bảng', loads() === 'point×1', loads());

// Lượt tải bắt đầu TRƯỚC khi ghi mà về SAU thì không được đè giá trị mới.
f.setDelay(300);
const slow = freshCatalog(['customers']); await sleep(50);
await repo.customers.update('c1', { address: 'sau cùng' });
const after = getCatalog(); await slow;
ok('kết quả cũ về muộn không đè bản mới', (await after).customers.find(c => c.id === 'c1')!.address === 'sau cùng');
f.setDelay(0); await sleep(1500);

// Hai người cùng gắn một thiết bị.
const view = await getCatalog();
const dev = view.devices.find(x => x.id === 'd1')!;
f.create('dm_asset', { serial: 'A001', type: 'CONGTO', device: 'd1', point: 'p2', date_on: '2026-12-20', active: true, status: 'dang_treo' }, true);
const re = await recheckAttach([dev], 'p1', []);
ok('người khác vừa treo thiết bị ⇒ bị chặn trước khi ghi', re.blocks.some(x => x.includes('đang treo ở THU2.T1')), re.blocks);
f.create('dm_asset', { serial: 'A002', type: 'CONGTO', device: 'd2', point: 'p2', active: true, status: 'kho' }, true);
ok('người khác vừa giữ dự kiến ⇒ chặn vì nơi mượn đổi', (await recheckAttach([view.devices.find(x => x.id === 'd2')!], 'p1', [])).blocks.length === 1);
const good = await recheckAttach([view.devices.find(x => x.id === 'd3')!], 'p1', []);
ok('thiết bị rảnh thì không chặn', good.blocks.length === 0, good.blocks);
f.reset(); await runAttach(good.picked, 'p1', '', good.moves); await sleep(1500);
ok('gắn xong: chỉ tải hai bảng vừa ghi', loads() === 'asset×1 device×1', loads());

f.failNext(1); await freshCatalog(['zones']).then(() => ok('lỗi mạng phải ném ra', false), () => ok('lỗi mạng ném ra cho màn báo', true));
ok('lần sau tự tải lại được', (await getTables(['zones'])).zones.length === 1);

f.reset(); login('u2'); await getCatalog();
ok('đổi tài khoản: tải lại từ đầu', Object.keys(f.stats).filter(k => k.startsWith('load:')).length === 8, f.stats);
f.setDelay(200); const mid = freshCatalog(); await sleep(50); pb.authStore.clear();
await mid.then(() => ok('đăng xuất giữa chừng', false), e => ok('đăng xuất giữa chừng: bỏ kết quả, không báo đỏ', repo.isAbortError(e)));

console.log(bad ? `\n${bad} mục HỎNG` : '\nTất cả đạt'); process.exit(bad ? 1 : 0);
