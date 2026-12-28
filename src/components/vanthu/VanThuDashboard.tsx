/**
 * Khung màn hình NHÓM VĂN THƯ (`users.nhom = van_thu`, user chốt 24/12/2026 —
 * plan `2026-12-22-van-thu-cap-so-van-ban.md`): Cấp số · Sổ văn bản đi. Không có màn nào của vận hành.
 *
 * Sidebar + thanh trên chép bố cục `material/MaterialDashboard.tsx` (gốc: `business/BusinessDashboard.tsx`),
 * menu phẳng vì chỉ có hai mục. Sửa khung thì sửa cả các bản kia.
 */
import { useState } from 'react';
import { pb } from '../../lib/pocketbase';
import { LogOut, X, Menu, Stamp, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import CapSoPage from './CapSoPage';
import SoVanBanPage from './SoVanBanPage';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import ThemeToggle from '../ui/ThemeToggle';
import { GROUP_LABEL } from '../../lib/userGroup';

type Tab = 'cap-so' | 'so-van-ban';
const NAV: { id: Tab; label: string; icon: typeof Stamp }[] = [
  { id: 'cap-so', label: 'Cấp số văn bản', icon: Stamp },
  { id: 'so-van-ban', label: 'Sổ văn bản đi', icon: BookOpen },
];

export default function VanThuDashboard() {
  const [topTab, setTopTab] = useState<Tab>('cap-so');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const handleLogout = () => { pb.authStore.clear(); window.location.reload(); };

  const userName    = pb.authStore.model?.name || 'Người dùng';
  const userInitial = userName[0] || 'U';

  const SidebarNav = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="flex flex-col h-full overflow-y-auto">

      {/* Logo */}
      <div className="px-8 pt-8 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-accent flex items-center justify-center shrink-0">
            <Stamp className="w-5 h-5 text-[var(--on-accent)]" />
          </div>
          <div className="leading-tight">
            <p className="text-[0.7rem] font-semibold text-faint uppercase tracking-wider">{GROUP_LABEL.van_thu}</p>
            <p className="text-[0.95rem] font-bold text-accent leading-snug">Phần mềm hệ thống GETC</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 mt-4">
        <p className="vl-section-title">Menu chính</p>
        <ul className="list-none px-0 mt-2">
          {NAV.map(({ id, label, icon: Icon }) => (
            <li key={id} className="relative mt-1">
              <button
                id={`nav-${id}`}
                onClick={() => { setTopTab(id); onNavigate?.(); }}
                className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                  topTab === id ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="flex-1 text-left">{label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );

  /* ===================== RENDER ===================== */
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--vl-bg)' }}>

      {/* ---- SIDEBAR (mobile overlay) ---- */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }}
            transition={{ type: 'spring', damping: 26, stiffness: 200 }}
            className="fixed top-0 left-0 z-50 h-screen bg-surface lg:hidden"
            style={{ width: 260, borderRight: '1px solid var(--border)' }}
          >
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="absolute top-2 right-2 p-2 rounded-lg hover:bg-subtle transition-colors text-soft"
            >
              <X className="w-4 h-4" />
            </button>
            <SidebarNav onNavigate={() => setIsSidebarOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      <aside
        className="hidden lg:block fixed top-0 left-0 h-screen bg-surface z-30"
        style={{ width: 260, borderRight: '1px solid var(--border)' }}
      >
        <SidebarNav />
      </aside>

      {/* ---- MAIN ---- */}
      <div className="lg:ml-[260px] flex flex-col min-h-screen">

        <nav
          className="sticky top-0 z-20 bg-surface flex items-center px-4 md:px-6 gap-3"
          style={{ height: 70, borderBottom: '1px solid var(--border)' }}
        >
          <button
            onClick={() => setIsSidebarOpen(true)}
            className="lg:hidden p-2 rounded-lg hover:bg-subtle transition-colors text-soft"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex-1 min-w-0">
            <h2 className="text-[1.1rem] font-bold text-ink leading-tight truncate">
              {NAV.find(n => n.id === topTab)?.label}
            </h2>
            <p className="text-[11px] font-semibold text-faint uppercase tracking-wider leading-tight hidden sm:block">
              Văn thư GETC, GETCHY, Công đoàn GETC
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <ThemeToggle />

            <div className="w-px h-6 bg-[var(--border)] mx-1" />

            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center text-[var(--on-accent)] text-[13px] font-bold shrink-0">
                {userInitial}
              </div>
              <span className="hidden md:block text-[13px] font-semibold text-dim max-w-[200px] truncate">
                {userName}
              </span>
            </div>

            <button
              onClick={handleLogout}
              className="p-2 rounded-full hover:bg-[var(--danger-soft)] transition-colors text-bad"
              title="Đăng xuất"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </nav>

        <div className="flex-1 px-4 py-6 md:px-6 md:py-8">
          <section>
            {/* Cấp số luôn giữ sẵn để sang xem sổ rồi quay lại không mất phần đang nhập. */}
            <div className={topTab === 'cap-so' ? '' : 'hidden'}><ErrorBoundary><CapSoPage active={topTab === 'cap-so'} /></ErrorBoundary></div>
            {topTab === 'so-van-ban' && <ErrorBoundary><SoVanBanPage /></ErrorBoundary>}
          </section>
        </div>

        <footer className="px-6 py-4">
          <div className="flex justify-end text-[.8rem]" style={{ color: 'var(--vl-light)' }}>
            <p>2026 © GETC</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
