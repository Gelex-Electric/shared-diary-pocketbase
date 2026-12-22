/**
 * Lớp chặn lỗi hiển thị (22/12/2026). Không có nó, một giá trị lạ trong dữ liệu (vd trạng thái điểm đo
 * ngoài danh sách) làm React gỡ cả cây ⇒ TRẮNG toàn trang, mất luôn menu.
 *
 * Đặt hai tầng: quanh nội dung từng màn ở 3 dashboard (menu vẫn dùng được, đổi màn là hết lỗi nhờ
 * `key={topTab}`) và quanh cả `<App>` ở `main.tsx` cho phần còn lại.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { EmptyState } from './dashboard';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="vl-card pb-10 text-center">
        <EmptyState icon={AlertTriangle} title="Màn này đang gặp lỗi, chưa hiển thị được"
          hint="Các màn khác vẫn dùng bình thường. Thử tải lại trang; nếu vẫn lỗi, chụp màn này gửi người phụ trách app." />
        <p className="mx-auto mb-4 max-w-xl break-words px-6 font-mono text-[11px] text-soft">{error.message}</p>
        <button type="button" className="vl-btn vl-btn-primary inline-flex items-center gap-2"
          onClick={() => window.location.reload()}>
          <RefreshCw className="h-4 w-4" /> Tải lại trang
        </button>
      </div>
    );
  }
}
