/**
 * Việc cần làm của luồng cấp vật tư cho MỘT nhóm — dùng cho badge ở sidebar và
 * màn "Việc cần làm" (đợt 4, 26/10/2026). Tính từ kho danh mục chung + `supplyTasks`,
 * không ai giao tay. Không hẹn giờ nạp lại: kho tự báo khi có người ghi
 * (`lib/dm/catalogStore.ts`, 22/12/2026).
 */
import { useCallback, useEffect, useState } from 'react';
import { getCatalog, useCatalogSync } from '../../lib/dm/catalogStore';
import { isAbortError, type CatalogData } from '../../lib/dm/repo';
import { supplyTasks, taskCount, type SupplyTasks } from '../../lib/dm/supply';
import { inAreas, pointZoneId } from '../../lib/dm/pointScope';
import { today } from '../../lib/format';
import { useScopeAreas, type Scope } from '../../lib/scope';
import type { UserGroup } from '../../lib/userGroup';

export function useSupplyTasks(group: Exclude<UserGroup, 'van_thu'>) {
  // Vận Hành chỉ thấy việc ở KCN của mình; hai nhóm kia xem toàn bộ.
  const scope: Scope = group === 'van_hanh' ? 'doi' : 'vanphong';
  const { areas } = useScopeAreas(scope);
  const [data, setData] = useState<CatalogData | null>(null);
  const [tasks, setTasks] = useState<SupplyTasks | null>(null);

  const apply = useCallback((d: CatalogData) => {
    const zoneName = new Map(d.zones.map(z => [z.id, z.name]));
    const inScope = scope === 'vanphong' ? undefined
      : (p: Parameters<typeof pointZoneId>[0]) => inAreas(zoneName.get(pointZoneId(p, d.stations, d.lines) ?? '') ?? '', areas);
    setData(d);
    setTasks(supplyTasks(d.points, d, today(), inScope));
  }, [scope, areas]);

  const reload = useCallback(async () => {
    try {
      apply(await getCatalog());
    } catch (e) {
      // Badge là phụ — lỗi mạng thì giữ số cũ, không bật thông báo đỏ.
      if (!isAbortError(e)) console.warn('[useSupplyTasks]', e);
    }
  }, [apply]);

  useEffect(() => { void reload(); }, [reload]);
  useCatalogSync(apply);

  return { data, tasks, count: tasks ? taskCount(tasks, group) : 0, reload };
}
