#!/usr/bin/env node
/**
 * BỘ THU DỮ LIỆU HES — chạy trên PC (Task Scheduler mỗi 20 phút), thay `daily-pipeline.yml`.
 * Plan: `<ROOT>/plans/2026-12-21-pipeline-task-scheduler-pc.md` (user duyệt 21/12/2026).
 *
 * Vì sao: từ ~11/12/2026 HES tự chặn IP gọi quá ~400 request trong vài phút (đo qua 5G
 * 21/12), GitHub/Railway bị chặn hẳn. Pipeline cũ cần ~520 request/đêm nên không chạy
 * xong được nữa. Nay chỉ PC gọi HES, theo hạn mức, và chịu được việc bị chặn giữa chừng.
 *
 * Mỗi lần chạy:
 *   1. Đợt (batch) = các ngày còn thiếu trên `origin/main` (ngày cuối có ThongSo+1 → hôm qua,
 *      tối đa 30 ngày). Đợt lưu trong `state.json`, giữ nguyên tới khi đẩy xong.
 *   2. THU: tải từng câu trả lời HES còn thiếu vào bộ đệm `cache/<đợt>/` — chỉ số
 *      `GetMeterDataByDate` mỗi công tơ × ngày, thông số `GetInstantByDate` mỗi công tơ
 *      cho CẢ khoảng ngày. Tối đa MAX_REQ request/lần, nhịp GAP_MS. Lỗi kết nối 2 lần
 *      liền ⇒ coi là bị chặn: dừng, lần sau (20 phút) thu tiếp phần còn lại.
 *   3. ĐỦ bộ đệm ⇒ TÍNH: chạy nguyên các script pipeline cũ trong worktree `main` với
 *      `HES_CACHE_DIR` (lib/hes_api.mjs đọc file, không gọi HES) ⇒ cùng định dạng file,
 *      cùng cảnh báo `--notify`. Rồi commit + push `main` như bước cuối workflow cũ,
 *      chép file ngày sang thư mục lưu trữ vĩnh viễn, xoá bộ đệm.
 *   4. `fetch_meter_info.py` (GetMeter từng công tơ → trạm, ~175 request) chỉ chạy
 *      METERINFO_DAYS ngày/lần (mặc định 7) — trạm hiếm khi đổi.
 *
 * Bước nào hỏng thì dừng, giữ đợt + bộ đệm, lần sau làm lại (bộ đệm còn nên không gọi
 * lại HES). Worktree dữ liệu luôn `reset --hard origin/main` trước khi tính.
 *
 * Env (do `<ROOT>/.claude/hes_collector.cmd` đặt):
 *   VIBE_ROOT     thư mục gốc project (bắt buộc)
 *   API_USER/API_PASS  tài khoản HES
 *   PB_EMAIL/PB_PASS   không có thì đọc PB_ADMIN_EMAIL/PB_ADMIN_PASSWORD từ Railway CLI
 *                      (chỉ giữ trong env tiến trình, không in, không ghi file)
 *   MAX_REQ (300) · GAP_MS (500, ≈ 2 request/giây — EMIC giới hạn 25/10 giây) · METERINFO_DAYS (7) · DRY_RUN=1 (chỉ in việc cần làm)
 *
 *   node scripts/hes_collector.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const CODE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = process.env.VIBE_ROOT;
if (!ROOT) { console.error('Thiếu VIBE_ROOT.'); process.exit(1); }
const AUX = join(ROOT, '10. App - Du lieu phu tro');
const APP_DIR = join(ROOT, 'App');
const DATA_WT = join(AUX, 'pipeline-worktree');
const STATE_DIR = join(AUX, 'HES thu thap');
const ARCHIVE_DIR = join(AUX, 'Luu tru 30min');
const STATE_FILE = join(STATE_DIR, 'state.json');
const LOCK_FILE = join(STATE_DIR, 'lock.json');

const MAX_REQ = Number(process.env.MAX_REQ || 300);
const GAP_MS = Number(process.env.GAP_MS || 500);   // ~2 request/giây (EMIC: giới hạn 25 request/10 giây)
const METERINFO_DAYS = Number(process.env.METERINFO_DAYS || 7);
const MAX_BATCH_DAYS = 30;
const DRY = process.env.DRY_RUN === '1';
const BASE_URL = process.env.HES_BASE_URL || 'http://14.225.175.172:8899/api';
const RAILWAY = { bin: join(homedir(), '.railway', 'bin', 'railway.exe'),
  project: '61cd89f7-c5a3-4cf1-9b88-4b8d53528f9a', service: 'be6026b0-718b-441d-9ea8-b2f3360a7e6f',
  environment: '0498628d-33d1-4212-821f-d8e8a07f9f07' };

const now = () => new Date().toLocaleString('sv-SE').slice(0, 19);
const log = (s) => console.log(`[${now()}] ${s}`);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
function todayVn() {
  const n = new Date();
  const vn = new Date(n.getTime() + (7 * 60 + n.getTimezoneOffset()) * 60000);
  return ymd(vn);
}
const readJson = (f, dflt) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return dflt; } };
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2) + '\n', 'utf8');
const git = (...args) => execFileSync('git', ['-C', DATA_WT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/* ------------------------------ khoá chạy chồng ------------------------------ */
function takeLock() {
  mkdirSync(STATE_DIR, { recursive: true });
  const old = readJson(LOCK_FILE, null);
  if (old && Date.now() - old.at < 3 * 3600_000) {
    let alive = true;
    try { process.kill(old.pid, 0); } catch { alive = false; }
    if (alive) { log(`Lần chạy khác (pid ${old.pid}) đang chạy — thoát.`); return false; }
  }
  writeJson(LOCK_FILE, { pid: process.pid, at: Date.now() });
  return true;
}
const releaseLock = () => rmSync(LOCK_FILE, { force: true });

/* ------------------------------ worktree dữ liệu ------------------------------ */
function syncDataWorktree() {
  if (!existsSync(join(DATA_WT, '.git'))) {
    log(`Tạo worktree dữ liệu ${DATA_WT}`);
    execFileSync('git', ['-C', APP_DIR, 'fetch', 'origin', 'main'], { stdio: 'ignore' });
    execFileSync('git', ['-C', APP_DIR, 'worktree', 'add', '--detach', DATA_WT, 'origin/main'], { stdio: 'ignore' });
  }
  git('fetch', 'origin', 'main');
  git('reset', '--hard', 'origin/main');
  git('clean', '-fdq', 'public');
}

/** Ngày cuối cùng có dữ liệu trên main = min(ngày cuối ThongSo, ngày cuối ChiSo). */
function lastDataDay() {
  const last = (dir) => {
    const days = readdirSync(join(DATA_WT, 'public', dir))
      .map(f => /^(\d{4}-\d{2}-\d{2})\.csv$/.exec(f)?.[1]).filter(Boolean).sort();
    return days[days.length - 1] ?? '';
  };
  const a = last('ThongSo_30min'), b = last('ChiSo_30min');
  return a < b ? a : b;
}

/* ------------------------------ đăng nhập ------------------------------ */
function ensurePbEnv() {
  if (process.env.PB_EMAIL && process.env.PB_PASS) return;
  const out = execFileSync(RAILWAY.bin, ['variables', '--service', RAILWAY.service, '--environment',
    RAILWAY.environment, '--project', RAILWAY.project, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const v = JSON.parse(out);
  if (!v.PB_ADMIN_EMAIL || !v.PB_ADMIN_PASSWORD) throw new Error('Railway không trả PB_ADMIN_EMAIL/PB_ADMIN_PASSWORD.');
  process.env.PB_EMAIL = v.PB_ADMIN_EMAIL;
  process.env.PB_PASS = v.PB_ADMIN_PASSWORD;
}

/** Một lời gọi HES THẬT, MỘT lần thử: trả {data} | {net: true} (lỗi kết nối) | {err}. */
async function hesOnce(path, params, timeoutMs = 20000) {
  try {
    const r = await fetch(`${BASE_URL}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (r.status >= 500) return { err: `HTTP ${r.status}` };
    return { data: await r.json() };
  } catch (e) {
    return { net: true, err: String(e?.cause?.code || e?.name || e).slice(0, 60) };
  }
}

async function hesLogin() {
  const r = await hesOnce('Login', { UserAccount: process.env.API_USER || '', Password: process.env.API_PASS || '' });
  if (!r.data) return { net: !!r.net, err: r.err };
  const d = Array.isArray(r.data) ? r.data[0] ?? {} : r.data;
  return String(d.CODE) === '1' ? { token: d.TOKEN } : { err: `Login: ${d.MESSAGE}` };
}

/* ------------------------------ danh sách việc ------------------------------ */
async function buildJobs(batch, cacheDir) {
  /* Cùng danh sách công tơ như hai script tải cũ: HES (metterinfo) ∪ đang treo ∪ mọi lần
     treo giao khoảng ngày. Công tơ thừa thì bộ đệm có file rỗng, vô hại. */
  const { stamp, cacheFile } = await import('./lib/hes_api.mjs');
  const { pbLogin, liveMeters } = await import('./lib/pb_meters.mjs');
  const { metersForRange } = await import('./lib/thongso.mjs');
  const { hesSerials } = await import('./lib/hes_list.mjs');
  const pb = await pbLogin();
  const { meters, assets } = await liveMeters(pb);
  const serials = [...new Set([...hesSerials(join(DATA_WT, 'public', 'metterinfo.csv')),
    ...meters.map(m => m.serial), ...metersForRange(assets, batch.from, batch.to)])].filter(Boolean).sort();

  const jobs = [];
  const tsStart = parse(batch.from), tsEnd = parse(batch.to); tsEnd.setHours(23, 59, 59, 0);
  for (const sn of serials) {
    const params = { MeterNo: sn, StartDate: stamp(tsStart), EndDate: stamp(tsEnd) };
    jobs.push({ path: 'GetInstantByDate', params, file: cacheFile(cacheDir, 'GetInstantByDate', params) });
  }
  for (let d = batch.from; d <= batch.to; d = addDays(d, 1)) {
    const s = parse(d), e = parse(d); e.setHours(23, 59, 59, 0);
    for (const sn of serials) {
      const params = { MeterNo: sn, StartDate: stamp(s), EndDate: stamp(e) };
      jobs.push({ path: 'GetMeterDataByDate', params, file: cacheFile(cacheDir, 'GetMeterDataByDate', params) });
    }
  }
  return { serials, jobs };
}

/** Tải các việc còn thiếu. Trả 'done' | 'budget' | 'blocked'. */
async function collect(pending) {
  const login = await hesLogin();
  if (!login.token) { log(`HES không vào được (${login.err}) — coi như đang bị chặn, thử lại lần sau.`); return 'blocked'; }
  let token = login.token, used = 1, netFails = 0, saved = 0;
  for (const j of pending) {
    if (used >= MAX_REQ) { log(`Đủ hạn mức ${MAX_REQ} request — lưu ${saved} câu trả lời, phần còn lại để lần sau.`); return 'budget'; }
    await sleep(GAP_MS);
    let r = await hesOnce(j.path, { ...j.params, Token: token }); used++;
    if (r.data && !Array.isArray(r.data) && String(r.data.MESSAGE ?? '').toLowerCase() === 'invalid token') {
      const l = await hesLogin(); used++;
      if (!l.token) { log(`Đăng nhập lại HES lỗi (${l.err}) — dừng.`); return 'blocked'; }
      token = l.token;
      r = await hesOnce(j.path, { ...j.params, Token: token }); used++;
    }
    if (r.net) {
      if (++netFails >= 2) { log(`Bị chặn (lỗi kết nối 2 lần liền: ${r.err}) sau ${used} request — lưu ${saved} câu trả lời, thử lại lần sau.`); return 'blocked'; }
      continue;
    }
    netFails = 0;
    if (!r.data) continue;                       // 5xx: bỏ qua, lần sau thử lại
    writeFileSync(j.file, JSON.stringify(r.data), 'utf8');
    saved++;
  }
  log(`Thu xong phần còn thiếu: ${saved} câu trả lời, ${used} request.`);
  return 'done';
}

/* ------------------------------ tính + đẩy ------------------------------ */
function run(label, cmd, args, env = {}) {
  log(`▶ ${label}`);
  const r = spawnSync(cmd, args, { cwd: DATA_WT, env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30 * 60_000 });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  if (out) console.log(out.split(/\r?\n/).map(l => `    ${l}`).join('\n'));
  if (r.status !== 0) throw new Error(`${label} lỗi (mã ${r.status ?? r.signal ?? r.error?.message})`);
}

/**
 * Cập nhật danh sách công tơ + trạm (~175 request HES THẬT). Chỉ chạy khi lần chạy này
 * CHƯA gọi HES (không cộng dồn với phần thu, tránh vượt ngưỡng chặn). Trả true nếu đã chạy.
 */
function maybeMeterInfo(state, hesUsedThisRun) {
  const last = state.meterInfoAt ? Date.parse(state.meterInfoAt) : 0;
  if (hesUsedThisRun || Date.now() - last < METERINFO_DAYS * 86400_000) return false;
  try {
    run('Danh sách công tơ + trạm (fetch_meter_info.py, gọi HES)', 'python', ['-u', join(CODE_DIR, 'scripts', 'fetch_meter_info.py')],
      { USER_ID: '2', PYTHONIOENCODING: 'utf-8' });
    return true;
  } catch (e) {
    log(`[CẢNH BÁO] ${e.message} — giữ metterinfo.csv cũ, lần sau chạy lại.`);
    git('checkout', '--', 'public/metterinfo.csv');
    return false;
  }
}

function computeAndPush(batch, cacheDir, state, hesUsedThisRun) {
  const S = (f) => join(CODE_DIR, 'scripts', f);
  const env = { HES_CACHE_DIR: cacheDir, TZ: 'Asia/Ho_Chi_Minh', PYTHONIOENCODING: 'utf-8' };
  const days = [];
  for (let d = batch.from; d <= batch.to; d = addDays(d, 1)) days.push(d);

  const meterInfoRan = maybeMeterInfo(state, hesUsedThisRun);
  run(`Thông số 30 phút ${batch.from} → ${batch.to}`, process.execPath, [S('fetch_thongso_30min.mjs'), '--from', batch.from, '--to', batch.to], env);
  for (const d of days) run(`Chỉ số 30 phút ${d}`, process.execPath, [S('fetch_hes_index.mjs'), '--notify'], { ...env, TARGET_DATE: d });
  run('Vòng đời công tơ', process.execPath, [S('meter_lifecycle.mjs')], env);
  for (const d of days) {
    run(`Pmax ${d}`, process.execPath, [S('pmax_daily.mjs')], { ...env, TARGET_DATE: d });
    run(`Pmax lộ ${d}`, process.execPath, [S('pmax_line_daily.mjs')], { ...env, TARGET_DATE: d });
    run(`Đối soát đầu nguồn ${d}`, process.execPath, [S('head_balance_daily.mjs'), '--notify'], { ...env, TARGET_DATE: d });
  }
  run('Tổn thất MBA (30 phút + ngày)', process.execPath, [S('loss_daily.mjs')], env);
  run('Tổn thất MBA (tháng)', 'python', [S('monthly_transformer_loss.py')], env);

  /* Commit giống hệt bước cuối của daily-pipeline.yml cũ. */
  git('add', '-A', 'public/ChiSo_30min', 'public/ThongSo_30min');
  git('add', 'public/meter_lifecycle.csv', 'public/metterinfo.csv', 'public/pmax_daily.csv', 'public/pmax_line_daily.csv',
    'public/head_balance_daily.csv', 'public/transformer_loss_30min.csv', 'public/transformer_loss_daily.csv',
    'public/transformer_loss_monthly.csv');
  const staged = git('diff', '--cached', '--name-only');
  if (!staged) { log('Không có thay đổi để commit.'); return; }
  const range = batch.from === batch.to ? batch.from : `${batch.from} → ${batch.to}`;
  git('-c', 'user.name=hes-collector (PC)', '-c', 'user.email=hes-collector@noreply.local',
    'commit', '-q', '-m', `chore: hes collector ${range} (${now()} ICT)`);
  git('pull', '-q', '--rebase', 'origin', 'main');
  git('push', '-q', 'origin', 'HEAD:main');
  log(`✔ Đã push main: ${git('log', '--oneline', '-1')}`);
  if (meterInfoRan) state.meterInfoAt = new Date().toISOString();

  /* Lưu trữ vĩnh viễn (task "Luu tru 30min" cũng lưu từ git — đây chỉ cho có ngay). */
  for (const dir of ['ChiSo_30min', 'ThongSo_30min']) {
    mkdirSync(join(ARCHIVE_DIR, dir), { recursive: true });
    for (const d of days) {
      const src = join(DATA_WT, 'public', dir, `${d}.csv`);
      if (existsSync(src)) copyFileSync(src, join(ARCHIVE_DIR, dir, `${d}.csv`));
    }
  }
}

/* ------------------------------ main ------------------------------ */
async function main() {
  if (!takeLock()) return;
  try {
    const state = readJson(STATE_FILE, {});
    syncDataWorktree();
    const yesterday = addDays(todayVn(), -1);

    if (!state.batch) {
      const last = lastDataDay();
      let from = last ? addDays(last, 1) : yesterday;
      if (from < addDays(yesterday, -(MAX_BATCH_DAYS - 1))) from = addDays(yesterday, -(MAX_BATCH_DAYS - 1));
      if (from > yesterday) { log(`Dữ liệu đã đủ tới ${last} — không có việc.`); return; }
      state.batch = { id: `${from}_${yesterday}`, from, to: yesterday, createdAt: new Date().toISOString() };
      writeJson(STATE_FILE, state);
      log(`Đợt mới: ${from} → ${yesterday}.`);
    }
    const batch = state.batch;
    const cacheDir = join(STATE_DIR, 'cache', batch.id);
    mkdirSync(cacheDir, { recursive: true });

    ensurePbEnv();
    const { serials, jobs } = await buildJobs(batch, cacheDir);
    const pending = jobs.filter(j => !existsSync(j.file));
    log(`Đợt ${batch.from} → ${batch.to}: ${serials.length} công tơ, ${jobs.length} câu trả lời cần có, còn thiếu ${pending.length}.`);
    if (DRY) return;

    if (pending.length) {
      const res = await collect(pending);
      state.lastCollect = { at: new Date().toISOString(), result: res };
      writeJson(STATE_FILE, state);
      if (res !== 'done') return;
    }

    computeAndPush(batch, cacheDir, state, pending.length > 0);
    rmSync(cacheDir, { recursive: true, force: true });
    delete state.batch;
    state.lastPushed = { at: new Date().toISOString(), from: batch.from, to: batch.to };
    writeJson(STATE_FILE, state);
    log(`Xong đợt ${batch.from} → ${batch.to}.`);
  } finally {
    releaseLock();
  }
}

main().catch(e => { log(`LỖI: ${e.message ?? e}`); releaseLock(); process.exit(1); });
