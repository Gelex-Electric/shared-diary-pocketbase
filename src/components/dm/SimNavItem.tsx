import { useEffect, useMemo, useState } from 'react';
import { getCatalog, useCatalogSync } from '../../lib/dm/catalogStore';
import type { CatalogData } from '../../lib/dm/repo';
import { simAlertCount } from '../../lib/dm/simTerm';
import { today } from '../../lib/format';
import { SIM_TERMS_LABEL } from './SimTerms';

/** Số SIM quá hạn + sắp hết hạn cho menu. Kho danh mục tự báo khi có người gia hạn. */
export function useSimAlertCount(): number {
  const [d, setD] = useState<CatalogData | null>(null);
  // Số ở menu là phụ — lỗi mạng thì giữ số cũ, màn "Thời hạn SIM" sẽ báo lỗi rõ.
  useEffect(() => { getCatalog().then(setD).catch(e => console.warn('[useSimAlertCount]', e)); }, []);
  useCatalogSync(setD);
  const now = today();
  return useMemo(() => simAlertCount(d, now), [d, now]);
}

/** Số đỏ cạnh tên menu, cùng khuôn với số ở "Treo tháo". */
export function NavCount({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="shrink-0 rounded-full bg-[#ff5b5c] px-1.5 py-0.5 text-[11px] font-black leading-none text-white">
      {n > 99 ? '99+' : n}
    </span>
  );
}

/** Dòng "Thời hạn SIM" trong nhóm "Quản lý vật tư thiết bị điện" — Kinh Doanh và Vật Tư. */
export function SimNavItem({ active, count, onClick }: { active: boolean; count: number; onClick: () => void }) {
  return (
    <li>
      <button id="nav-sim-terms-sub" onClick={onClick}
        title={count > 0 ? `${count} SIM quá hạn hoặc sắp hết hạn` : undefined}
        className={`w-full text-left flex items-center gap-2 px-9 py-[.7rem] text-[.78rem] font-medium tracking-wide transition-all hover:translate-x-1 ${
          active ? 'text-accent' : 'text-soft hover:text-dim'
        }`}>
        <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-50" />
        <span className="flex-1">{SIM_TERMS_LABEL}</span>
        <NavCount n={count} />
      </button>
    </li>
  );
}
