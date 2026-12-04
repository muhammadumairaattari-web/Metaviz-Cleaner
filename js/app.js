import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById('app');
let me = null; // { id, full_name, role, checkout_time }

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

const ICON = {
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  out: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/></svg>',
  cam: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  mic: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
  minus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>',
  dash: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
  cal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
};

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/** Bottom-sheet dialog. Resolves true / text (if `input`) / null (cancelled). */
function dialog({ title, body = '', ok = 'OK', cancel = 'Cancel', input = null, danger = false }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h3>${esc(title)}</h3>${body ? `<div class="muted">${body}</div>` : ''}
      ${input ? `<textarea rows="3" placeholder="${esc(input.placeholder || '')}"></textarea>` : ''}
      <div class="col"><button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(ok)}</button>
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
    if (ta) ta.focus();
  });
}

const loading = () => { app.innerHTML = '<div class="wrap"><p class="center muted" style="margin-top:40vh">Loading…</p></div>'; };

function logState(l) {
  // returns { label, cls } for a task log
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

async function signedUrls(atts) {
  if (!atts.length) return {};
  const { data } = await sb.storage.from('proofs').createSignedUrls(atts.map((a) => a.path), 3600);
  const map = {};
  (data || []).forEach((d) => { if (d.signedUrl) map[d.path] = d.signedUrl; });
  return map;
}

/* ---------- auth ---------- */
function viewLogin() {
  app.innerHTML = `<div class="wrap">
    <div class="login-top"><img src="icons/icon-192.png" alt=""><div style="font-size:26px;font-weight:700">Metaviz Cleaner</div><div style="opacity:.9">Daily cleaning tracker</div></div>
    <form id="f" class="main" style="padding:28px 24px">
      <div><label for="em">Email</label><input id="em" type="email" autocomplete="username" required></div>
      <div><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required></div>
      <div class="err" id="err" role="alert"></div>
      <button class="btn" id="go" type="submit">Log in</button>
      <p class="small muted center">Forgot your password? Ask the admin to reset it.</p>
      <p class="small muted center">Tip: to get notifications and open it like an app, use your browser menu → <b>Add to Home screen</b>.</p>
    </form></div>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('go');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({
      email: document.getElementById('em').value.trim(),
      password: document.getElementById('pw').value,
    });
    if (error) { document.getElementById('err').textContent = 'Wrong email or password.'; btn.disabled = false; }
  };
}

async function logout() {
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
  logs.sort((a, b) => (a.task_templates.deadline_time || '99').localeCompare(b.task_templates.deadline_time || '99'));
  const done = logs.filter((l) => l.status !== 'pending').length;
  const open = logs.length - done;
  const pct = logs.length ? Math.round((done / logs.length) * 100) : 0;
  const checkedOut = !!att?.check_out;

  const card = (l) => {
    const st = logState(l);
    const t = l.task_templates;
    const sub = l.status === 'done' ? `Done ${fmtTs(l.completed_at)}` : l.status === 'skipped' ? 'Skipped' : (t.deadline_time ? `Due by ${fmtTime(t.deadline_time)}` : 'Any time today');
    return `<a class="task" href="#/task/${l.id}">
      <div class="box ${l.status === 'done' ? 'done' : l.status === 'skipped' ? 'skip' : ''}">${l.status === 'done' ? ICON.check : l.status === 'skipped' ? ICON.minus : ''}</div>
      <div class="grow"><div class="t">${esc(t.title)}</div><div class="small muted">${sub}</div></div>
      ${t.photo_required && l.status === 'pending' ? '<span class="pill amber">Photo required</span>' : ''}
      ${st ? `<span class="pill ${st.cls}">${st.label}</span>` : ''}</a>`;
  };
  const assignedHtml = logs.filter((l) => l.task_templates.once_date).map(card).join('');
  const routineHtml = logs.filter((l) => !l.task_templates.once_date).map(card).join('');

  app.innerHTML = `<div class="wrap">
    <div class="hdr">
      <div class="row"><div class="avatar">${esc((me.full_name || '?')[0])}</div>
        <div class="grow"><div class="small" style="opacity:.9">Hello</div><div style="font-size:18px;font-weight:700">${esc(me.full_name)}</div></div>
        ${att?.check_in ? `<div class="chip">In ${fmtTs(att.check_in)}</div>` : ''}
        <button class="iconbtn" id="lo" aria-label="Log out">${ICON.out}</button></div>
      <div class="pcard"><div class="row" style="justify-content:space-between"><b>Today's progress</b><span class="small muted">${esc(fmtDate(d))}</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div><div class="small muted">${done} of ${logs.length} tasks finished</div></div>
    </div>
    <div class="main">
      ${assignedHtml ? `<h2 class="h2">Assigned by admin</h2>${assignedHtml}` : ''}
      ${routineHtml ? `<h2 class="h2">Daily routine</h2>${routineHtml}` : ''}
      ${logs.length ? '' : '<div class="card muted center">No tasks scheduled for today.</div>'}
    </div>
    <div class="bottom">${checkedOut
      ? `<div class="center muted">Checked out at ${fmtTs(att.check_out)}</div>`
      : `<button class="btn dark" id="co">Check out${open ? ` (${open} task${open > 1 ? 's' : ''} left)` : ''}</button>`}</div>
  </div>`;
  if (silent) window.scrollTo(0, scrollY0);
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (document.visibilityState === 'visible' && !document.querySelector('.ov') && /^(#\/?(\?.*)?)?$/.test(location.hash)) viewCleaner(true).catch(() => {});
  }, 45000);
  document.getElementById('lo').onclick = logout;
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
  const { data: log, error } = await sb.from('task_logs').select('*, task_templates(title,photo_required,deadline_time)').eq('id', id).single();
  if (error) throw error;
  const { data: atts } = await sb.from('attachments').select('*').eq('log_id', id).order('created_at');
  const urls = await signedUrls(atts);
  const photos = atts.filter((a) => a.kind === 'photo');
  const voices = atts.filter((a) => a.kind === 'voice');
  const t = log.task_templates;
  const editable = log.status === 'pending';

  app.innerHTML = `<div class="wrap">
    <div class="hdr"><div class="row"><a class="iconbtn" href="#/" aria-label="Back">${ICON.back}</a>
      <div class="grow"><div style="font-size:18px;font-weight:700">${esc(t.title)}</div>
      <div class="small" style="opacity:.9">${t.deadline_time ? 'Due by ' + fmtTime(t.deadline_time) : 'Any time today'}</div></div></div></div>
    <div class="main">
      ${log.review_status === 'redo' && editable ? `<div class="alert red"><b>Admin asked you to redo this.</b><br>${esc(log.review_comment || '')}</div>` : ''}
      ${log.review_status === 'approved' ? '<div class="alert" style="background:var(--primary-soft);border-color:var(--primary);color:var(--primary-dark)">Approved by admin.</div>' : ''}
      ${log.review_comment && log.review_status !== 'redo' ? `<div class="card small">Admin: ${esc(log.review_comment)}</div>` : ''}
      ${t.photo_required && editable ? '<div class="alert">A photo is required to complete this task.</div>' : ''}
      ${log.skip_reason ? `<div class="card small">Skipped: ${esc(log.skip_reason)}</div>` : ''}

      <div class="card col"><b>Photos</b>
        <div class="photos">${photos.map((a) => `<img src="${esc(urls[a.path] || '')}" alt="Task photo">`).join('')}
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

  if (!editable) return;

  document.getElementById('ph').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    toast('Uploading photo…');
    try { await uploadProof('photo', await compress(f), 'jpg', id); viewTask(id); }
    catch (err) { toast('Upload failed: ' + err.message); }
  };

  const recBtn = document.getElementById('rec');
  let rec = null;
  recBtn.onclick = async () => {
    if (rec && rec.state === 'recording') { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
      const chunks = [];
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      rec.ondataavailable = (e) => chunks.push(e.data);
      let timer;
      rec.onstop = async () => {
        clearTimeout(timer);
        stream.getTracks().forEach((tr) => tr.stop());
        const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        toast('Uploading voice note…');
        try { await uploadProof('voice', new Blob(chunks, { type }), ext, id); viewTask(id); }
        catch (err) { toast('Upload failed: ' + err.message); recBtn.querySelector('span').textContent = 'Record voice note'; }
      };
      rec.start();
      recBtn.querySelector('span').textContent = 'Recording… tap to stop';
      timer = setTimeout(() => rec.state === 'recording' && rec.stop(), 30000);
    } catch { toast('Microphone permission is needed.'); }
  };

  const saveNote = () => sb.from('task_logs').update({ note: document.getElementById('nt').value.trim() || null }).eq('id', id);

  document.getElementById('done').onclick = async () => {
    if (t.photo_required && !photos.length) return toast('Please add a photo first.');
    const { error: e } = await sb.from('task_logs').update({ status: 'done', completed_at: new Date().toISOString(), skip_reason: null, note: document.getElementById('nt').value.trim() || null }).eq('id', id);
    if (e) return toast(e.message);
    location.hash = '#/';
  };
  document.getElementById('skip').onclick = async () => {
    const reason = await dialog({ title: 'Why could it not be done?', ok: 'Skip task', input: { placeholder: 'e.g. Room was locked, raining…', required: true } });
    if (!reason) return;
    await saveNote();
    const { error: e } = await sb.from('task_logs').update({ status: 'skipped', skip_reason: reason, completed_at: new Date().toISOString() }).eq('id', id);
    if (e) return toast(e.message);
    location.hash = '#/';
  };
}

/* ---------- admin shell ---------- */
function adminShell(active, inner, cls = '') {
  return `<div class="wrap ${cls}">${inner}
    <nav class="nav" aria-label="Main"><div>
      <a href="#/" class="${active === 'dash' ? 'on' : ''}">${ICON.dash}Dashboard</a>
      <a href="#/schedule" class="${active === 'sched' ? 'on' : ''}">${ICON.cal}Schedule</a>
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
let refreshTimer;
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

  const alerts = [];
  for (const p of people || []) {
    const mine = logs.filter((l) => l.user_id === p.id);
    const a = att[p.id];
    const pend = mine.filter((l) => l.status === 'pending');
    if (a?.check_out && pend.length) alerts.push(['red', `<b>${esc(p.full_name)}</b> checked out at ${fmtTs(a.check_out)} with ${pend.length} task${pend.length > 1 ? 's' : ''} not done.`]);
    else mine.filter(isOverdue).forEach((l) => alerts.push(['amber', `<b>${esc(p.full_name)}</b>: “${esc(l.task_templates.title)}” is overdue (due ${fmtTime(l.task_templates.deadline_time) || 'earlier'}).`]));
    if (isToday && !a?.check_in && mine.length && nowHM() > '10:00') alerts.push(['amber', `<b>${esc(p.full_name)}</b> has not checked in yet.`]);
  }
  const toReview = logs.filter((l) => l.status === 'done' && l.review_status === 'none').length;

  const cards = (people || []).map((p) => {
    const mine = logs.filter((l) => l.user_id === p.id).sort((a, b) => (a.task_templates.deadline_time || '99').localeCompare(b.task_templates.deadline_time || '99'));
    const dn = mine.filter((l) => l.status !== 'pending').length;
    const pct = mine.length ? Math.round((dn / mine.length) * 100) : 0;
    const a = att[p.id];
    return `<div class="card col">
      <div class="row"><div class="avatar" style="background:var(--primary-soft)">${esc(p.full_name[0] || '?')}</div>
        <div class="grow"><b>${esc(p.full_name)}</b><div class="small muted">${a?.check_in ? 'In ' + fmtTs(a.check_in) : 'Not checked in'}${a?.check_out ? ' · Out ' + fmtTs(a.check_out) : ''}</div></div>
        <b style="color:var(--primary)">${dn}/${mine.length}</b></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      ${mine.map((l) => { const st = logState(l); return `<a class="row" href="#/review/${l.id}" style="padding:6px 0;border-top:1px solid var(--line)">
        <div class="box ${l.status === 'done' ? 'done' : l.status === 'skipped' ? 'skip' : ''}" style="width:22px;height:22px;border-radius:11px">${l.status === 'done' ? ICON.check.replace(/16/g, '12') : l.status === 'skipped' ? ICON.minus.replace(/16/g, '12') : ''}</div>
        <div class="grow small">${esc(l.task_templates.title)}</div>${st ? `<span class="pill ${st.cls}">${st.label}</span>` : ''}</a>`; }).join('') || '<div class="small muted">No tasks</div>'}
    </div>`;
  }).join('');

  app.innerHTML = adminShell('dash', `
    <div class="hdr dark">
      <div class="row"><div class="avatar">${esc((me.full_name || '?')[0])}</div>
        <div class="grow"><div class="small" style="opacity:.85">Admin</div><div style="font-size:18px;font-weight:700">${esc(me.full_name)}</div></div>
        <button class="iconbtn" id="lo" aria-label="Log out">${ICON.out}</button></div>
      <div class="row" style="flex-wrap:wrap"><input id="dt" type="date" value="${d}" aria-label="Date" style="max-width:180px;min-height:40px">
        ${isToday ? '' : '<a class="chip" href="#/">Back to today</a>'}<span class="small grow" style="text-align:right;opacity:.85;white-space:nowrap">${esc(fmtDate(d))}</span></div>
      <div class="stats"><div class="stat"><b>${done}</b><span>Done</span></div>
        <div class="stat amber"><b>${open.length}</b><span>Open</span></div>
        <div class="stat red"><b>${overdue.length}</b><span>Overdue</span></div></div>
    </div>
    <div class="main">
      ${alerts.map(([c, m]) => `<div class="alert ${c === 'red' ? 'red' : ''}">${m}</div>`).join('')}
      ${toReview ? `<div class="alert" style="background:var(--primary-soft);border-color:var(--primary);color:var(--primary-dark)">${toReview} finished task${toReview > 1 ? 's' : ''} waiting for your review.</div>` : ''}
      <h2 class="h2">Cleaners</h2>
      ${cards ? `<div class="cards">${cards}</div>` : '<div class="card muted center">No cleaners yet. Create users in Supabase and run 02_setup_users.sql.</div>'}
      <p class="small muted center">Photos and voice notes are deleted automatically after 30 days.</p>
    </div>`, 'wide');
  if (silent) window.scrollTo(0, scrollY0);
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (document.visibilityState === 'visible' && !document.querySelector('.ov') && /^(#\/?(\?.*)?)?$/.test(location.hash)) viewAdmin(true).catch(() => {});
  }, 60000);
  document.getElementById('lo').onclick = logout;
  document.getElementById('dt').onchange = (e) => { location.hash = e.target.value === todayStr() ? '#/' : `#/?d=${e.target.value}`; };
}

/* ---------- admin: review ---------- */
async function viewReview(id) {
  loading();
  const { data: log, error } = await sb.from('task_logs').select('*, task_templates(title,deadline_time,photo_required), profiles:user_id(full_name)').eq('id', id).single();
  if (error) throw error;
  const { data: atts } = await sb.from('attachments').select('*').eq('log_id', id).order('created_at');
  const urls = await signedUrls(atts);
  const photos = atts.filter((a) => a.kind === 'photo');
  const voices = atts.filter((a) => a.kind === 'voice');
  const st = logState(log);

  app.innerHTML = adminShell('dash', `
    <div class="hdr dark"><div class="row"><a class="iconbtn" href="#/?d=${log.task_date}" aria-label="Back">${ICON.back}</a>
      <div class="grow"><div style="font-size:18px;font-weight:700">${esc(log.task_templates.title)}</div>
        <div class="small" style="opacity:.85">${esc(log.profiles?.full_name)} · ${esc(fmtDate(log.task_date))}${log.completed_at ? ' · ' + fmtTs(log.completed_at) : ''}</div></div>
      ${st ? `<span class="pill ${st.cls}">${st.label}</span>` : '<span class="pill">Pending</span>'}</div></div>
    <div class="main">
      ${log.skip_reason ? `<div class="alert">Skipped. Reason: ${esc(log.skip_reason)}</div>` : ''}
      ${log.note ? `<div class="card"><b>Cleaner's note</b><div class="muted">${esc(log.note)}</div></div>` : ''}
      <div class="card col"><b>Photos (${photos.length})</b>
        <div class="photos big">${photos.map((a) => `<a href="${esc(urls[a.path] || '')}" target="_blank" rel="noopener" style="display:contents"><img src="${esc(urls[a.path] || '')}" alt="Task photo"></a>`).join('') || '<span class="muted small">No photos</span>'}</div></div>
      <div class="card col"><b>Voice notes (${voices.length})</b>
        ${voices.map((a) => `<audio controls preload="none" src="${esc(urls[a.path] || '')}"></audio>`).join('') || '<span class="muted small">No voice notes</span>'}</div>
      <div class="card"><label for="cm">Your comment</label>
        <textarea id="cm" rows="2" placeholder="e.g. Please wipe the mirror again">${esc(log.review_comment || '')}</textarea></div>
      <p class="small muted center">Photos and voice notes are deleted automatically after 30 days.</p>
    </div>
    <div class="bottom" style="bottom:64px"><div class="row">
      <button class="btn" id="ok" ${log.status === 'pending' ? 'disabled' : ''}>Looks good</button>
      <button class="btn danger" id="redo">Do it again</button></div></div>`, 'mid');

  const review = async (status) => {
    const comment = document.getElementById('cm').value.trim() || null;
    if (status === 'redo' && !comment) return toast('Please write what should be redone.');
    const patch = status === 'redo' ? { review_status: 'redo', review_comment: comment, status: 'pending', completed_at: null } : { review_status: 'approved', review_comment: comment };
    const { error: e } = await sb.from('task_logs').update(patch).eq('id', id);
    if (e) return toast(e.message);
    toast(status === 'redo' ? 'Sent back to cleaner' : 'Approved');
    location.hash = `#/?d=${log.task_date}`;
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
  const name = Object.fromEntries((people || []).map((p) => [p.id, p.full_name]));
  const when = (t) => t.once_date ? `Assigned for ${t.once_date}` : (t.days.length === 7 ? 'Every day' : [...t.days].sort().map((i) => DAYS[i]).join(', '));

  const groups = (people || []).map((p) => {
    const mine = tpls.filter((t) => t.assigned_to === p.id);
    return `<h2 class="h2">${esc(p.full_name)}</h2>` + (mine.map((t) => `
      <div class="card tpl" style="${t.active ? '' : 'opacity:.55'}">
        <div class="info"><b>${esc(t.title)}</b>
          <div class="small muted">${t.once_date ? '<span class="pill amber" style="margin-right:6px">Assigned</span>' : ''}${when(t)}${t.deadline_time ? ' · by ' + fmtTime(t.deadline_time) : ''}${t.photo_required ? ' · photo' : ''}</div></div>
        <div class="acts"><button class="btn ghost sm" data-toggle="${t.id}" data-active="${t.active}">${t.active ? 'Pause' : 'Resume'}</button>
        <button class="btn danger sm" data-del="${t.id}" aria-label="Delete">Delete</button></div></div>`).join('') || '<div class="card muted small">No tasks</div>');
  }).join('');

  app.innerHTML = adminShell('sched', `
    <div class="hdr dark"><div class="row"><div class="grow"><div style="font-size:20px;font-weight:700">Schedule</div>
      <div class="small" style="opacity:.85">Recurring and one-off tasks</div></div>
      <button class="iconbtn" id="lo" aria-label="Log out">${ICON.out}</button></div></div>
    <div class="main">
      <form class="card col" id="nf">
        <b>Add a task</b>
        <div><label for="ti">Task</label><input id="ti" type="text" required maxlength="120" placeholder="e.g. Clean the pantry"></div>
        <div><label for="as">Assign to</label><select id="as" required>${(people || []).map((p) => `<option value="${p.id}">${esc(p.full_name)}</option>`).join('')}</select></div>
        <div><label>Task type</label><div class="days">
          <label><input type="radio" name="tp" value="routine" checked><span>Routine (repeats)</span></label>
          <label><input type="radio" name="tp" value="assigned"><span>Assigned (one time)</span></label></div></div>
        <div id="rt"><label>Repeats on</label><div class="days">${DAYS.map((n, i) => `<label><input type="checkbox" name="d" value="${i}" checked><span>${n}</span></label>`).join('')}</div></div>
        <div id="as1" hidden><label for="od">Date to do it</label><input id="od" type="date" value="${todayStr()}"></div>
        <div><label for="dl">Deadline (optional)</label><input id="dl" type="time"></div>
        <label class="row" style="margin:0"><input id="pr" type="checkbox" style="width:22px;height:22px"> Photo is required</label>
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
  if (document.visibilityState !== 'visible' || !me || document.querySelector('.ov')) return;
  if (!/^(#\/?(\?.*)?)?$/.test(location.hash)) return;
  (me.role === 'admin' ? viewAdmin(true) : viewCleaner(true)).catch(() => {});
});
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_IN' && me && session && session.user.id === me.id) return; // tab refocus, keep current screen
  if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT') loadMe(session);
});
