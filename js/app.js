import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById('app');
let me = null; // { id, full_name, role, checkout_time }
let refreshTimer;
let adminFilter = 'all';

/* ---------- helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const nowHM = () => new Date().toTimeString().slice(0, 5);
const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
const fmtTs = (ts) => (ts ? fmtTime(new Date(ts).toTimeString().slice(0, 5)) : '');
const fmtDate = (s) => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const isHomeHash = () => /^(#\/?(\?.*)?)?$/.test(location.hash);
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

const PAL = [['#D8EBE5', '#0A5F4E'], ['#E3E8FB', '#2F3F9E'], ['#FBE6D5', '#8A4310'], ['#F3E1F0', '#7B2D72'], ['#DFF0F6', '#0E5A73']];
const avatar = (name, size = 44) => {
  let h = 0; for (const c of name || '?') h = (h * 31 + c.charCodeAt(0)) % 97;
  const [bg, fg] = PAL[h % PAL.length];
  return `<div class="avatar" style="width:${size}px;height:${size}px;background:${bg};color:${fg};font-size:${Math.round(size * 0.45)}px">${esc((name || '?')[0])}</div>`;
};
const ring = (done, total, size = 64) => {
  const r = size / 2 - 6, C = 2 * Math.PI * r, pct = total ? done / total : 0, c = size / 2;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#E1E9E6" stroke-width="6"/>
    <circle class="rg" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#0E7C66" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(1)}" transform="rotate(-90 ${c} ${c})" style="--c:${C.toFixed(1)}"/></svg>
    ${size >= 56 ? `<b>${Math.round(pct * 100)}%</b>` : ''}</div>`;
};

const svg = (d, w = 22, sw = 2) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 16, 3),
  minus: svg('<path d="M6 12h12"/>', 16, 3),
  back: svg('<path d="M15 5l-7 7 7 7"/>', 22, 2.4),
  out: svg('<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>'),
  cam: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 26),
  mic: svg('<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 16, 2.6),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  dash: svg('<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>'),
  cal: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
};


/* ---------- brand + motion helpers ---------- */
const LOGO = `<svg class="logo" viewBox="0 0 100 100" role="img" aria-label="Metaviz Cleaner">
  <rect width="100" height="100" rx="24" fill="#0E7C66"/>
  <path class="m" d="M24 76V42L50 66L76 42V76" pathLength="100" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="spark" d="M70 10l3.4 8.6L82 22l-8.6 3.4L70 34l-3.4-8.6L58 22l8.6-3.4z" fill="#FFD166"/></svg>`;
const bubbles = (n) => `<div class="bubbles" aria-hidden="true">${Array.from({ length: n }, (_, i) => {
  const size = 14 + ((i * 37) % 46), left = (i * 53 + 7) % 96, dur = 9 + ((i * 5) % 8), delay = -((i * 3.7) % dur);
  return `<i style="--s:${size}px;--l:${left}%;--d:${dur}s;--dl:${delay.toFixed(1)}s"></i>`;
}).join('')}</div>`;
const FX = bubbles(7);
const emptyState = (title, sub = '') => `<div class="empty"><svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#D8EBE5"/><path class="spark" d="M32 14l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#0E7C66"/><circle cx="48" cy="18" r="3" fill="#FFD166"/><circle cx="16" cy="46" r="2.5" fill="#FFD166"/></svg>
  <b>${esc(title)}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</div>`;
const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function celebrate() {
  if (reducedMotion()) return;
  const c = document.createElement('div');
  c.className = 'confetti';
  c.setAttribute('aria-hidden', 'true');
  const cols = ['#0E7C66', '#FFD166', '#EF476F', '#118AB2', '#8ECAE6'];
  for (let i = 0; i < 38; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % 5]};--x:${((Math.random() - 0.5) * 180).toFixed(0)}px;--r:${(Math.random() * 720).toFixed(0)}deg;animation-delay:${(Math.random() * 0.3).toFixed(2)}s;animation-duration:${(1.4 + Math.random()).toFixed(2)}s`;
    c.append(p);
  }
  document.body.append(c);
  setTimeout(() => c.remove(), 3000);
}
function countUp(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const n = Number(el.dataset.count);
    if (!n || reducedMotion() || app.classList.contains('still')) { el.textContent = n; return; }
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 650); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = 0;
    requestAnimationFrame(step);
  });
}
const flag = (v) => { try { v ? sessionStorage.setItem('celebrate', '1') : sessionStorage.removeItem('celebrate'); } catch { /* ignore */ } };
const flagged = () => { try { return sessionStorage.getItem('celebrate') === '1'; } catch { return false; } };

let toastTimer;
function toast(msg, action) {
  const t = document.getElementById('toast');
  t.innerHTML = '';
  const sp = document.createElement('span');
  sp.textContent = msg;
  t.append(sp);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { t.classList.remove('show'); action.fn(); };
    t.append(b);
  }
  t.classList.toggle('act', !!action);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2800);
}

/** Bottom-sheet dialog. Resolves true / text (if `input`) / null (cancelled). */
function dialog({ title, body = '', ok = 'OK', cancel = 'Cancel', input = null, danger = false }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h3>${esc(title)}</h3>${body ? `<div class="muted">${body}</div>` : ''}
      ${input ? `<textarea rows="3" placeholder="${esc(input.placeholder || '')}"></textarea>` : ''}
      <div class="col" style="gap:10px"><button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(ok)}</button>
      ${cancel ? `<button class="btn ghost" data-cancel>${esc(cancel)}</button>` : ''}</div></div>`;
    document.body.appendChild(ov);
    const ta = ov.querySelector('textarea');
    const close = (v) => { ov.remove(); resolve(v); };
    ov.querySelector('[data-ok]').onclick = () => {
      if (input && input.required && !ta.value.trim()) { ta.focus(); return; }
      close(input ? ta.value.trim() : true);
    };
    const c = ov.querySelector('[data-cancel]');
    if (c) c.onclick = () => close(null);
    ov.onclick = (e) => { if (e.target === ov) close(null); };
    ov.onkeydown = (e) => { if (e.key === 'Escape') close(null); };
    (ta || ov.querySelector('[data-ok]')).focus();
  });
}

function wireZoom(root) {
  root.querySelectorAll('[data-zoom]').forEach((b) => b.onclick = () => {
    const ov = document.createElement('div');
    ov.className = 'lb';
    ov.innerHTML = `<img src="${esc(b.dataset.zoom)}" alt="Photo"><button class="lbx" aria-label="Close">×</button>`;
    ov.onclick = () => ov.remove();
    document.body.appendChild(ov);
  });
}

const loading = () => {
  app.classList.remove('still');
  app.innerHTML = `<div class="wrap"><div class="hdr"><div class="sk" style="height:46px;width:60%"></div><div class="sk" style="height:86px"></div></div>
    <div class="main"><div class="sk" style="height:70px"></div><div class="sk" style="height:70px"></div><div class="sk" style="height:70px"></div></div></div>`;
};

function logState(l) {
  if (l.status === 'done') {
    if (l.review_status === 'approved') return { label: 'Approved', cls: '' };
    if (l.review_status === 'redo') return { label: 'Redone, awaiting review', cls: 'amber' };
    return { label: 'Awaiting review', cls: 'amber' };
  }
  if (l.status === 'skipped') return { label: 'Skipped', cls: 'dark' };
  if (l.review_status === 'redo') return { label: 'Redo requested', cls: 'red' };
  if (isOverdue(l)) return { label: 'Overdue', cls: 'red' };
  return null;
}
function isOverdue(l) {
  if (l.status !== 'pending') return false;
  if (l.task_date < todayStr()) return true;
  const dl = l.task_templates?.deadline_time;
  return !!dl && dl.slice(0, 5) < nowHM();
}
const byDeadline = (a, b) => (a.task_templates.deadline_time || '99').localeCompare(b.task_templates.deadline_time || '99');

async function signedUrls(atts) {
  if (!atts.length) return {};
  const { data } = await sb.storage.from('proofs').createSignedUrls(atts.map((a) => a.path), 3600);
  const map = {};
  (data || []).forEach((d) => { if (d.signedUrl) map[d.path] = d.signedUrl; });
  return map;
}

/* ---------- auth ---------- */
function viewLogin() {
  app.classList.remove('still');
  app.innerHTML = `<div class="auth">
    ${bubbles(12)}
    <div class="auth-wrap">
      <div class="auth-hero"><div class="logo-wrap">${LOGO}</div>
        <h1>Metaviz Cleaner</h1><p>Daily cleaning, checked and tracked.</p></div>
      <form id="f" class="auth-card" novalidate>
        <div><h2>Welcome back</h2><p class="muted" style="margin:4px 0 0">Log in to see today's tasks.</p></div>
        <div><label for="em">Email</label><div class="field"><span class="fi">${svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 8l9 6 9-6"/>', 20)}</span>
          <input id="em" type="email" autocomplete="username" inputmode="email" autocapitalize="off" placeholder="you@example.com" required></div></div>
        <div><label for="pw">Password</label><div class="field"><span class="fi">${svg('<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 018 0v3"/>', 20)}</span>
          <input id="pw" type="password" autocomplete="current-password" placeholder="Your password" required>
          <button type="button" class="eye" id="eye" aria-label="Show password">${ICON.eye}</button></div></div>
        <div class="err" id="err" role="alert"></div>
        <button class="btn" id="go" type="submit"><span class="bt">Log in</span><i class="spin" aria-hidden="true"></i></button>
        <p class="small muted center" style="margin:0">Forgot your password? Ask the admin to reset it.</p>
        <p class="small muted center" style="margin:0">Tip: browser menu → <b>Add to Home screen</b> to open it like an app.</p>
      </form>
    </div></div>`;
  document.getElementById('eye').onclick = () => {
    const i = document.getElementById('pw');
    i.type = i.type === 'password' ? 'text' : 'password';
  };
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const em = document.getElementById('em').value.trim();
    const pw = document.getElementById('pw').value;
    const err = document.getElementById('err');
    if (!em || !pw) { err.textContent = 'Enter your email and password.'; return; }
    const btn = document.getElementById('go');
    err.textContent = '';
    btn.disabled = true;
    btn.classList.add('busy');
    const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
    if (error) {
      err.textContent = 'Wrong email or password.';
      btn.disabled = false;
      btn.classList.remove('busy');
      document.getElementById('f').classList.remove('shake');
      void document.getElementById('f').offsetWidth;
      document.getElementById('f').classList.add('shake');
    }
  };
}

async function logout() {
  history.replaceState(null, '', location.pathname); // forget the old screen so the next user starts at home
  await sb.auth.signOut();
}

/* ---------- cleaner: today ---------- */
async function viewCleaner(silent = false) {
  const scrollY0 = window.scrollY;
  if (!silent) loading();
  const d = todayStr();
  await sb.rpc('ensure_logs', { p_date: d });
  let { data: att } = await sb.from('attendance').select('*').eq('user_id', me.id).eq('work_date', d).maybeSingle();
  if (!att) {
    const r = await sb.from('attendance').insert({ user_id: me.id, work_date: d, check_in: new Date().toISOString() }).select().maybeSingle();
    att = r.data;
  }
  const { data: logs, error } = await sb.from('task_logs')
    .select('*, task_templates(title,photo_required,deadline_time,once_date)')
    .eq('user_id', me.id).eq('task_date', d);
  if (error) throw error;
  logs.sort(byDeadline);
  const done = logs.filter((l) => l.status !== 'pending').length;
  const open = logs.length - done;
  const checkedOut = !!att?.check_out;

  const card = (l) => {
    const st = logState(l);
    const t = l.task_templates;
    const sub = l.status === 'done' ? `Done ${fmtTs(l.completed_at)}` : l.status === 'skipped' ? 'Skipped' : (t.deadline_time ? `Due by ${fmtTime(t.deadline_time)}` : 'Any time today');
    const mark = l.status === 'done' ? ICON.check : l.status === 'skipped' ? ICON.minus : '';
    return `<div class="task">
      <button class="qc" data-q="${l.id}" aria-label="${l.status === 'pending' ? 'Mark ' + esc(t.title) + ' as done' : 'Open ' + esc(t.title)}"><span class="box ${l.status === 'done' ? 'done' : l.status === 'skipped' ? 'skip' : ''}">${mark}</span></button>
      <a class="tinfo" href="#/task/${l.id}"><div class="grow"><div class="t">${esc(t.title)}</div><div class="small muted">${sub}</div></div>
      ${t.photo_required && l.status === 'pending' ? '<span class="pill amber">Photo required</span>' : ''}
      ${st ? `<span class="pill ${st.cls}">${st.label}</span>` : ''}</a></div>`;
  };
  const assignedHtml = logs.filter((l) => l.task_templates.once_date).map(card).join('');
  const routineHtml = logs.filter((l) => !l.task_templates.once_date).map(card).join('');

  app.classList.toggle('still', silent);
  app.innerHTML = `<div class="wrap">
    <div class="hdr">${FX}
      <div class="row"><div class="avatar light">${esc((me.full_name || '?')[0])}</div>
        <div class="grow"><div class="hello">${greet()}</div><div class="who">${esc(me.full_name)}</div></div>
        <button class="iconbtn" id="lo" aria-label="Log out">${ICON.out}</button></div>
      <div class="pcard">${ring(done, logs.length, 64)}
        <div><div class="t1">Today's progress</div><div class="small muted">${done} of ${logs.length} tasks finished</div>
        <div class="small muted">${esc(fmtDate(d))}${att?.check_in ? ' · In ' + fmtTs(att.check_in) : ''}</div></div></div>
    </div>
    <div class="main">
      ${logs.length && !open ? `<div class="allgood"><span class="box">${ICON.check}</span>All tasks finished. You can check out.</div>` : ''}
      ${assignedHtml ? `<h2 class="h2">Assigned by admin</h2>${assignedHtml}` : ''}
      ${routineHtml ? `<h2 class="h2">Daily routine</h2>${routineHtml}` : ''}
      ${logs.length ? '' : emptyState('No tasks for today', 'Enjoy the quiet. New tasks from the admin will show up here.')}
    </div>
    <div class="bottom">${checkedOut
      ? `<div class="center muted">Checked out at ${fmtTs(att.check_out)}</div>`
      : `<button class="btn dark" id="co">Check out${open ? ` (${open} task${open > 1 ? 's' : ''} left)` : ''}</button>`}</div>
  </div>`;
  if (silent) window.scrollTo(0, scrollY0);
  if (logs.length && !open && flagged()) { flag(false); celebrate(); }
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (document.visibilityState === 'visible' && !document.querySelector('.ov') && isHomeHash()) viewCleaner(true).catch(() => {});
  }, 45000);
  document.getElementById('lo').onclick = logout;

  // one-tap complete for simple tasks (with Undo); photo tasks open the detail screen
  app.querySelectorAll('[data-q]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.q;
    const l = logs.find((x) => x.id === id);
    if (!l) return;
    if (l.status !== 'pending') { location.hash = '#/task/' + id; return; }
    if (l.task_templates.photo_required) { location.hash = '#/task/' + id; toast('Add a photo to finish this task'); return; }
    const { error: e } = await sb.from('task_logs').update({ status: 'done', completed_at: new Date().toISOString(), skip_reason: null }).eq('id', id);
    if (e) return toast(e.message);
    if (open - 1 === 0) flag(true);
    await viewCleaner(true);
    toast('Marked as done', { label: 'Undo', fn: async () => { await sb.from('task_logs').update({ status: 'pending', completed_at: null }).eq('id', id); viewCleaner(true); } });
  });

  const co = document.getElementById('co');
  if (co) co.onclick = async () => {
    const yes = await dialog({
      title: 'Check out?',
      body: open ? `You still have <b>${open}</b> unfinished task${open > 1 ? 's' : ''}. Admin will be able to see this.` : 'All tasks are done. Good work!',
      ok: 'Check out', danger: !!open,
    });
    if (!yes) return;
    const { error: e } = await sb.from('attendance').update({ check_out: new Date().toISOString(), pending_at_checkout: open }).eq('id', att.id);
    if (e) return toast(e.message);
    viewCleaner();
  };
}

/* ---------- image / voice helpers ---------- */
async function compress(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.72));
}
async function uploadProof(kind, blob, ext, logId) {
  const path = `${me.id}/${logId}/${Date.now()}.${ext}`;
  const up = await sb.storage.from('proofs').upload(path, blob, { contentType: blob.type });
  if (up.error) throw up.error;
  const r = await sb.from('attachments').insert({ log_id: logId, user_id: me.id, kind, path });
  if (r.error) throw r.error;
}

/* ---------- cleaner: task detail ---------- */
async function viewTask(id) {
  loading();
  const { data: log, error } = await sb.from('task_logs').select('*, task_templates(title,photo_required,deadline_time,once_date)').eq('id', id).single();
  if (error) throw error;
  const { data: atts } = await sb.from('attachments').select('*').eq('log_id', id).order('created_at');
  const urls = await signedUrls(atts);
  const photos = atts.filter((a) => a.kind === 'photo');
  const voices = atts.filter((a) => a.kind === 'voice');
  const t = log.task_templates;
  const editable = log.status === 'pending';

  app.classList.remove('still');
  app.innerHTML = `<div class="wrap">
    <div class="hdr">${FX}<div class="row"><a class="iconbtn" href="#/" aria-label="Back">${ICON.back}</a>
      <div class="grow"><div class="who" style="font-size:19px">${esc(t.title)}</div>
      <div class="hello">${t.once_date ? 'Assigned by admin · ' : ''}${t.deadline_time ? 'Due by ' + fmtTime(t.deadline_time) : 'Any time today'}</div></div></div></div>
    <div class="main">
      ${log.review_status === 'redo' && editable ? `<div class="alert red"><b>Admin asked you to redo this.</b><br>${esc(log.review_comment || '')}</div>` : ''}
      ${log.review_status === 'approved' ? '<div class="alert green">Approved by admin.</div>' : ''}
      ${log.review_comment && log.review_status !== 'redo' ? `<div class="card small">Admin: ${esc(log.review_comment)}</div>` : ''}
      ${t.photo_required && editable && !photos.length ? '<div class="alert">A photo is required to complete this task.</div>' : ''}
      ${log.skip_reason ? `<div class="card small">Skipped: ${esc(log.skip_reason)}</div>` : ''}

      <div class="card col"><b>Photos</b>
        <div class="photos">${photos.map((a) => `<div class="ph" data-zoom="${esc(urls[a.path] || '')}" role="button" tabindex="0" aria-label="View photo"><img src="${esc(urls[a.path] || '')}" alt="Task photo">
            ${editable ? `<button class="x" data-rm="${a.id}" data-path="${esc(a.path)}" aria-label="Remove photo">${ICON.x}</button>` : ''}</div>`).join('')}
          ${editable ? `<label class="addph" for="ph">${ICON.cam}Add photo</label><input id="ph" type="file" accept="image/*" capture="environment" hidden>` : ''}
        </div>${!photos.length && !editable ? '<span class="muted small">No photos</span>' : ''}</div>

      <div class="card col"><b>Voice note <span class="muted small" style="font-weight:400">(optional, max 30 s)</span></b>
        ${voices.map((a) => `<audio controls preload="none" src="${esc(urls[a.path] || '')}"></audio>`).join('')}
        ${editable ? `<button class="btn ghost" id="rec" type="button">${ICON.mic}<span>Record voice note</span></button>` : (!voices.length ? '<span class="muted small">No voice notes</span>' : '')}</div>

      <div class="card"><label for="nt">Note (optional)</label>
        <textarea id="nt" rows="2" ${editable ? '' : 'disabled'} placeholder="Anything the admin should know">${esc(log.note || '')}</textarea></div>
    </div>
    ${editable ? `<div class="bottom"><button class="btn" id="done">Mark as done</button>
      <button class="btn ghost" id="skip">Could not do it today</button></div>` : ''}
  </div>`;

  // photo zoom (div role=button, so the remove button inside can be clicked separately)
  app.querySelectorAll('.ph[data-zoom]').forEach((el) => {
    const open = () => { const ov = document.createElement('div'); ov.className = 'lb'; ov.innerHTML = `<img src="${esc(el.dataset.zoom)}" alt="Photo"><button class="lbx" aria-label="Close">×</button>`; ov.onclick = () => ov.remove(); document.body.appendChild(ov); };
    el.onclick = (e) => { if (e.target.closest('.x')) return; open(); };
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  });

  if (!editable) return;

  app.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const yes = await dialog({ title: 'Remove this photo?', ok: 'Remove', danger: true });
    if (!yes) return;
    await sb.storage.from('proofs').remove([b.dataset.path]);
    const { error: er } = await sb.from('attachments').delete().eq('id', b.dataset.rm);
    if (er) return toast(er.message);
    viewTask(id);
  });

  document.getElementById('ph').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    toast('Uploading photo…');
    try { await uploadProof('photo', await compress(f), 'jpg', id); viewTask(id); }
    catch (err) { toast('Upload failed: ' + err.message); }
  };

  const recBtn = document.getElementById('rec');
  const recLabel = recBtn.querySelector('span');
  let rec = null;
  recBtn.onclick = async () => {
    if (rec && rec.state === 'recording') { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
      const chunks = [];
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      rec.ondataavailable = (e) => chunks.push(e.data);
      let tick, started = Date.now();
      rec.onstop = async () => {
        clearInterval(tick);
        stream.getTracks().forEach((tr) => tr.stop());
        recBtn.classList.remove('rec');
        const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        toast('Uploading voice note…');
        try { await uploadProof('voice', new Blob(chunks, { type }), ext, id); viewTask(id); }
        catch (err) { toast('Upload failed: ' + err.message); recLabel.textContent = 'Record voice note'; }
      };
      rec.start();
      recBtn.classList.add('rec');
      const paint = () => { const s = Math.min(30, Math.floor((Date.now() - started) / 1000)); recLabel.innerHTML = `<i class="dot"></i> Recording 0:${pad(s)} / 0:30 · tap to stop`; };
      paint();
      tick = setInterval(() => { paint(); if (Date.now() - started >= 30000 && rec.state === 'recording') rec.stop(); }, 500);
    } catch { toast('Microphone permission is needed.'); }
  };

  document.getElementById('done').onclick = async () => {
    if (t.photo_required && !photos.length) return toast('Please add a photo first.');
    const { error: e } = await sb.from('task_logs').update({ status: 'done', completed_at: new Date().toISOString(), skip_reason: null, note: document.getElementById('nt').value.trim() || null }).eq('id', id);
    if (e) return toast(e.message);
    const { data: left } = await sb.from('task_logs').select('id,status').eq('user_id', me.id).eq('task_date', todayStr());
    if ((left || []).length && (left || []).every((x) => x.status !== 'pending')) flag(true);
    toast('Task done. Well done!');
    location.hash = '#/';
  };
  document.getElementById('skip').onclick = async () => {
    const reason = await dialog({ title: 'Why could it not be done?', ok: 'Skip task', input: { placeholder: 'e.g. Room was locked, raining…', required: true } });
    if (!reason) return;
    const { error: e } = await sb.from('task_logs').update({ status: 'skipped', skip_reason: reason, completed_at: new Date().toISOString(), note: document.getElementById('nt').value.trim() || null }).eq('id', id);
    if (e) return toast(e.message);
    location.hash = '#/';
  };
}

/* ---------- admin shell ---------- */
function adminShell(active, inner, cls = '') {
  return `<div class="wrap ${cls}">${inner}
    <nav class="nav" aria-label="Main"><div>
      <a href="#/" class="${active === 'dash' ? 'on' : ''}"><span class="ic">${ICON.dash}</span>Dashboard</a>
      <a href="#/schedule" class="${active === 'sched' ? 'on' : ''}"><span class="ic">${ICON.cal}</span>Schedule</a>
    </div></nav></div>`;
}

/** Delete photos/voice older than 30 days (files first, then rows), then old task rows. */
async function cleanup30() {
  try {
    const cutoff = new Date(Date.now() - 30 * 864e5);
    const { data: old } = await sb.from('attachments').select('id,path').lt('created_at', cutoff.toISOString()).limit(500);
    if (old && old.length) {
      await sb.storage.from('proofs').remove(old.map((a) => a.path));
      await sb.from('attachments').delete().in('id', old.map((a) => a.id));
    }
    await sb.from('task_logs').delete().lt('task_date', ymd(cutoff));
  } catch (e) { console.warn('cleanup skipped', e); }
}
let cleaned = false;

/* ---------- admin: dashboard ---------- */
async function viewAdmin(silent = false) {
  const scrollY0 = window.scrollY;
  if (!silent) loading();
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const d = q.get('d') || todayStr();
  const isToday = d === todayStr();
  if (isToday) await sb.rpc('ensure_logs', { p_date: d });
  if (!cleaned) { cleaned = true; cleanup30(); }

  const [{ data: logs, error }, { data: atts }, { data: people }] = await Promise.all([
    sb.from('task_logs').select('*, task_templates(title,deadline_time,photo_required,once_date)').eq('task_date', d),
    sb.from('attendance').select('*').eq('work_date', d),
    sb.from('profiles').select('id,full_name,role').eq('role', 'cleaner').order('full_name'),
  ]);
  if (error) throw error;
  const att = Object.fromEntries((atts || []).map((a) => [a.user_id, a]));
  const done = logs.filter((l) => l.status === 'done').length;
  const open = logs.filter((l) => l.status === 'pending');
  const overdue = logs.filter(isOverdue);
  const needsReview = logs.filter((l) => l.status === 'done' && l.review_status === 'none');

  const alerts = [];
  for (const p of people || []) {
    const mine = logs.filter((l) => l.user_id === p.id);
    const a = att[p.id];
    const pend = mine.filter((l) => l.status === 'pending');
    if (a?.check_out && pend.length) alerts.push(['red', `<b>${esc(p.full_name)}</b> checked out at ${fmtTs(a.check_out)} with ${pend.length} task${pend.length > 1 ? 's' : ''} not done.`]);
    else mine.filter(isOverdue).forEach((l) => alerts.push(['amber', `<b>${esc(p.full_name)}</b>: “${esc(l.task_templates.title)}” is overdue (due ${fmtTime(l.task_templates.deadline_time) || 'earlier'}).`]));
    if (isToday && !a?.check_in && mine.length && nowHM() > '10:00') alerts.push(['amber', `<b>${esc(p.full_name)}</b> has not checked in yet.`]);
  }

  const FILTERS = [['all', 'All', logs.length], ['review', 'Review', needsReview.length], ['open', 'Open', open.length], ['overdue', 'Overdue', overdue.length]];
  if (!FILTERS.some(([k]) => k === adminFilter)) adminFilter = 'all';
  const pass = (l) => adminFilter === 'all' || (adminFilter === 'review' && l.status === 'done' && l.review_status === 'none')
    || (adminFilter === 'open' && l.status === 'pending') || (adminFilter === 'overdue' && isOverdue(l));

  const cards = (people || []).map((p) => {
    const all = logs.filter((l) => l.user_id === p.id);
    const mine = all.filter(pass).sort(byDeadline);
    if (adminFilter !== 'all' && !mine.length) return '';
    const dn = all.filter((l) => l.status !== 'pending').length;
    const a = att[p.id];
    return `<div class="card col" style="gap:10px">
      <div class="row">${avatar(p.full_name, 46)}
        <div class="grow"><b>${esc(p.full_name)}</b><div class="small muted">${a?.check_in ? 'In ' + fmtTs(a.check_in) : 'Not checked in'}${a?.check_out ? ' · Out ' + fmtTs(a.check_out) : ''}</div></div>
        <div style="text-align:center"><div style="font-weight:700;color:var(--primary)">${dn}/${all.length}</div></div>${ring(dn, all.length, 48)}</div>
      ${mine.map((l) => { const st = logState(l); return `<a class="row" href="#/review/${l.id}" style="padding:9px 0;border-top:1px solid var(--line);min-height:44px">
        <span class="box ${l.status === 'done' ? 'done' : l.status === 'skipped' ? 'skip' : ''}" style="width:22px;height:22px;border-width:2px">${l.status === 'done' ? ICON.check.replace(/16/g, '12') : l.status === 'skipped' ? ICON.minus.replace(/16/g, '12') : ''}</span>
        <div class="grow small" style="font-size:14px">${l.task_templates.once_date ? '<span class="pill amber" style="margin-right:6px">Assigned</span>' : ''}${esc(l.task_templates.title)}</div>${st ? `<span class="pill ${st.cls}">${st.label}</span>` : ''}</a>`; }).join('') || '<div class="small muted">No tasks</div>'}
    </div>`;
  }).join('');

  app.classList.toggle('still', silent);
  app.innerHTML = adminShell('dash', `
    <div class="hdr dark">${FX}
      <div class="row"><div class="avatar light">${esc((me.full_name || '?')[0])}</div>
        <div class="grow"><div class="hello">${greet()}, admin</div><div class="who">${esc(me.full_name)}</div></div>
        <button class="iconbtn" id="lo" aria-label="Log out">${ICON.out}</button></div>
      <div class="row" style="flex-wrap:wrap"><input id="dt" type="date" value="${d}" aria-label="Date" style="max-width:180px;min-height:42px">
        ${isToday ? '' : '<a class="chip" href="#/">Back to today</a>'}<span class="small grow" style="text-align:right;opacity:.85;white-space:nowrap">${esc(fmtDate(d))}</span></div>
      <div class="stats"><div class="stat"><b data-count="${done}">${done}</b><span>Done</span></div>
        <div class="stat amber"><b data-count="${open.length}">${open.length}</b><span>Open</span></div>
        <div class="stat red"><b data-count="${overdue.length}">${overdue.length}</b><span>Overdue</span></div></div>
    </div>
    <div class="main">
      ${alerts.map(([c, m]) => `<div class="alert ${c === 'red' ? 'red' : ''}">${m}</div>`).join('')}
      ${needsReview.length ? `<div class="alert green">${needsReview.length} finished task${needsReview.length > 1 ? 's' : ''} waiting for your review.</div>` : ''}
      <div class="chips" role="tablist" aria-label="Filter tasks">${FILTERS.map(([k, n, c]) => `<button class="chipf ${adminFilter === k ? 'on' : ''}" data-f="${k}" role="tab" aria-selected="${adminFilter === k}">${n}<b>${c}</b></button>`).join('')}</div>
      ${cards ? `<div class="cards col">${cards}</div>` : emptyState((people || []).length ? 'Nothing here' : 'No cleaners yet', (people || []).length ? 'No tasks match this filter.' : 'Create the cleaner accounts in Supabase, then run 02_setup_users.sql.')}
      <p class="small muted center">Photos and voice notes are deleted automatically after 30 days.</p>
    </div>`, 'wide');
  if (silent) window.scrollTo(0, scrollY0);
  countUp(app);
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (document.visibilityState === 'visible' && !document.querySelector('.ov') && isHomeHash()) viewAdmin(true).catch(() => {});
  }, 60000);
  document.getElementById('lo').onclick = logout;
  document.getElementById('dt').onchange = (e) => { location.hash = e.target.value === todayStr() ? '#/' : `#/?d=${e.target.value}`; };
  app.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { adminFilter = b.dataset.f; viewAdmin(true); });
}

/* ---------- admin: review ---------- */
async function viewReview(id) {
  loading();
  const { data: log, error } = await sb.from('task_logs').select('*, task_templates(title,deadline_time,photo_required,once_date), profiles:user_id(full_name)').eq('id', id).single();
  if (error) throw error;
  const { data: atts } = await sb.from('attachments').select('*').eq('log_id', id).order('created_at');
  const urls = await signedUrls(atts);
  const photos = atts.filter((a) => a.kind === 'photo');
  const voices = atts.filter((a) => a.kind === 'voice');
  const st = logState(log);

  app.classList.remove('still');
  app.innerHTML = adminShell('dash', `
    <div class="hdr dark">${FX}<div class="row"><a class="iconbtn" href="#/?d=${log.task_date}" aria-label="Back">${ICON.back}</a>
      <div class="grow"><div class="who" style="font-size:19px">${esc(log.task_templates.title)}</div>
        <div class="hello">${esc(log.profiles?.full_name)} · ${esc(fmtDate(log.task_date))}${log.completed_at ? ' · ' + fmtTs(log.completed_at) : ''}</div></div>
      ${st ? `<span class="pill ${st.cls}">${st.label}</span>` : '<span class="pill">Pending</span>'}</div></div>
    <div class="main">
      ${log.skip_reason ? `<div class="alert">Skipped. Reason: ${esc(log.skip_reason)}</div>` : ''}
      ${log.note ? `<div class="card"><b>Cleaner's note</b><div class="muted">${esc(log.note)}</div></div>` : ''}
      <div class="card col"><b>Photos (${photos.length})</b>
        <div class="photos big">${photos.map((a) => `<button class="ph" data-zoom="${esc(urls[a.path] || '')}" aria-label="View photo"><img src="${esc(urls[a.path] || '')}" alt="Task photo"></button>`).join('') || '<span class="muted small">No photos</span>'}</div></div>
      <div class="card col"><b>Voice notes (${voices.length})</b>
        ${voices.map((a) => `<audio controls preload="none" src="${esc(urls[a.path] || '')}"></audio>`).join('') || '<span class="muted small">No voice notes</span>'}</div>
      <div class="card"><label for="cm">Your comment</label>
        <textarea id="cm" rows="2" placeholder="e.g. Please wipe the mirror again">${esc(log.review_comment || '')}</textarea></div>
      <p class="small muted center">Photos and voice notes are deleted automatically after 30 days.</p>
    </div>
    <div class="bottom" style="bottom:66px"><div class="row">
      <button class="btn" id="ok" ${log.status === 'pending' ? 'disabled' : ''}>Looks good</button>
      <button class="btn danger" id="redo">Do it again</button></div></div>`, 'mid');
  wireZoom(app);

  const review = async (status) => {
    const comment = document.getElementById('cm').value.trim() || null;
    if (status === 'redo' && !comment) return toast('Please write what should be redone.');
    const patch = status === 'redo' ? { review_status: 'redo', review_comment: comment, status: 'pending', completed_at: null } : { review_status: 'approved', review_comment: comment };
    const { error: e } = await sb.from('task_logs').update(patch).eq('id', id);
    if (e) return toast(e.message);
    // after approving, jump straight to the next task that needs review
    let next = null;
    if (status === 'approved') {
      const { data: rest } = await sb.from('task_logs').select('id,status,review_status').eq('task_date', log.task_date).eq('status', 'done').eq('review_status', 'none');
      next = (rest || []).find((r) => r.id !== id);
    }
    if (next) { toast('Approved. Next task to review'); location.hash = `#/review/${next.id}`; }
    else { toast(status === 'redo' ? 'Sent back to cleaner' : 'Approved'); location.hash = `#/?d=${log.task_date}`; }
  };
  document.getElementById('ok').onclick = () => review('approved');
  document.getElementById('redo').onclick = () => review('redo');
}

/* ---------- admin: schedule (task templates) ---------- */
async function viewSchedule() {
  loading();
  const [{ data: tpls, error }, { data: people }] = await Promise.all([
    sb.from('task_templates').select('*').order('created_at'),
    sb.from('profiles').select('id,full_name').eq('role', 'cleaner').order('full_name'),
  ]);
  if (error) throw error;
  const when = (t) => t.once_date ? `Assigned for ${t.once_date}` : (t.days.length === 7 ? 'Every day' : [...t.days].sort().map((i) => DAYS[i]).join(', '));

  const groups = (people || []).map((p) => {
    const mine = tpls.filter((t) => t.assigned_to === p.id);
    return `<h2 class="h2">${esc(p.full_name)}</h2>` + (mine.map((t) => `
      <div class="card tpl" style="${t.active ? '' : 'opacity:.55'}">
        <div class="info"><b>${esc(t.title)}</b>
          <div class="small muted">${t.once_date ? '<span class="pill amber" style="margin-right:6px">Assigned</span>' : ''}${when(t)}${t.deadline_time ? ' · by ' + fmtTime(t.deadline_time) : ''}${t.photo_required ? ' · photo' : ''}</div></div>
        <div class="acts"><button class="btn ghost sm" data-toggle="${t.id}" data-active="${t.active}">${t.active ? 'Pause' : 'Resume'}</button>
        <button class="btn danger sm" data-del="${t.id}" aria-label="Delete">Delete</button></div></div>`).join('') || '<div class="card muted small center">No tasks yet</div>');
  }).join('');

  app.classList.remove('still');
  app.innerHTML = adminShell('sched', `
    <div class="hdr dark">${FX}<div class="row"><div class="grow"><div class="who">Schedule</div>
      <div class="hello">Daily routine and assigned tasks</div></div>
      <button class="iconbtn" id="lo" aria-label="Log out">${ICON.out}</button></div></div>
    <div class="main">
      <form class="card col" id="nf">
        <b style="font-size:17px">Add a task</b>
        <div><label for="ti">Task</label><input id="ti" type="text" required maxlength="120" placeholder="e.g. Clean the pantry"></div>
        <div><label for="as">Assign to</label><select id="as" required>${(people || []).map((p) => `<option value="${p.id}">${esc(p.full_name)}</option>`).join('')}</select></div>
        <div><label>Task type</label><div class="days">
          <label><input type="radio" name="tp" value="routine" checked><span>Routine (repeats)</span></label>
          <label><input type="radio" name="tp" value="assigned"><span>Assigned (one time)</span></label></div></div>
        <div id="rt"><label>Repeats on</label><div class="days">${DAYS.map((n, i) => `<label><input type="checkbox" name="d" value="${i}" checked><span>${n}</span></label>`).join('')}</div></div>
        <div id="as1" hidden><label for="od">Date to do it</label><input id="od" type="date" value="${todayStr()}"></div>
        <div><label for="dl">Deadline (optional)</label><input id="dl" type="time"></div>
        <label class="row" style="margin:0;cursor:pointer"><input id="pr" type="checkbox" style="width:22px;height:22px;accent-color:#0E7C66"> Photo is required</label>
        <button class="btn" type="submit">Add task</button>
      </form>
      ${groups}
    </div>`, 'mid');
  document.getElementById('lo').onclick = logout;

  document.querySelectorAll('input[name=tp]').forEach((r) => r.onchange = () => {
    const a = document.querySelector('input[name=tp]:checked').value === 'assigned';
    document.getElementById('rt').hidden = a;
    document.getElementById('as1').hidden = !a;
  });
  document.getElementById('nf').onsubmit = async (e) => {
    e.preventDefault();
    const type = document.querySelector('input[name=tp]:checked').value;
    const once = type === 'assigned' ? (document.getElementById('od').value || null) : null;
    const days = type === 'routine' ? [...document.querySelectorAll('input[name=d]:checked')].map((c) => Number(c.value)) : [];
    if (type === 'assigned' && !once) return toast('Pick the date for this task.');
    if (type === 'routine' && !days.length) return toast('Pick at least one day.');
    const { error: er } = await sb.from('task_templates').insert({
      title: document.getElementById('ti').value.trim(),
      assigned_to: document.getElementById('as').value,
      days: once ? [] : days, once_date: once,
      deadline_time: document.getElementById('dl').value || null,
      photo_required: document.getElementById('pr').checked,
    });
    if (er) return toast(er.message);
    toast('Task added');
    viewSchedule();
  };
  document.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = async () => {
    await sb.from('task_templates').update({ active: b.dataset.active !== 'true' }).eq('id', b.dataset.toggle);
    viewSchedule();
  });
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    const yes = await dialog({ title: 'Delete this task?', body: 'Its history for past days will be deleted too.', ok: 'Delete', danger: true });
    if (!yes) return;
    await sb.from('task_templates').delete().eq('id', b.dataset.del);
    viewSchedule();
  });
}

/* ---------- router ---------- */
async function render() {
  clearTimeout(refreshTimer);
  if (!me) return viewLogin();
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const [route, arg] = path.split('/');
  window.scrollTo(0, 0);
  try {
    if (me.role === 'admin') {
      if (route === 'review' && arg) return await viewReview(arg);
      if (route === 'schedule') return await viewSchedule();
      return await viewAdmin();
    }
    if (route === 'task' && arg) return await viewTask(arg);
    return await viewCleaner();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="wrap"><div class="main"><div class="alert red"><b>Something went wrong.</b><br>${esc(e.message || e)}</div>
      <button class="btn" onclick="location.hash='#/';location.reload()">Reload</button></div></div>`;
  }
}

async function loadMe(session) {
  if (!session) { me = null; return render(); }
  const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error || !data) {
    me = null;
    app.innerHTML = `<div class="wrap"><div class="main" style="padding-top:20vh"><div class="alert red">Your account has no profile yet. Please tell the admin.</div><button class="btn" id="lo">Log out</button></div></div>`;
    document.getElementById('lo').onclick = logout;
    return;
  }
  me = data;
  render();
}

window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !me || document.querySelector('.ov') || !isHomeHash()) return;
  (me.role === 'admin' ? viewAdmin(true) : viewCleaner(true)).catch(() => {});
});
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_IN' && me && session && session.user.id === me.id) return; // tab refocus, keep current screen
  if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT') loadMe(session);
});
