/** Màn Cấp số: chọn công ty, loại → xem các số đã cấp của loại đó và lấy số kế tiếp của năm. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, ListOrdered, PenLine, RefreshCw, Stamp } from 'lucide-react';
import { Select } from '../ui/Select';
import { useConfirm } from '../ui/ConfirmDialog';
import { EmptyState, Panel } from '../ui/dashboard';
import { toast } from '../../lib/toast';
import { today } from '../../lib/format';
import { capSoVanBan, docLoai, loiVanThu } from '../../lib/vanThu';
import {
  CAP_TRINH_KY, CONG_TY, LOAI_VAN_BAN, NAM_MO_SO, canhBaoCongTy, loiThongTin, loiThuTuNgay, ngayVN, soKyHieu, soTiepTheo, tenLoai,
  type CongTy, type ThongTinVanBan, type VanBanDi,
} from '../../lib/vanThuRules';
import { BangVanBan } from './BangVanBan';
import { ChiTietVanBan } from './ChiTietVanBan';
import { Field, O_NHAP, ThongTinFields } from './ThongTinFields';

const TRONG = (): ThongTinVanBan => ({
  ngay_vb: today(), trich_yeu: '', nguoi_ky: '', noi_nhan: '', nguoi_nhan_luu: '', so_ban: 1, ngay_chuyen: '', ky_nhan: '', link: '', ghi_chu: '', ly_do_bu: '',
});
const maMoi = () => crypto.randomUUID();

/** `active`: màn này được giữ sẵn khi sang Sổ văn bản đi, quay lại thì đọc lại vì số có thể vừa bị sửa hoặc hủy bên đó. */
export default function CapSoPage({ active = true }: { active?: boolean }) {
  /* Ba ô chọn để trống lúc mở màn (user chốt 28/12/2026): buộc Văn thư tự chọn, không cấp nhầm theo giá trị có sẵn. */
  const [congTy, setCongTy] = useState<CongTy | ''>('');
  const [loai, setLoai] = useState('');
  const [donVi, setDonVi] = useState('');
  const [tt, setTt] = useState<ThongTinVanBan>(TRONG);
  /** Các số đã cấp của loại đang chọn, mới nhất trước; `null` = đang đọc. */
  const [ds, setDs] = useState<VanBanDi[] | null>(null);
  const [batDau, setBatDau] = useState(1);
  const [loi, setLoi] = useState('');
  const [dangCap, setDangCap] = useState(false);
  const [moiCap, setMoiCap] = useState('');
  const [mo, setMo] = useState<VanBanDi | null>(null);
  const maYc = useRef(maMoi());
  const luot = useRef(0);
  const { confirm, dialog } = useConfirm();

  const nam = Number(tt.ngay_vb.slice(0, 4)) || new Date().getFullYear();
  const doc = useCallback(async (xoaCu: boolean) => {
    const l = ++luot.current;
    if (xoaCu) setDs(null);
    setLoi('');
    if (!congTy || !loai) return;
    try { const r = await docLoai(congTy, loai); if (l === luot.current) setDs(r); }
    catch (e) { if (l === luot.current) setLoi(loiVanThu(e)); }
  }, [congTy, loai]);
  useEffect(() => { setDs(null); setMoiCap(''); }, [congTy, loai]);
  useEffect(() => { if (active) void doc(false); }, [active, doc]);
  useEffect(() => { setBatDau(1); }, [congTy, loai, nam]);

  /** Số lớn nhất của năm (`undefined` = đang đọc, `null` = chưa có) và số làm mốc ngày: còn hiệu lực, không phải số bù. */
  const { cuoi, moc } = useMemo(() => {
    const r = ds?.filter(v => v.nam === nam);
    return { cuoi: r ? r[0] ?? null : undefined, moc: r?.find(v => v.trang_thai === 'da_cap' && !v.ly_do_bu) ?? null };
  }, [ds, nam]);

  const daChon = !!congTy && !!loai;
  const duKien = !daChon || cuoi === undefined ? '' : soKyHieu({ so: soTiepTheo(cuoi, batDau || 1), nam, cong_ty: congTy, loai, don_vi: donVi });

  const loiNgay = tt.ngay_vb ? loiThuTuNgay(tt.ngay_vb, moc) : '';
  /** Ô bắt buộc còn trống — đủ hết mới hiện số tiếp theo (user chốt 28/12/2026). */
  const thieu = [
    !congTy && 'công ty', !loai && 'loại văn bản', !donVi && 'cấp trình ký', !tt.trich_yeu.trim() && 'trích yếu nội dung',
    !tt.ngay_vb && 'ngày văn bản', loiNgay && !tt.ly_do_bu.trim() && 'lý do lấy số bù',
  ].filter(Boolean).join(', ');
  const chuaHien = thieu ? `Còn thiếu: ${thieu}.` : loiThongTin(tt, today());
  const nhamCongTy = congTy ? canhBaoCongTy(congTy, tt.trich_yeu) : '';
  const doiCongTy = (c: CongTy) => {
    if (c === 'CĐGETC') setDonVi('CĐCS');            // Công đoàn chỉ có một cấp
    else if (donVi === 'CĐCS') setDonVi('');
    setCongTy(c);
  };

  const cap = async () => {
    if (chuaHien || !congTy) { toast.warning('Chưa cấp được số', chuaHien); return; }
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
      setMoiCap(v.id);
      setDs(r => [v, ...(r ?? [])]);
      setTt(t => ({ ...TRONG(), ngay_vb: v.ly_do_bu ? today() : t.ngay_vb, nguoi_ky: t.nguoi_ky, noi_nhan: t.noi_nhan, nguoi_nhan_luu: t.nguoi_nhan_luu }));
      if (v.so_ky_hieu === duKien) toast.success('Đã cấp số', v.so_ky_hieu);
      else toast.warning(`Số được cấp là ${v.so_ky_hieu}`, `Số ${duKien} vừa có người khác lấy trước.`, { autoClose: false });
      void doc(false);
    } catch (e) {
      toast.error('Chưa cấp được số', loiVanThu(e));
      void doc(false);   // có thể người khác vừa cấp số: đọc lại để số tiếp theo và ô lý do hiện đúng
    }
    finally { setDangCap(false); }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <Panel title="Thông tin văn bản" sub={congTy ? CONG_TY[congTy] : 'Chọn công ty, loại văn bản và cấp trình ký'} icon={PenLine}>
          <div className="p-5 space-y-5">
            {nam < NAM_MO_SO && <div className="vl-alert vl-alert-light-warning text-sm">Sổ trong app mở từ ngày 01/01/{NAM_MO_SO}. Văn bản năm {nam} vẫn lấy số ở sổ cũ để không trùng.</div>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="Công ty" required>
                <Select value={congTy} onChange={v => doiCongTy(v as CongTy)}
                  options={(Object.keys(CONG_TY) as CongTy[]).map(c => ({ value: c, label: c, title: CONG_TY[c] }))} />
              </Field>
              <Field label="Loại văn bản" required>
                <Select value={loai} onChange={setLoai} searchable options={LOAI_VAN_BAN.map(l => ({ value: l.ma, label: `${l.ten} (${l.ma})` }))} />
              </Field>
              <Field label="Cấp trình ký" required>
                <Select value={donVi} onChange={setDonVi} options={CAP_TRINH_KY.map(d => ({ value: d, label: d }))} />
              </Field>
            </div>
            <ThongTinFields value={loiNgay ? tt : { ...tt, ly_do_bu: '' }} onChange={p => setTt(t => ({ ...t, ...p }))} canLyDo={loiNgay} />
            {nhamCongTy && <div className="vl-alert vl-alert-light-warning text-sm">{nhamCongTy}</div>}
          </div>
        </Panel>

        <Panel title="Số tiếp theo" sub={daChon ? `${tenLoai(loai)} · ${congTy} · năm ${nam}` : `Năm ${nam}`} icon={Stamp}>
          <div className="p-5 space-y-4">
            <div className="rounded-lg bg-accent-soft px-4 py-5 text-center">
              {chuaHien
                ? <p id="vt-so-tiep" className="text-sm text-soft">{thieu && <span className="block mb-1">Nhập đủ các ô bắt buộc để xem số.</span>}{chuaHien}</p>
                : <p id="vt-so-tiep" className="text-2xl font-bold text-accent break-words">{loi ? '—' : duKien || 'Đang đọc sổ…'}</p>}
              {!chuaHien && cuoi && <p className="text-xs text-soft mt-2">Số trước: {cuoi.so_ky_hieu}, ngày {ngayVN(cuoi.ngay_vb)}{cuoi.trang_thai === 'huy' ? ' (đã hủy)' : ''}</p>}
            </div>
            {loi && <div className="vl-alert vl-alert-light-danger text-sm">{loi}</div>}
            {daChon && cuoi === null && !loi && (
              <Field label="Số bắt đầu" hint="Dãy này chưa có số trong app. Đã cấp ngoài app tới số nào thì nhập số kế tiếp.">
                <input type="number" min={1} value={batDau || ''} onChange={e => setBatDau(Number(e.target.value))} className={O_NHAP} />
              </Field>
            )}
            {loi
              ? <button type="button" className="vl-btn vl-btn-secondary w-full justify-center" onClick={() => void doc(true)}><RefreshCw className="w-4 h-4" /> Tải lại</button>
              : <button type="button" className="vl-btn vl-btn-primary vl-btn-lg w-full justify-center" disabled={dangCap || (daChon && cuoi === undefined)} onClick={() => void cap()}>
                  <Stamp className="w-4 h-4" /> {dangCap ? 'Đang cấp số…' : 'Cấp số'}
                </button>}
            <p className="text-[11px] text-faint text-center">Lấy số sau khi văn bản đã được ký, chậm nhất ngày làm việc tiếp theo.</p>
          </div>
        </Panel>
      </div>

      <Panel title={daChon ? `${tenLoai(loai)} đã cấp số` : 'Văn bản đã cấp số'} icon={ListOrdered}
        sub={ds ? `${congTy} · ${ds.length} văn bản, mới nhất ở trên. Bấm vào dòng để xem hoặc sửa.` : congTy || undefined}>
        {!daChon ? <EmptyState icon={FileText} title="Chưa chọn loại văn bản" hint="Chọn công ty và loại văn bản, các số đã cấp của loại đó sẽ hiện ở đây." />
          : loi && !ds ? <p className="p-6 text-sm text-soft">Chưa đọc được danh sách.</p>
          : !ds ? <p className="p-6 text-sm text-soft">Đang đọc sổ…</p>
            : !ds.length ? <EmptyState icon={FileText} title={`Chưa có ${tenLoai(loai).toLocaleLowerCase('vi')} nào được cấp số`} hint={`Số đầu tiên của ${congTy} sẽ hiện ở đây.`} />
              : <BangVanBan gon rows={ds} moiCap={moiCap} onMo={setMo} />}
      </Panel>

      <ChiTietVanBan van={mo} onClose={() => setMo(null)} onDoi={v => setDs(r => (r ?? []).map(x => (x.id === v.id ? v : x)))} />
      {dialog}
    </div>
  );
}
