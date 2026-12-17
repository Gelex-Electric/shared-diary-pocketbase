/**
 * Tổng hợp hợp đồng QLVH — màn mở đầu của khu vực QLVH.
 *
 * Trả lời 4 câu hỏi trong 5 giây: sắp phải đòi ai, ai đang quá hạn, đã thu được
 * bao nhiêu, hợp đồng nào sắp hết hiệu lực cần tái ký.
 *
 * Không có luật nghiệp vụ nào ở đây — mọi trạng thái đều gọi qlvhRules.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Building2, CalendarClock, CalendarX2, FileText, Hourglass, RefreshCw, Wallet,
} from 'lucide-react';
import { Select } from '../ui/Select';
import { StatTile, EmptyState, Panel } from '../ui/dashboard';
import { VatSub } from './VatSub';
import ContractSheet from './ContractSheet';
import { StationTags } from './StationTags';
import { Switch } from '../ui/Switch';
import { toast as notify } from '../../lib/toast';
import { useScopeAreas, type Scope } from '../../lib/scope';
import { zoneHexOf } from '../../lib/kcnColors';
import {
  AGING_BUCKETS, agingBuckets, RENEW_DAYS, STATUS_LABEL, VALIDITY_BADGE, byZoneThenCustomer, contractValidity,
  daysBetween, dayOf, dnttSent, fetchContracts, isDraft, paymentDisplay, paymentStatus, setSent,
  remainingOf, summarize, todayStr, validityText, withVat,
  type ContractWithSchedule, type Payment,
} from '../../lib/qlvh';
import { money } from '../../lib/format';

const dateVN = (v?: string) => {
  const d = dayOf(v);
  if (!d) return '—';
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}`;
};

/** Cửa sổ nhìn tới của bảng "sắp đến hạn" — rộng hơn ngưỡng badge 15 ngày. */
const HORIZON_DAYS = 30;
/* RENEW_DAYS nay ở qlvhRules cùng với luật hiệu lực — ngưỡng và luật phải nằm
   một chỗ, tách ra là sớm muộn cũng lệch nhau. */

interface DueRow {
  payment: Payment;
  /** Thuế suất của hợp đồng — bảng hiện SAU THUẾ còn dữ liệu lưu trước thuế. */
  vatRate: number;
  contractNo: string;
  customerName: string;
  customerCode: string;
  zoneName: string;
  zoneCode: string;
  /** Mã trạm hợp đồng nhận vận hành — hiện cùng nhãn KCN cho dễ đối chiếu. */
  stationCodes: string[];
  /** Hợp đồng gốc — tra/ghi đánh dấu đã gửi ĐNTT. */
  row: ContractWithSchedule;
}

/** Nhãn KCN mang màu riêng — cùng bộ màu với màn "Biên bản xác nhận chỉ số". */
function ZoneTag({ name, code }: { name: string; code: string }) {
  const hex = zoneHexOf(code);
  return (
    <span className="px-1.5 py-0.5 rounded text-[11px] font-bold whitespace-nowrap"
      style={{ backgroundColor: `${hex}1a`, color: hex }}>
      {name}
    </span>
  );
}

export default function QlvhSummary({ scope, onOpenContract }: {
  scope: Scope;
  /** Có truyền (nằm trong QlvhPage) ⇒ bấm số hợp đồng chuyển sang tab Lịch và mở
   *  sẵn hợp đồng đó (user chốt 30/11/2026). Không truyền (vd khối Đội nhúng riêng,
   *  không có tab Lịch) ⇒ dùng panel trượt như cũ. */
  onOpenContract?: (contractId: string, paymentId?: string) => void;
}) {
  const { areas, canPickArea, allLabel } = useScopeAreas(scope);
  const [rows, setRows] = useState<ContractWithSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [area, setArea] = useState('');
  /** Hợp đồng đang xem trong panel trượt (mục 2.4) — bấm số hợp đồng ở các bảng. */
  const [sheetId, setSheetId] = useState<string | null>(null);
  const openContract = (id: string, paymentId?: string) =>
    (onOpenContract ? onOpenContract(id, paymentId) : setSheetId(id));
  const today = todayStr();

  useEffect(() => {
    let alive = true;
    fetchContracts()
      .then(d => { if (alive) setRows(d); })
      .catch(err => { if (alive) notify.error(`Không tải được hợp đồng: ${err.message}`); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const visible = useMemo(
    () => rows.filter(r =>
      (areas.length === 0 || areas.includes(r.zoneName)) && (!area || r.zoneName === area)),
    [rows, areas, area],
  );

  /* Hợp đồng DỰ THẢO (chưa ký) không tính vào số liệu lẫn công nợ. */
  const active = useMemo(() => visible.filter(r => !isDraft(r.contract)), [visible]);

  /* Ô KPI hiện SONG SONG hai con số (user chốt 17/09/2026): số to TRƯỚC THUẾ
     (khớp giá trị ghi trên hợp đồng), dòng nhỏ bên dưới SAU THUẾ (số khách
     thực trả). Quy đổi theo TỪNG hợp đồng vì thuế suất khác nhau — chế xuất 0%,
     còn lại 8%; gộp hết rồi nhân một lần là sai. */
  const kpi = useMemo(() => {
    const t = {
      valueTotal: 0, paid: 0, remaining: 0, overdueAmount: 0, dueSoonAmount: 0,
      valueTotalGross: 0, paidGross: 0, remainingGross: 0, overdueAmountGross: 0, dueSoonAmountGross: 0,
      overdueCount: 0, dueSoonCount: 0,
    };
    for (const r of active) {
      const rate = r.contract.vat_rate || 0;
      const s = summarize(r.payments, today);
      t.valueTotal += s.valueTotal;
      t.paid += s.paid;
      t.remaining += s.remaining;
      t.overdueAmount += s.overdueAmount;
      t.dueSoonAmount += s.dueSoonAmount;
      t.valueTotalGross += withVat(s.valueTotal, rate);
      t.paidGross += withVat(s.paid, rate);
      t.remainingGross += withVat(s.remaining, rate);
      t.overdueAmountGross += withVat(s.overdueAmount, rate);
      t.dueSoonAmountGross += withVat(s.dueSoonAmount, rate);
      t.overdueCount += s.overdueCount;
      t.dueSoonCount += s.dueSoonCount;
    }
    return t;
  }, [active, today]);

  /** Mọi đợt chưa thu đủ, kèm thông tin hợp đồng — nguồn cho 2 bảng dưới. */
  const dueRows = useMemo<DueRow[]>(
    () => active.flatMap(r => r.payments
      .filter(p => remainingOf(p) > 0)
      .map(p => ({
        payment: p,
        vatRate: r.contract.vat_rate || 0,
        contractNo: r.contract.contract_no,
        customerName: r.customerName,
        customerCode: r.customerCode,
        zoneName: r.zoneName,
        zoneCode: r.zoneCode,
        stationCodes: r.stationCodes,
        row: r,
      }))),
    [active],
  );

  /* NGOẠI LỆ CỐ Ý (user chốt 21/10/2026): bảng này xếp theo NGÀY ĐẾN HẠN, không
     theo KCN như các bảng khác. Đây là danh sách đi đòi nợ — nợ lâu nhất phải
     nằm trên cùng; gom theo KCN sẽ đẩy khoản quá hạn nặng xuống giữa bảng. */
  const overdue = useMemo(
    () => dueRows
      .filter(d => paymentStatus(d.payment, today) === 'qua_han')
      .sort((a, b) => dayOf(a.payment.due_date).localeCompare(dayOf(b.payment.due_date))
        || byZoneThenCustomer(a, b)),
    [dueRows, today],
  );

  /* Tuổi nợ: KCN × khung ngày quá hạn, tiền SAU THUẾ như các bảng chi tiết.
     Dòng KCN xếp theo thứ tự KCN chuẩn (byZoneThenCustomer trên mã KCN). */
  const aging = useMemo(() => {
    const sorted = [...overdue].sort((a, b) => byZoneThenCustomer(
      { ...a, customerCode: '', customerName: '' }, { ...b, customerCode: '', customerName: '' }));
    const res = agingBuckets(
      sorted.map(d => ({ ...d, group: d.zoneName })),
      d => withVat(remainingOf(d.payment), d.vatRate),
      today,
    );
    const zoneCodeOf = new Map(sorted.map(d => [d.zoneName, d.zoneCode]));
    return { ...res, zoneCodeOf };
  }, [overdue, today]);

  const upcoming = useMemo(
    () => dueRows
      .filter(d => {
        const left = daysBetween(today, dayOf(d.payment.due_date));
        return left >= 0 && left <= HORIZON_DAYS;
      })
      .sort((a, b) => byZoneThenCustomer(a, b)
        || dayOf(a.payment.due_date).localeCompare(dayOf(b.payment.due_date))),
    [dueRows, today],
  );

  /**
   * Hợp đồng ĐÃ hết hiệu lực hoặc SẮP hết, mà vẫn đang mang trạng thái
   * "đang hiệu lực".
   *
   * ⚠️ KHÔNG chặn ở `left >= 0` (sửa 08/10/2026). Điều kiện cũ làm hợp đồng
   * BIẾN MẤT khỏi bảng đúng vào ngày nó hết hạn — tức là ca cần xử lý gấp nhất
   * lại là ca không còn nhìn thấy. Lúc phát hiện có 5 hợp đồng quá hạn (3 đến
   * 178 ngày) đang vô hình, bảng hiện 0 dòng trông như mọi thứ đều ổn.
   *
   * Hợp đồng quá hạn ở lại cho tới khi người dùng xử lý: tái ký (đổi
   * `effective_to`) hoặc đóng lại (đổi trạng thái sang "Đã thanh lý"). Không tự
   * ẩn theo thời gian — còn mang trạng thái "đang hiệu lực" mà ngày đã qua thì
   * đó là việc chưa xong, không phải chuyện cũ nên quên.
   */
  const renewing = useMemo(
    () => visible
      .filter(r => {
        if (!dayOf(r.contract.effective_to) || r.contract.status_manual !== 'dang_hieu_luc') return false;
        return contractValidity(r.contract.effective_to, today) !== 'con_hieu_luc';
      })
      /* KCN → MKH (user chốt 08/10/2026); cùng khách thì hết hạn lâu nhất lên
         đầu. Mức độ gấp nay đọc ở NHÃN đỏ "Hết hiệu lực N ngày", không phải ở
         thứ tự dòng — nên xếp theo KCN không làm mất thông tin ưu tiên. */
      .sort((a, b) => byZoneThenCustomer(a, b)
        || dayOf(a.contract.effective_to).localeCompare(dayOf(b.contract.effective_to))),
    [visible, today],
  );

  /** Đã quá hạn (ngày hết hiệu lực đã trôi qua) — tách ra để đếm và tô màu. */
  const expired = useMemo(
    () => renewing.filter(r => contractValidity(r.contract.effective_to, today) === 'het_hieu_luc'),
    [renewing, today],
  );

  const areaOptions = useMemo(
    () => [{ value: '', label: allLabel }, ...areas.map(a => ({ value: a, label: a }))],
    [areas, allLabel],
  );

  /** Đánh dấu / bỏ đánh dấu đợt đã gửi ĐNTT ngay trên bảng đòi nợ (cả hai khối — user 17/12/2026). */
  const toggleSent = async (d: DueRow, on: boolean) => {
    try {
      const sent = await setSent(d.row, { kind: 'dntt', payment: d.payment.id }, on);
      setRows(rs => rs.map(r => (r.contract.id === d.row.contract.id ? { ...r, sent } : r)));
      notify.success(`${d.contractNo} đợt ${d.payment.seq}: ${on ? 'đã gửi đề nghị thanh toán — chờ thanh toán' : 'bỏ đánh dấu đã gửi'}.`);
    } catch (err: any) {
      notify.error(err?.message || 'Không ghi được đánh dấu đã gửi.');
    }
  };

  const renderDueTable = (list: DueRow[], showLate: boolean) => (
    <div className="overflow-x-auto">
      <table className="vl-table w-full text-left border-collapse min-w-[840px]">
        <thead>
          <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider bg-subtle/50">
            <th className="py-3 px-4 w-[150px]">Số hợp đồng</th>
            <th className="py-3 px-4">Khách hàng</th>
            <th className="py-3 px-4 w-[110px] text-center">Đợt</th>
            <th className="py-3 px-4 w-[120px] text-center">Đến hạn</th>
            <th className="py-3 px-4 w-[150px] text-right">Còn phải thu</th>
            <th className="py-3 px-4 w-[110px] text-center">Đã gửi ĐNTT</th>
            <th className="py-3 px-4 w-[190px] text-center">Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {list.map(d => {
            const sent = dnttSent(d.row, d.payment.id);
            const disp = paymentDisplay(d.payment, sent, today);
            const left = daysBetween(today, dayOf(d.payment.due_date));
            return (
              <tr key={d.payment.id} className="border-b border-[var(--border)] last:border-0">
                <td className="py-3 px-4">
                  <button type="button" onClick={() => openContract(d.payment.contract, d.payment.id)} title="Xem chi tiết hợp đồng trên tab Lịch"
                    className="font-mono text-xs font-bold text-accent hover:underline text-left">{d.contractNo}</button>
                </td>
                <td className="py-3 px-4">
                  <span className="block font-semibold text-ink truncate">{d.customerName}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                    {d.customerCode && <span className="text-[11px] font-bold text-soft">{d.customerCode}</span>}
                    <ZoneTag name={d.zoneName} code={d.zoneCode} />
                    <StationTags codes={d.stationCodes} />
                  </span>
                </td>
                <td className="py-3 px-4 text-center tabular-nums text-soft">Đợt {d.payment.seq}</td>
                <td className="py-3 px-4 text-center tabular-nums text-soft">{dateVN(d.payment.due_date)}</td>
                <td className="py-3 px-4 text-right tabular-nums font-bold text-ink">
                  {money(withVat(remainingOf(d.payment), d.vatRate))}đ
                </td>
                <td className="py-3 px-4">
                  <div className="flex justify-center">
                    <Switch checked={sent} onChange={v => toggleSent(d, v)}
                      title={sent ? 'Đã gửi đề nghị thanh toán — bấm để bỏ đánh dấu' : 'Đánh dấu đã gửi đề nghị thanh toán'} />
                  </div>
                </td>
                <td className="py-3 px-4 text-center">
                  {/* Nhãn THANH TOÁN: biểu tượng ví — khác nhãn hiệu lực (lịch).
                      Đã gửi ĐNTT ⇒ "Chờ thanh toán" (paymentDisplay đã gồm số ngày quá hạn). */}
                  <span className={disp.badge}>
                    <Wallet className="w-3 h-3" />
                    {showLate || disp.waiting ? disp.label : STATUS_LABEL[disp.status]}
                    {!showLate && left >= 0 && ` · còn ${left} ngày`}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-faint gap-2">
        <RefreshCw className="w-5 h-5 animate-spin" /> Đang tải hợp đồng…
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">

      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-ink">Tổng hợp hợp đồng QLVH</h2>
          <p className="text-sm text-faint mt-1">
            {visible.length} hợp đồng · cập nhật theo ngày {dateVN(today)}
          </p>
        </div>
        {canPickArea && (
          <Select value={area} onChange={setArea} options={areaOptions}
            icon={Building2} className="sm:w-[240px]" />
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatTile label="Tổng giá trị (trước thuế)" value={money(kpi.valueTotal)} unit="đ"
          sub={<VatSub gross={kpi.valueTotalGross} note={`${visible.length} hợp đồng`} />} icon={FileText} />
        <StatTile label="Đã thu (trước thuế)" value={money(kpi.paid)} unit="đ" tone="ok" icon={Wallet}
          sub={<VatSub gross={kpi.paidGross}
            note={kpi.valueTotal > 0 ? `${Math.round((kpi.paid / kpi.valueTotal) * 100)}% giá trị` : '—'} />}
          subTone="ok" />
        <StatTile label="Còn phải thu (trước thuế)" value={money(kpi.remaining)} unit="đ"
          tone={kpi.remaining > 0 ? 'warn' : 'ok'} icon={CalendarClock}
          sub={<VatSub gross={kpi.remainingGross}
            note={`${upcoming.length} đợt đến hạn trong ${HORIZON_DAYS} ngày`} />}
          subTone={kpi.remaining > 0 ? 'warn' : 'neutral'} />
        {/* Số to là SỐ ĐỢT, không phải tiền — dòng tiền nằm dưới, trước thuế trên
            sau thuế dưới. */}
        <StatTile label="Quá hạn" value={overdue.length} unit="đợt"
          tone={overdue.length > 0 ? 'bad' : 'ok'} icon={AlertTriangle}
          sub={overdue.length > 0
            ? <VatSub lead={`${money(kpi.overdueAmount)}đ chưa thu`} gross={kpi.overdueAmountGross} />
            : 'Không có đợt quá hạn'}
          subTone={overdue.length > 0 ? 'bad' : 'ok'} />
      </div>

      {overdue.length > 0 && (
        <Panel title="Tuổi nợ quá hạn theo KCN" icon={Hourglass}
          sub={`Số tiền sau thuế · ${aging.total.total.count} đợt`}>
          <div className="overflow-x-auto">
            <table className="vl-table w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider bg-subtle/50">
                  <th className="py-3 px-4">KCN</th>
                  {AGING_BUCKETS.map(b => (
                    <th key={b.key} className="py-3 px-4 w-[140px] text-right">{b.label}</th>
                  ))}
                  <th className="py-3 px-4 w-[150px] text-right">Tổng quá hạn</th>
                </tr>
              </thead>
              <tbody>
                {[...aging.byGroup.entries(), ['Tổng cộng', aging.total] as const].map(([zone, row]) => {
                  const isTotal = zone === 'Tổng cộng';
                  return (
                    <tr key={zone}
                      className={`border-b border-[var(--border)] last:border-0 ${isTotal ? 'bg-subtle/50 font-bold' : ''}`}>
                      <td className="py-3 px-4">
                        {isTotal
                          ? <span className="text-ink">Tổng cộng</span>
                          : <ZoneTag name={zone} code={aging.zoneCodeOf.get(zone) || ''} />}
                      </td>
                      {[...AGING_BUCKETS.map(b => ({ key: b.key, cell: row[b.key] })),
                        { key: 'total', cell: row.total }].map(({ key, cell }) => (
                        <td key={key} className="py-3 px-4 text-right tabular-nums">
                          {cell.count === 0
                            ? <span className="text-faint">—</span>
                            : (
                              <>
                                <span className={`block ${key === 'd90p' ? 'text-[var(--danger)] font-bold' : 'text-ink font-semibold'}`}>
                                  {money(cell.amount)}đ
                                </span>
                                <span className="block text-[11px] text-faint">{cell.count} đợt</span>
                              </>
                            )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel title="Đợt quá hạn thanh toán" icon={AlertTriangle}
        sub={overdue.length > 0 ? `${overdue.length} đợt · ${money(kpi.overdueAmount)}đ` : undefined}>
        {overdue.length === 0
          ? <EmptyState icon={AlertTriangle} title="Không có đợt nào quá hạn thanh toán" hint="Tất cả các đợt đến hạn đều đã được thu." />
          : renderDueTable(overdue, true)}
      </Panel>

      <Panel title={`Sắp đến hạn thanh toán trong ${HORIZON_DAYS} ngày`} icon={CalendarClock}
        sub={upcoming.length > 0 ? `${upcoming.length} đợt · ${money(upcoming.reduce((s, d) => s + withVat(remainingOf(d.payment), d.vatRate), 0))}đ` : undefined}>
        {upcoming.length === 0
          ? <EmptyState icon={CalendarClock} title="Chưa có đợt nào đến hạn thanh toán" hint={`Không có đợt thanh toán nào trong ${HORIZON_DAYS} ngày tới.`} />
          : renderDueTable(upcoming, false)}
      </Panel>

      <Panel title={`Hợp đồng đã và sắp hết hiệu lực (${RENEW_DAYS} ngày)`} icon={CalendarX2}
        sub={renewing.length > 0
          ? [
              expired.length > 0 ? `${expired.length} đã hết hạn` : '',
              renewing.length - expired.length > 0 ? `${renewing.length - expired.length} sắp hết hạn` : '',
            ].filter(Boolean).join(' · ')
          : undefined}>
        {renewing.length === 0
          ? <EmptyState icon={CalendarX2} title="Chưa có hợp đồng nào sắp hết hạn" hint={`Không hợp đồng nào đã hết hiệu lực hoặc sẽ hết trong ${RENEW_DAYS} ngày tới.`} />
          : (
            <div className="overflow-x-auto">
              <table className="vl-table w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[11px] font-bold text-faint uppercase tracking-wider bg-subtle/50">
                    <th className="py-3 px-4 w-[150px]">Số hợp đồng</th>
                    <th className="py-3 px-4">Khách hàng</th>
                    <th className="py-3 px-4 w-[130px] text-center">Hết hiệu lực</th>
                    <th className="py-3 px-4 w-[150px] text-center">Tình trạng hiệu lực</th>
                    <th className="py-3 px-4 w-[150px] text-right">Giá trị</th>
                  </tr>
                </thead>
                <tbody>
                  {renewing.map(r => (
                    <tr key={r.contract.id} className="border-b border-[var(--border)] last:border-0">
                      <td className="py-3 px-4">
                        <button type="button" onClick={() => openContract(r.contract.id)} title="Xem chi tiết hợp đồng trên tab Lịch"
                          className="font-mono text-xs font-bold text-accent hover:underline text-left">{r.contract.contract_no}</button>
                      </td>
                      <td className="py-3 px-4">
                        <span className="block font-semibold text-ink truncate">{r.customerName}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                          {r.customerCode && <span className="text-[11px] font-bold text-soft">{r.customerCode}</span>}
                          <ZoneTag name={r.zoneName} code={r.zoneCode} />
                          <StationTags codes={r.stationCodes} />
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums text-soft">{dateVN(r.contract.effective_to)}</td>
                      {/* Nhãn HIỆU LỰC: luôn có chữ "hiệu lực" + biểu tượng lịch,
                          để không lẫn với nhãn QUÁ HẠN THANH TOÁN (biểu tượng ví). */}
                      <td className="py-3 px-4 text-center">
                        <span className={VALIDITY_BADGE[contractValidity(r.contract.effective_to, today)]}>
                          <CalendarX2 className="w-3 h-3" />
                          {validityText(r.contract.effective_to, today)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-ink">
                        {money(r.contract.value_total)}đ
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Panel>

      <ContractSheet row={rows.find(r => r.contract.id === sheetId) || null} onClose={() => setSheetId(null)} />
    </div>
  );
}
