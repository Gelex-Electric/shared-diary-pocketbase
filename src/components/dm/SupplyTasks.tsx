/**
 * VIỆC CẦN LÀM — luồng cấp vật tư (đợt 4, 26/10/2026). MỘT màn nhận prop
 * `group` (nguyên tắc 17), không chép theo nhóm:
 *   - kinh_doanh: điểm đo mới chưa khai nhu cầu vật tư.
 *   - vat_tu    : điểm đo thiếu vật tư, đơn mua trễ, TI chưa khai hình dạng.
 *   - van_hanh  : chính là màn Chờ treo (`HangPoints`).
 * Thanh số liệu trên cùng cho mọi nhóm thấy cả luồng đang dồn ở bước nào.
 */
import { ClipboardList, PackageSearch, Wrench, CheckCircle2, ArrowRight } from 'lucide-react';
import { StatTile } from '../ui/dashboard';
import HangPoints from './HangPoints';
import { openBorrowsByPoint, type SupplyTasks as Tasks } from '../../lib/dm/supply';
import type { CatalogData } from '../../lib/dm/repo';
import type { Point } from '../../lib/dm/types';
import type { UserGroup } from '../../lib/userGroup';

export default function SupplyTasks({ group, tasks, data, onNavigate, onChanged }: {
  group: Exclude<UserGroup, 'van_thu'>;
  tasks: Tasks | null;
  data: CatalogData | null;
  /** Mở màn xử lý (mã tab của dashboard đang chứa màn này). */
  onNavigate?: (tab: string) => void;
  onChanged?: () => void;
}) {
  // Điểm đo hai phần (27/10/2026): việc của KD + VH là phần TREO THÁO.
  if (group === 'van_hanh') return <HangPoints scope="doi" onChanged={onChanged} />;

  const borrowed = openBorrowsByPoint(data?.borrows ?? []);
  const t = tasks;
  const go = (tab: string, label: string) => onNavigate && (
    <button className="vl-btn vl-btn-sm vl-btn-outline-primary flex items-center gap-1.5" onClick={() => onNavigate(tab)}>
      {label} <ArrowRight className="h-4 w-4" />
    </button>
  );

  return (
    <div className="space-y-6">
      <div>
        {/* Kinh Doanh: mục "Treo tháo" trong Quản lý vật tư thiết bị điện (27/10/2026). */}
        <h2 className="text-2xl font-bold text-ink">{group === 'kinh_doanh' ? 'Treo tháo' : 'Việc cần làm'}</h2>
        <p className="mt-1 text-sm text-soft">
          Kinh Doanh khai nhu cầu → Vật Tư gắn vật tư dự kiến → Kinh Doanh, Vận Hành ghi treo tháo
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile label="Chưa khai nhu cầu" value={t?.chuaKhai.length ?? '…'} icon={ClipboardList}
          tone={t?.chuaKhai.length ? 'warn' : 'neutral'} loading={!t} sub="Kinh Doanh" />
        <StatTile label="Thiếu vật tư" value={t?.thieu.length ?? '…'} icon={PackageSearch}
          tone={t?.thieu.length ? 'warn' : 'neutral'} loading={!t} sub="Vật Tư (kể cả treo bổ sung)" />
        <StatTile label="Chờ treo" value={t?.coTheTreo.length ?? '…'} icon={Wrench} tone="neutral"
          loading={!t} sub={t ? `Kinh Doanh + Vận Hành · ${t.choTreo.length} điểm đã đủ vật tư` : 'Kinh Doanh + Vận Hành'} />
      </div>

      {t && group === 'kinh_doanh' && (<>
        <PointList title={`Điểm đo chưa khai nhu cầu (${t.chuaKhai.length})`} points={t.chuaKhai}
          hint="Mở Quản lý chung → Điểm đo, sửa điểm đo và khai khối “Nhu cầu vật tư” (nút “Điền theo HSN”)."
          action={go('dm-catalog', 'Mở Quản lý chung')} empty="Mọi điểm đo mới đã khai nhu cầu." />
        <HangPoints scope="vanphong" onChanged={onChanged} />
      </>)}

      {t && group === 'vat_tu' && (<>
        <PointList title={`Điểm đo thiếu vật tư (${t.thieu.length})`} points={t.thieu} borrowed={borrowed}
          hint="Gắn số No dự kiến từ kho hoặc mượn của điểm đo khác."
          action={go('supply-alloc', 'Gắn vật tư dự kiến')} empty="Không có điểm đo nào thiếu vật tư." />
        {t.tiNoShape > 0 && (
          <div className="vl-alert vl-alert-light-warning flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span><b>{t.tiNoShape}</b> TI chưa khai hình dạng (tròn/vuông) — khai dần ở Kho vật tư (lọc TI → “Chưa rõ hình dạng”).</span>
            {go('dm-catalog', 'Mở Kho vật tư')}
          </div>
        )}
      </>)}
    </div>
  );
}

function PointList({ title, points, hint, action, empty, borrowed }: {
  title: string; points: Point[]; hint: string; action?: React.ReactNode; empty: string;
  borrowed?: Map<string, number>;
}) {
  // Không còn việc ⇒ thu về một dòng, nhường chỗ cho phần bên dưới (user yêu cầu 04/11/2026).
  if (points.length === 0) {
    return (
      <div className="vl-card flex items-center gap-2 px-5 py-3 text-sm font-medium text-soft">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-good" /> {empty}
      </div>
    );
  }
  return (
    <div className="vl-card space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold text-ink">{title}</p>
          <p className="text-[12px] text-soft">{hint}</p>
        </div>
        {action}
      </div>
      <div className="flex flex-wrap gap-2">
        {points.map(p => (
          <span key={p.id} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-subtle px-2.5 py-1.5 text-[12px]">
            <span className="font-mono font-semibold text-ink">{p.code}</span>
            {(borrowed?.get(p.id) ?? 0) > 0 && <span className="vl-badge-primary">bị mượn</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
