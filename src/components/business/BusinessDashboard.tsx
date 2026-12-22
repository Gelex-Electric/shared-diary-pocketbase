import { useEffect, useState } from 'react';
import { pb } from '../../lib/pocketbase';
import {
  LogOut, X, Menu, ChevronDown,
  FileText, LayoutDashboard, Briefcase, Activity, Package, FileSignature, Bell, ListTodo,
} from 'lucide-react';
import SupplyTasks from '../dm/SupplyTasks';
import WorkTasks from '../tasks/WorkTasks';
import { useSupplyTasks } from '../dm/useSupplyTasks';
import { motion, AnimatePresence } from 'motion/react';
import BusinessSummaryDashboard from './BusinessSummaryDashboard';
import BillConfirmManager from './BillConfirmManager';
import QuickImportManager from './QuickImportManager';
import InvoiceExportManager from './InvoiceExportManager';
import CustomerDebtManager, { type DebtFocus } from './CustomerDebtManager';
import CustomerManager from '../CustomerManager';
import HesReadingManager from '../hes/HesReadingManager';
import OfficeVoltagePowerDashboard from './OfficeVoltagePowerDashboard';
import TransformerLossManager from '../TransformerLossManager';
import { LOSS_DISABLED } from '../../lib/transformerLoss';
import OfficeSldPage from './OfficeSldPage';
import GeneralManagement from '../dm/GeneralManagement';
import CatalogEntry, { type CatTab } from '../dm/CatalogEntry';
import QlvhPage from '../qlvh/QlvhPage';
import NotificationBell from '../ui/NotificationBell';
import AlertCenter from '../alerts/AlertCenter';
import TouCheck from '../alerts/TouCheck';
import { TouNavItem } from '../alerts/TouNavItem';
import { useTouCheck, countOldStrict } from '../alerts/useTouCheck';
import { useUnresolvedAlerts } from '../alerts/useUnresolvedAlerts';
import { ALERT_KINDS } from '../../lib/alerts';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import ThemeToggle from '../ui/ThemeToggle';
import { GROUP_LABEL } from '../../lib/userGroup';

type Tab =
  | 'summary' | 'work' | 'tasks' | 'alerts' | 'tou' | 'bill-confirm' | 'quick-import' | 'customer-debt' | 'customers' | 'invoice-export'
  | 'operating' | 'hes' | 'opchart' | 'loss' | 'sld'
  | 'dm-general' | 'dm-catalog'
  | 'qlvh';

const TAB_LABEL: Record<Tab, string> = {
  summary:         'Dashboard',
  work:            'Giao việc',
  tasks:           'Treo tháo',
  alerts:          'Cảnh báo',
  tou:             'Cài đặt khung giờ công tơ',
  'bill-confirm':  'Biên bản xác nhận chỉ số',
  'quick-import':  'Nạp dữ liệu',
  'customer-debt': 'Công nợ khách hàng',
  customers:       'Khách hàng',
  'invoice-export': 'Xuất dữ liệu',
  operating:       'Thông số vận hành',
  hes:             'Lấy chỉ số HES',
  opchart:         'Đồ thị điện áp & công suất',
  loss:            'Tổn thất tính toán',
  sld:             'Sơ đồ một sợi',
  'dm-general':    'Danh mục vật tư theo điểm đo',
  'dm-catalog':    'Quản lý chung',
  qlvh:            'Quản lý vận hành',
};

/** Các tab con thuộc nhóm "Hồ sơ kinh doanh". */
const BUSINESS_TABS: Tab[] = ['bill-confirm', 'quick-import', 'customer-debt', 'customers', 'invoice-export'];
/**
 * Tab Khách hàng (`dm_customer`) chuyển từ Danh mục sang Hồ sơ kinh doanh (user chốt
 * 01/10/2026) — vẫn là MỘT màn `CatalogEntry`, mỗi nơi chỉ hiện phần tab của mình.
 */
const CATALOG_TABS: CatTab[] = ['zone', 'line', 'station', 'point', 'stock', 'lifecycle'];
const CUSTOMER_TABS: CatTab[] = ['customer'];
/** Các tab con thuộc nhóm "Thông số vận hành". */
const OPERATING_TABS: Tab[] = (['operating', 'hes', 'opchart', 'loss', 'sld'] as Tab[])
  .filter(t => !(LOSS_DISABLED && t === 'loss'));
/** Các tab con thuộc nhóm "Quản lý vật tư thiết bị điện". */
const ASSET_TABS: Tab[] = ['tasks', 'dm-general', 'dm-catalog'];
/** Mục con của nhóm "Quản lý Hợp đồng" — hiện chỉ 1, giữ mảng để thêm mục sau. */
const QLVH_TABS: Tab[] = ['qlvh'];

export default function BusinessDashboard() {
  const [topTab, setTopTab] = useState<Tab>('summary');
  /* Biên bản → "Chi tiết hóa đơn" mở Công nợ đúng khách/kỳ; rời tab Công nợ thì bỏ ghim. */
  const [debtFocus, setDebtFocus] = useState<DebtFocus | null>(null);
  const openDebt = (f: Omit<DebtFocus, 'nonce'>) => { setDebtFocus({ ...f, nonce: Date.now() }); setTopTab('customer-debt'); };
  useEffect(() => { if (topTab !== 'customer-debt') setDebtFocus(null); }, [topTab]);
  /** Việc của Kinh Doanh = chưa khai nhu cầu + chờ treo — mục "Treo tháo" trong Quản lý vật tư thiết bị điện. */
  const supply = useSupplyTasks('kinh_doanh');
  const taskBadge = supply.count;
  // Đổi màn là dịp tính lại badge — vừa khai nhu cầu ở form điểm đo xong thì số giảm ngay.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void supply.reload(); }, [topTab]);
  /** Cảnh báo CHƯA XỬ LÝ — badge sidebar và số trên từng sub-side. */
  const { total: openAlerts, byKind: alertCounts } = useUnresolvedAlerts();
  /** Công tơ còn khung giờ cũ (ngày gần nhất) — dùng chung cho sidebar và màn hình. */
  const tou = useTouCheck();
  /** Nhóm cảnh báo đang xem; các nhóm là sub-side nên nằm ở state chứ không ở Tab. */
  const [alertKind, setAlertKind] = useState<string>(ALERT_KINDS[0].kind);
  const [isAlertsExpanded, setIsAlertsExpanded] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isBusinessExpanded, setIsBusinessExpanded] = useState(true);
  const [isOperatingExpanded, setIsOperatingExpanded] = useState(false);
  const [isAssetExpanded, setIsAssetExpanded] = useState(false);
  const [isQlvhExpanded, setIsQlvhExpanded] = useState(false);

  // Accordion: mở nhóm này thì các nhóm kia tự đóng
  const toggleSection = (section: 'business' | 'operating' | 'asset' | 'qlvh') => {
    const setters = {
      business:  [isBusinessExpanded,  setIsBusinessExpanded],
      operating: [isOperatingExpanded, setIsOperatingExpanded],
      asset:     [isAssetExpanded,     setIsAssetExpanded],
      qlvh:      [isQlvhExpanded,      setIsQlvhExpanded],
    } as const;
    const willOpen = !setters[section][0];
    (Object.keys(setters) as (keyof typeof setters)[]).forEach(k => {
      setters[k][1](k === section ? willOpen : false);
    });
  };

  const handleLogout = () => { pb.authStore.clear(); window.location.reload(); };

  const userName    = pb.authStore.model?.name || 'Người dùng';
  const userInitial = userName[0] || 'U';

  /* -------- Sidebar nav content (pure nav, no user / help) -------- */
  const SidebarNav = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="flex flex-col h-full overflow-y-auto">

      {/* Logo */}
      <div className="px-8 pt-8 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-accent flex items-center justify-center shrink-0">
            <Briefcase className="w-5 h-5 text-[var(--on-accent)]" />
          </div>
          <div className="leading-tight">
            <p className="text-[0.7rem] font-semibold text-faint uppercase tracking-wider">{GROUP_LABEL.kinh_doanh}</p>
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

          {/* Giao việc */}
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

          {/* Hồ sơ kinh doanh */}
          <li className="relative mt-1">
            <button
              id="nav-business"
              onClick={() => toggleSection('business')}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                BUSINESS_TABS.includes(topTab) ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <Briefcase className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Hồ sơ kinh doanh</span>
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isBusinessExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isBusinessExpanded && (
                <motion.ul
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden list-none px-0"
                >
                  <li>
                    <button
                      id="nav-bill-confirm-sub"
                      onClick={() => { setTopTab('bill-confirm'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'bill-confirm' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Biên bản xác nhận chỉ số</span>
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-customer-debt-sub"
                      onClick={() => { setTopTab('customer-debt'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'customer-debt' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Công nợ khách hàng</span>
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-customers-sub"
                      onClick={() => { setTopTab('customers'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'customers' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Khách hàng</span>
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-quick-import-sub"
                      onClick={() => { setTopTab('quick-import'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'quick-import' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Nạp dữ liệu</span>
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-invoice-export-sub"
                      onClick={() => { setTopTab('invoice-export'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'invoice-export' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Xuất dữ liệu</span>
                    </button>
                  </li>
                </motion.ul>
              )}
            </AnimatePresence>
          </li>
          {/* Quản lý Hợp đồng — khu vực riêng, vẫn thuộc khối kinh doanh */}
          <li className="relative mt-1">
            <button
              id="nav-qlvh"
              onClick={() => toggleSection('qlvh')}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                QLVH_TABS.includes(topTab) ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <FileSignature className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Quản lý Hợp đồng</span>
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isQlvhExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isQlvhExpanded && (
                <motion.ul
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden list-none px-0"
                >
                  <li>
                    <button
                      id="nav-qlvh-sub"
                      onClick={() => { setTopTab('qlvh'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'qlvh' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Quản lý vận hành</span>
                      <span className="text-[10px] font-black text-red-500 shrink-0 uppercase tracking-wide">New</span>
                    </button>
                  </li>
                </motion.ul>
              )}
            </AnimatePresence>
          </li>

          {/* Thông số vận hành */}
          <li className="relative mt-1">
            <button
              id="nav-operating"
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
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden list-none px-0"
                >
                  <li>
                    <button
                      id="nav-operating-sub"
                      onClick={() => { setTopTab('operating'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'operating' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Thông tin khách hàng &amp; Công tơ</span>
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-hes-sub"
                      onClick={() => { setTopTab('hes'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'hes' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Lấy chỉ số từ HES</span>
                    </button>
                  </li>
                  <li>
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
                  </li>
                  {!LOSS_DISABLED && <li>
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
                  </li>}
                  <li>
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
                  </li>
                </motion.ul>
              )}
            </AnimatePresence>
          </li>

          {/* Quản lý vật tư thiết bị điện */}
          <li className="relative mt-1">
            <button
              id="nav-asset"
              onClick={() => toggleSection('asset')}
              className={`vl-sidebar-link relative w-full flex items-center gap-4 px-6 py-[.7rem] text-[.875rem] font-semibold transition-all ${
                ASSET_TABS.includes(topTab) ? 'vl-sidebar-active text-accent' : 'text-dim hover:bg-subtle'
              }`}
            >
              <Package className="w-5 h-5 shrink-0" />
              <span className="flex-1 text-left">Quản lý vật tư thiết bị điện</span>
              {/* Việc Treo tháo (chưa khai nhu cầu + chờ treo) — hiện cả khi nhóm đang đóng. */}
              {!isAssetExpanded && taskBadge > 0 && (
                <span className="shrink-0 rounded-full bg-[#ff5b5c] px-1.5 py-0.5 text-[10px] font-black leading-none text-white">
                  {taskBadge > 99 ? '99+' : taskBadge}
                </span>
              )}
              <ChevronDown className={`w-4 h-4 text-faint transition-transform duration-300 ${isAssetExpanded ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {isAssetExpanded && (
                <motion.ul
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden list-none px-0"
                >
                  <li>
                    <button
                      id="nav-tasks-sub"
                      onClick={() => { setTopTab('tasks'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'tasks' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Treo tháo</span>
                      {taskBadge > 0 && (
                        <span className="shrink-0 rounded-full bg-[#ff5b5c] px-1.5 py-0.5 text-[10px] font-black leading-none text-white">
                          {taskBadge > 99 ? '99+' : taskBadge}
                        </span>
                      )}
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-dm-general-sub"
                      onClick={() => { setTopTab('dm-general'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'dm-general' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Danh mục vật tư theo điểm đo</span>
                      <span className="text-[10px] font-black text-red-500 shrink-0 uppercase tracking-wide">New</span>
                    </button>
                  </li>
                  <li>
                    <button
                      id="nav-dm-catalog-sub"
                      onClick={() => { setTopTab('dm-catalog'); onNavigate?.(); }}
                      className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
                        topTab === 'dm-catalog' ? 'text-accent' : 'text-soft hover:text-dim'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
                      <span className="flex-1">Quản lý chung</span>
                      <span className="text-[10px] font-black text-red-500 shrink-0 uppercase tracking-wide">New</span>
                    </button>
                  </li>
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
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden list-none px-0"
                >
                  {ALERT_KINDS.map(k => (
                    <li key={k.kind}>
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
                    </li>
                  ))}
                  <TouNavItem
                    active={topTab === 'tou'}
                    count={countOldStrict(tou.data)}
                    onClick={() => { setTopTab('tou'); onNavigate?.(); }}
                  />
                </motion.ul>
              )}
            </AnimatePresence>
          </li>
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
            <p className="text-[11px] font-semibold text-faint uppercase tracking-wider leading-tight hidden sm:block">
              Khối kinh doanh
            </p>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-1 shrink-0">
            <a
              href="/document.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-full transition-colors text-soft hover:bg-subtle"
              title="Hướng dẫn sử dụng"
            >
              <FileText className="w-[20px] h-[20px]" />
            </a>

            {/* Thông báo */}
            <NotificationBell />

            {/* Theme */}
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

        {/* Page content */}
        <div className="flex-1 px-4 py-6 md:px-6 md:py-8">
          <section>
            <ErrorBoundary key={topTab}>
            {topTab === 'summary' ? (
              <BusinessSummaryDashboard />
            ) : topTab === 'work' ? (
              <WorkTasks />
            ) : topTab === 'tasks' ? (
              <SupplyTasks group="kinh_doanh" tasks={supply.tasks} data={supply.data}
                onNavigate={tab => { setTopTab(tab as Tab); if (tab === 'dm-catalog' && !isAssetExpanded) toggleSection('asset'); }} />
            ) : topTab === 'tou' ? (
              <TouCheck tou={tou} />
            ) : topTab === 'alerts' ? (
              <AlertCenter kind={alertKind} />
            ) : topTab === 'quick-import' ? (
              <QuickImportManager />
            ) : topTab === 'invoice-export' ? (
              <InvoiceExportManager />
            ) : topTab === 'customer-debt' ? (
              <CustomerDebtManager focus={debtFocus} />
            ) : topTab === 'operating' ? (
              <CustomerManager scope="vanphong" />
            ) : topTab === 'hes' ? (
              <HesReadingManager scope="vanphong" />
            ) : topTab === 'opchart' ? (
              <OfficeVoltagePowerDashboard />
            ) : topTab === 'dm-general' ? (
              <GeneralManagement scope="vanphong" />
            ) : topTab === 'dm-catalog' ? (
              <CatalogEntry key="dm-catalog" scope="vanphong" tabs={CATALOG_TABS} />
            ) : topTab === 'customers' ? (
              <CatalogEntry key="customers" scope="vanphong" tabs={CUSTOMER_TABS} />
            ) : topTab === 'loss' ? (
              LOSS_DISABLED ? null : <TransformerLossManager />
            ) : topTab === 'qlvh' ? (
              <QlvhPage scope="vanphong" />
            ) : topTab === 'sld' ? (
              <div className="vl-card" style={{ height: 'calc(100vh - 180px)', minHeight: 520, padding: 0, overflow: 'hidden' }}>
                <OfficeSldPage />
              </div>
            ) : (
              <BillConfirmManager onOpenDebt={openDebt} />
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
