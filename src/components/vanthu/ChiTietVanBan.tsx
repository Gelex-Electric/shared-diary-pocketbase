/** Khung chi tiết một số đã cấp: sửa thông tin đi kèm, hủy số — mở từ Sổ văn bản đi và từ danh sách ở màn Cấp số. */
import { useEffect, useState } from 'react';
import { Ban, Copy, ExternalLink, Save } from 'lucide-react';
import { SideSheet } from '../ui/SideSheet';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { toast } from '../../lib/toast';
import { huySo, loiVanThu, suaVanBan } from '../../lib/vanThu';
import { CONG_TY, LoiCanLyDo, ngayCap, ngayVN, tenLoai, thongTinHuy, type ThongTinVanBan, type VanBanDi } from '../../lib/vanThuRules';
import { Field, O_NHAP, ThongTinFields, chepSo } from './ThongTinFields';

const thongTin = (v: VanBanDi): ThongTinVanBan => ({
  ngay_vb: v.ngay_vb, trich_yeu: v.trich_yeu, nguoi_ky: v.nguoi_ky, noi_nhan: v.noi_nhan, nguoi_nhan_luu: v.nguoi_nhan_luu,
  so_ban: v.so_ban, ngay_chuyen: v.ngay_chuyen, ky_nhan: v.ky_nhan, link: v.link, ghi_chu: v.ghi_chu, ly_do_bu: v.ly_do_bu,
});

export function ChiTietVanBan({ van, onClose, onDoi }: { van: VanBanDi | null; onClose: () => void; onDoi: (v: VanBanDi) => void }) {
  const [tt, setTt] = useState<ThongTinVanBan | null>(null);
  const [lyDo, setLyDo] = useState<string | null>(null);
  const [canLyDo, setCanLyDo] = useState('');
  const [dangLuu, setDangLuu] = useState(false);
  const { track, requestClose, dialog } = useDiscardGuard(!!van, onClose);
  useEffect(() => { setTt(van ? thongTin(van) : null); setLyDo(null); setCanLyDo(''); }, [van]);

  const daHuy = van?.trang_thai === 'huy';
  const chay = async (viec: () => Promise<VanBanDi>, xong: string) => {
    setDangLuu(true);
    try { const v = await viec(); onDoi(v); toast.success(xong, v.so_ky_hieu); onClose(); }
    catch (e) { if (e instanceof LoiCanLyDo) setCanLyDo(e.message); toast.error('Chưa lưu được', loiVanThu(e)); }
    finally { setDangLuu(false); }
  };

  return (
    <>
      <SideSheet
        open={!!van && !!tt} onClose={() => void requestClose()}
        title={van?.so_ky_hieu} subtitle={van ? `${tenLoai(van.loai)} · ${CONG_TY[van.cong_ty]}${van.nguoi_cap ? ` · Người cấp: ${van.nguoi_cap}` : ''} · Ngày cấp: ${ngayVN(ngayCap(van))}` : ''}
        headerExtra={<>
          <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={() => van && void chepSo(van.so_ky_hieu)}><Copy className="w-3.5 h-3.5" /> Chép số</button>
          {van?.link && /^https?:\/\//i.test(van.link) && (
            <a href={van.link} target="_blank" rel="noopener noreferrer" className="vl-btn vl-btn-secondary vl-btn-sm"><ExternalLink className="w-3.5 h-3.5" /> Bản scan</a>
          )}
        </>}
        footer={van && tt && !daHuy && (lyDo === null ? <>
          <button type="button" className="vl-btn vl-btn-secondary mr-auto" onClick={() => setLyDo('')}><Ban className="w-4 h-4" /> Hủy số</button>
          <button type="button" className="vl-btn vl-btn-primary" disabled={dangLuu} onClick={() => void chay(() => suaVanBan(van, tt), 'Đã lưu')}><Save className="w-4 h-4" /> Lưu</button>
        </> : <>
          <button type="button" className="vl-btn vl-btn-secondary" onClick={() => setLyDo(null)}>Quay lại</button>
          <button type="button" className="vl-btn vl-btn-danger" disabled={dangLuu || !lyDo.trim()} onClick={() => void chay(async () => huySo(van, lyDo), 'Đã hủy số')}><Ban className="w-4 h-4" /> Xác nhận hủy số</button>
        </>)}
      >
        {van && tt && (
          <div className="p-5 space-y-4" {...track}>
            {daHuy && <div className="vl-alert vl-alert-light-danger text-sm">Số đã hủy: {thongTinHuy(van)}</div>}
            {lyDo !== null ? (
              <Field label="Lý do hủy" required hint="Số vẫn nằm trong sổ, không cấp lại và không khôi phục được trong app.">
                <textarea rows={3} autoFocus value={lyDo} onChange={e => setLyDo(e.target.value)} className={O_NHAP} />
              </Field>
            ) : (
              <fieldset disabled={daHuy} className={daHuy ? 'pointer-events-none' : ''}>
                <ThongTinFields key={van.id} value={tt} canLyDo={canLyDo} onChange={p => { if (p.ngay_vb) setCanLyDo(''); setTt(t => (t ? { ...t, ...p } : t)); }} />
              </fieldset>
            )}
          </div>
        )}
      </SideSheet>
      {dialog}
    </>
  );
}
