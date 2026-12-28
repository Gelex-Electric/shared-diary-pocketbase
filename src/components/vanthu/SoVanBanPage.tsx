/** Màn Sổ văn bản đi: tra cứu, sửa thông tin đi kèm, hủy số, xuất Excel 10 cột (Phụ lục IV Nghị định 30/2020). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Copy, Download, ExternalLink, FileText, RefreshCw, Save, Search } from 'lucide-react';
import { Select } from '../ui/Select';
import { SideSheet } from '../ui/SideSheet';
import { EmptyState } from '../ui/dashboard';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { toast } from '../../lib/toast';
import { docSo, huySo, loiVanThu, suaVanBan, xuatSo } from '../../lib/vanThu';
import { CONG_TY, LOAI_VAN_BAN, LoiCanLyDo, ngayCap, ngayVN, tenLoai, type CongTy, type ThongTinVanBan, type VanBanDi } from '../../lib/vanThuRules';
import { buildTerms, matchesTerms } from '../../lib/dm/search';
import { Field, O_NHAP, ThongTinFields, saoChep } from './ThongTinFields';

const NAM_NAY = new Date().getFullYear();
const CAC_NAM = Array.from({ length: Math.max(1, NAM_NAY - 2025) }, (_, i) => String(NAM_NAY - i));
const thongTin = (v: VanBanDi): ThongTinVanBan => ({
  ngay_vb: v.ngay_vb, trich_yeu: v.trich_yeu, nguoi_ky: v.nguoi_ky, noi_nhan: v.noi_nhan, nguoi_nhan_luu: v.nguoi_nhan_luu,
  so_ban: v.so_ban, ngay_chuyen: v.ngay_chuyen, ky_nhan: v.ky_nhan, link: v.link, ghi_chu: v.ghi_chu, ly_do_bu: v.ly_do_bu,
});

export default function SoVanBanPage() {
  const [congTy, setCongTy] = useState<CongTy>('GETC');
  const [nam, setNam] = useState(String(NAM_NAY));
  const [loai, setLoai] = useState('');
  const [tim, setTim] = useState('');
  const [rows, setRows] = useState<VanBanDi[] | null>(null);
  const [loi, setLoi] = useState('');
  const [mo, setMo] = useState<VanBanDi | null>(null);
  const luot = useRef(0);

  const tai = useCallback(async () => {
    const l = ++luot.current;
    setRows(null); setLoi('');
    try { const r = await docSo(congTy, Number(nam)); if (l === luot.current) setRows(r); }
    catch (e) { if (l === luot.current) { setRows([]); setLoi(loiVanThu(e)); } }
  }, [congTy, nam]);
  useEffect(() => { void tai(); }, [tai]);

  const hien = useMemo(() => {
    const terms = buildTerms(tim);
    return (rows ?? []).filter(v => (!loai || v.loai === loai)
      && matchesTerms([v.so_ky_hieu, v.trich_yeu, v.nguoi_ky, v.noi_nhan, v.ghi_chu, v.ly_do_bu], terms));
  }, [rows, loai, tim]);

  const xuat = async () => {
    try { await xuatSo(congTy, Number(nam), hien); } catch { toast.error('Không xuất được Excel', 'Thử lại sau ít phút.'); }
  };

  return (
    <div className="space-y-5">
      <section className="vl-card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[150px_120px_220px_minmax(0,1fr)_auto] gap-3 items-end">
          <Field label="Công ty"><Select value={congTy} onChange={v => setCongTy(v as CongTy)} options={(Object.keys(CONG_TY) as CongTy[]).map(c => ({ value: c, label: c, title: CONG_TY[c] }))} /></Field>
          <Field label="Năm"><Select value={nam} onChange={setNam} options={CAC_NAM.map(n => ({ value: n, label: n }))} /></Field>
          <Field label="Loại văn bản">
            <Select value={loai} onChange={setLoai} searchable options={[{ value: '', label: 'Tất cả' }, ...LOAI_VAN_BAN.map(l => ({ value: l.ma, label: `${l.ten} (${l.ma})` }))]} />
          </Field>
          <Field label="Tìm văn bản">
            <div className="relative">
              <Search className="w-4 h-4 text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" value={tim} onChange={e => setTim(e.target.value)} placeholder="Số, trích yếu, người ký, nơi nhận… (không cần dấu)" className={`${O_NHAP} pl-10`} />
            </div>
          </Field>
          <div className="flex gap-2">
            <button type="button" className="vl-btn vl-btn-secondary" onClick={() => void tai()} title="Tải lại" aria-label="Tải lại"><RefreshCw className="w-4 h-4" /></button>
            <button type="button" className="vl-btn vl-btn-primary whitespace-nowrap" disabled={!hien.length} onClick={() => void xuat()}><Download className="w-4 h-4" /> Xuất Excel</button>
          </div>
        </div>
      </section>

      {loi && <div className="vl-alert vl-alert-light-danger text-sm">{loi}</div>}

      <section className="vl-card overflow-hidden">
        {rows === null ? <p className="p-6 text-sm text-soft">Đang đọc sổ…</p>
          : !hien.length ? <EmptyState icon={FileText} title="Chưa có văn bản" hint={rows.length ? 'Không có văn bản khớp bộ lọc.' : `Sổ ${congTy} năm ${nam} chưa cấp số nào trong app.`} />
          : (
            <div className="overflow-x-auto">
              <table className="vl-table w-full min-w-[860px] text-left">
                <thead><tr><th>Số, ký hiệu</th><th>Ngày</th><th>Loại và trích yếu</th><th>Người ký</th><th>Nơi nhận</th><th className="text-right">Số bản</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  {hien.map(v => (
                    <tr key={v.id} className="cursor-pointer" onClick={() => setMo(v)}>
                      <td className="whitespace-nowrap">
                        <button type="button" className={`font-semibold text-accent hover:underline ${v.trang_thai === 'huy' ? 'line-through' : ''}`}>{v.so_ky_hieu}</button>
                      </td>
                      <td className="whitespace-nowrap">
                        {ngayVN(v.ngay_vb)}
                        {ngayCap(v) !== v.ngay_vb && <span className="block text-[11px] text-faint">cấp {ngayVN(ngayCap(v))}</span>}
                      </td>
                      <td><span className="text-soft">{tenLoai(v.loai)}: </span>{v.trich_yeu}</td>
                      <td>{v.nguoi_ky || '—'}</td>
                      <td>{v.noi_nhan || '—'}</td>
                      <td className="text-right">{v.so_ban}</td>
                      <td>{v.trang_thai === 'huy' ? <span className="vl-badge vl-badge-danger">Đã hủy</span> : v.ly_do_bu ? <span className="vl-badge vl-badge-warning" title={v.ly_do_bu}>Số bù</span> : <span className="vl-badge vl-badge-success">Đã cấp</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
      {rows !== null && hien.length > 0 && <p className="text-xs text-faint">{hien.length} văn bản. Excel xuất đúng các dòng đang lọc.</p>}

      <ChiTiet van={mo} onClose={() => setMo(null)} onDoi={v => setRows(r => (r ?? []).map(x => (x.id === v.id ? v : x)))} />
    </div>
  );
}

function ChiTiet({ van, onClose, onDoi }: { van: VanBanDi | null; onClose: () => void; onDoi: (v: VanBanDi) => void }) {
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
  const chep = async () => {
    if (!van) return;
    if (await saoChep(van.so_ky_hieu)) toast.success('Đã sao chép', van.so_ky_hieu); else toast.warning('Trình duyệt không cho sao chép', van.so_ky_hieu);
  };

  return (
    <>
      <SideSheet
        open={!!van && !!tt} onClose={() => void requestClose()}
        title={van?.so_ky_hieu} subtitle={van ? `${tenLoai(van.loai)} · ${CONG_TY[van.cong_ty]}${van.nguoi_cap ? ` · Người cấp: ${van.nguoi_cap}` : ''} · Ngày cấp: ${ngayVN(ngayCap(van))}` : ''}
        headerExtra={<>
          <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={() => void chep()}><Copy className="w-3.5 h-3.5" /> Chép số</button>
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
            {daHuy && <div className="vl-alert vl-alert-light-danger text-sm">Số đã hủy: {van.ly_do_huy}</div>}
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
