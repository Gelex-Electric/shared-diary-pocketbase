/** Bảng số văn bản đã cấp — `gon` là bản ở màn Cấp số (một loại, ít cột, có nút chép số). */
import { Copy } from 'lucide-react';
import { ngayCap, ngayVN, tenLoai, thongTinHuy, type VanBanDi } from '../../lib/vanThuRules';
import { chepSo } from './ThongTinFields';

export function BangVanBan({ rows, onMo, gon = false, moiCap }: {
  rows: VanBanDi[]; onMo: (v: VanBanDi) => void; gon?: boolean;
  /** Id của số vừa cấp, tô nền để dễ thấy. */
  moiCap?: string;
}) {
  return (
    <div className={gon ? 'overflow-auto max-h-[460px]' : 'overflow-x-auto'}>
      <table className={`vl-table w-full text-left ${gon ? 'min-w-[620px]' : 'min-w-[860px]'}`}>
        <thead className={gon ? 'sticky top-0 z-10 bg-surface' : ''}>
          <tr>
            <th>Số, ký hiệu</th><th>Ngày</th><th>{gon ? 'Trích yếu' : 'Loại và trích yếu'}</th>
            {!gon && <><th>Người ký</th><th>Nơi nhận</th><th className="text-right">Số bản</th></>}
            <th className="whitespace-nowrap">Trạng thái</th>{gon && <th aria-label="Chép số" />}
          </tr>
        </thead>
        <tbody>
          {rows.map(v => (
            <tr key={v.id} className={`cursor-pointer ${v.id === moiCap ? 'bg-accent-soft' : ''}`} onClick={() => onMo(v)}>
              <td className="whitespace-nowrap">
                <button type="button" className={`font-semibold text-accent hover:underline ${v.trang_thai === 'huy' ? 'line-through' : ''}`}>{v.so_ky_hieu}</button>
              </td>
              <td className="whitespace-nowrap">
                {ngayVN(v.ngay_vb)}
                {ngayCap(v) !== v.ngay_vb && <span className="block text-[11px] text-faint">cấp {ngayVN(ngayCap(v))}</span>}
              </td>
              <td>{!gon && <span className="text-soft">{tenLoai(v.loai)}: </span>}{v.trich_yeu}</td>
              {!gon && <><td>{v.nguoi_ky || '—'}</td><td>{v.noi_nhan || '—'}</td><td className="text-right">{v.so_ban}</td></>}
              <td>{v.trang_thai === 'huy' ? <span className="vl-badge vl-badge-danger" title={thongTinHuy(v)}>Đã hủy</span>
                : v.ly_do_bu ? <span className="vl-badge vl-badge-warning" title={v.ly_do_bu}>Số bù</span>
                  : <span className="vl-badge vl-badge-success">Đã cấp</span>}</td>
              {gon && (
                <td className="text-right">
                  <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" title={`Chép ${v.so_ky_hieu}`}
                    onClick={e => { e.stopPropagation(); void chepSo(v.so_ky_hieu); }}><Copy className="w-3.5 h-3.5" /> Chép</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
