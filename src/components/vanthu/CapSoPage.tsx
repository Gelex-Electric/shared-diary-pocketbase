/** Màn Cấp số: nhập thông tin văn bản đã ký → lấy số kế tiếp của đúng công ty, năm, loại. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Hash, RefreshCw, Stamp } from 'lucide-react';
import { Select } from '../ui/Select';
import { useConfirm } from '../ui/ConfirmDialog';
import { toast } from '../../lib/toast';
import { today } from '../../lib/format';
import { capSoVanBan, kho, loiVanThu } from '../../lib/vanThu';
import {
  CONG_TY, DON_VI_GOI_Y, LOAI_VAN_BAN, NAM_MO_SO, canhBaoCongTy, chuanDonVi, daySoCua, donViMacDinh, loiThongTin, loiThuTuNgay, ngayVN, soKyHieu, soTiepTheo, tenLoai,
  LoiCanLyDo, type CongTy, type ThongTinVanBan, type VanBanDi,
} from '../../lib/vanThuRules';
import { Field, O_NHAP, ThongTinFields, saoChep } from './ThongTinFields';

const TRONG = (): ThongTinVanBan => ({
  ngay_vb: today(), trich_yeu: '', nguoi_ky: '', noi_nhan: '', nguoi_nhan_luu: '', so_ban: 1, ngay_chuyen: '', ky_nhan: '', link: '', ghi_chu: '', ly_do_bu: '',
});
const maMoi = () => crypto.randomUUID();

export default function CapSoPage() {
  const [congTy, setCongTy] = useState<CongTy>('GETC');
  const [loai, setLoai] = useState('TTr');
  const [donVi, setDonVi] = useState(donViMacDinh('GETC'));
  const [tt, setTt] = useState<ThongTinVanBan>(TRONG);
  /** `undefined` = đang đọc, `null` = dãy chưa có số nào. */
  const [cuoi, setCuoi] = useState<VanBanDi | null | undefined>(undefined);
  /** Số còn hiệu lực gần nhất (không tính số bù) — mốc để biết ngày có bị lùi không. */
  const [moc, setMoc] = useState<VanBanDi | null>(null);
  const [batDau, setBatDau] = useState(1);
  const [loi, setLoi] = useState('');
  const [dangCap, setDangCap] = useState(false);
  const [vuaCap, setVuaCap] = useState<VanBanDi[]>([]);
  const maYc = useRef(maMoi());
  const luot = useRef(0);
  const { confirm, dialog } = useConfirm();

  const nam = Number(tt.ngay_vb.slice(0, 4)) || new Date().getFullYear();
  const docCuoi = useCallback(async () => {
    const l = ++luot.current;
    setCuoi(undefined); setMoc(null); setLoi('');
    try {
      const day = { cong_ty: congTy, nam, day_so: daySoCua(loai) };
      const c = await kho.cuoi(day);
      const m = c && (c.trang_thai === 'huy' || c.ly_do_bu) ? await kho.lienKe(day, c.so, 'truoc') : c;
      if (l === luot.current) { setCuoi(c); setMoc(m); }
    } catch (e) { if (l === luot.current) setLoi(loiVanThu(e)); }
  }, [congTy, nam, loai]);
  useEffect(() => { setBatDau(1); void docCuoi(); }, [docCuoi]);

  const duKien = cuoi === undefined ? '' : soKyHieu({ so: soTiepTheo(cuoi, batDau || 1), nam, cong_ty: congTy, loai, don_vi: chuanDonVi(donVi) });

  const loiNgay = loiThuTuNgay(tt.ngay_vb, moc);
  const nhamCongTy = canhBaoCongTy(congTy, tt.trich_yeu);
  const doiCongTy = (c: CongTy) => {
    if (donVi === donViMacDinh(congTy)) setDonVi(donViMacDinh(c));
    setCongTy(c);
  };

  const cap = async () => {
    const sai = loiThongTin(tt, today());
    if (sai) { toast.warning('Chưa cấp được số', sai); return; }
    if (loiNgay && !tt.ly_do_bu.trim()) { toast.warning('Chưa cấp được số', 'Ngày văn bản lùi so với số trước. Ghi lý do lấy số bù rồi bấm lại.'); return; }
    const ok = await confirm({
      title: nhamCongTy ? `Có đúng văn bản của ${congTy} không?` : `Cấp số ${duKien}?`,
      message: `${nhamCongTy ? `${nhamCongTy} Số sắp cấp: ${duKien}. ` : ''}${loiNgay ? 'Đây là số bù. ' : ''}${tenLoai(loai)} của ${congTy}, ngày ${ngayVN(tt.ngay_vb)}. Số đã cấp không xóa được, cấp nhầm chỉ hủy kèm lý do.`,
      confirmLabel: nhamCongTy ? `Đúng, cấp cho ${congTy}` : 'Cấp số', cancelLabel: 'Quay lại', variant: nhamCongTy ? 'warning' : 'info',
    });
    if (!ok) return;
    setDangCap(true);
    try {
      const v = await capSoVanBan({ ...tt, cong_ty: congTy, loai, don_vi: donVi, ma_yc: maYc.current, so_bat_dau: batDau });
      maYc.current = maMoi();
      setVuaCap(r => [v, ...r]);
      setTt(t => ({ ...TRONG(), ngay_vb: v.ly_do_bu ? today() : t.ngay_vb, nguoi_ky: t.nguoi_ky, noi_nhan: t.noi_nhan, nguoi_nhan_luu: t.nguoi_nhan_luu }));
      if (v.so_ky_hieu === duKien) toast.success('Đã cấp số', v.so_ky_hieu);
      else toast.warning(`Số được cấp là ${v.so_ky_hieu}`, `Số ${duKien} vừa có người khác lấy trước.`, { autoClose: false });
      void docCuoi();
    } catch (e) {
      toast.error('Chưa cấp được số', loiVanThu(e));
      if (e instanceof LoiCanLyDo) void docCuoi();   // người khác vừa cấp số có ngày muộn hơn: đọc lại mốc để hiện ô lý do
    }
    finally { setDangCap(false); }
  };

  const chep = async (v: VanBanDi) =>
    (await saoChep(v.so_ky_hieu)) ? toast.success('Đã sao chép', v.so_ky_hieu) : toast.warning('Trình duyệt không cho sao chép', v.so_ky_hieu);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
      <section className="vl-card p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Công ty" required>
            <Select value={congTy} onChange={v => doiCongTy(v as CongTy)}
              options={(Object.keys(CONG_TY) as CongTy[]).map(c => ({ value: c, label: c, title: CONG_TY[c] }))} />
          </Field>
          <Field label="Loại văn bản" required>
            <Select value={loai} onChange={setLoai} searchable options={LOAI_VAN_BAN.map(l => ({ value: l.ma, label: `${l.ten} (${l.ma})` }))} />
          </Field>
          <Field label="Đơn vị soạn / chức danh" hint="Đứng cuối ký hiệu, ví dụ GĐ, KT-KD, HĐQT.">
            <input type="text" list="vt-don-vi" value={donVi} onChange={e => setDonVi(e.target.value)} onBlur={() => setDonVi(chuanDonVi(donVi))} className={O_NHAP} />
            <datalist id="vt-don-vi">{DON_VI_GOI_Y.map(d => <option key={d} value={d} />)}</datalist>
          </Field>
        </div>
        {nam < NAM_MO_SO && <div className="vl-alert vl-alert-light-warning text-sm">Sổ trong app mở từ ngày 01/01/{NAM_MO_SO}. Văn bản năm {nam} vẫn lấy số ở sổ cũ để không trùng.</div>}
        <ThongTinFields value={tt} onChange={p => setTt(t => ({ ...t, ...p }))} canLyDo={loiNgay} />
        {nhamCongTy && <div className="vl-alert vl-alert-light-warning text-sm">{nhamCongTy}</div>}
      </section>

      <aside>
        <section className="vl-card p-5 space-y-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-faint mb-1.5">Số tiếp theo</p>
            <p id="vt-so-tiep" className="text-xl font-bold text-ink break-words">{loi ? '—' : duKien || 'Đang đọc sổ…'}</p>
            {cuoi && <p className="text-xs text-soft mt-1">Số trước: {cuoi.so_ky_hieu}, ngày {ngayVN(cuoi.ngay_vb)}{cuoi.trang_thai === 'huy' ? ' (đã hủy)' : ''}</p>}
          </div>
          {loi && <div className="vl-alert vl-alert-light-danger text-sm">{loi}</div>}
          {cuoi === null && !loi && (
            <Field label="Số bắt đầu" hint={`Dãy "${tenLoai(loai)}" ${congTy} năm ${nam} chưa có số trong app. Đã cấp ngoài app tới số nào thì nhập số kế tiếp.`}>
              <input type="number" min={1} value={batDau || ''} onChange={e => setBatDau(Number(e.target.value))} className={O_NHAP} />
            </Field>
          )}
          {loi
            ? <button type="button" className="vl-btn vl-btn-secondary w-full justify-center" onClick={() => void docCuoi()}><RefreshCw className="w-4 h-4" /> Tải lại</button>
            : <button type="button" className="vl-btn vl-btn-primary w-full justify-center" disabled={dangCap || cuoi === undefined} onClick={() => void cap()}>
                <Stamp className="w-4 h-4" /> {dangCap ? 'Đang cấp số…' : 'Cấp số'}
              </button>}
          <p className="text-[11px] text-faint">Lấy số sau khi văn bản đã được ký, chậm nhất ngày làm việc tiếp theo.</p>
        </section>

        {vuaCap.length > 0 && (
          <section className="vl-card p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-faint mb-2">Vừa cấp</p>
            <ul className="space-y-2">
              {vuaCap.map(v => (
                <li key={v.id} className="flex items-start gap-2">
                  <Hash className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink break-words">{v.so_ky_hieu}</p>
                    <p className="text-xs text-soft truncate" title={v.trich_yeu}>{v.trich_yeu}</p>
                  </div>
                  <button type="button" className="vl-btn vl-btn-secondary vl-btn-sm" onClick={() => void chep(v)}><Copy className="w-3.5 h-3.5" /> Chép</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
      {dialog}
    </div>
  );
}
