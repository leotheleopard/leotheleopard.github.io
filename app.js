const $ = id => document.getElementById(id);
const Q = 22; // pixels per 15 minutes
let events = [], editor = false, current = null, dragging = false, unpublished = false;
let token = null;
try { token = localStorage.getItem('key'); } catch (e) {}

// When the stream starts, in AEDT (+11:00). CHANGE THE DATE to your stream day.
const START = new Date('2027-02-06T10:00:00+11:00');

// Times are shown in each viewer's own time zone
const clock = q => new Date(START.getTime() + q * 15 * 60000)
  .toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});

const zone = document.createElement('p');
zone.style.textAlign = 'center';
zone.textContent = 'Times shown in your local time (' + new Intl.DateTimeFormat([], {timeZoneName: 'short'})
  .formatToParts(START).find(p => p.type === 'timeZoneName').value + ')';
$('tl').before(zone);

for (let i = 0; i < 96; i++) {
  const n = i + 1, hrs = Math.floor(n / 4), mins = (n % 4) * 15;
  $('s').add(new Option(clock(i), i));
  $('l').add(new Option([hrs && hrs + ' h', mins && mins + ' min'].filter(Boolean).join(' '), n));
}

// "Last updated" line above the schedule, in the viewer's own time zone
const stamp = document.createElement('p');
stamp.style.textAlign = 'center';
$('tl').before(stamp);

// Accepts the old format (a plain list) and the new one (with a time)
function useData(data) {
  events = Array.isArray(data) ? data : data.events;
  stamp.textContent = data.updated
    ? 'Last updated: ' + new Date(data.updated).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'})
    : '';
}

function showMode() {
  editor = !!token;
  $('loginBtn').hidden = editor;
  $('add').hidden = $('publish').hidden = $('logout').hidden = !editor;
  $('publish').disabled = !(unpublished || peopleChanged);
  $('peopleBtn').hidden = !editor;
  $('status').textContent = !editor ? '' : unpublished || peopleChanged
    ? 'UNPUBLISHED CHANGES: press Publish changes so viewers can see them.'
    : 'EDIT MODE: drag a block to move it, click to change it.';
}

async function load() {
  if (dragging || unpublished || $('editDlg').open) return;
  try {
    const next = token ? await readRepo(token)
      : await (await fetch('schedule.json?t=' + Date.now())).json();
    if (dragging || unpublished || $('editDlg').open) return;
    useData(next);
    if (token) await loadPeople(token);
    showMode(); draw();
  } catch (e) {
    showMode(); draw();
    $('status').textContent = 'Could not load the schedule: ' + e.message;
  }
}

function draw() {
  const tl = $('tl');
  tl.textContent = ''; tl.className = editor ? 'editing' : '';
  for (let i = 0; i < 24; i++) {
    const h = document.createElement('div');
    h.className = 'hour'; h.textContent = clock(i * 4);
    h.style.cssText = `top:${i * 4 * Q}px;height:${4 * Q}px`;
    tl.append(h);
  }
  // Overlapping blocks sit side by side
  let group = [], lanes = [], end = 0;
  const flush = () => {
    group.forEach(([ev, lane]) => tl.append(block(ev, lane, lanes.length)));
    group = []; lanes = [];
  };
  [...events].sort((a, b) => a.start - b.start).forEach(ev => {
    if (ev.start >= end) flush();
    let i = lanes.findIndex(x => x <= ev.start);
    if (i < 0) i = lanes.length;
    lanes[i] = ev.start + ev.len; end = Math.max(end, lanes[i]);
    group.push([ev, i]);
  });
  flush();
}

function block(ev, lane, n) {
  const d = document.createElement('div');
  d.className = 'event' + (/^break$/i.test(ev.title) ? ' brk' : '') + (n > 1 ? ' clash' : '');
  d.style.cssText = `top:${ev.start * Q}px;height:${ev.len * Q - 1}px;` +
    `left:calc(86px + (100% - 86px) * ${lane / n});width:calc((100% - 86px) / ${n} - 2px)`;
  const time = `${clock(ev.start)} - ${clock(ev.start + ev.len)}`;
  d.title = [ev.title, time, ev.people].filter(Boolean).join('\n');
  if (editor) {
    const grip = document.createElement('span');
    grip.className = 'grip'; grip.textContent = '≡';
    d.append(grip);
    d.onpointerdown = e => startDrag(e, ev, d);
  }
  const name = document.createElement('b');
  name.textContent = ev.title;
  d.append(name, ' | ' + time);
  if (ev.people) {
    const who = document.createElement(ev.len > 1 ? 'div' : 'span');
    who.textContent = (ev.len > 1 ? '' : ' | ') + ev.people;
    d.append(who);
  }
  return d;
}

function startDrag(e, ev, d) {
  // Touch screens: drag by the handle, tap elsewhere to edit (so the page still scrolls)
  if (e.button || (e.pointerType !== 'mouse' && !e.target.classList.contains('grip'))) {
    d.onclick = () => openEditor(ev);
    return;
  }
  d.onclick = null;
  d.setPointerCapture(e.pointerId);
  const y = e.clientY + scrollY;
  let to = ev.start, moved = false;
  dragging = true;
  d.onpointermove = m => {
    if (!dragging) return;
    const dy = m.clientY + scrollY - y;
    if (Math.abs(dy) > 5) moved = true;
    to = Math.max(0, Math.min(96 - ev.len, ev.start + Math.round(dy / Q)));
    d.style.top = to * Q + 'px';
    if (m.clientY < 60) scrollBy(0, -15);
    if (m.clientY > innerHeight - 60) scrollBy(0, 15);
  };
  d.onpointerup = () => {
    dragging = false; d.onpointermove = null;
    if (!moved) openEditor(ev);
    else save(events.map(x => x.id === ev.id ? {...x, start: to} : x));
  };
  d.onpointercancel = () => { dragging = false; draw(); };
}

// Edits stay in this browser until Publish is pressed
function save(next) {
  events = next; unpublished = true;
  showMode(); draw();
  return true;
}

function openEditor(ev) {
  current = ev;
  $('t').value = ev ? ev.title : '';
  $('s').value = ev ? ev.start : 0;
  $('l').value = ev ? ev.len : 4;
  buildPicker(split(ev && ev.people));
  $('del').hidden = !ev;
  $('editDlg').querySelector('.msg').textContent = '';
  $('editDlg').showModal();
}

$('add').onclick = () => openEditor(null);
$('save').onclick = async () => {
  const ev = { id: current ? current.id : 'e' + Date.now(), title: $('t').value.trim(),
    start: +$('s').value, len: +$('l').value, people: ticked('picker').join(', ') };
  const msg = $('editDlg').querySelector('.msg');
  if (!ev.title) return msg.textContent = 'Give the event a name.';
  if (ev.start + ev.len > 96) return msg.textContent = 'That runs past the 24 hours.';
  if (save([...events.filter(x => x.id !== ev.id), ev])) $('editDlg').close();
};
$('del').onclick = async () => {
  if (confirm('Delete this event?') && save(events.filter(x => x.id !== current.id))) $('editDlg').close();
};
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close());

$('loginBtn').onclick = () => $('loginDlg').showModal();
$('doLogin').onclick = async () => {
  const key = $('pass').value.trim();
  const msg = $('loginDlg').querySelector('.msg');
  if (!key) return msg.textContent = 'Paste your editor key.';
  try {
    useData(await readRepo(key));
    token = key;
    try { localStorage.setItem('key', key); } catch (e) {}
    await loadPeople(key);
    $('pass').value = ''; msg.textContent = ''; $('loginDlg').close();
    showMode(); draw();
  } catch (e) { msg.textContent = e.message; }
};
$('pass').onkeydown = e => { if (e.key === 'Enter') $('doLogin').click(); };
$('publish').onclick = async () => {
  $('publish').disabled = true;
  $('status').textContent = 'Publishing...';
  try {
    const sentSchedule = unpublished;
    if (unpublished) {
      const sent = events, updated = new Date().toISOString();
      await writeRepo(token, {updated, events: sent});
      unpublished = events !== sent;
      useData({updated, events});
    }
    if (peopleChanged) await writePeople(token);
    showMode();
    if (!unpublished && !peopleChanged) $('status').textContent =
      sentSchedule ? 'Published. Viewers should see it in a few minutes.' : 'People list saved.';
  } catch (e) {
    $('publish').disabled = false;
    $('status').textContent = 'Not published: ' + e.message;
  }
};
$('logout').onclick = () => {
  if ((unpublished || peopleChanged) && !confirm('Discard unpublished changes?')) return;
  try { localStorage.removeItem('key'); } catch (e) {}
  token = null; unpublished = false; clearPeople(); load();
};
window.onbeforeunload = e => { if (unpublished || peopleChanged) e.preventDefault(); };

load();
setInterval(() => { if (!token) load(); }, 60000);
