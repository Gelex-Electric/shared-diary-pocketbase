/**
 * Hỏi lại trước khi đóng một form đang nhập dở (22/12/2026). Trước đây bấm ra ngoài nền mờ,
 * nút × hay Hủy là đóng ngay, mất hết dữ liệu vừa gõ.
 *
 * Nhận biết "đã nhập" theo THAO TÁC của người dùng (gõ, dán, bấm nút/chọn mục), không so giá trị:
 * nhiều form tự điền sau khi mở (nhân sự theo lịch, mã trạm…), so giá trị sẽ hỏi oan.
 * Sự kiện React đi theo cây component nên bắt được cả danh sách chọn/lịch nằm trong portal.
 *
 * Cách dùng: rải `track` lên khối chứa các ô nhập, dùng `requestClose` cho nền mờ / × / Hủy,
 * và đặt `dialog` cạnh form. Lưu xong thì gọi thẳng hàm đóng, không qua `requestClose`.
 */
import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import { useConfirm } from './ConfirmDialog';

export function useDiscardGuard(open: boolean, onClose: () => void) {
  const dirty = useRef(false);
  const { confirm, dialog } = useConfirm();

  useEffect(() => { if (open) dirty.current = false; }, [open]);

  const requestClose = useCallback(async () => {
    if (dirty.current) {
      const ok = await confirm({
        title: 'Đóng mà không lưu?',
        message: 'Nội dung vừa nhập chưa được lưu và sẽ mất nếu đóng.',
        confirmLabel: 'Đóng, không lưu', cancelLabel: 'Nhập tiếp', variant: 'warning',
      });
      if (!ok) return;
    }
    onClose();
  }, [confirm, onClose]);

  const mark = () => { dirty.current = true; };
  const track = {
    onInputCapture: mark,
    onPasteCapture: mark,
    onClickCapture: (e: MouseEvent) => { if ((e.target as Element).closest('button')) mark(); },
  };

  return { track, requestClose, dialog };
}
