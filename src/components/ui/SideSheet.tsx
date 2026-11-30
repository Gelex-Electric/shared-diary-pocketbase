/**
 * Panel trượt từ cạnh phải — xem chi tiết một bản ghi mà KHÔNG rời danh sách.
 *
 * Thêm 30/11/2026 cho module QLVH (mục 2.4 plan, user chọn ở Q3), đặt ở `ui/`
 * để màn khác dùng lại (nguyên tắc 16). Cùng ngôn ngữ chuyển động với
 * `ConfirmDialog` (nền mờ) và drawer của `DataTree` (tween 0,25s).
 *
 * - Bấm nền mờ, nút ×, hoặc phím Esc để đóng.
 * - Màn nhỏ: chiếm toàn bề ngang; màn lớn: rộng `width` (mặc định 640px).
 * - Nội dung tự cuộn; `footer` dính đáy cho các nút thao tác.
 */

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

export function SideSheet({
  open, onClose, title, subtitle, headerExtra, footer, children, width = 640,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Dải nhỏ dưới tiêu đề (nhãn trạng thái…). */
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[150] flex justify-end"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
          <motion.aside
            role="dialog" aria-modal="true"
            className="relative h-full w-full bg-surface shadow-2xl flex flex-col border-l border-[var(--border)]"
            style={{ maxWidth: width }}
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.25, ease: 'easeOut' }}
          >
            <header className="px-5 py-4 border-b border-[var(--border)] flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-bold text-ink leading-snug">{title}</div>
                {subtitle && <div className="text-xs text-faint mt-0.5">{subtitle}</div>}
                {headerExtra && <div className="mt-2 flex items-center gap-1.5 flex-wrap">{headerExtra}</div>}
              </div>
              <button type="button" onClick={onClose} aria-label="Đóng"
                className="p-1.5 rounded-full text-faint hover:bg-subtle hover:text-dim transition-colors">
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto">{children}</div>

            {footer && (
              <footer className="px-5 py-3 border-t border-[var(--border)] flex items-center justify-end gap-2">
                {footer}
              </footer>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
