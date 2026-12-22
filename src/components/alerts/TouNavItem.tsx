import { motion, type Variants } from 'motion/react';

/**
 * Dòng "Cài đặt khung giờ công tơ" trong sub-side Cảnh báo — dùng chung cho
 * sidebar Vận Hành và Kinh Doanh, cùng kiểu với các nhóm `ALERT_KINDS`.
 *
 * Số đỏ = công tơ KHÁCH HÀNG còn khung cũ. Đầu nguồn chỉ nhắc nhẹ nên không
 * tính, và mục này cũng không cộng vào badge tổng của "Cảnh báo" (không phải
 * bản ghi trong collection `alerts`).
 */
export function TouNavItem({ active, count, onClick, variants }: {
  active: boolean;
  count: number;
  onClick: () => void;
  /** Vận Hành có hiệu ứng từng mục; Kinh Doanh không truyền. */
  variants?: Variants;
}) {
  return (
    <motion.li variants={variants}>
      <button
        id="nav-alert-tou"
        onClick={onClick}
        className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
          active ? 'text-accent' : 'text-soft hover:text-dim'
        }`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
        <span className="flex-1">Cài đặt khung giờ công tơ</span>
        {count > 0 && <span className="shrink-0 text-[11px] font-black text-[#ff5b5c]">{count}</span>}
      </button>
    </motion.li>
  );
}
