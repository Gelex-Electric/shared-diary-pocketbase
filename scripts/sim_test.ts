/**
 * Thử luật thời hạn SIM (`src/lib/dm/simTerm.ts`). Không cần mạng.
 * Chạy: npx tsx scripts/sim_test.ts
 */
import {
  addYears, checkNewExpiry, checkSimDates, countStates, daysBetween, firstExpiryOf, planRenew, simAlertCount, simRows, simTerm, stateOf,
} from '../src/lib/dm/simTerm';
import type { Asset, Device, Point, SimRenewal, Station } from '../src/lib/dm/types';

let bad = 0, n = 0;
const eq = (got: unknown, want: unknown, name: string) => {
  n++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { bad++; console.log(`✗ HỎNG ${name}: được ${g}, cần ${w}`); } else console.log(`✓ ${name}`);
};
const T = '2026-12-30';
const sim = (id: string, x: Partial<Device> = {}) => ({ id, serial: `8984${id}`, type: 'SIM', ...x }) as Device;
const gh = (id: string, device: string, old_expiry: string, new_expiry: string, x: Partial<SimRenewal> = {}) =>
  ({ id, device, old_expiry, new_expiry, renewed_on: T, by_name: 'Thử', cancelled_at: '', ...x }) as SimRenewal;

eq(addYears('2026-01-10'), '2027-01-10', 'cộng đúng 1 năm');
eq(addYears('2028-02-29'), '2029-02-28', '29/02 về 28/02 năm thường');
eq(addYears('2027-02-28'), '2028-02-28', '28/02 sang năm nhuận giữ 28/02');
eq(addYears('2026-12-31'), '2027-12-31', 'cuối năm');
eq(daysBetween('2026-12-30', '2027-01-29'), 30, 'đếm ngày qua năm');

eq(firstExpiryOf({ sim_activated: '2026-01-10 00:00:00.000Z' }), '2027-01-10', 'hạn đầu = kích hoạt + 1 năm (ngày kiểu PocketBase)');
eq(firstExpiryOf({ sim_activated: '2024-01-10', sim_first_expiry: '2027-01-10' }), '2027-01-10', 'hạn đầu nhập tay được ưu tiên');
eq(firstExpiryOf({}), '', 'chưa có ngày thì chưa có hạn');

eq(stateOf('2027-01-30', T), { days: 31, state: 'ok' }, 'còn 31 ngày: còn hạn');
eq(stateOf('2027-01-29', T), { days: 30, state: 'soon' }, 'còn 30 ngày: sắp hết hạn');
eq(stateOf(T, T), { days: 0, state: 'soon' }, 'đúng ngày hết hạn: chưa quá hạn');
eq(stateOf('2026-12-29', T), { days: -1, state: 'over' }, 'hôm sau: quá hạn');
eq(stateOf('', T), { state: 'none', days: null }, 'không có hạn: chưa có ngày kích hoạt');

const a = sim('a', { sim_activated: '2025-01-10' });
const r1 = gh('r1', 'a', '2026-01-10', '2027-01-10'), r2 = gh('r2', 'a', '2027-01-10', '2028-01-10');
eq(simTerm(a, [], T).expiry, '2026-01-10', 'chưa gia hạn: lấy hạn đầu');
eq(simTerm(a, [r2, r1], T).expiry, '2028-01-10', 'gia hạn hai lần: lấy lần mới nhất, không phụ thuộc thứ tự');
const huy = { ...r2, cancelled_at: '2026-12-30' };
eq(simTerm(a, [r1, huy], T).expiry, '2027-01-10', 'hủy lần mới nhất: về hạn trước đó');
eq(simTerm(a, [r1, huy], T).latest?.id, 'r1', 'chỉ hủy được lần còn hiệu lực mới nhất');
eq(simTerm(a, [r1, huy], T).history.map(x => x.id), ['r2', 'r1'], 'lần đã hủy vẫn nằm trong lịch sử');
eq(simTerm(a, [{ ...r1, cancelled_at: T }], T).expiry, '2026-01-10', 'hủy hết: về hạn đầu');
eq(simTerm(a, [huy, r1, gh('r3', 'a', '2027-01-10', '2028-01-10')], T).latest?.id, 'r3', 'gia hạn lại sau khi hủy');

const src = {
  devices: [
    a, sim('b', { sim_activated: '2026-01-20' }), sim('c', { sim_activated: '2026-06-01' }), sim('d'),
    sim('e', { sim_activated: '2020-01-01', liquidated_at: '2026-01-01' }),
    { ...sim('f', { sim_activated: '2020-01-01' }), type: 'GP03' } as Device,
  ],
  assets: [{ id: 'x1', serial: '8984b', type: 'SIM', device: 'b', point: 'p1', date_on: '2026-02-01' }] as Asset[],
  points: [{ id: 'p1', code: 'THU.T1', station: 's1' }] as Point[],
  stations: [{ id: 's1', zone: 'z1' }] as Station[], lines: [], simRenewals: [] as SimRenewal[],
};
const rows = simRows(src, T);
eq(rows.map(r => r.device.id), ['a', 'b', 'c', 'd'], 'mọi SIM kể cả chưa lắp; bỏ thanh lý và loại khác; hạn gần nhất trước');
eq([rows[1].atPoint?.code, rows[1].zoneId, rows[0].status], ['THU.T1', 'z1', 'kho'], 'biết SIM lắp ở đâu, KCN nào');
eq(countStates(rows), { over: 1, soon: 1, ok: 1, none: 1 }, 'đếm bốn trạng thái');
eq(simAlertCount(src, T), 2, 'số đỏ = quá hạn + sắp hết hạn');
eq(simAlertCount(null, T), 0, 'chưa nạp xong: không có số đỏ');
eq(simAlertCount({ ...src, simRenewals: [r1, r2] }, T), 1, 'gia hạn xong thì cảnh báo tự hết');

eq(planRenew(rows, T).map(p => [p.device.id, p.oldExpiry, p.newExpiry, p.stillOver]),
  [['a', '2026-01-10', '2027-01-10', false], ['b', '2027-01-20', '2028-01-20', false], ['c', '2027-06-01', '2028-06-01', false]],
  'gia hạn từ HẠN CŨ, bỏ SIM chưa có hạn');
eq(planRenew(simRows({ ...src, devices: [sim('g', { sim_activated: '2023-01-10' })] }, T), T).map(p => [p.newExpiry, p.stillOver]),
  [['2025-01-10', true]], 'quá hạn nhiều năm: vẫn chỉ cộng 1 năm và báo còn quá hạn');

const sua = planRenew(rows, T, { a: '2026-07-10', b: '2027-07-20', c: '' });
eq(sua.map(p => [p.newExpiry, p.stillOver, p.problem]),
  [['2026-07-10', true, ''], ['2027-07-20', false, ''], ['', false, 'chưa có ngày']],
  'sửa hạn mới khác 1 năm: dùng ngày đã sửa, báo còn quá hạn / thiếu ngày');
eq(checkNewExpiry('2027-01-10', '2027-01-10') !== '', true, 'hạn mới trùng hạn cũ: chặn');
eq(checkNewExpiry('2027-01-10', '2026-12-31') !== '', true, 'hạn mới trước hạn cũ: chặn');
eq(checkNewExpiry('2027-01-10', '2037-01-10'), '', 'đúng 10 năm: được');
eq(checkNewExpiry('2027-01-10', '2072-01-10') !== '', true, 'gõ nhầm năm: chặn');
eq(simTerm(a, [gh('r9', 'a', '2026-01-10', '2026-07-10')], '2026-06-20').state, 'soon', 'gia hạn 6 tháng: cảnh báo theo đúng hạn đó');

eq(checkSimDates('', '', T), '', 'để trống cả hai: được');
eq(checkSimDates('2026-01-01', '', T), '', 'chỉ có ngày kích hoạt: được');
eq(checkSimDates('2027-01-01', '', T) !== '', true, 'kích hoạt ở tương lai: chặn');
eq(checkSimDates('', '2027-01-01', T) !== '', true, 'có hạn mà thiếu ngày kích hoạt: chặn');
eq(checkSimDates('2026-01-01', '2026-01-01', T) !== '', true, 'hạn không sau ngày kích hoạt: chặn');

console.log(bad ? `\n${bad}/${n} mục HỎNG` : `\nTất cả ${n} mục đạt`);
process.exit(bad ? 1 : 0);
