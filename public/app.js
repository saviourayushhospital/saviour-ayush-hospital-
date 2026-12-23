const $ = (id) => document.getElementById(id);
const state = { user: null, branches: [], messages: [], view: 'dashboard', lastSaved: null };
let currentPatients = [];
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
};
const shortDate = (v) => v ? new Date(v).toISOString().slice(0,10) : '';

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type':'application/json' } : {}), ...(options.headers || {}) }
  });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data;
}
function toast(message, error = false) {
  const el = $('toast');
  el.textContent = message;
  el.className = `toast show${error ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.className = 'toast'; }, 3200);
}
function setBusy(button, busy, busyText = 'Please wait…') {
  if (!button) return;
  if (busy) { button.dataset.oldText = button.textContent; button.textContent = busyText; button.disabled = true; }
  else { button.textContent = button.dataset.oldText || button.textContent; button.disabled = false; }
}

async function start() {
  $('authForm').addEventListener('submit', handleAuthSubmit);
  $('logoutBtn').addEventListener('click', logout);
  $('changePasswordForm').addEventListener('submit', changePassword);
  $('sideNav').addEventListener('click', navClick);
  $('bottomNav').addEventListener('click', navClick);
  $('mobileMenuBtn').addEventListener('click', () => $('mobileMenu').classList.toggle('open'));
  $('mobileMenu').addEventListener('click', navClick);
  try {
    const status = await api('/api/status');
    if (status.setupRequired) showAuth(true);
    else {
      showAuth(false);
      try {
        const result = await api('/api/me');
        state.user = result.user;
        await enterApp();
      } catch { /* sign in screen remains */ }
    }
  } catch (err) {
    showAuth(false);
    toast(`Cannot connect to app: ${err.message}`, true);
  }
}
function showAuth(isSetup) {
  $('authScreen').classList.remove('hidden');
  $('appShell').classList.add('hidden');
  $('authTitle').textContent = isSetup ? 'Set up your hospital workspace' : 'Welcome back';
  $('authSubtitle').textContent = isSetup ? 'Create the first administrator account. Keep the one-time setup key private.' : 'Sign in to the reception workspace.';
  $('setupKeyWrap').classList.toggle('hidden', !isSetup);
  $('displayNameWrap').classList.toggle('hidden', !isSetup);
  $('authSubmit').textContent = isSetup ? 'Create admin account' : 'Sign in';
  $('password').autocomplete = isSetup ? 'new-password' : 'current-password';
  $('username').value = '';
  $('password').value = '';
}
async function handleAuthSubmit(event) {
  event.preventDefault();
  const button = $('authSubmit');
  setBusy(button, true, 'Signing in…');
  try {
    const status = await api('/api/status');
    if (status.setupRequired) {
      const result = await api('/api/setup', { method:'POST', body:JSON.stringify({
        setupKey:$('setupKey').value, displayName:$('displayName').value, username:$('username').value, password:$('password').value
      }) });
      state.user = result.user;
      toast('Administrator account created.');
    } else {
      const result = await api('/api/login', { method:'POST', body:JSON.stringify({ username:$('username').value, password:$('password').value }) });
      state.user = result.user;
      toast(`Welcome, ${state.user.displayName}.`);
    }
    await enterApp();
  } catch (err) { toast(err.message, true); }
  finally { setBusy(button, false); }
}
async function enterApp() {
  $('authScreen').classList.add('hidden');
  $('appShell').classList.remove('hidden');
  $('userName').textContent = state.user.displayName;
  $('userRole').textContent = state.user.role === 'admin' ? 'Administrator' : 'Staff account';
  $('userAvatar').textContent = (state.user.displayName || 'S').trim().charAt(0).toUpperCase();
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', state.user.role !== 'admin'));
  buildMobileMenu();
  try {
    const [branches, messages] = await Promise.all([api('/api/branches'), api('/api/messages')]);
    state.branches = branches.branches;
    state.messages = messages.messages;
  } catch (err) { toast(err.message, true); }
  await showView('dashboard');
  if (state.user.mustChangePassword) $('passwordModal').classList.remove('hidden');
}
function buildMobileMenu() {
  const nav = [ ['dashboard','Dashboard'], ['add','Add patient'], ['patients','Patient records'], ['followups','Follow-ups'], ['messages','WhatsApp messages'] ];
  if (state.user.role === 'admin') nav.push(['settings','Settings']);
  $('mobileMenu').innerHTML = nav.map(([v,t]) => `<button data-view="${v}">${t}</button>`).join('');
}
async function logout() {
  try { await api('/api/logout', { method:'POST', body:'{}' }); } catch {}
  state.user = null;
  $('passwordModal').classList.add('hidden');
  $('appShell').classList.add('hidden');
  showAuth(false);
}
async function changePassword(event) {
  event.preventDefault();
  const button = event.submitter;
  setBusy(button, true, 'Updating…');
  try {
    const result = await api('/api/change-password', { method:'POST', body:JSON.stringify({ currentPassword:$('currentPassword').value, newPassword:$('newPassword').value }) });
    state.user = result.user;
    $('passwordModal').classList.add('hidden');
    $('changePasswordForm').reset();
    toast('Password updated successfully.');
  } catch (err) { toast(err.message, true); }
  finally { setBusy(button, false); }
}
function navClick(event) {
  const btn = event.target.closest('[data-view]');
  if (!btn) return;
  const view = btn.dataset.view;
  if (view === 'settings' && state.user.role !== 'admin') return;
  $('mobileMenu').classList.remove('open');
  showView(view);
}
async function showView(view) {
  state.view = view;
  const titles = { dashboard:'Dashboard', add:'Add patient', patients:'Patient records', followups:'Follow-ups', messages:'WhatsApp messages', settings:'Settings' };
  $('topTitle').textContent = titles[view] || 'Dashboard';
  document.querySelectorAll('[data-view]').forEach(el => el.classList.toggle('active', el.dataset.view === view));
  const root = $('mainContent');
  root.innerHTML = '<div class="empty-state">Loading…</div>';
  try {
    if (view === 'dashboard') await renderDashboard(root);
    if (view === 'add') renderAddPatient(root);
    if (view === 'patients') await renderPatients(root, false);
    if (view === 'followups') await renderPatients(root, true);
    if (view === 'messages') renderMessages(root);
    if (view === 'settings') await renderSettings(root);
    root.focus({ preventScroll:true });
  } catch (err) { root.innerHTML = `<div class="notice warning">${esc(err.message)}</div>`; }
}

async function renderDashboard(root) {
  const [summary, patientData] = await Promise.all([api('/api/summary'), api('/api/patients')]);
  setCurrentPatients(patientData.patients);
  const recent = patientData.patients.slice(0,5);
  root.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">HOSPITAL OVERVIEW</p><h1>Hello, ${esc(state.user.displayName.split(' ')[0])} 👋</h1><p>Here's the reception activity at a glance.</p></div><button class="btn btn-primary" data-action="go-add">＋ Add patient</button></div>
    <div class="stat-grid">
      ${statCard('Today’s visitors', summary.today, '◷', 'Registered today')}
      ${statCard('This month', summary.month, '▦', 'Monthly visits')}
      ${statCard('Total patients', summary.total, '♙', 'All saved records')}
      ${statCard('Follow-ups pending', summary.pending, '↻', 'Need attention', true)}
    </div>
    <section class="panel"><div class="panel-head"><div><h2>Quick actions</h2><p>Common reception tasks</p></div></div><div class="quick-grid">
      <button class="quick-action" data-action="go-add"><span class="quick-icon">＋</span><span><strong>Register a patient</strong><small>Add a new visitor or enquiry</small></span></button>
      <button class="quick-action" data-action="go-patients"><span class="quick-icon">▤</span><span><strong>Find a patient</strong><small>Search saved records</small></span></button>
      <button class="quick-action" data-action="go-messages"><span class="quick-icon">✉</span><span><strong>WhatsApp messages</strong><small>Choose a saved message</small></span></button>
    </div></section>
    <section class="panel"><div class="panel-head"><div><h2>Recent registrations</h2><p>Latest patient enquiry records</p></div><button class="btn btn-outline btn-small" data-action="go-patients">View all</button></div>${recent.length ? `<div class="patient-list">${recent.map(patientCard).join('')}</div>` : emptyState('No patients yet','Your first patient registration will appear here.')}</section>`;
  root.querySelectorAll('[data-action="go-add"]').forEach(b => b.addEventListener('click', () => showView('add')));
  root.querySelectorAll('[data-action="go-patients"]').forEach(b => b.addEventListener('click', () => showView('patients')));
  root.querySelectorAll('[data-action="go-messages"]').forEach(b => b.addEventListener('click', () => showView('messages')));
  wirePatientCardActions(root);
}
function statCard(label, value, icon, foot, warning = false) {
  return `<div class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><div class="stat-number">${Number(value || 0).toLocaleString('en-IN')}</div><div class="stat-foot">${warning ? '<span class="pill pending">Needs follow-up</span>' : foot}</div></div>`;
}
function emptyState(title, text) { return `<div class="empty-state"><div class="empty-icon">☘</div><strong>${title}</strong><span>${text}</span></div>`; }

function renderAddPatient(root) {
  const branches = state.branches.length ? state.branches : [{name:'Main Branch',address:'Tirupati, Andhra Pradesh, India',mapLink:''}];
  const messageOptions = state.messages.map(m => `<option value="${esc(m._id)}">${esc(m.title)}</option>`).join('');
  root.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">NEW REGISTRATION</p><h1>Add patient</h1><p>Enter the visitor's basic details. Avoid recording diagnoses or unnecessary medical details here.</p></div></div>
    <div class="two-col"><section class="panel"><div class="panel-head"><div><h2>Patient details</h2><p>Fields marked * are required.</p></div></div>
      <form id="patientForm" class="form-grid">
        <div class="field"><label for="patientName">Patient name *</label><input id="patientName" required maxlength="90" placeholder="Full name"></div>
        <div class="field"><label for="patientPhone">WhatsApp / phone number *</label><input id="patientPhone" required inputmode="tel" maxlength="20" placeholder="10-digit number or +country code"><p class="helper">For Indian numbers, enter the 10-digit mobile number or +91 followed by it.</p></div>
        <div class="field"><label for="visitDate">Visit date *</label><input id="visitDate" type="date" required value="${today()}"></div>
        <div class="field"><label for="purpose">Purpose of visit *</label><select id="purpose" required><option value="">Select purpose</option><option>General Enquiry</option><option>Treatment Enquiry</option><option>Appointment</option><option>Existing Patient</option><option>Other</option></select></div>
        <div class="field"><label for="branch">Hospital branch *</label><select id="branch" required>${branches.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="patientLocation">Patient's area / city</label><input id="patientLocation" maxlength="100" placeholder="e.g. Tirupati"></div>
        <div class="field"><label for="appointmentDate">Appointment date (if any)</label><input id="appointmentDate" type="date"></div>
        <div class="field"><label for="followUpDate">Follow-up date (if needed)</label><input id="followUpDate" type="date"></div>
        <div class="field"><label for="followUpStatus">Follow-up status</label><select id="followUpStatus"><option>Not needed</option><option>Pending</option><option>Contacted</option><option>Completed</option></select></div>
        <div class="field"><label for="messageChoice">WhatsApp message</label><select id="messageChoice"><option value="">Don't prepare a message</option>${messageOptions}</select></div>
        <div class="field full"><label for="shortNote">Short reception note (optional)</label><textarea id="shortNote" maxlength="240" placeholder="Only a brief administrative note; do not enter diagnosis or sensitive medical details."></textarea></div>
        <div class="field full"><div class="form-actions"><button type="button" class="btn btn-outline" id="clearPatientForm">Clear form</button><button type="submit" class="btn btn-primary" id="savePatientBtn">Save patient</button></div></div>
      </form>
      <div id="saveSuccess" class="notice hidden" style="margin-top:16px"></div>
    </section>
    <aside><section class="panel"><div class="panel-head"><div><h2>WhatsApp preview</h2><p>Personalised using patient details</p></div></div><div id="messagePreview" class="message-preview">Select a message template to preview it here.</div><p class="helper">WhatsApp opens with the message ready. Staff must check it and press Send.</p></section><section class="panel"><h2 style="font-size:14px;margin:0 0 8px">Quick reminder</h2><p class="helper">Save only the information needed for reception and follow-up. Keep patient records private and sign out on shared phones.</p></section></aside></div>`;
  const form = $('patientForm');
  ['patientName','appointmentDate','branch','messageChoice'].forEach(id => $(id).addEventListener('input', updateMessagePreview));
  $('followUpDate').addEventListener('change', () => {
    if ($('followUpDate').value && $('followUpStatus').value === 'Not needed') $('followUpStatus').value = 'Pending';
    if (!$('followUpDate').value && $('followUpStatus').value === 'Pending') $('followUpStatus').value = 'Not needed';
  });
  $('clearPatientForm').addEventListener('click', () => { form.reset(); $('visitDate').value = today(); $('messagePreview').textContent = 'Select a message template to preview it here.'; });
  form.addEventListener('submit', savePatient);
  updateMessagePreview();
}
function selectedMessage(id) { return state.messages.find(m => String(m._id) === String(id)); }
function messageText(template, patient, branch) {
  if (!template) return '';
  const date = patient.appointmentDate ? fmtDate(patient.appointmentDate) : '[appointment date]';
  return String(template.body || '').replaceAll('{name}', patient.patientName || '[patient name]')
    .replaceAll('{appointmentDate}', date)
    .replaceAll('{branchAddress}', branch?.address || 'Please contact us for the full address')
    .replaceAll('{mapLink}', branch?.mapLink || 'Please reply and we will share the map pin');
}
function waUrl(phone, text) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
function updateMessagePreview() {
  const id = $('messageChoice')?.value;
  const template = selectedMessage(id);
  const branch = state.branches.find(b => b.name === $('branch')?.value);
  const text = messageText(template, { patientName:$('patientName')?.value, appointmentDate:$('appointmentDate')?.value }, branch);
  $('messagePreview').textContent = text || 'Select a message template to preview it here.';
}
async function savePatient(event) {
  event.preventDefault();
  const button = $('savePatientBtn');
  setBusy(button, true, 'Saving…');
  try {
    const payload = {
      patientName:$('patientName').value, phone:$('patientPhone').value, visitDate:$('visitDate').value,
      purpose:$('purpose').value, branch:$('branch').value, patientLocation:$('patientLocation').value,
      appointmentDate:$('appointmentDate').value || null, followUpDate:$('followUpDate').value || null,
      followUpStatus:$('followUpStatus').value, shortNote:$('shortNote').value
    };
    const result = await api('/api/patients', { method:'POST', body:JSON.stringify(payload) });
    const record = result.patient;
    state.lastSaved = record;
    const message = selectedMessage($('messageChoice').value);
    const branch = state.branches.find(b => b.name === record.branch);
    const text = messageText(message, { patientName:record.patientName, appointmentDate:record.appointmentDate }, branch);
    const success = $('saveSuccess');
    success.classList.remove('hidden');
    success.innerHTML = `<strong>Patient saved successfully.</strong> ${esc(record.patientName)} has been added to the shared register.${text ? ` <button type="button" class="btn btn-secondary btn-small" id="openSavedWhatsApp" style="margin-top:9px">Open WhatsApp message ↗</button>` : ''}`;
    if (text) $('openSavedWhatsApp').addEventListener('click', () => window.open(waUrl(record.phone, text), '_blank', 'noopener,noreferrer'));
    toast('Patient saved. Other staff can now see this record.');
    $('patientForm').reset();
    $('visitDate').value = today();
    $('followUpStatus').value = 'Not needed';
    $('messagePreview').textContent = 'Select a message template to preview it here.';
  } catch (err) { toast(err.message, true); }
  finally { setBusy(button, false); }
}

async function renderPatients(root, onlyFollowups) {
  const [result, branchResult] = await Promise.all([api(`/api/patients${onlyFollowups ? '?followUp=pending' : ''}`), api('/api/branches')]);
  setCurrentPatients(result.patients);
  state.branches = branchResult.branches;
  const branchFilter = `<select id="branchFilter" class="search-input" style="max-width:190px"><option value="">All branches</option>${state.branches.map(b => `<option>${esc(b.name)}</option>`).join('')}</select>`;
  root.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">${onlyFollowups ? 'PATIENT CARE COORDINATION' : 'SHARED REGISTER'}</p><h1>${onlyFollowups ? 'Follow-ups' : 'Patient records'}</h1><p>${onlyFollowups ? 'Visitors marked for a follow-up.' : 'Search patients added by you or other staff.'}</p></div>${!onlyFollowups ? '<button class="btn btn-primary" id="addPatientTop">＋ Add patient</button>' : ''}</div>
    <section class="panel"><div class="toolbar"><input id="patientSearch" class="search-input" placeholder="Search by patient name, phone or area…" aria-label="Search patient records">${branchFilter}</div><div id="patientsResult" class="patient-list">${result.patients.length ? result.patients.map(patientCard).join('') : emptyState(onlyFollowups ? 'No pending follow-ups' : 'No patient records yet', onlyFollowups ? 'Patients marked as pending will appear here.' : 'Add your first patient to start the register.')}</div><p class="helper">Showing up to 250 records. Use search to find a patient.</p></section>`;
  $('addPatientTop')?.addEventListener('click', () => showView('add'));
  const renderList = async () => {
    const q = $('patientSearch').value.trim();
    const branch = $('branchFilter').value;
    const params = new URLSearchParams(); if (q) params.set('q', q); if (branch) params.set('branch', branch); if (onlyFollowups) params.set('followUp','pending');
    try {
      const data = await api(`/api/patients?${params.toString()}`);
      setCurrentPatients(data.patients);
      $('patientsResult').innerHTML = data.patients.length ? data.patients.map(patientCard).join('') : emptyState('No matching patients','Try another name, phone number or area.');
      wirePatientCardActions($('patientsResult'));
    } catch (err) { toast(err.message, true); }
  };
  let searchTimer;
  $('patientSearch').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderList, 250); });
  $('branchFilter').addEventListener('change', renderList);
  wirePatientCardActions(root);
}
function patientCard(p) {
  return `<article class="patient-card" data-patient-id="${esc(p._id)}">
    <div><h3>${esc(p.patientName)}</h3><p>☎ ${esc(p.phone)} · ${esc(p.patientLocation || 'Location not added')}</p><p>${esc(p.purpose)} · ${esc(p.branch)}</p></div>
    <div class="patient-meta">Visit: ${fmtDate(p.visitDate)}<br>Appointment: ${fmtDate(p.appointmentDate)}<br>Follow-up: <span class="pill ${p.followUpStatus === 'Pending' ? 'pending' : p.followUpStatus === 'Completed' ? 'completed' : ''}">${esc(p.followUpStatus || 'Not needed')}</span></div>
    <div class="patient-actions"><select class="search-input patient-message" aria-label="Choose WhatsApp message">${state.messages.map(m => `<option value="${esc(m._id)}" ${m.title.toLowerCase().includes('thank you') ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}</select><button class="btn btn-secondary btn-small" data-wa="${esc(p._id)}">WhatsApp ↗</button>${p.followUpStatus === 'Pending' ? `<button class="btn btn-outline btn-small" data-done="${esc(p._id)}">Mark contacted</button>` : ''}</div>
  </article>`;
}
function wirePatientCardActions(root) {
  root.querySelectorAll('[data-wa]').forEach(btn => btn.addEventListener('click', () => {
    const card = btn.closest('[data-patient-id]');
    const patientId = btn.dataset.wa;
    // Patient cards are rendered from the most recent list in the DOM; all data is also carried in data attributes below.
    const patient = currentPatients.find(p => String(p._id) === String(patientId));
    if (!patient) { toast('Please refresh the patient list and try again.', true); return; }
    const templateId = card.querySelector('.patient-message')?.value;
    const template = selectedMessage(templateId);
    const branch = state.branches.find(b => b.name === patient.branch);
    window.open(waUrl(patient.phone, messageText(template, { patientName:patient.patientName, appointmentDate:patient.appointmentDate }, branch)), '_blank', 'noopener,noreferrer');
  }));
  root.querySelectorAll('[data-done]').forEach(btn => btn.addEventListener('click', async () => {
    try { await api(`/api/patients/${btn.dataset.done}/follow-up`, { method:'PATCH', body:JSON.stringify({ status:'Contacted' }) }); toast('Follow-up updated.'); await showView(state.view); }
    catch (err) { toast(err.message, true); }
  }));
}
// Keep the current record list available for WhatsApp actions on rendered patient cards.
function setCurrentPatients(list) { currentPatients = list || []; }

function renderMessages(root) {
  root.innerHTML = `<div class="page-heading"><div><p class="eyebrow">READY-TO-USE TEMPLATES</p><h1>WhatsApp messages</h1><p>Choose a saved message when registering a patient or from their record.</p></div></div>
  <div class="notice">Messages are prepared with the patient's name and relevant branch details. WhatsApp opens with the text filled in; staff must review it and tap Send. This app does not send messages silently.</div>
  <section class="panel"><div class="panel-head"><div><h2>Saved message library</h2><p>${state.messages.length} templates available</p></div></div>${state.messages.map(m => `<div class="message-row"><div><strong>${esc(m.title)}</strong><p>${esc(m.body)}</p></div><button class="btn btn-outline btn-small" data-copy-message="${esc(m._id)}">Copy</button></div>`).join('')}</section>
  ${state.user.role === 'admin' ? `<section class="panel"><div class="panel-head"><div><h2>Add a custom message</h2><p>Use {name}, {appointmentDate}, {branchAddress} or {mapLink} as placeholders.</p></div></div><form id="newMessageForm" class="form-grid"><div class="field"><label for="newMessageTitle">Message name</label><input id="newMessageTitle" required maxlength="60" placeholder="e.g. Holiday hours"></div><div class="field full"><label for="newMessageBody">Message text</label><textarea id="newMessageBody" required maxlength="1000" placeholder="Dear {name}, ..."></textarea></div><div class="field full"><button class="btn btn-primary" type="submit">Save message template</button></div></form></section>` : ''}`;
  root.querySelectorAll('[data-copy-message]').forEach(btn => btn.addEventListener('click', async () => {
    const m = selectedMessage(btn.dataset.copyMessage); if (!m) return;
    try { await navigator.clipboard.writeText(m.body); toast('Message template copied.'); } catch { toast('Clipboard access is unavailable on this browser.', true); }
  }));
  $('newMessageForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const b = e.submitter; setBusy(b,true,'Saving…');
    try { const result = await api('/api/messages',{method:'POST',body:JSON.stringify({title:$('newMessageTitle').value,body:$('newMessageBody').value})}); state.messages.push(result.message); toast('Message template saved.'); renderMessages(root); }
    catch(err){toast(err.message,true);} finally{setBusy(b,false);}
  });
}

async function renderSettings(root) {
  const [branchData, staffData] = await Promise.all([api('/api/branches'), api('/api/staff')]);
  state.branches = branchData.branches;
  root.innerHTML = `<div class="page-heading"><div><p class="eyebrow">ADMINISTRATION</p><h1>Settings</h1><p>Manage branch information and staff access.</p></div></div>
    <div class="notice warning">Use the exact branch address and Google Maps share link. These details can appear in WhatsApp direction messages. Do not enter real patient information in screenshots or public places.</div>
    <section class="panel"><div class="panel-head"><div><h2>Hospital branches</h2><p>These names appear in the patient registration form.</p></div></div><form id="branchesForm" class="form-grid">${state.branches.map((b,i)=>`<div class="field full"><label>Branch ${i+1} name</label><input name="name" data-branch-index="${i}" value="${esc(b.name)}" required maxlength="70"></div><div class="field"><label>Full address</label><input name="address" data-branch-index="${i}" value="${esc(b.address)}" maxlength="180" placeholder="Street, area, city, PIN"></div><div class="field"><label>Google Maps link</label><input name="mapLink" data-branch-index="${i}" value="${esc(b.mapLink)}" maxlength="300" placeholder="https://maps.app.goo.gl/…"></div><div class="field"><label>Reception phone</label><input name="phone" data-branch-index="${i}" value="${esc(b.phone)}" maxlength="20" placeholder="Phone number"></div><div class="field full"><div class="divider"></div></div>`).join('')}<div class="field full"><button type="submit" class="btn btn-primary">Save branch details</button></div></form></section>
    <section class="panel"><div class="panel-head"><div><h2>Staff accounts</h2><p>Create separate logins for your aunty and sister. Never share one login.</p></div></div><form id="staffForm" class="form-grid"><div class="field"><label for="staffName">Staff member name</label><input id="staffName" required maxlength="60" placeholder="e.g. Reception Staff"></div><div class="field"><label for="staffUsername">Username</label><input id="staffUsername" required maxlength="40" placeholder="e.g. reception1"></div><div class="field full"><label for="staffPassword">Temporary password (12+ characters)</label><input id="staffPassword" type="password" required minlength="12" autocomplete="new-password"></div><div class="field full"><button type="submit" class="btn btn-primary">＋ Create staff login</button></div></form><div class="divider"></div><div id="staffList">${staffData.users.map(u => `<div class="staff-row"><div><strong>${esc(u.displayName)} ${u.role==='admin'?'(Admin)':''}</strong><small>@${esc(u.username)} · ${u.active?'Active':'Disabled'}</small></div>${u.role==='staff'?`<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-outline btn-small" data-reset-staff="${esc(u._id)}">Reset password</button><button class="btn ${u.active?'btn-outline':'btn-secondary'} btn-small" data-toggle-staff="${esc(u._id)}" data-active="${u.active}">${u.active?'Disable':'Enable'}</button></div>`:''}</div>`).join('')}</div></section>
    <section class="panel"><div class="panel-head"><div><h2>Data export</h2><p>Download a CSV copy of the patient register for your own backup.</p></div></div><a class="btn btn-outline" href="/api/export.csv">⬇ Download patient CSV</a></section>`;
  $('branchesForm').addEventListener('submit', saveBranches);
  $('staffForm').addEventListener('submit', createStaff);
  root.querySelectorAll('[data-toggle-staff]').forEach(btn => btn.addEventListener('click', async () => {
    try { const active = btn.dataset.active !== 'true'; await api(`/api/staff/${btn.dataset.toggleStaff}/active`,{method:'PATCH',body:JSON.stringify({active})}); toast(active?'Staff account enabled.':'Staff account disabled.'); await showView('settings'); }
    catch(err){toast(err.message,true);}
  }));
  root.querySelectorAll('[data-reset-staff]').forEach(btn => btn.addEventListener('click', async () => {
    const temporaryPassword = window.prompt('Enter a new temporary password (at least 12 characters). Share it privately with this staff member.');
    if (temporaryPassword === null) return;
    try { await api(`/api/staff/${btn.dataset.resetStaff}/password`,{method:'PATCH',body:JSON.stringify({password:temporaryPassword})}); toast('Password reset. The staff member must change it at next sign-in.'); }
    catch(err){toast(err.message,true);}
  }));
}
async function saveBranches(event) {
  event.preventDefault();
  const inputs = [...$('branchesForm').querySelectorAll('[data-branch-index]')];
  const branches = state.branches.map((b,i) => {
    const get = name => inputs.find(el => Number(el.dataset.branchIndex)===i && el.name===name)?.value || '';
    return { name:get('name'), address:get('address'), mapLink:get('mapLink'), phone:get('phone') };
  });
  const button = event.submitter; setBusy(button,true,'Saving…');
  try { const result = await api('/api/branches',{method:'PUT',body:JSON.stringify({branches})}); state.branches=result.branches; toast('Branch details saved.'); }
  catch(err){toast(err.message,true);} finally{setBusy(button,false);}
}
async function createStaff(event) {
  event.preventDefault(); const button=event.submitter; setBusy(button,true,'Creating…');
  try { await api('/api/staff',{method:'POST',body:JSON.stringify({displayName:$('staffName').value,username:$('staffUsername').value,password:$('staffPassword').value})}); toast('Staff login created. Share the username and temporary password privately.'); await showView('settings'); }
  catch(err){toast(err.message,true);} finally{setBusy(button,false);}
}

start();
