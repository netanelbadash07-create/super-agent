(() => {
  'use strict';
  const STORAGE_KEY = 'baderech-shelanu:v1';
  const DAYS = [
    { id: 'sun', name: 'ראשון', short: 'א׳' }, { id: 'mon', name: 'שני', short: 'ב׳' },
    { id: 'tue', name: 'שלישי', short: 'ג׳' }, { id: 'wed', name: 'רביעי', short: 'ד׳' },
    { id: 'thu', name: 'חמישי', short: 'ה׳' }, { id: 'fri', name: 'שישי', short: 'ו׳' },
    { id: 'sat', name: 'שבת', short: 'ש׳' },
  ];
  const SAMPLE = {
    selectedDay: 'thu',
    bookings: [
      { id: 'demo-1', person: 'דני', purpose: 'הורדת הילדים', day: 'sun', start: '08:00', end: '09:00', status: 'approved', flexibility: 'fixed', priority: 3, sample: true },
      { id: 'demo-2', person: 'יעל', purpose: 'סידורים לקראת השבוע', day: 'sun', start: '12:00', end: '13:00', status: 'approved', flexibility: '60', priority: 1, sample: true },
      { id: 'demo-3', person: 'דני', purpose: 'איסוף מחוג שחייה', day: 'wed', start: '16:00', end: '17:00', status: 'approved', flexibility: 'fixed', priority: 2, sample: true },
      { id: 'demo-4', person: 'איתי', purpose: 'איסוף מחוג', day: 'thu', start: '15:30', end: '16:30', status: 'approved', flexibility: 'fixed', priority: 3, sample: true },
      { id: 'demo-5', person: 'נועה', purpose: 'רופאת שיניים', day: 'thu', start: '16:00', end: '17:00', status: 'pending', flexibility: '60', priority: 3, sample: true },
      { id: 'demo-6', person: 'יעל', purpose: 'שוק האיכרים', day: 'fri', start: '10:00', end: '11:00', status: 'pending', flexibility: 'any', priority: 1, sample: true },
    ],
    messages: [{ id: 'welcome', role: 'assistant', text: 'היי, אני בודקת חפיפות וזמנים פנויים לפי הלוח של המשפחה. אפשר לשאול, למשל, מה פנוי בחמישי או איך לפתור את ההתנגשות.', time: '' }],
  };
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  let state = loadState();
  let toastTimer = 0;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.bookings) && Array.isArray(parsed.messages)) {
          return { ...clone(SAMPLE), ...parsed, bookings: parsed.bookings, messages: parsed.messages };
        }
      }
      const fresh = clone(SAMPLE);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    } catch {
      return clone(SAMPLE);
    }
  }
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      $('#save-indicator').innerHTML = '<span class="status-dot"></span> נשמר במכשיר';
    } catch {
      $('#save-indicator').textContent = 'האחסון המקומי אינו זמין';
    }
  }
  function safe(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  function dayName(id) { return DAYS.find((d) => d.id === id)?.name ?? 'יום לא ידוע'; }
  function minutes(value) { const [h, m] = String(value).split(':').map(Number); return h * 60 + m; }
  function clock(value) { return String(value || '').slice(0, 5); }
  function active(b) { return b.status !== 'cancelled'; }
  function overlaps(a, b) { return a.day === b.day && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end); }
  function conflictsFor(booking) { return state.bookings.filter((other) => other.id !== booking.id && active(other) && overlaps(booking, other)); }
  function allConflicts() {
    const result = new Map();
    for (const b of state.bookings.filter(active)) {
      const conflicts = conflictsFor(b);
      if (conflicts.length) result.set(b.id, conflicts);
    }
    return result;
  }
  function isConflict(booking) { return conflictsFor(booking).length > 0; }
  function sortBookings(a, b) { return minutes(a.start) - minutes(b.start) || a.person.localeCompare(b.person, 'he'); }
  function selectedBookings() { return state.bookings.filter((b) => b.day === state.selectedDay && active(b)).sort(sortBookings); }
  function shortDate(id) { return DAYS.find((d) => d.id === id)?.short ?? ''; }
  function statusLabel(b) { return isConflict(b) ? 'חפיפה' : b.status === 'approved' ? 'מאושר' : 'ממתין'; }

  function renderDays() {
    $('#week-strip').innerHTML = DAYS.map((day) => {
      const count = state.bookings.filter((b) => b.day === day.id && active(b)).length;
      return `<button class="day-choice${state.selectedDay === day.id ? ' is-selected' : ''}" type="button" data-day="${day.id}" aria-pressed="${state.selectedDay === day.id}"><span class="day-short">${day.short}</span><strong>${day.name}</strong>${count ? '<span class="day-dot" aria-hidden="true"></span>' : ''}</button>`;
    }).join('');
    const select = $('select[name="day"]');
    if (select && !select.dataset.ready) {
      select.innerHTML = DAYS.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
      select.dataset.ready = 'true';
      select.value = state.selectedDay;
    }
  }
  function renderSchedule() {
    const day = dayName(state.selectedDay);
    const rows = selectedBookings();
    const conflicts = allConflicts();
    $('#selected-day-kicker').textContent = day;
    $('#schedule-heading').textContent = `המסלול של ${day}`;
    $('#day-ride-count').textContent = `${rows.length} ${rows.length === 1 ? 'נסיעה' : 'נסיעות'}`;
    const conflictForDay = rows.filter((b) => conflicts.has(b.id));
    const banner = $('#conflict-banner');
    banner.hidden = conflictForDay.length === 0;
    if (conflictForDay.length) banner.textContent = `יש ${Math.ceil(conflictForDay.length / 2)} חפיפה${conflictForDay.length > 2 ? 'ות' : ''} ביום ${day}. אפשר לפתור אותה בבקשות או בעזרת המתכננת.`;
    if (!rows.length) {
      $('#day-schedule').innerHTML = '<div class="empty-day">הלוח פנוי. אפשר להוסיף נסיעה או לבחור יום אחר.</div>';
      return;
    }
    $('#day-schedule').innerHTML = rows.map((b) => {
      const collision = conflicts.has(b.id);
      return `<article class="ride-row${collision ? ' is-conflict' : ''}${b.status === 'pending' ? ' is-pending' : ''}" data-booking="${safe(b.id)}"><time class="ride-time">${safe(clock(b.start))}<br><span>עד ${safe(clock(b.end))}</span></time><span class="ride-track"><i class="ride-dot"></i></span><div class="ride-body"><div class="ride-title-row"><span class="ride-purpose">${safe(b.purpose)}</span><span class="status-tag ${collision ? 'conflict' : b.status}">${statusLabel(b)}</span></div><div class="ride-person">${safe(b.person)} · ${safe(dayName(b.day))}</div><div class="ride-meta"><span class="priority-tag">${b.priority >= 3 ? 'לא כדאי להזיז' : b.flexibility === 'any' ? 'שעה גמישה' : 'אפשר לתאם'}</span>${b.sample ? '<span class="priority-tag">דוגמה</span>' : ''}</div></div><div class="ride-actions"><button class="icon-button" type="button" data-view-day="${b.day}" aria-label="הצגת יום ${safe(dayName(b.day))}" title="הצגת היום">↗</button></div></article>`;
    }).join('');
  }
  function renderRequests() {
    const items = state.bookings.filter((b) => b.status === 'pending').sort((a, b) => DAYS.findIndex((d) => d.id === a.day) - DAYS.findIndex((d) => d.id === b.day) || sortBookings(a, b));
    const host = $('#requests-list');
    if (!items.length) {
      host.innerHTML = '<div class="empty-day">אין בקשות שממתינות. הלוח מתואם.</div>';
      return;
    }
    host.innerHTML = items.map((b) => {
      const conflict = isConflict(b);
      const alternatives = conflict ? suggestAlternatives(b, 1) : [];
      return `<article class="request-item${conflict ? ' is-conflict' : ''}" data-request="${safe(b.id)}"><div class="request-avatar" aria-hidden="true">${safe((b.person || '?').slice(0, 1))}</div><div class="request-main"><h3>${safe(b.person)} · ${safe(b.purpose)}</h3><p>${safe(dayName(b.day))}, ${safe(clock(b.start))}–${safe(clock(b.end))} · ${conflict ? 'חופף לנסיעה אחרת' : b.flexibility === 'any' ? 'השעה גמישה' : 'ממתין לאישור'}</p></div><div class="request-item-actions">${conflict && alternatives.length ? `<button class="outline-button" type="button" data-suggest="${safe(b.id)}">הצעת שעה ${safe(clock(alternatives[0].start))}</button>` : ''}<button class="primary-button" type="button" data-approve="${safe(b.id)}" ${conflict ? 'aria-label="לאשר לאחר פתרון החפיפה"' : ''}>${conflict ? 'בדיקת אישור' : 'אישור'}</button></div></article>`;
    }).join('');
  }
  function renderAssistant() {
    $('#conversation-log').innerHTML = state.messages.map((m) => `<div class="message ${m.role === 'user' ? 'user' : 'assistant'}">${safe(m.text)}${m.time ? `<small>${safe(m.time)}</small>` : ''}</div>`).join('');
    const log = $('#conversation-log');
    log.scrollTop = log.scrollHeight;
  }
  function renderCounts() {
    const conflicts = allConflicts();
    const conflictPairs = new Set();
    for (const [id, other] of conflicts) for (const b of other) conflictPairs.add([id, b.id].sort().join('|'));
    const openConflicts = conflictPairs.size;
    const pending = state.bookings.filter((b) => b.status === 'pending').length;
    $('#nav-conflict-count').textContent = String(openConflicts);
    $('#nav-pending-count').textContent = String(pending);
    $('#conflict-stat').textContent = String(openConflicts);
    $('#pending-stat').textContent = String(pending);
  }
  function render() {
    renderDays(); renderSchedule(); renderRequests(); renderAssistant(); renderCounts();
  }
  function toast(message) {
    const el = $('#toast');
    el.textContent = message; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3100);
  }
  function setScreen(name) {
    const screens = ['week', 'requests', 'assistant'];
    const target = screens.includes(name) ? name : 'week';
    for (const id of screens) $(`#screen-${id}`).hidden = id !== target;
    $$('.nav-link').forEach((button) => {
      const activeNow = button.dataset.screenTarget === target;
      button.classList.toggle('is-active', activeNow);
      if (activeNow) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    $('#page-title').textContent = target === 'week' ? 'השבוע על הכביש' : target === 'requests' ? 'בקשות שצריכות תיאום' : 'מתכננים יחד';
  }
  function showRequestDialog() {
    const dialog = $('#request-dialog');
    $('select[name="day"]').value = state.selectedDay;
    $('#form-error').hidden = true;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    setTimeout(() => $('input[name="person"]').focus(), 0);
  }
  function closeRequestDialog() { const dialog = $('#request-dialog'); if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); }
  function parsePriority(purpose, flexibility) {
    if (/רופא|רופאת|טיפול|חירום|רפוא/i.test(purpose)) return 3;
    if (flexibility === 'fixed') return 2;
    return 1;
  }
  function duration(booking) { return Math.max(30, minutes(booking.end) - minutes(booking.start)); }
  function suggestAlternatives(booking, limit = 3) {
    const length = duration(booking);
    const wanted = minutes(booking.start);
    const maxShift = booking.flexibility === 'fixed' ? 0 : booking.flexibility === 'any' ? 14 * 60 : Number(booking.flexibility) || 60;
    const suggestions = [];
    for (let start = 7 * 60; start + length <= 21 * 60; start += 30) {
      if (Math.abs(start - wanted) > maxShift) continue;
      const candidate = { ...booking, start: toTime(start), end: toTime(start + length) };
      if (state.bookings.some((other) => other.id !== booking.id && active(other) && overlaps(candidate, other))) continue;
      suggestions.push(candidate);
    }
    return suggestions.sort((a, b) => Math.abs(minutes(a.start) - wanted) - Math.abs(minutes(b.start) - wanted) || minutes(a.start) - minutes(b.start)).slice(0, limit);
  }
  function toTime(minuteCount) { return `${String(Math.floor(minuteCount / 60)).padStart(2, '0')}:${String(minuteCount % 60).padStart(2, '0')}`; }
  function applySuggestion(id) {
    const booking = state.bookings.find((b) => b.id === id);
    if (!booking) return;
    const suggested = suggestAlternatives(booking, 1)[0];
    if (!suggested) { toast('לא מצאתי שעה חלופית במסגרת הגמישות שבבקשה.'); return; }
    booking.start = suggested.start; booking.end = suggested.end;
    booking.day = state.selectedDay = booking.day;
    saveState(); render(); toast(`הצענו ${dayName(booking.day)} ב־${booking.start}. בדקו ואשרו כשהמשפחה מסכימה.`);
  }
  function approve(id) {
    const booking = state.bookings.find((b) => b.id === id);
    if (!booking) return;
    if (isConflict(booking)) { toast(`אי אפשר לאשר עדיין: ${booking.person} חופף/ת לנסיעה אחרת. נסו שעה חלופית.`); return; }
    booking.status = 'approved'; saveState(); render(); toast('הבקשה אושרה והלוח עודכן.');
  }
  function addBooking(form) {
    const values = new FormData(form);
    const person = String(values.get('person') || '').trim();
    const purpose = String(values.get('purpose') || '').trim();
    const day = String(values.get('day') || '');
    const start = String(values.get('start') || '');
    const end = String(values.get('end') || '');
    const flexibility = String(values.get('flexibility') || '60');
    const error = $('#form-error');
    if (person.length < 2 || purpose.length < 3) { error.textContent = 'צריך שם ותיאור נסיעה ברורים (לפחות 2 ו־3 תווים).'; error.hidden = false; return false; }
    if (!DAYS.some((d) => d.id === day) || !/^\d\d:\d\d$/.test(start) || !/^\d\d:\d\d$/.test(end) || minutes(end) <= minutes(start)) { error.textContent = 'שעת החזרה צריכה להיות מאוחרת משעת היציאה.'; error.hidden = false; return false; }
    const booking = { id: `ride-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, person, purpose, day, start, end, status: 'pending', flexibility, priority: parsePriority(purpose, flexibility), sample: false };
    state.bookings.push(booking); state.selectedDay = day;
    saveState(); render(); closeRequestDialog(); form.reset(); $('input[name="start"]').value = '16:00'; $('input[name="end"]').value = '17:00';
    const conflict = isConflict(booking);
    setScreen(conflict ? 'requests' : 'week');
    toast(conflict ? 'הבקשה נשמרה, ויש חפיפה. הציעו חלון פנוי לפני האישור.' : 'הבקשה נוספה ללוח וממתינה לאישור המשפחה.');
    return true;
  }
  function findDayInText(text) {
    const normalized = text.toLowerCase();
    const aliases = { ראשון: 'sun', 'יום ראשון': 'sun', שני: 'mon', 'יום שני': 'mon', שלישי: 'tue', 'יום שלישי': 'tue', רביעי: 'wed', 'יום רביעי': 'wed', חמישי: 'thu', 'יום חמישי': 'thu', שישי: 'fri', 'יום שישי': 'fri', שבת: 'sat' };
    const keys = Object.keys(aliases).sort((a, b) => b.length - a.length);
    const match = keys.find((name) => normalized.includes(name));
    return match ? aliases[match] : null;
  }
  function freeWindows(dayId, wantedLength = 60) {
    const occupied = state.bookings.filter((b) => b.day === dayId && active(b)).sort(sortBookings);
    const windows = [];
    let cursor = 7 * 60;
    for (const b of occupied) {
      const start = minutes(b.start), end = minutes(b.end);
      if (start - cursor >= wantedLength) windows.push({ start: cursor, end: start });
      cursor = Math.max(cursor, end);
    }
    if (21 * 60 - cursor >= wantedLength) windows.push({ start: cursor, end: 21 * 60 });
    return windows.filter((w) => w.end - w.start >= wantedLength).slice(0, 4);
  }
  function greetingAnswer(question) {
    const dayId = findDayInText(question) || state.selectedDay;
    const day = dayName(dayId);
    const trips = state.bookings.filter((b) => b.day === dayId && active(b)).sort(sortBookings);
    const collisions = allConflicts();
    const dayCollisions = trips.filter((b) => collisions.has(b.id));
    const asksFree = /פנוי|חלון|זמין|מתי/.test(question);
    const asksConflict = /חפיפ|התנגשות|להזיז|פתרון|לפתור/.test(question);
    if (asksConflict && dayCollisions.length) {
      const b = dayCollisions.find((ride) => ride.status === 'pending') || dayCollisions[0];
      const other = conflictsFor(b)[0];
      const alt = suggestAlternatives(b, 1)[0];
      const next = alt ? `ל־${safe(b.person)} אפשר להציע ${day} ב־${alt.start}–${alt.end}${b.priority < (other?.priority ?? 0) ? ', וכך להשאיר את הבקשה עם העדיפות הגבוהה בשעתה המקורית' : ', או לבקש משניהם לבחור יחד בין החלונות'}.` : `לא נמצא חלון חלופי בתוך טווח הגמישות של ${safe(b.person)}. כדאי לבדוק אם אפשר לשנות את משך הנסיעה.`;
      return `מצאתי חפיפה ביום ${day}: ${safe(other?.person || 'נסיעה אחרת')} (${clock(other?.start)}–${clock(other?.end)}) מול ${safe(b.person)} (${clock(b.start)}–${clock(b.end)}). ${next} שום שינוי לא נשמר עד שמישהו לוחץ על הצעת השעה ומאשר.`;
    }
    if (asksFree) {
      const windows = freeWindows(dayId);
      if (!windows.length) return `ביום ${day} אין חלון פנוי של שעה בין 07:00 ל־21:00. יש ${trips.length} נסיעות רשומות. אפשר לבדוק שעה קצרה יותר או יום סמוך.`;
      const options = windows.slice(0, 3).map((w) => `${toTime(w.start)}–${toTime(w.end)}`).join(', ');
      return `לפי ${trips.length} הנסיעות בלוח, ביום ${day} יש חלונות של שעה ומעלה: ${options}. הבדיקה מתחשבת בכל הבקשות, גם בממתינות; לפני שיוצאים כדאי לוודא שהזמנים עדיין עדכניים.`;
    }
    if (/סיכום|השבוע|מה חשוב|מה קורה/.test(question)) {
      const pending = state.bookings.filter((b) => b.status === 'pending').length;
      const conflictPairs = new Set();
      for (const [id, others] of collisions) for (const other of others) conflictPairs.add([id, other.id].sort().join('|'));
      const busiest = DAYS.map((d) => ({ d, n: state.bookings.filter((b) => b.day === d.id && active(b)).length })).sort((a, b) => b.n - a.n)[0];
      return `בלוח יש ${state.bookings.filter(active).length} נסיעות, ${pending} בקשות שממתינות ו־${conflictPairs.size} חפיפות פתוחות. היום העמוס ביותר הוא ${busiest?.d.name || '—'} (${busiest?.n || 0} נסיעות). עדיף לפתור קודם את החפיפה ולהשאיר את בקשת הרופאה בשעתה, כי זו בקשה בעדיפות גבוהה.`;
    }
    if (!trips.length) return `אין עדיין נסיעות רשומות ליום ${day}. אפשר להוסיף בקשה חדשה, ואז אבדוק אותה מול הלוח.`;
    const roster = trips.map((b) => `${safe(b.person)}: ${clock(b.start)}–${clock(b.end)} (${safe(b.purpose)})`).join('; ');
    return `בדקתי את יום ${day}: ${roster}. ${dayCollisions.length ? 'יש חפיפה שצריך לפתור לפני אישור.' : 'לא מצאתי חפיפה בשעות הרשומות.'} כדי לחפש חלון פנוי שאלו "מתי פנוי ב${day}?"`;
  }
  function ask(question) {
    const clean = question.trim();
    if (!clean) return;
    const answer = greetingAnswer(clean);
    const now = new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    state.messages.push({ id: `m-${Date.now()}-u`, role: 'user', text: clean, time: now }, { id: `m-${Date.now()}-a`, role: 'assistant', text: answer, time: now });
    state.messages = state.messages.slice(-40);
    saveState(); renderAssistant();
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.screenTarget) { setScreen(button.dataset.screenTarget); return; }
    if (button.hasAttribute('data-open-request')) { showRequestDialog(); return; }
    if (button.dataset.day) { state.selectedDay = button.dataset.day; saveState(); render(); return; }
    if (button.dataset.viewDay) { state.selectedDay = button.dataset.viewDay; saveState(); render(); setScreen('week'); return; }
    if (button.dataset.approve) { approve(button.dataset.approve); return; }
    if (button.dataset.suggest) { applySuggestion(button.dataset.suggest); return; }
    if (button.dataset.prompt) { $('#assistant-input').value = button.dataset.prompt; ask(button.dataset.prompt); $('#assistant-input').value = ''; return; }
    if (button.id === 'close-dialog' || button.id === 'cancel-dialog') { closeRequestDialog(); return; }
    if (button.id === 'reset-demo') {
      state = clone(SAMPLE); saveState(); render(); setScreen('week'); toast('לוח הדוגמה שוחזר.'); return;
    }
  });
  $('#request-form').addEventListener('submit', (event) => { event.preventDefault(); addBooking(event.currentTarget); });
  $('#assistant-form').addEventListener('submit', (event) => {
    event.preventDefault(); const input = $('#assistant-input'); const question = input.value; ask(question); input.value = ''; input.focus();
  });
  $('#request-dialog').addEventListener('click', (event) => { if (event.target === event.currentTarget) closeRequestDialog(); });
  render();
})();
