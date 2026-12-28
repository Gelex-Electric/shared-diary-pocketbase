/** Màn Sổ văn bản đi: tra cứu, sửa thông tin đi kèm, hủy số, xuất Excel 10 cột (Phụ lục IV Nghị định 30/2020). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, RefreshCw, Search } from 'lucide-react';
import { Select } from '../ui/Select';
import { EmptyState } from '../ui/dashboard';
import { toast } from '../../lib/toast';
import { docSo, loiVanThu, xuatSo } from '../../lib/vanThu';
import { CONG_TY, LOAI_VAN_BAN, type CongTy, type VanBanDi } from '../../lib/vanThuRules';
import { buildTerms, matchesTerms } from '../../lib/dm/search';
import { BangVanBan } from './BangVanBan';
import { ChiTietVanBan } from './ChiTietVanBan';
import { Field, O_NHAP } from './ThongTinFields';

const NAM_NAY = new Date().getFullYear();
const CAC_NAM = Array.from({ length: Math.max(1, NAM_NAY - 2025) }, (_, i) => String(NAM_NAY - i));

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
          : <BangVanBan rows={hien} onMo={setMo} />}
      </section>
      {rows !== null && hien.length > 0 && <p className="text-xs text-faint">{hien.length} văn bản. Excel xuất đúng các dòng đang lọc.</p>}

      <ChiTietVanBan van={mo} onClose={() => setMo(null)} onDoi={v => setRows(r => (r ?? []).map(x => (x.id === v.id ? v : x)))} />
    </div>
  );
}
