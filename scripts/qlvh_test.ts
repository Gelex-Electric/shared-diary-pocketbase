/**
 * Bộ kiểm thử luật QLVH — chạy: npx tsx scripts/qlvh_test.ts
 *
 * Chỉ import `src/lib/qlvhRules.ts` (module thuần, không đụng PocketBase).
 * Chạy trước mỗi lần commit: sửa giao diện mà ca đỏ nghĩa là đã lỡ đụng nghiệp vụ.
 */

import { defaultVeViec } from '../src/lib/qlvhDntt';
import {
  addYears, buildSchedule, computeVat, durationMonths,
  isLocked, overdueDays, paymentStatus, remainingOf, scheduleWarning, summarize,
  withVat, withoutVat, contractValidity, allocatePayment, vndToWords, dnttEntityOf, dnttContent, bbntPeriods, paymentDisplay, validityText, RENEW_DAYS, findSuperseded,
  type PaymentLike,
} from '../src/lib/qlvhRules';

let pass = 0;
const fails: string[] = [];

function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { pass++; return; }
  fails.push(`${label}\n     mong đợi: ${b}\n     nhận được: ${a}`);
}

/* ------------------------------------------------------------- addYears */

eq(addYears('2026-01-01', 1), '2027-01-01', 'addYears: cộng năm thường');
eq(addYears('2028-02-29', 1), '2029-02-28', 'addYears: 29/02 năm nhuận → kẹp về 28/02');
eq(addYears('2028-02-29', 4), '2032-02-29', 'addYears: 29/02 + 4 năm vẫn là năm nhuận');
eq(addYears('2026-08-21', 0), '2026-08-21', 'addYears: cộng 0 năm giữ nguyên');

/* -------------------------------------------------------- buildSchedule */
/* Luật: đợt 1 = ngày hiệu lực + 7 ngày (điều khoản HĐ); đợt sau = mốc kỷ niệm
   năm. Tiền = số tháng đợt phủ × đơn giá tháng, tính trên giá trị TRƯỚC THUẾ. */

const s12 = buildSchedule('2026-01-01', '2026-12-31', 120_000_000);
eq(s12.length, 1, 'buildSchedule: 12 tháng ⇒ 1 đợt');
eq(s12[0], { seq: 1, due_date: '2026-01-08', amount_due: 120_000_000, months: 12 },
   'buildSchedule: 12 tháng — đợt 1 đến hạn sau ngày hiệu lực 7 ngày, đủ tiền');

const s24 = buildSchedule('2026-01-01', '2027-12-31', 240_000_000);
eq(s24.map(r => r.due_date), ['2026-01-08', '2027-01-01'],
   'buildSchedule: đợt 1 +7 ngày, đợt 2 đúng mốc kỷ niệm (KHÔNG +7)');
eq(s24.map(r => r.amount_due), [120_000_000, 120_000_000], 'buildSchedule: 24 tháng chia đôi');

const s36 = buildSchedule('2026-03-15', '2029-03-14', 300_000_000);
eq(s36.length, 3, 'buildSchedule: 36 tháng ⇒ 3 đợt');
eq(s36.map(r => r.due_date), ['2026-03-22', '2027-03-15', '2028-03-15'],
   'buildSchedule: 36 tháng, mốc kỷ niệm hằng năm');
eq(s36.map(r => r.amount_due), [100_000_000, 100_000_000, 100_000_000], 'buildSchedule: 36 tháng chia ba');

/* Ca lẻ — chỗ "chia đều" sai và "đơn giá tháng" đúng. Số liệu lấy từ 2 hợp đồng
   thật trong file theo dõi (SOL E&C 18 tháng, An T 7 tháng). */
const s18 = buildSchedule('2025-10-03', '2027-04-03', 28_928_573);
eq(s18.length, 2, 'buildSchedule: 18 tháng ⇒ 2 đợt');
eq(s18.map(r => r.months), [12, 6], 'buildSchedule: 18 tháng phủ 12 + 6 tháng');
eq(s18.map(r => r.amount_due), [19_285_715, 9_642_858],
   'buildSchedule: 18 tháng — đợt 2 chỉ bằng NỬA đợt 1 (chia đều là sai)');
eq(s18.reduce((s, r) => s + r.amount_due, 0), 28_928_573, 'buildSchedule: 18 tháng, Σ khớp tuyệt đối');

const s7 = buildSchedule('2024-12-19', '2025-07-19', 13_696_865);
eq(s7.length, 1, 'buildSchedule: 7 tháng ⇒ 1 đợt');
eq(s7[0].amount_due, 13_696_865, 'buildSchedule: 7 tháng thu trọn 7 tháng, không phải 6');

const sOdd = buildSchedule('2026-01-01', '2028-12-31', 100_000_000);
eq(sOdd.reduce((s, r) => s + r.amount_due, 0), 100_000_000, 'buildSchedule: chia lẻ, Σ vẫn khớp tuyệt đối');

const sLeap = buildSchedule('2028-02-29', '2030-02-28', 100_000_000);
eq(sLeap.map(r => r.due_date), ['2028-03-07', '2029-02-28'],
   'buildSchedule: hiệu lực 29/02 — đợt 1 +7 ngày sang tháng 3, đợt 2 kẹp về 28/02');

eq(buildSchedule('2026-01-01', '2026-12-31', 120_000_000, 0)[0].due_date, '2026-01-01',
   'buildSchedule: cho phép tắt ân hạn (graceDays = 0)');
eq(buildSchedule('', '2027-12-31', 10).length, 0, 'buildSchedule: thiếu ngày hiệu lực ⇒ rỗng');
eq(buildSchedule('2026-01-01', '', 10).length, 1, 'buildSchedule: vô thời hạn ⇒ 1 đợt');

/* ------------------------------------------------------ durationMonths */

eq(durationMonths('2026-01-01', '2026-12-31'), 12, 'durationMonths: ghi tới ngày cuối năm = 12 tháng');
eq(durationMonths('2026-01-01', '2027-12-31'), 24, 'durationMonths: 2 năm = 24 tháng');
eq(durationMonths('2026-03-15', '2027-03-14'), 12, 'durationMonths: tròn năm lệch ngày = 12 tháng');
eq(durationMonths('2025-07-17', '2028-07-17'), 36, 'durationMonths: ghi tới ngày kỷ niệm = 36 tháng (không phải 37)');
eq(durationMonths('2026-01-01', '2027-06-30'), 18, 'durationMonths: 18 tháng');
eq(durationMonths('2026-01-01', ''), 0, 'durationMonths: thiếu ngày ⇒ 0');
eq(durationMonths('2026-12-31', '2026-01-01'), 0, 'durationMonths: ngày ngược ⇒ 0, không ra số âm');

/* -------------------------------------------------------- paymentStatus */

const mk = (o: Partial<PaymentLike>): PaymentLike => ({ seq: 1, due_date: '2026-08-01', amount_due: 100, ...o });
const TODAY = '2026-08-21';
/* Luật mới (21/08/2026): NGÀY THANH TOÁN quyết định — có ngày = đã thu. */
eq(paymentStatus(mk({ paid_date: '2026-08-10', amount_paid: 100 }), TODAY), 'da_thu', 'status: có ngày thanh toán ⇒ đã thu');
eq(paymentStatus(mk({ paid_date: '2026-08-10', amount_paid: 0 }), TODAY), 'da_thu',
   'status: có ngày nhưng chưa điền tiền vẫn là ĐÃ THU (ngày quyết định)');
eq(paymentStatus(mk({ due_date: '2026-01-01', paid_date: '2026-08-10' }), TODAY), 'da_thu',
   'status: quá hạn nhưng đã có ngày thanh toán ⇒ đã thu, không báo quá hạn nữa');

eq(paymentStatus(mk({ due_date: '2026-08-01' }), TODAY), 'qua_han', 'status: quá hạn khi chưa thu và đã qua ngày');
eq(paymentStatus(mk({ due_date: '2026-08-30' }), TODAY), 'sap_den_han', 'status: còn 9 ngày ⇒ sắp đến hạn');
eq(paymentStatus(mk({ due_date: '2026-09-30' }), TODAY), 'chua_den_han', 'status: còn 40 ngày ⇒ chưa đến hạn');
eq(paymentStatus(mk({ due_date: '2026-08-21' }), TODAY), 'sap_den_han', 'status: đến hạn đúng hôm nay chưa tính quá hạn');
eq(paymentStatus(mk({ due_date: '2026-09-05' }), TODAY), 'sap_den_han', 'status: đúng ngưỡng 15 ngày vẫn là sắp đến hạn');
eq(paymentStatus(mk({ due_date: '2026-09-06' }), TODAY), 'chua_den_han', 'status: quá ngưỡng 1 ngày ⇒ chưa đến hạn');
eq(paymentStatus(mk({ due_date: '2026-08-01', amount_paid: 40 }), TODAY), 'qua_han',
   'status: có tiền nhưng CHƯA có ngày thanh toán ⇒ vẫn là chưa thu / quá hạn');
eq(paymentStatus(mk({ due_date: '2026-08-01 00:00:00.000Z', paid_date: '' }), TODAY), 'qua_han',
   'status: chịu được định dạng ngày của PocketBase');

eq(overdueDays(mk({ due_date: '2026-08-01' }), TODAY), 20, 'overdueDays: quá hạn 20 ngày');
eq(overdueDays(mk({ due_date: '2026-09-30' }), TODAY), 0, 'overdueDays: chưa quá hạn ⇒ 0');
eq(remainingOf(mk({ amount_paid: 40 })), 100, 'remainingOf: chưa có ngày thanh toán ⇒ nợ TRỌN đợt');
eq(remainingOf(mk({ paid_date: '2026-08-10', amount_paid: 0 })), 0, 'remainingOf: có ngày thanh toán ⇒ hết nợ');

/* -------------------------------------------------------------- tổng hợp */

const totals = summarize([
  { seq: 1, due_date: '2026-01-01', amount_due: 100, amount_paid: 100, paid_date: '2026-01-01' },
  { seq: 2, due_date: '2026-08-01', amount_due: 100 },
  { seq: 3, due_date: '2026-08-30', amount_due: 100 },
  { seq: 4, due_date: '2027-01-01', amount_due: 100 },
], TODAY);
eq([totals.valueTotal, totals.paid, totals.remaining], [400, 100, 300], 'summarize: tổng / đã thu / còn lại');
eq([totals.overdueCount, totals.overdueAmount], [1, 100], 'summarize: đếm đúng đợt quá hạn');
eq([totals.dueSoonCount, totals.dueSoonAmount], [1, 100], 'summarize: đếm đúng đợt sắp đến hạn');
eq(summarize([{ seq: 1, due_date: "2026-01-01", amount_due: 100, amount_paid: 40 }], TODAY).paid, 0,
   "summarize: có tiền nhưng chưa có ngày thanh toán ⇒ CHƯA tính là đã thu");
eq(summarize([{ seq: 1, due_date: "2026-01-01", amount_due: 100, paid_date: "2026-01-05" }], TODAY).paid, 100,
   "summarize: có ngày thanh toán ⇒ tính đã thu TRỌN đợt dù ô tiền để trống");

/* ------------------------------------------------------- cảnh báo & khoá */

eq(scheduleWarning([{ seq: 1, due_date: '', amount_due: 100_000_000 }], 100_000_000), '',
   'scheduleWarning: khớp thì im lặng');
eq(scheduleWarning([{ seq: 1, due_date: '', amount_due: 100_000_500 }], 100_000_000), '',
   'scheduleWarning: lệch trong ngưỡng làm tròn 1.000đ thì bỏ qua');
eq(scheduleWarning([{ seq: 1, due_date: '', amount_due: 90_000_000 }], 100_000_000).includes('THIẾU'), true,
   'scheduleWarning: thiếu tiền thì báo');

eq(isLocked({ seq: 1, due_date: '', amount_due: 100 }), false, 'isLocked: chưa thu ⇒ sửa được');
eq(isLocked({ seq: 1, due_date: '', amount_due: 100, amount_paid: 10 }), true, 'isLocked: đã thu một phần ⇒ khoá');

eq(computeVat(100_000_000, 8), { value_vat: 8_000_000, value_total: 108_000_000 }, 'computeVat: VAT 8%');
eq(computeVat(100_000_000, 0), { value_vat: 0, value_total: 100_000_000 }, 'computeVat: không thuế');

/* --------------------------------------------------- quy đổi trước/sau thuế */

eq(withVat(108_000_000, 8), 116_640_000, 'withVat: 108tr + 8% = 116,64tr');
eq(withVat(108_000_000, 0), 108_000_000, 'withVat: chế xuất 0% giữ nguyên');
eq(withoutVat(116_640_000, 8), 108_000_000, 'withoutVat: quay ngược đúng số gốc');
eq(withoutVat(withVat(28_928_573, 8), 8), 28_928_573, 'withVat rồi withoutVat về đúng số cũ');
eq(withVat(0, 8), 0, 'withVat: 0 vẫn là 0');
/* ------------------------------ hiệu lực hợp đồng (KHÁC quá hạn thanh toán) */

/* Ranh giới này từng sai thật (08/10/2026): điều kiện cũ `left >= 0` làm hợp
   đồng BIẾN MẤT khỏi bảng nhắc tái ký đúng vào ngày nó hết hạn — 5 hợp đồng quá
   hạn 3..178 ngày nằm vô hình. Khoá chặt bằng test. */
const T = '2026-10-08';

eq(contractValidity('2026-12-31', T), 'con_hieu_luc', 'hiệu lực: còn 84 ngày ⇒ còn hiệu lực');
eq(contractValidity('2026-11-07', T), 'sap_het_hieu_luc', 'hiệu lực: đúng 30 ngày ⇒ SẮP hết (biên trong)');
eq(contractValidity('2026-11-08', T), 'con_hieu_luc', 'hiệu lực: 31 ngày ⇒ chưa nhắc (biên ngoài)');
eq(contractValidity(T, T), 'sap_het_hieu_luc', 'hiệu lực: hết hạn ĐÚNG HÔM NAY ⇒ vẫn còn hiệu lực hết ngày');
eq(contractValidity('2026-10-07', T), 'het_hieu_luc', 'hiệu lực: qua 1 ngày ⇒ HẾT hiệu lực, KHÔNG được biến mất');
eq(contractValidity('2026-10-05', T), 'het_hieu_luc', 'hiệu lực: ca JOHNSON1 quá 3 ngày');
eq(contractValidity('2026-04-13', T), 'het_hieu_luc', 'hiệu lực: ca FANTASY quá 178 ngày vẫn phải hiện');
eq(contractValidity('', T), 'con_hieu_luc', 'hiệu lực: chưa ghi hạn thì không kết luận');

eq(validityText('2026-10-05', T), 'Hết hiệu lực 3 ngày', 'validityText: nói rõ bằng chữ, không để số âm');
eq(validityText('2026-10-20', T).startsWith('Sắp hết hiệu lực'), true, 'validityText: sắp hết ghi rõ chữ hiệu lực');
eq(RENEW_DAYS, 30, 'RENEW_DAYS = 30');

/* ------------------- hợp đồng cũ bị thay thế khi tái ký (findSuperseded) */

/* Luật này dễ BÁO NHẦM nhất: 6/8 khách có nhiều hợp đồng là chạy SONG SONG
   ở các cơ sở khác nhau (đếm 21/10/2026). Khoá chặt bằng test. */
const C = (o: Partial<Parameters<typeof findSuperseded>[0][0]>) => ({
  id: "x", contract_no: "HĐ", effective_from: "2025-01-01", effective_to: "2026-01-01",
  status_manual: "dang_hieu_luc", ...o,
});

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s1"] })], "2026-04-27", ["s1"])[0]?.match,
   "thay_the", "superseded: nối tiếp đúng ngày + trùng trạm ⇒ là tái ký (ca LOGOS)");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s1"] })], "2026-06-01", ["s1"]).length, 1,
   "superseded: kết thúc TRƯỚC ngày mới bắt đầu vẫn tính (ca FANTASY quá hạn lâu)");

eq(findSuperseded([C({ effective_to: "2026-12-31", stations: ["s1"] })], "2026-06-01", ["s1"]).length, 0,
   "superseded: bản cũ CHƯA kết thúc ⇒ song song, KHÔNG báo");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s2"] })], "2026-04-27", ["s1"]).length, 0,
   "superseded: khác trạm hoàn toàn ⇒ cơ sở khác, KHÔNG báo (ca JOHNSON1/JOHNSON2)");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s1", "s2"] })], "2026-04-27", ["s2", "s3"])[0]?.match,
   "thay_the", "superseded: trùng MỘT trạm là đủ");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: [] })], "2026-04-27", ["s1"])[0]?.match,
   "can_kiem_tra", "superseded: bản cũ chưa gắn trạm ⇒ cần kiểm tra, không tự thanh lý");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s1"] })], "2026-04-27", [])[0]?.match,
   "can_kiem_tra", "superseded: bản MỚI chưa chọn trạm ⇒ cần kiểm tra");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s1"], status_manual: "da_thanh_ly" })], "2026-04-27", ["s1"]).length, 0,
   "superseded: đã thanh lý rồi ⇒ bỏ qua");

eq(findSuperseded([C({ id: "me", effective_to: "2026-04-27", stations: ["s1"] })], "2026-04-27", ["s1"], "me").length, 0,
   "superseded: đang sửa chính nó ⇒ không tự báo mình");

eq(findSuperseded([C({ effective_to: "2026-04-27", stations: ["s1"] })], "", ["s1"]).length, 0,
   "superseded: chưa nhập ngày hiệu lực ⇒ chưa kết luận");

/* Hai trục ĐỘC LẬP: thu đủ tiền vẫn có thể hết hiệu lực (đúng ca JOHNSON1). */
eq(paymentStatus({ seq: 1, due_date: '2025-10-12', amount_due: 1, paid_date: '2025-10-17' }, T), 'da_thu',
   'độc lập: đợt đã thu xong...');
eq(contractValidity('2026-10-05', T), 'het_hieu_luc', '...mà hợp đồng vẫn hết hiệu lực');


/* ------------------------------------------------------ allocatePayment */
/* Q2 (30/11/2026): chỉ đánh dấu đợt PHỦ ĐỦ, dư/thiếu chỉ báo. Tiền nhập SAU THUẾ. */
{
  const ps: PaymentLike[] = [
    { id: 'a', seq: 1, due_date: '2026-01-08', amount_due: 20_000_000, paid_date: '2026-01-10' },
    { id: 'b', seq: 2, due_date: '2027-01-01', amount_due: 20_000_000 },
    { id: 'c', seq: 3, due_date: '2028-01-01', amount_due: 20_000_000 },
  ];
  const one = allocatePayment(ps, 21_600_000, 8);
  eq(one.covered.map(x => x.seq), [2], 'allocate: vừa đủ 1 đợt (sau thuế 8%) ⇒ phủ đợt 2, bỏ qua đợt đã thu');
  eq([one.leftover, one.next?.seq, one.next?.short], [0, 3, 21_600_000], 'allocate: đợt 3 còn thiếu trọn đợt');

  const two = allocatePayment(ps, 43_200_000, 8);
  eq([two.covered.map(x => x.seq), two.leftover, two.next ?? null], [[2, 3], 0, null], 'allocate: đủ 2 đợt ⇒ phủ hết, không dư');

  const over = allocatePayment(ps, 50_000_000, 8);
  eq([over.covered.length, over.leftover], [2, 6_800_000], 'allocate: chuyển thừa ⇒ báo dư 6,8tr, không tự ghi');

  const short = allocatePayment(ps, 30_000_000, 8);
  eq([short.covered.map(x => x.seq), short.next?.seq, short.next?.short], [[2], 3, 13_200_000],
     'allocate: 30tr ⇒ đủ đợt 2, đợt 3 thiếu 13,2tr (KHÔNG đánh dấu thu thiếu)');

  const tiny = allocatePayment(ps, 21_599_500, 8);
  eq(tiny.covered.map(x => x.seq), [2], 'allocate: lệch 500đ do làm tròn vẫn coi là đủ');

  const none = allocatePayment(ps, 10_000_000, 8);
  eq([none.covered.length, none.next?.seq, none.next?.short], [0, 2, 11_600_000], 'allocate: không đủ đợt nào');

  const order = allocatePayment([
    { id: 'x', seq: 2, due_date: '2027-01-01', amount_due: 10 },
    { id: 'y', seq: 1, due_date: '2026-01-01', amount_due: 10 },
  ], 10, 0, 0);
  eq(order.covered.map(x => x.id), ['y'], 'allocate: phủ đợt đến hạn SỚM nhất trước');
}


/* ------------------------------------------------- ĐNTT: số thành chữ */
/* Đối chiếu đúng câu chữ trong 4 file ĐNTT mẫu user gửi 30/11/2026. */
eq(vndToWords(37_798_188), 'Ba mươi bảy triệu, bảy trăm chín mươi tám nghìn, một trăm tám mươi tám đồng', 'chữ: mẫu 1');
eq(vndToWords(31_865_956), 'Ba mươi mốt triệu, tám trăm sáu mươi lăm nghìn, chín trăm năm mươi sáu đồng', 'chữ: mẫu 2 (mốt, lăm)');
eq(vndToWords(38_964_122), 'Ba mươi tám triệu, chín trăm sáu mươi tư nghìn, một trăm hai mươi hai đồng', 'chữ: mẫu 3 (tư)');
eq(vndToWords(35_413_368), 'Ba mươi lăm triệu, bốn trăm mười ba nghìn, ba trăm sáu mươi tám đồng', 'chữ: mẫu 4 (mười ba)');
eq(vndToWords(20_000_000), 'Hai mươi triệu đồng', 'chữ: bỏ nhóm 000');
eq(vndToWords(64_800_000), 'Sáu mươi tư triệu, tám trăm nghìn đồng', 'chữ: 64,8tr');
eq(vndToWords(1_005_015), 'Một triệu, không trăm linh năm nghìn, không trăm mười lăm đồng', 'chữ: nhóm giữa trăm = 0');
eq(vndToWords(0), 'Không đồng', 'chữ: 0');
eq([dnttEntityOf('0101/2025/HĐ-QLVH/ABC-GETCHY'), dnttEntityOf('0202/2026/HĐ-QLVH/XYZ-GETC')], ['GETCHY', 'GETC'], 'ĐNTT: đơn vị theo đuôi số HĐ');
eq([dnttContent(1, 1), dnttContent(2, 3), dnttContent(3, 3)],
   ['100% giá trị Hợp đồng', 'giá trị quản lý vận hành năm thứ hai', 'giá trị quản lý vận hành năm thứ ba'], 'ĐNTT: câu nội dung');

/* ------------------------------------------------- BBNT: chia kỳ 12 tháng */
/* Đối chiếu bộ BBNT mẫu (02/12/2026): HĐ 3 năm, HĐ 1 năm, HĐ 23 tháng, HĐ ghi hạn tới ngày kỷ niệm. */
{
  const p = bbntPeriods('2025-05-22', '2028-05-21');
  eq(p.map(x => [x.k, x.from, x.to, x.months, x.cumulative, x.total]),
     [[1, '2025-05-22', '2026-05-21', 12, 12, 36], [2, '2026-05-22', '2027-05-21', 12, 24, 36], [3, '2027-05-22', '2028-05-21', 12, 36, 36]],
     'BBNT: HĐ 3 năm ⇒ 3 kỳ 12 tháng, lũy kế 12/24/36');
  eq(bbntPeriods('2026-10-09', '2027-10-08').map(x => [x.n, x.to, x.months]), [[1, '2027-10-08', 12]], 'BBNT: HĐ 1 năm ⇒ 1 kỳ');
  eq(bbntPeriods('2023-04-08', '2025-03-07').map(x => [x.to, x.months, x.cumulative]),
     [['2024-04-07', 12, 12], ['2025-03-07', 11, 23]], 'BBNT: HĐ 23 tháng ⇒ kỳ cuối 11 tháng, dừng ở ngày hết hạn');
  eq(bbntPeriods('2025-07-17', '2028-07-17').map(x => x.to), ['2026-07-16', '2027-07-16', '2028-07-16'], 'BBNT: hạn ghi tới ngày kỷ niệm ⇒ kỳ cuối lùi 1 ngày');
  eq(bbntPeriods('', '2027-01-01'), [], 'BBNT: thiếu ngày hiệu lực ⇒ không có kỳ');
}

/* -------------------------------------------- đã gửi ĐNTT ⇒ chờ thanh toán */
{
  const T = '2026-12-17';
  const d = (p: object, sent: boolean) => { const r = paymentDisplay({ seq: 1, amount_due: 100, due_date: '', ...p }, sent, T); return [r.label, r.waiting]; };
  eq(d({ due_date: '2027-03-01' }, true), ['Chờ thanh toán', true], 'Đã gửi, chưa đến hạn ⇒ Chờ thanh toán');
  eq(d({ due_date: '2026-12-07' }, true), ['Chờ thanh toán · quá hạn 10 ngày', true], 'Đã gửi, quá hạn ⇒ Chờ thanh toán · quá hạn');
  eq(d({ due_date: '2026-12-07', paid_date: '2026-12-10' }, true), ['Đã thu', false], 'Đã gửi và đã thu ⇒ Đã thu');
  eq(d({ due_date: '2026-12-07' }, false), ['Quá hạn 10 ngày', false], 'Chưa gửi ⇒ giữ trạng thái cũ');
}

/* ------------------------------------------------- địa điểm theo KCN (ĐNTT về việc) */
{
  const mk = (zoneCode: string, zoneName: string) => ({
    contract: { stations: [], expand: { customer: { short_name: 'ABC' } } }, payments: [],
    zoneCode, zoneName, customerCode: 'X-001', customerName: 'ABC',
  }) as any;
  const tail = (zc: string, zn: string, d = '') => defaultVeViec(mk(zc, zn), [], d).replace(/^.* ABC /, '');
  eq(tail('KCNPĐ', 'KCN Phong Điền'), 'tại KCN Phong Điền - Viglacera, thành phố Huế.', 'ĐNTT Phong Điền ⇒ thành phố Huế (không phải Hưng Yên)');
  eq(tail('KCNTTI', 'KCN Thuận Thành I'), 'tại KCN Thuận Thành I, tỉnh Bắc Ninh.', 'ĐNTT Thuận Thành I ⇒ tỉnh Bắc Ninh');
  eq(tail('KCNYM', 'KCN Yên Mỹ'), 'tại KCN Yên Mỹ, tỉnh Hưng Yên.', 'ĐNTT Yên Mỹ ⇒ tỉnh Hưng Yên');
  eq(tail('KCNTH', 'KCN Tiền Hải', '2025-03-01'), 'tại KCN Tiền Hải, tỉnh Thái Bình.', 'ĐNTT Tiền Hải trước 01/07/2025 ⇒ Thái Bình');
  eq(tail('KCNXX', 'KCN Mới'), 'tại KCN Mới.', 'KCN lạ ⇒ không đoán tỉnh');
}

/* ------------------------------------------------------------------ báo */

console.log(`\nQLVH rules: ${pass} ca xanh, ${fails.length} ca đỏ`);
if (fails.length) {
  console.error('\n' + fails.map((f, i) => ` ${i + 1}. ${f}`).join('\n\n'));
  process.exit(1);
}
