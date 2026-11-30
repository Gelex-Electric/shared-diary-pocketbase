/**
 * Khu vực "Quản lý vận hành" — một mục trong menu, chia thành 3 tab ngang:
 * Tổng hợp, Danh sách hợp đồng, Lịch.
 *
 * Gộp lại từ 2 mục menu riêng (user chốt 21/08/2026): hai màn cùng một bộ dữ
 * liệu, tách ra hai mục menu khiến phải quay ra menu mới đổi được góc nhìn.
 *
 * Bấm số hợp đồng ở Tổng hợp / Danh sách ⇒ chuyển sang tab Lịch và mở sẵn chi
 * tiết hợp đồng đó (user chốt 30/11/2026, thay cho panel trượt riêng ở từng
 * màn) — chi tiết hợp đồng chỉ có MỘT chỗ xem.
 */

import { useState } from 'react';
import { CalendarDays, FileText, LayoutDashboard } from 'lucide-react';
import { Tabs, type TabItem } from '../ui/Tabs';
import type { Scope } from '../../lib/scope';
import QlvhSummary from './QlvhSummary';
import ContractListManager from './ContractListManager';
import QlvhCalendar, { type CalendarFocus } from './QlvhCalendar';

type Tab = 'summary' | 'contracts' | 'calendar';

const TABS: TabItem<Tab>[] = [
  { id: 'summary',   label: 'Tổng hợp',            icon: LayoutDashboard },
  { id: 'contracts', label: 'Danh sách hợp đồng',  icon: FileText },
  /* Mục 2.3 plan 30/11/2026. */
  { id: 'calendar',  label: 'Lịch',                icon: CalendarDays },
];

export default function QlvhPage({ scope }: { scope: Scope }) {
  const [tab, setTab] = useState<Tab>('summary');
  const [focus, setFocus] = useState<CalendarFocus | undefined>();

  /** Mở hợp đồng trên tab Lịch. `paymentId` = đợt cụ thể vừa bấm (nếu có). */
  const openOnCalendar = (contractId: string, paymentId?: string) => {
    setFocus({ contractId, paymentId, nonce: Date.now() });
    setTab('calendar');
  };

  return (
    <div>
      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        {/* Tự bấm đổi tab = bỏ yêu cầu mở sẵn, để quay lại Lịch sau đó không
            tự bật lại hợp đồng cũ. */}
        <Tabs<Tab> tabs={TABS} value={tab} onChange={t => { setFocus(undefined); setTab(t); }} />
      </div>

      {tab === 'summary' ? <QlvhSummary scope={scope} onOpenContract={openOnCalendar} />
        : tab === 'calendar' ? <QlvhCalendar scope={scope} focus={focus} />
        : <ContractListManager scope={scope} onOpenContract={openOnCalendar} />}
    </div>
  );
}
