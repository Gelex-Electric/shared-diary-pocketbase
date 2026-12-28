import React, { useState } from 'react';
import { pb } from '../lib/pocketbase';
import { toast } from '../lib/toast';
import { motion } from 'motion/react';
import { User, Lock, Eye, EyeOff, AlertCircle, Activity, Briefcase, Package, Stamp, LoaderCircle, type LucideIcon } from 'lucide-react';
import ThemeToggle from './ui/ThemeToggle';
import { LoginArt } from './LoginArt';
import logo from '../assets/logo-getc.svg';
import { GROUP_SHORT, userGroupOf, type UserGroup } from '../lib/userGroup';

const APP_NAME = 'Phần mềm hệ thống GETC';
const CONG_TY = 'Công ty Cổ phần Mua bán điện GELEX';

const NHOM: { id: UserGroup; icon: LucideIcon }[] = [
  { id: 'van_hanh', icon: Activity },
  { id: 'kinh_doanh', icon: Briefcase },
  { id: 'vat_tu', icon: Package },
  { id: 'van_thu', icon: Stamp },
];

/** Sai tên, sai mật khẩu hay sai nhóm đều MỘT câu này (user chốt 28/12/2026): không để lộ tài khoản có thật hay thuộc nhóm nào. */
const LOI_DANG_NHAP = 'Tên đăng nhập hoặc mật khẩu không đúng.';
const LOI_KET_NOI = 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';

/** Nhóm đăng nhập lần trước trên máy này — đỡ chọn nhầm, vì câu báo lỗi không nói là sai nhóm. */
function nhomLanTruoc(): UserGroup {
  try {
    const m = localStorage.getItem('loginMode');
    return NHOM.find(n => n.id === m)?.id ?? 'van_hanh';
  } catch { return 'van_hanh'; }
}

const O_NHAP =
  'w-full h-12 pl-11 pr-4 rounded-xl border text-ink text-[15px] outline-none transition bg-[var(--glass-field)] ' +
  'focus:ring-2 focus:ring-[var(--focus-ring)]';
const VIEN = { borderColor: 'var(--glass-line)' };
const NHAN = 'mb-1.5 block text-sm font-semibold text-ink';

/** Logo bản cho nền tối: đỏ giữ nguyên, phần chữ xám nâng sáng để đọc được trên nền xanh đậm. */
function ThuongHieu({ gon = false }: { gon?: boolean }) {
  return (
    <div className={`flex items-center ${gon ? 'gap-3' : 'gap-5'}`}>
      <img src={logo} alt="GELEX GETC" width={428} height={76} className={`w-auto shrink-0 ${gon ? 'h-6' : 'h-10'}`} />
      <p className={`min-w-0 border-l pl-3 font-medium leading-snug text-white/85 ${gon ? 'text-xs' : 'pl-5 text-sm'}`} style={{ borderColor: 'rgb(255 255 255 / .3)' }}>{CONG_TY}</p>
    </div>
  );
}

export default function Login() {
  const [mode, setMode] = useState<UserGroup>(nhomLanTruoc);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError('Nhập tên đăng nhập và mật khẩu.'); return; }
    setError('');
    setIsLoading(true);
    try {
      await pb.collection('users').authWithPassword(username.trim(), password);

      // Nhóm của tài khoản không khớp nhóm đang chọn: không cho vào, báo như sai mật khẩu.
      if (userGroupOf(pb.authStore.model) !== mode) {
        pb.authStore.clear();
        setError(LOI_DANG_NHAP);
        return;
      }

      try { localStorage.setItem('loginMode', mode); } catch { /* ignore */ }

      const who = pb.authStore.model?.name || username.trim();
      toast.success('Đăng nhập thành công', `Xin chào, ${who}.`, { position: 'top right' });
    } catch (err) {
      const st = (err as { status?: number })?.status ?? 0;
      setError(st === 0 || st >= 500 ? LOI_KET_NOI : LOI_DANG_NHAP);
    } finally {
      setIsLoading(false);
    }
  };

  const xemCapsLock = (e: React.KeyboardEvent) => setCapsLock(e.getModifierState('CapsLock'));

  return (
    <div className="relative isolate min-h-dvh overflow-hidden grid grid-rows-[auto_1fr] lg:grid-rows-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
      style={{ background: 'linear-gradient(135deg, var(--brand-1), var(--brand-2))' }}>
      {/* Quầng sáng phía sau khung kính: có mảng đậm nhạt thì kính mờ mới lộ ra. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-24 -top-28 h-[440px] w-[440px] rounded-full blur-3xl" style={{ background: 'var(--info)', opacity: 0.5 }} />
        <div className="absolute -bottom-32 right-[26%] h-[460px] w-[460px] rounded-full blur-3xl" style={{ background: 'var(--accent)', opacity: 0.6 }} />
        <div className="absolute bottom-[12%] -right-16 h-[260px] w-[260px] rounded-full blur-3xl" style={{ background: 'var(--accent-2)', opacity: 0.55 }} />
      </div>

      {/* Bên trái: thương hiệu. Màn nhỏ chỉ còn một dải trên cùng. */}
      <aside className="text-white">
        <div className="px-5 pt-5 lg:hidden"><ThuongHieu gon /></div>
        <div className="hidden h-full min-h-dvh flex-col justify-between gap-6 p-10 xl:p-14 lg:flex">
          <ThuongHieu />
          <LoginArt className="mx-auto w-full max-w-[620px] max-h-[40vh]" />
          <div className="max-w-[520px]">
            <h1 className="text-3xl xl:text-4xl font-bold leading-tight">{APP_NAME}</h1>
            <p className="mt-3 text-base text-white/80">Vận hành lưới điện, kinh doanh, vật tư và văn thư trên cùng một hệ thống.</p>
          </div>
        </div>
      </aside>

      {/* Bên phải: form */}
      <main className="flex items-start justify-center px-4 py-6 sm:items-center sm:px-8 sm:py-8 [@media(max-height:720px)]:sm:py-3">
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
          className="vl-glass relative w-full max-w-[480px] p-6 sm:p-9 [@media(max-height:720px)]:sm:py-5"
        >
          <div className="absolute right-4 top-4 sm:right-6 sm:top-6"><ThemeToggle /></div>
          <h2 className="text-2xl font-bold text-ink">Đăng nhập</h2>
          <p className="mt-1.5 pr-10 text-sm text-dim">Chọn nhóm của bạn, rồi nhập tài khoản được cấp.</p>

          <form onSubmit={handleLogin} noValidate className="mt-6 space-y-5 [@media(max-height:720px)]:mt-4 [@media(max-height:720px)]:space-y-3.5">
            <fieldset>
              <legend className={NHAN}>Nhóm</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {NHOM.map(({ id, icon: Icon }) => {
                  const chon = id === mode;
                  return (
                    <label key={id}
                      className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-[13px] font-semibold transition-colors focus-within:ring-2 focus-within:ring-[var(--focus-ring)] ${
                        chon ? 'bg-accent text-[var(--on-accent)]' : 'bg-[var(--glass-field)] text-dim hover:text-ink'}`}
                      style={{ borderColor: chon ? 'var(--accent)' : 'var(--glass-line)' }}>
                      <input type="radio" name="nhom" value={id} checked={chon} className="sr-only"
                        onChange={() => { setMode(id); setError(''); }} />
                      <Icon className="h-5 w-5" />
                      <span className="whitespace-nowrap">{GROUP_SHORT[id]}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label htmlFor="login-username" className={NHAN}>Tên đăng nhập</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
                <input id="login-username" type="text" value={username} autoComplete="username" autoCapitalize="none" spellCheck={false}
                  onChange={e => { setUsername(e.target.value); setError(''); }} placeholder="Nhập tên đăng nhập" className={O_NHAP} style={VIEN} />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className={NHAN}>Mật khẩu</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
                <input id="login-password" type={showPassword ? 'text' : 'password'} value={password} autoComplete="current-password"
                  onChange={e => { setPassword(e.target.value); setError(''); }} onKeyDown={xemCapsLock} onKeyUp={xemCapsLock} onBlur={() => setCapsLock(false)}
                  placeholder="Nhập mật khẩu" className={`${O_NHAP} pr-12`} style={VIEN} />
                <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-faint transition-colors hover:text-dim">
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
              {capsLock && <p className="mt-1.5 text-xs font-medium text-warn">Đang bật Caps Lock.</p>}
            </div>

            {error && (
              <div role="alert" className="vl-alert flex items-center gap-2 text-sm font-medium text-bad"
                style={{ background: 'color-mix(in srgb, var(--danger) 9%, var(--surface-1))', borderRadius: 12 }}>
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <button type="submit" disabled={isLoading} className="vl-btn vl-btn-primary vl-btn-lg h-12 w-full justify-center" style={{ borderRadius: 12 }}>
              {isLoading ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Đang đăng nhập…</> : 'Đăng nhập'}
            </button>
          </form>

          <p className="mt-6 text-center text-[13px] text-dim">Quên mật khẩu hoặc chưa có tài khoản? Liên hệ quản trị viên.</p>
        </motion.div>
      </main>
    </div>
  );
}
