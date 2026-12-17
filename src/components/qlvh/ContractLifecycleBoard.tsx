/**
 * Bảng hợp đồng THU GỌN của một khách hàng — chia cột theo vòng đời pháp lý.
 *
 * User yêu cầu 30/11/2026: mở thẻ khách ở Danh sách không bày đầy đủ bảng đợt
 * của mọi hợp đồng nữa, mà thu gọn như mẫu shadcn "Contract Lifecycle Kanban"
 * (https://www.shadcn.io/blocks/ark/kanban-contract-lifecycle): mỗi cột một
 * giai đoạn, đầu cột "số HĐ · tổng giá trị", mỗi hợp đồng một thẻ nhỏ gồm tên,
 * giá trị và "còn N ngày". Chỉ lấy Ý TƯỞNG bố cục, dựng bằng lớp/badge sẵn có.
 *
 * Chỉnh theo góp ý user cùng ngày:
 *   - MÀU phân biệt hiệu lực / hết hiệu lực: chấm + nền đầu cột đặc màu, mỗi thẻ
 *     có vạch trái theo tình trạng (xanh còn hiệu lực · vàng sắp hết · đỏ đã hết
 *     · xám đã thanh lý).
 *   - BỎ hẳn "Dự thảo" (user 30/11/2026), thay bằng cột "Văn bản đi kèm":
 *     #1 Đề nghị thanh toán (tự điền + tải Word, xem DnttSheet).
 *   - Bấm thẻ ⇒ nơi gọi mở PANEL TRƯỢT chi tiết (không kéo dài thẻ khách).
 */

import { CalendarX2, CheckCircle2, ChevronRight, Download, FileText, Send, Wallet } from 'lucide-react';
import { StationTags } from './StationTags';
import { money } from '../../lib/format';
import {
  CONTRACT_STATUS_LABEL, STATUS_BADGE, STATUS_LABEL,
  bbntSent, contractValidity, dayOf, daysBetween, dnttSent, isDraft, paymentStatus, todayStr, withVat,
  type ContractStatus, type ContractWithSchedule, type PaymentStatus,
} from '../../lib/qlvh';

/** Màu đặc theo biến chủ đề — dùng cho chấm, vạch trái, nền nhạt đầu cột. */
const TONE = {
  success: { solid: 'var(--success)', soft: 'var(--success-soft)' },
  warning: { solid: 'var(--warning)', soft: 'var(--warning-soft)' },
  danger:  { solid: 'var(--danger)',  soft: 'var(--danger-soft)' },
  info:    { solid: 'var(--info)',    soft: 'var(--info-soft)' },
  /* Đã thanh lý: xám "đèn tắt" — cùng màu với đèn trạng thái OFF của app. */
  neutral: { solid: 'var(--lamp-off)', soft: 'transparent' },
} as const;
type Tone = keyof typeof TONE;

/** Cột hợp đồng theo trạng thái pháp lý. Dự thảo / tạm dừng chỉ hiện khi có bản ghi. */
const CONTRACT_COLUMNS: { status: ContractStatus; tone: Tone; always: boolean }[] = [
  { status: 'dang_hieu_luc', tone: 'success', always: true },
  { status: 'tam_dung',      tone: 'warning', always: false },
  { status: 'da_thanh_ly',   tone: 'neutral', always: true },
];

const SEVERITY: PaymentStatus[] = ['qua_han', 'thu_thieu', 'sap_den_han', 'chua_den_han', 'da_thu'];

/** Tình trạng hiệu lực của một thẻ → chữ + màu vạch trái. */
function life(row: ContractWithSchedule, today: string): { text: string; tone: Tone } {
  const c = row.contract;
  const to = dayOf(c.effective_to);
  const vn = to ? `${to.slice(8)}/${to.slice(5, 7)}/${to.slice(0, 4)}` : '';
  if (c.status_manual === 'da_thanh_ly') return { text: to ? `Kết thúc ${vn}` : 'Đã thanh lý', tone: 'neutral' };
  if (isDraft(c)) return { text: 'Dự thảo', tone: 'info' };
  if (!to) return { text: 'Chưa ghi hạn', tone: 'success' };
  const left = daysBetween(today, to);
  if (left < 0) return { text: `Hết hiệu lực ${-left} ngày`, tone: 'danger' };
  return contractValidity(to, today) === 'sap_het_hieu_luc'
    ? { text: `Sắp hết · còn ${left} ngày`, tone: 'warning' }
    : { text: `Còn hiệu lực · ${left} ngày`, tone: 'success' };
}

function ColumnHeader({ tone, label, right }: { tone: Tone; label: string; right?: string }) {
  return (
    <header className="flex items-center gap-2 px-3 py-2 border-b border-[var(--border)] rounded-t-lg"
      style={{ backgroundColor: TONE[tone].soft }}>
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: TONE[tone].solid }} />
      <span className="text-xs font-bold" style={{ color: tone === 'neutral' ? undefined : TONE[tone].solid }}>{label}</span>
      {right && <span className="ml-auto text-[11px] text-faint tabular-nums">{right}</span>}
    </header>
  );
}

/** Loại văn bản đi kèm. Thêm loại mới: thêm vào đây + xử lý ở nơi gọi. */
export type AttachedDocKind = 'dntt' | 'bbnt';

/** Đánh dấu đã gửi (qlvh_sent, user 17/12/2026) — MỖI ĐỢT một ĐNTT + một BBNT:
 *  `waiting` = đợt đã gửi ĐNTT mà chưa thu (chờ thanh toán); `bbntTodo` = đợt đã tới hạn mà chưa gửi BBNT. */
function sentInfo(r: ContractWithSchedule, today: string) {
  const waiting = r.payments.filter(p => paymentStatus(p, today) !== 'da_thu' && dnttSent(r, p.id)).length;
  const due = r.payments.filter(p => dayOf(p.due_date) && dayOf(p.due_date) <= today);
  const bbntTodo = due.filter(p => !bbntSent(r, p.id)).length;
  return { waiting, bbntDue: due.length, bbntTodo };
}


/** Đợt mà ô tích trên thẻ Văn bản đi kèm áp vào (user 17/12/2026 — thẻ là của cả khách nên chọn
 *  đợt "cần xử lý" tiếp theo, HĐ đang hiệu lực trước):
 *   ĐNTT: đợt chưa thu sớm nhất; thu hết thì đợt có hạn gần nhất đã qua.
 *   BBNT: đợt đã tới hạn GẦN NHẤT (đợt hiện hành) — cố định, tích xong không nhảy sang đợt khác;
 *         đợt cũ chưa gửi thì đánh dấu trong panel BBNT. */
const vnD = (d?: string) => { const x = dayOf(d); if (!x) return '—'; const [y, m, dd] = x.split('-'); return `${dd}/${m}/${y}`; };
function docTarget(rows: ContractWithSchedule[], kind: AttachedDocKind, today: string) {
  const all = rows.filter(r => !isDraft(r.contract))
    .flatMap(r => r.payments.filter(p => dayOf(p.due_date)).map(p => ({ r, p, d: dayOf(p.due_date) })))
    .sort((a, b) => Number(a.r.contract.status_manual === 'da_thanh_ly') - Number(b.r.contract.status_manual === 'da_thanh_ly')
      || a.d.localeCompare(b.d));
  const live = (x: { r: ContractWithSchedule }) => Number(x.r.contract.status_manual === 'da_thanh_ly');
  const past = all.filter(x => x.d <= today).sort((a, b) => live(a) - live(b) || b.d.localeCompare(a.d));
  if (kind === 'dntt') return all.find(x => paymentStatus(x.p, today) !== 'da_thu') || past[0];
  return past[0];
}

const DOCS: { kind: AttachedDocKind; label: string; hint: string; usable: (r: ContractWithSchedule) => boolean; why: string }[] = [
  { kind: 'dntt', label: 'Đề nghị thanh toán', hint: 'Tự điền theo đợt · tải Word (mẫu GETC/GETCHY)',
    usable: r => r.payments.length > 0, why: 'Khách chưa có hợp đồng nào có đợt thanh toán' },
  /* #2 (02/12/2026): biên bản nghiệm thu theo kỳ 12 tháng — xem lib/qlvhBbnt. */
  { kind: 'bbnt', label: 'Biên bản nghiệm thu', hint: 'Khối lượng hoàn thành theo kỳ 12 tháng · tải Word',
    usable: r => Boolean(r.contract.effective_from && r.contract.effective_to), why: 'Khách chưa có hợp đồng nào ghi đủ ngày hiệu lực' },
];

export function ContractLifecycleBoard({
  rows, selectedId, onSelect, onOpenDocument, onToggleSent,
}: {
  rows: ContractWithSchedule[];
  selectedId: string | null;
  onSelect: (contractId: string) => void;
  onOpenDocument?: (kind: AttachedDocKind) => void;
  /** Ô tích "đã gửi" cạnh nút tải trên thẻ văn bản — áp cho đợt docTarget (user 17/12/2026). */
  onToggleSent?: (row: ContractWithSchedule, kind: AttachedDocKind, paymentId: string, on: boolean) => void;
}) {
  const today = todayStr();
  const cols = CONTRACT_COLUMNS.filter(col => col.always || rows.some(r => r.contract.status_manual === col.status));
  const n = cols.length + 1;   // + cột Văn bản đi kèm

  return (
    <div className={`grid grid-cols-1 gap-3 p-4 bg-subtle/30 ${n >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
      {/* Cột VĂN BẢN ĐI KÈM — thay cho cột Dự thảo (user 30/11/2026). Văn bản #1:
          Đề nghị thanh toán, #2 Biên bản nghiệm thu (tự điền + tải Word). Thêm loại: bổ sung DOCS. */}
      <section className="rounded-lg border border-[var(--border)] bg-surface/60 flex flex-col min-w-0">
        <ColumnHeader tone="info" label="Văn bản đi kèm" right={`${DOCS.length}`} />
        <div className="p-2 space-y-2 flex-1">
          {DOCS.map(d => {
            const can = Boolean(onOpenDocument) && rows.some(d.usable);
            const live = rows.filter(r => !isDraft(r.contract)).map(r => sentInfo(r, today));
            const waiting = live.reduce((t, x) => t + x.waiting, 0);
            const todo = live.reduce((t, x) => t + x.bbntTodo, 0);
            const note = d.kind === 'dntt'
              ? (waiting > 0 ? { text: `${waiting} đợt đã gửi · chờ thanh toán`, cls: 'text-accent' } : null)
              : (todo > 0 ? { text: `${todo} đợt đã tới hạn chưa gửi biên bản`, cls: 'text-[var(--warning)]' }
                : live.some(x => x.bbntDue > 0) ? { text: 'Các đợt tới hạn đã gửi biên bản', cls: 'text-[var(--success)]' } : null);
            const tg = onToggleSent ? docTarget(rows, d.kind, today) : undefined;
            const on = tg ? (d.kind === 'dntt' ? dnttSent(tg.r, tg.p.id) : bbntSent(tg.r, tg.p.id)) : false;
            const tgText = tg ? `${rows.length > 1 ? `${tg.r.contract.contract_no} · ` : ''}Đợt ${tg.p.seq} (hạn ${vnD(tg.p.due_date)})` : '';
            return (
              <div key={d.kind} style={{ borderLeft: `4px solid ${TONE.info.solid}` }}
                className={`w-full rounded-md border border-[var(--border)] bg-surface hover:shadow-md transition-shadow flex items-start gap-2 pr-3 ${can ? '' : 'opacity-50'}`}>
                <button type="button" disabled={!can} onClick={() => onOpenDocument?.(d.kind)}
                  title={can ? undefined : d.why}
                  className="flex-1 min-w-0 text-left flex items-start gap-2 pl-3 py-2.5 disabled:cursor-not-allowed">
                  <FileText className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-bold text-ink">{d.label}</span>
                    <span className="block text-[11px] text-faint mt-0.5">{d.hint}</span>
                    {note && <span className={`block text-[11px] font-semibold mt-1 ${note.cls}`}>{note.text}</span>}
                  </span>
                </button>
                {tg && (
                  <label className="shrink-0 mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-soft cursor-pointer"
                    title={`Đã gửi ${d.label.toLowerCase()} — ${tgText}`}>
                    <input type="checkbox" checked={on} className="w-4 h-4 accent-[var(--accent)]"
                      onChange={e => onToggleSent!(tg.r, d.kind, tg.p.id, e.target.checked)} />
                    Đ{tg.p.seq}
                  </label>
                )}
                <button type="button" disabled={!can} onClick={() => onOpenDocument?.(d.kind)} aria-label={`Tải ${d.label}`}
                  className="shrink-0 mt-2.5 text-faint hover:text-accent disabled:cursor-not-allowed">
                  <Download className="w-4 h-4" />
                </button>
              </div>
            );
          })}

        </div>
      </section>

      {cols.map(col => {
        const list = rows.filter(r => (r.contract.status_manual || 'dang_hieu_luc') === col.status);
        const total = list.reduce((s, r) => s + (r.contract.value_total || 0), 0);
        return (
          <section key={col.status} className="rounded-lg border border-[var(--border)] bg-surface/60 flex flex-col min-w-0">
            <ColumnHeader tone={col.tone} label={CONTRACT_STATUS_LABEL[col.status]}
              right={`${list.length}${list.length > 0 ? ` · ${money(total)}đ` : ''}`} />

            <div className="p-2 space-y-2 flex-1">
              {list.length === 0 && (
                <p className="px-1 py-3 text-center text-[11px] text-faint">Không có hợp đồng</p>
              )}
              {list.map(row => {
                const c = row.contract;
                const sel = c.id === selectedId;
                const found = row.payments.map(p => paymentStatus(p, today));
                const worst = SEVERITY.find(s => found.includes(s));
                const lf = life(row, today);
                const remaining = withVat(row.totals.remaining, c.vat_rate || 0);
                const noSchedule = !isDraft(c) && row.payments.length === 0;
                const si = sentInfo(row, today);
                return (
                  <button key={c.id} type="button" onClick={() => onSelect(c.id)}
                    aria-pressed={sel}
                    style={{ borderLeft: `4px solid ${TONE[lf.tone].solid}` }}
                    className={`w-full text-left rounded-md border px-3 py-2.5 transition-shadow bg-surface hover:shadow-md ${
                      sel ? 'border-accent ring-2 ring-accent/30' : 'border-[var(--border)]'} ${
                      lf.tone === 'neutral' ? 'opacity-80' : ''}`}>
                    <span className="flex items-start gap-2">
                      <span className="flex-1 min-w-0">
                        <span className="block font-mono text-xs font-bold text-ink truncate">{c.contract_no}</span>
                        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-soft flex-wrap">
                          <span className="font-semibold text-ink tabular-nums">{money(c.value_total)}đ</span>
                          <span className="text-faint">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold"
                            style={{ color: lf.tone === 'neutral' ? undefined : TONE[lf.tone].solid }}>
                            {lf.tone === 'danger' && <CalendarX2 className="w-3 h-3" />}{lf.text}
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-faint shrink-0" />
                    </span>

                    {(row.stationCodes.length > 0 || worst || noSchedule || si.waiting > 0) && (
                      <span className="mt-2 flex items-center gap-1.5 flex-wrap">
                        {/* Thẻ hẹp: 1 mã trạm + "＋N" (đủ danh sách khi rê chuột). */}
                        <StationTags codes={row.stationCodes} max={1} />
                        {noSchedule ? (
                          <span className={STATUS_BADGE.sap_den_han}><Wallet className="w-3 h-3" />Chưa có lịch</span>
                        ) : worst && worst !== 'da_thu' ? (
                          <span className={STATUS_BADGE[worst]}>
                            <Wallet className="w-3 h-3" />{STATUS_LABEL[worst]}
                            {remaining > 0 && ` · còn ${money(remaining)}đ`}
                          </span>
                        ) : worst === 'da_thu' ? (
                          <span className={STATUS_BADGE.da_thu}><CheckCircle2 className="w-3 h-3" />Đã thu đủ</span>
                        ) : null}
                        {si.waiting > 0 && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded vl-badge-primary">
                            <Send className="w-3 h-3" />Chờ thanh toán{si.waiting > 1 ? ` · ${si.waiting} đợt` : ''}
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
