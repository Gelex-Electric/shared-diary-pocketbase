/**
 * Khung cảnh báo "tối thiểu 4 kíp trực đội" — hiện ở đầu trang Sổ nhật ký vận hành, MỌI tab
 * (user chốt 02/12/2026). Đọc số người `Electric_shift` của các KCN đang xem; chỉ hiện KCN dưới
 * `MIN_CREWS_LEGAL` kíp. Trạng thái theo tháng hiện tại: trước 01/2027 = nhắc trước (vàng);
 * từ 01/2027 = đã chặn phân ca + lưu lịch (đỏ). Tự cập nhật khi thêm/xoá nhân sự (realtime).
 */
import { useEffect, useState, useCallback } from 'react';
import { AlertTriangle } from 'lucide-react';
import { pb, AREAS } from '../lib/pocketbase';
import { useUserAreas } from '../lib/scope';
import {
  MIN_CREWS_LEGAL, MAX_WEEK_HOURS, MAX_MONTH_HOURS, CREW_RULE_FROM_LABEL, crewRuleActive,
} from '../lib/dutyRotation';

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export default function CrewRuleAlert() {
  const userAreas = useUserAreas();
  const areas = userAreas.length > 0 ? userAreas : AREAS;
  const [counts, setCounts] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      const rows = await pb.collection('Electric_shift').getFullList<{ area: string }>({ fields: 'area', requestKey: null });
      const c: Record<string, number> = {};
      for (const r of rows) c[r.area] = (c[r.area] ?? 0) + 1;
      setCounts(c);
    } catch { /* không đọc được — không hiện cảnh báo */ }
  }, []);

  useEffect(() => {
    load();
    let unsub: (() => void) | undefined;
    pb.collection('Electric_shift').subscribe('*', () => { load(); })
      .then(fn => { unsub = fn; })
      .catch(() => {});
    return () => { if (unsub) unsub(); };
  }, [load]);

  const active = crewRuleActive(thisMonth());
  // Tài khoản Vận hành: xét KCN của mình (0 người cũng báo); Văn phòng: chỉ KCN đã có nhân sự
  const lacking = areas
    .filter(area => userAreas.length > 0 || area in counts)
    .map(area => ({ area, n: counts[area] ?? 0 }))
    .filter(x => Math.floor(x.n / 2) < MIN_CREWS_LEGAL);
  if (!Object.keys(counts).length || !lacking.length) return null;

  return (
    <div className={`vl-alert ${active ? 'vl-alert-light-danger' : 'vl-alert-light-warning'} flex items-start gap-2`}>
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
      <div className="text-sm space-y-1">
        <div>
          <b>{active ? `Chưa đủ ${MIN_CREWS_LEGAL} kíp trực đội` : `Từ ${CREW_RULE_FROM_LABEL} bắt buộc tối thiểu ${MIN_CREWS_LEGAL} kíp trực đội (${MIN_CREWS_LEGAL * 2} người)`}</b>
          {' '}— để mỗi người không vượt {MAX_WEEK_HOURS} giờ/tuần (BLLĐ 2019) và {MAX_MONTH_HOURS} giờ/tháng (TT 75/2026/TT-BCT).
        </div>
        <ul className="list-disc pl-5">
          {lacking.map(({ area, n }) => (
            <li key={area}>
              <b>{area}</b>: {n} người ({Math.floor(n / 2)} kíp) — cần bổ sung {MIN_CREWS_LEGAL * 2 - n} người ở tab "Quản lý nhân sự trực".
            </li>
          ))}
        </ul>
        <div className="font-semibold">
          {active
            ? 'Không phân ca và không lưu được lịch trực tháng, nên chưa nhập được nhật ký ca, cho tới khi đủ kíp.'
            : `Nếu chưa đủ trước ${CREW_RULE_FROM_LABEL}: không phân ca, không lưu được lịch trực tháng và không nhập được nhật ký ca từ tháng 01/2027.`}
        </div>
      </div>
    </div>
  );
}
