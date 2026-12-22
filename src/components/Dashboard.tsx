import { useState, useEffect } from 'react';
import { pb } from '../lib/pocketbase';
import {
  RefreshCw, LogOut, ClipboardList, X, Menu, ChevronDown,
  Activity, FileSignature, FileText, LayoutDashboard, Bell, ListTodo,
} from 'lucide-react';
import SupplyTasks from './dm/SupplyTasks';
import GeneralManagement, { POINT_TREE_LABEL } from './dm/GeneralManagement';
import WorkTasks from './tasks/WorkTasks';
import { useSupplyTasks } from './dm/useSupplyTasks';
import { NewUpdate } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import SummaryDashboard from './SummaryDashboard';
import HesReadingManager from './hes/HesReadingManager';
import VoltagePowerDashboard from './VoltagePowerDashboard';
import TransformerLossManager from './TransformerLossManager';
import { LOSS_DISABLED } from '../lib/transformerLoss';
import JournalManager from './JournalManager';
import PowerOutageManager from './PowerOutageManager';
import NewUpdateTour from './NewUpdateTour';
import SldPage from './sld/SldPage';
import BillConfirmManager from './business/BillConfirmManager';
import CustomerDebtManager, { type DebtFocus } from './business/CustomerDebtManager';
import QlvhPage from './qlvh/QlvhPage';
import NotificationBell from './ui/NotificationBell';
import { useCrewRuleNotice } from './useCrewRuleNotice';
import AlertCenter from './alerts/AlertCenter';
import TouCheck from './alerts/TouCheck';
import { TouNavItem } from './alerts/TouNavItem';
import { useTouCheck, countOldStrict } from './alerts/useTouCheck';
import { useUnresolvedAlerts } from './alerts/useUnresolvedAlerts';
import { ALERT_KINDS } from '../lib/alerts';
import { ErrorBoundary } from './ui/ErrorBoundary';
import ThemeToggle from './ui/ThemeToggle';

type Tab = 'summary' | 'alerts' | 'tou' | 'journal' | 'outage' | 'handover-record' | 'billconfirm' | 'debt' | 'qlvh' | 'dm-general' | 'hes' | 'opchart' | 'loss' | 'sld' | 'work' | 'later';

const TAB_LABEL: Record<Tab, string> = {
  summary:   'Dashboard',
  alerts: 'Cảnh báo',
  tou: 'Cài đặt khung giờ công tơ',
  journal:   'Hồ sơ vận hành',
  outage:            'Thông báo ngừng cấp điện',
  'handover-record': 'Biên bản treo tháo',
  billconfirm: 'Biên bản xác nhận chỉ số',
  debt:        'Công nợ khách hàng',
  qlvh:        'Quản lý vận hành',
  'dm-general': POINT_TREE_LABEL,
  hes:       'Lấy chỉ số HES',
  opchart:   'Đồ thị điện áp & công suất',
  loss:      'Tổn thất tính toán',
  sld:       'Sơ đồ một sợi',
  work:      'Giao việc',
  later:     'Cập nhật sau',
};

/** Các tab con thuộc nhóm "Thông số vận hành". Bỏ 'loss' khi tổn thất tạm dừng. */
const OPERATING_TABS: Tab[] = (['dm-general', 'hes', 'opchart', 'loss', 'sld'] as Tab[])
  .filter(t => !(LOSS_DISABLED && t === 'loss'));
/** Các tab con thuộc nhóm "Hồ sơ vận hành". */
const JOURNAL_TABS: Tab[] = ['journal', 'outage', 'handover-record', 'billconfirm', 'debt'];

/* Animation submenu sidebar — tách nhịp height/opacity + easing mượt + stagger mục con. */
const EASE_SMOOTH = [0.32, 0.72, 0, 1] as const;
const subMenuV = {
  open: {
    height: 'auto' as const, opacity: 1,
    transition: {
      height: { duration: 0.32, ease: EASE_SMOOTH },
      opacity: { duration: 0.22, ease: 'easeOut' as const },
      staggerChildren: 0.035, delayChildren: 0.06,
    },
  },
  closed: {
    height: 0, opacity: 0,
    transition: {
      height: { duration: 0.26, ease: EASE_SMOOTH },
      opacity: { duration: 0.16 },
      staggerChildren: 0.02, staggerDirection: -1 as const,
    },
  },
};
const subItemV = {
  open: { opacity: 1, x: 0, transition: { duration: 0.22, ease: 'easeOut' as const } },
  closed: { opacity: 0, x: -10, transition: { duration: 0.12 } },
};

export default function Dashboard() {
  const [topTab, setTopTab] = useState<Tab>('summary');
  /* Biên bản → "Chi tiết hóa đơn" mở Công nợ đúng khách/kỳ; rời tab Công nợ thì bỏ ghim. */
  const [debtFocus, setDebtFocus] = useState<DebtFocus | null>(null);
  const openDebt = (f: Omit<DebtFocus, 'nonce'>) => { setDebtFocus({ ...f, nonce: Date.now() }); setTopTab('debt'); };
  useEffect(() => { if (topTab !== 'debt') setDebtFocus(null); }, [topTab]);
  /** Chuông: quy định tối thiểu 4 kíp trực từ 01/01/2027 (thông báo cục bộ). */
  useCrewRuleNotice();
  /** Việc của Vận Hành = điểm đo chờ treo ở KCN mình — hiện ở mục "Biên bản treo tháo". */
  const supply = useSupplyTasks('van_hanh');
  const taskBadge = supply.count;
  /** Cảnh báo CHƯA XỬ LÝ — badge sidebar và số trên từng sub-side. */
  const { total: openAlerts, byKind: alertCounts } = useUnresolvedAlerts();
  /** Công tơ còn khung giờ cũ (ngày gần nhất) — dùng chung cho sidebar và màn hình. */
  const tou = useTouCheck();
  /** Nhóm cảnh báo đang xem; các nhóm là sub-side nên nằm ở state chứ không ở Tab. */
  const [alertKind, setAlertKind] = useState<string>(ALERT_KINDS[0].kind);
  const [isAlertsExpanded, setIsAlertsExpanded] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isJournalExpanded, setIsJournalExpanded] = useState(true);
  const [isOperatingExpanded, setIsOperatingExpanded] = useState(false);
  const [isQlvhExpanded, setIsQlvhExpanded] = useState(false);
  const [showNewUpdate, setShowNewUpdate] = useState(false);
  const [newUpdateId, setNewUpdateId] = useState<string | null>(null);

  useEffect(() => {
    const checkNewUpdate = async () => {
      if (!pb.authStore.isValid) return;
      try {
        const record = await pb.collection('New_update').getFirstListItem<NewUpdate>(
          'status = true', { requestKey: null }
        );
        setNewUpdateId(record.id);
        setShowNewUpdate(true);
      } catch (err: any) {
        if (!err?.isAbort && err?.status !== 404) {
          console.warn('New_update check failed:', err?.message ?? err);
        }
      }
    };
    checkNewUpdate();
  }, []);

  useEffect(() => {
    if (showNewUpdate) {
      setIsJournalExpanded(true);
      setIsOperatingExpanded(true);
    }
  }, [showNewUpdate]);

  const dismissNewUpdate = async () => {
    setShowNewUpdate(false);
    if (newUpdateId) {
      try {
        await pb.collection('New_update').update(newUpdateId, { status: false });
      } catch (err) {
        console.error('Failed to dismiss new update:', err);
      }
    }
  };

  const closeNewUpdateForNow = () => setShowNewUpdate(false);
  const handleLogout = () => { pb.authStore.clear(); window.location.reload(); };

  // Accordion: mở nhóm này thì nhóm kia tự đóng
  const toggleSection = (section: 'journal' | 'operating' | 'qlvh') => {
    if (section === 'qlvh') {
      const willOpen = !isQlvhExpanded;
      setIsQlvhExpanded(willOpen);
      if (willOpen) { setIsJournalExpanded(false); setIsOperatingExpanded(false); }
    } else if (section === 'journal') {
      const willOpen = !isJournalExpanded;
      setIsJournalExpanded(willOpen);
      if (willOpen) { setIsOperatingExpanded(false); setIsQlvhExpanded(false); }
    } else {
      const willOpen = !isOperatingExpanded;
      setIsOperatingExpanded(willOpen);
      if (willOpen) { setIsJournalExpanded(false); setIsQlvhExpanded(false); }
    }
  };

  const userName    = pb.authStore.model?.name || 'Người dùng';
  const userArea    = pb.authStore.model?.area  || '';
  const userInitial = userName[0] || 'U';

  /* -------- Sidebar nav content (pure nav, no user / help) -------- */
  const SidebarNav = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="flex flex-col h-full overflow-y-auto">

      {/* Logo */}
      <div className="px-8 pt-8 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-accent flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5 text-[var(--on-accent)]" />
          </div>
          <div className="leading-tight">
            <p className="text-[0.7rem] font-semibold text-faint uppercase tracking-wider">Nhóm Vận Hành</p>
            <p className="text-[0.95rem] font-bold text-accent leading-snug">Phần mềm hệ thống GETC</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 mt-4">
        <p className="vl-section-title">Menu chính</p>

        <ul className="list-none px-0 mt-2">

          {/* Tổng hợp */}
          <li className="relative mt-1">
            <button
              onClick={() => { setTopTab('summary'); onNavigate?.(); }}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                topTab === 'summary' ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <LayoutDashboard className="w-5 h-5 shrink-0" />
              <span>Tổng hợp</span>
            </button>
          </li>

          {/* Hồ sơ vận hành */}
          <li className="relative mt-1">
            <button
              id="nav-journal"
              onClick={() => toggleSection('journal')}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                JOURNAL_TABS.includes(topTab) ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <ClipboardList className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Hồ sơ vận hành</span>
              {/* Số điểm đo chờ treo — hiện cả khi nhóm đang đóng. */}
              {!isJournalExpanded && taskBadge > 0 && (
                <span className="shrink-0 rounded-full bg-[#ff5b5c] px-1.5 py-0.5 text-[10px] font-black leading-none text-white">
                  {taskBadge > 99 ? '99+' : taskBadge}
                </span>
              )}
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isJournalExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isJournalExpanded && (
                <motion.ul
                  initial="closed" animate="open" exit="closed" variants={subMenuV}
                  className="overflow-hidden list-none px-0"
                >
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-journal-sub"
                      onClick={() => { setTopTab('journal'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'journal' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      Sổ nhật ký vận hành
                    </button>
                  </motion.li>
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-outage-sub"
                      onClick={() => { setTopTab('outage'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'outage' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      Thông báo ngừng cấp điện
                    </button>
                  </motion.li>
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-handover-record-sub"
                      onClick={() => { setTopTab('handover-record'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'handover-record' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Biên bản treo tháo</span>
                      {taskBadge > 0 && (
                        <span className="shrink-0 rounded-full bg-[#ff5b5c] px-1.5 py-0.5 text-[10px] font-black leading-none text-white">
                          {taskBadge > 99 ? '99+' : taskBadge}
                        </span>
                      )}
                    </button>
                  </motion.li>
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-billconfirm-sub"
                      onClick={() => { setTopTab('billconfirm'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'billconfirm' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Biên bản xác nhận chỉ số</span>
                    </button>
                  </motion.li>
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-debt-sub"
                      onClick={() => { setTopTab('debt'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'debt' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Công nợ khách hàng</span>
                    </button>
                  </motion.li>
                </motion.ul>
              )}
            </AnimatePresence>
          </li>

          {/* Quản lý Hợp đồng — khối Vận hành CHỈ XEM đủ 3 tab (Tổng hợp, Danh sách hợp đồng,
              Lịch) theo KCN của mình, mở được văn bản đi kèm, KHÔNG sửa (user 02/12/2026;
              trước đó 04/11/2026 chỉ có Tổng hợp). Khoá sửa: canEdit = isOffice trong
              ContractListManager + rule PB qlvh_* chỉ cho ghi khi area trống. */}
          <li className="relative mt-1">
            <button
              id="nav-qlvh"
              onClick={() => toggleSection('qlvh')}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                topTab === 'qlvh' ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <FileSignature className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Quản lý Hợp đồng</span>
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isQlvhExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isQlvhExpanded && (
                <motion.ul
                  initial="closed" animate="open" exit="closed" variants={subMenuV}
                  className="overflow-hidden list-none px-0"
                >
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-qlvh-sub"
                      onClick={() => { setTopTab('qlvh'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'qlvh' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Quản lý vận hành</span>
                    </button>
                  </motion.li>
                </motion.ul>
              )}
            </AnimatePresence>
          </li>

          {/* Thông số vận hành */}
          <li className="relative mt-1">
            <button
              onClick={() => toggleSection('operating')}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                OPERATING_TABS.includes(topTab) ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <Activity className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Thông số vận hành</span>
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isOperatingExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isOperatingExpanded && (
                <motion.ul
                  initial="closed" animate="open" exit="closed" variants={subMenuV}
                  className="overflow-hidden list-none px-0"
                >
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-dm-general-sub"
                      onClick={() => { setTopTab('dm-general'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'dm-general' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">{POINT_TREE_LABEL}</span>
                      <span className="text-[10px] font-black text-red-500 shrink-0 uppercase tracking-wide">New</span>
                    </button>
                  </motion.li>
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-hes-sub"
                      onClick={() => { setTopTab('hes'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'hes' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      Lấy chỉ số từ HES
                    </button>
                  </motion.li>
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-opchart-sub"
                      onClick={() => { setTopTab('opchart'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'opchart' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Đồ thị điện áp &amp; công suất</span>
                    </button>
                  </motion.li>
                  {!LOSS_DISABLED && <motion.li variants={subItemV}>
                    <button
                      id="nav-loss-sub"
                      onClick={() => { setTopTab('loss'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'loss' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Tổn thất tính toán</span>
                    </button>
                  </motion.li>}
                  <motion.li variants={subItemV}>
                    <button
                      id="nav-sld-sub"
                      onClick={() => { setTopTab('sld'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'sld' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Sơ đồ một sợi</span>
                    </button>
                  </motion.li>
                </motion.ul>
              )}
            </AnimatePresence>
          </li>
          {/*
            Cảnh báo — mỗi NHÓM một sub-side (user chốt 16/09/2026), thay cho
            thanh tab ngang trong màn. Badge là số CHƯA XỬ LÝ, không phải chưa
            đọc: liếc qua không làm chỉ số hết chạy lùi.

            KHÔNG có mục "Thanh toán" ở đây — thanh toán là việc hằng ngày, nằm
            ở chuông trên thanh trên.
          */}
          <li className="relative mt-1">
            <button
              id="nav-alerts"
              onClick={() => setIsAlertsExpanded(v => !v)}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                (topTab === 'alerts' || topTab === 'tou') ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <Bell className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Cảnh báo</span>
              {openAlerts > 0 && (
                <span className="shrink-0 rounded-full bg-[#ff5b5c] px-1.5 py-0.5 text-[10px] font-black leading-none text-white">
                  {openAlerts > 99 ? '99+' : openAlerts}
                </span>
              )}
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isAlertsExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isAlertsExpanded && (
                <motion.ul
                  initial="closed" animate="open" exit="closed" variants={subMenuV}
                  className="overflow-hidden list-none px-0"
                >
                  {ALERT_KINDS.map(k => (
                    <motion.li key={k.kind} variants={subItemV}>
                      <button
                        id={`nav-alert-${k.kind}`}
                        onClick={() => { setAlertKind(k.kind); setTopTab('alerts'); onNavigate?.(); }}
                        className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                          topTab === 'alerts' && alertKind === k.kind ? 'text-accent' : 'text-soft hover:text-dim'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                        <span className="flex-1">{k.label}</span>
                        {/* Số chưa xử lý của riêng nhóm — biết ngay chỗ nào cần vào. */}
                        {(alertCounts[k.kind] ?? 0) > 0 && (
                          <span className="shrink-0 text-[10px] font-black text-[#ff5b5c]">
                            {alertCounts[k.kind]}
                          </span>
                        )}
                      </button>
                    </motion.li>
                  ))}
                  <TouNavItem
                    active={topTab === 'tou'}
                    count={countOldStrict(tou.data)}
                    onClick={() => { setTopTab('tou'); onNavigate?.(); }}
                    variants={subItemV}
                  />
                </motion.ul>
              )}
            </AnimatePresence>
          </li>
        </ul>

        {/* Tiện ích */}
        <p className="vl-section-title mt-4">Tiện ích</p>

        <ul className="list-none px-0 mt-2">
          <li className="relative mt-1">
            <button
              onClick={() => { setTopTab('work'); onNavigate?.(); }}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                topTab === 'work' ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <ListTodo className="w-5 h-5 shrink-0" />
              <span>Giao việc</span>
            </button>
          </li>
          <li className="relative mt-1">
            <button
              onClick={() => { setTopTab('later'); onNavigate?.(); }}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                topTab === 'later' ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <RefreshCw className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Cập nhật sau</span>
              <span className="text-[10px] font-black text-amber-500 shrink-0 uppercase tracking-wide">Beta</span>
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );

  /* ===================== RENDER ===================== */
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--vl-bg)' }}>

      <AnimatePresence>
        {showNewUpdate && (
          <NewUpdateTour
            onDismiss={dismissNewUpdate}
            onClose={closeNewUpdateForNow}
            onNavigate={(tab) => {
              setTopTab(tab);
              // Mở sẵn nhóm sidebar chứa tab đích để người dùng thấy ngữ cảnh
              if (tab === 'journal') { setIsJournalExpanded(true); setIsOperatingExpanded(false); }
              else if (OPERATING_TABS.includes(tab as Tab)) { setIsOperatingExpanded(true); setIsJournalExpanded(false); }
            }}
          />
        )}
      </AnimatePresence>

      {/* ---- SIDEBAR ---- */}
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

        {/* Navbar — page title left, user actions right */}
        <nav
          className="sticky top-0 z-20 bg-surface flex items-center px-4 md:px-6 gap-3"
          style={{ height: 70, borderBottom: '1px solid var(--border)' }}
        >
          {/* Mobile hamburger */}
          <button
            onClick={() => setIsSidebarOpen(true)}
            className="lg:hidden p-2 rounded-lg hover:bg-subtle transition-colors text-soft"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Current page title */}
          <div className="flex-1 min-w-0">
            <h2 className="text-[1.1rem] font-bold text-ink leading-tight truncate">
              {TAB_LABEL[topTab]}
            </h2>
            {userArea && (
              <p className="text-[11px] font-semibold text-faint uppercase tracking-wider leading-tight hidden sm:block">
                {userArea}
              </p>
            )}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Help / Hướng dẫn */}
            <a
              href="/document.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className={`p-2 rounded-full transition-colors ${
                showNewUpdate
                  ? 'text-accent bg-accent-soft animate-pulse'
                  : 'text-soft hover:bg-subtle'
              }`}
              title="Hướng dẫn sử dụng"
            >
              <FileText className="w-[20px] h-[20px]" />
            </a>

            {/* Thông báo */}
            <NotificationBell />

            {/* Theme */}
            <ThemeToggle />

            {/* Divider */}
            <div className="w-px h-6 bg-[var(--border)] mx-1" />

            {/* User avatar + name */}
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center text-[var(--on-accent)] text-[13px] font-bold shrink-0">
                {userInitial}
              </div>
              <span className="hidden md:block text-[13px] font-semibold text-dim max-w-[200px] truncate">
                {userName}
              </span>
            </div>

            {/* Logout */}
            <button
              onClick={handleLogout}
              className="p-2 rounded-full hover:bg-[var(--danger-soft)] transition-colors text-bad"
              title="Đăng xuất"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </nav>

        {/* Page content */}
        <div className="flex-1 px-4 py-6 md:px-6 md:py-8">
          <section>
            <ErrorBoundary key={topTab}>
            {topTab === 'summary' ? (
              <SummaryDashboard onOpenTasks={() => setTopTab('work')} />
            ) : topTab === 'dm-general' ? (
              <GeneralManagement scope="doi" />
            ) : topTab === 'hes' ? (
              <HesReadingManager />
            ) : topTab === 'opchart' ? (
              <VoltagePowerDashboard />
            ) : topTab === 'loss' ? (
              LOSS_DISABLED ? null : <TransformerLossManager />
            ) : topTab === 'sld' ? (
              <div className="vl-card" style={{ height: 'calc(100vh - 180px)', minHeight: 520, padding: 0, overflow: 'hidden' }}>
                <SldPage />
              </div>
            ) : topTab === 'work' ? (
              <WorkTasks />
            ) : topTab === 'tou' ? (
              <TouCheck tou={tou} />
            ) : topTab === 'alerts' ? (
              <AlertCenter kind={alertKind} />
            ) : topTab === 'journal' ? (
              <JournalManager />
            ) : topTab === 'outage' ? (
              <PowerOutageManager />
            ) : topTab === 'billconfirm' ? (
              <BillConfirmManager readOnly onOpenDebt={openDebt} />
            ) : topTab === 'debt' ? (
              <CustomerDebtManager readOnly focus={debtFocus} />
            ) : topTab === 'qlvh' ? (
              <QlvhPage scope="doi" />
            ) : topTab === 'handover-record' ? (
              // Biên bản treo tháo = phần TREO THÁO của điểm đo (user chốt 27/10/2026):
              // điểm đo Vật Tư đã gắn vật tư dự kiến, Vận Hành ghi treo thực tế.
              <SupplyTasks group="van_hanh" tasks={supply.tasks} data={supply.data} onChanged={() => void supply.reload()} />
            ) : (
              <div className="vl-card flex flex-col items-center justify-center py-20">
                <RefreshCw className="w-14 h-14 mb-4 animate-[spin_3s_linear_infinite] text-faint" />
                <h3 className="text-lg font-bold text-dim">
                  Tính năng đang được phát triển
                </h3>
                <p className="text-soft text-[0.875rem] mt-1">
                  Vui lòng quay lại sau
                </p>
              </div>
            )}
            </ErrorBoundary>
          </section>
        </div>

        {/* Footer */}
        <footer className="px-6 py-4">
          <div className="flex justify-end text-[.8rem]" style={{ color: 'var(--vl-light)' }}>
            <p>2026 © GETC</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
