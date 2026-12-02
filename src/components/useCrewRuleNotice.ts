/**
 * Thông báo trong chuông (khối Vận hành) về quy định tối thiểu 4 kíp trực đội.
 *
 * Thông báo CỤC BỘ (`setLocalNotification`, không ghi PocketBase): suy từ số nhân sự
 * `Electric_shift` của KCN tài khoản đang đăng nhập.
 *  - Trước 01/01/2027: báo trước cho mọi KCN (đủ kíp thì chỉ thông tin, thiếu kíp thì nêu số người cần bổ sung).
 *  - Từ 01/01/2027: chỉ báo KCN còn dưới 4 kíp (tab "Tạo ca trực tháng" không phân ca tự động được).
 * `created` cố định theo mốc để đã đọc rồi thì không hiện lại "chưa đọc".
 */
import { useEffect } from 'react';
import { pb } from '../lib/pocketbase';
import { useUserAreas } from '../lib/scope';
import { setLocalNotification, clearLocalNotification } from './ui/NotificationBell';
import { MIN_CREWS_LEGAL, CREW_RULE_FROM, CREW_RULE_FROM_LABEL, crewRuleActive, MAX_WEEK_HOURS, MAX_MONTH_HOURS } from '../lib/dutyRotation';

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export function useCrewRuleNotice() {
  const areas = useUserAreas();
  const key = areas.join('|');
  useEffect(() => {
    if (!areas.length) return;
    let alive = true;
    const active = crewRuleActive(thisMonth());
    for (const area of areas) {
      const id = `crew-rule-${area}`;
      pb.collection('Electric_shift').getList(1, 1, { filter: pb.filter('area = {:a}', { a: area }), requestKey: null })
        .then(res => {
          if (!alive) return;
          const n = res.totalItems;
          const K = Math.floor(n / 2);
          const lack = K < MIN_CREWS_LEGAL;
          const need = Math.max(0, MIN_CREWS_LEGAL * 2 - n);
          if (active && !lack) { clearLocalNotification(id); return; }
          const rule = `bắt buộc tối thiểu ${MIN_CREWS_LEGAL} kíp trực đội (${MIN_CREWS_LEGAL * 2} người) để mỗi người không vượt ${MAX_WEEK_HOURS} giờ/tuần (BLLĐ 2019) và ${MAX_MONTH_HOURS} giờ/tháng (TT 75/2026/TT-BCT)`;
          setLocalNotification({
            id,
            type: 'info',
            title: active ? `${area}: chưa đủ ${MIN_CREWS_LEGAL} kíp trực` : `Từ ${CREW_RULE_FROM_LABEL} áp dụng tối thiểu ${MIN_CREWS_LEGAL} kíp trực`,
            message: active
              ? `${area} có ${n} người trực đội (${K} kíp). Đã áp dụng ${rule}: tab "Tạo ca trực tháng" không phân ca và không lưu được lịch, sổ nhật ký chưa nhập được ca. Cần bổ sung ${need} người ở "Quản lý nhân sự trực".`
              : `Từ lịch trực tháng ${CREW_RULE_FROM.slice(5)}/${CREW_RULE_FROM.slice(0, 4)}, app áp dụng ${rule}. `
                + (lack
                  ? `${area} hiện có ${n} người (${K} kíp) — cần bổ sung ${need} người trước ${CREW_RULE_FROM_LABEL}, nếu không sẽ không lập được lịch trực từ tháng 01/2027.`
                  : `${area} hiện có ${n} người (${K} kíp) — đã đáp ứng.`),
            created: active ? `${CREW_RULE_FROM}-01 00:00:00` : '2026-12-02 00:00:00',
          });
        })
        .catch(() => { /* không đọc được nhân sự — bỏ qua, không làm vỡ giao diện */ });
    }
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
