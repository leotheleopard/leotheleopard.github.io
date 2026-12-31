// People list: stored in a PRIVATE repository, only loaded with the editor key
const PEOPLE_REPO = 'stream-people'; // your private repository's name

let people = [], peopleSha = null, peopleChanged = false, peopleReady = false, editing = null, peopleError = '';
const el = id => document.getElementById(id);
const peopleURL = () => `https://api.github.com/repos/${OWNER}/${PEOPLE_REPO}`;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const split = text => (text || '').split(',').map(n => n.trim()).filter(Boolean);

async function loadPeople(key) {
  if (peopleChanged) return;
  peopleReady = false;
  try {
    await github(peopleURL(), key); // fails if the key can't see the private repo
    try {
      const file = await github(peopleURL() + '/contents/people.json', key);
      const bytes = Uint8Array.from(atob(file.content.replace(/\n/g, '')), c => c.charCodeAt(0));
      people = JSON.parse(new TextDecoder().decode(bytes));
      peopleSha = file.sha;
    } catch (e) {
      if (!e.message.startsWith('Repository or file not found')) throw e;
      people = []; peopleSha = null; // first time: no file yet
    }
    peopleReady = true;
  } catch (e) {
    peopleError = e.message;
  }
}

async function writePeople(key) {
  const sent = JSON.stringify(people, null, 1);
  const bytes = new TextEncoder().encode(sent);
  const result = await github(peopleURL() + '/contents/people.json', key, { method: 'PUT',
    body: JSON.stringify({ message: 'Update people', sha: peopleSha || undefined,
      content: btoa(String.fromCharCode(...bytes)) }) });
  peopleSha = result.content.sha;
  peopleChanged = JSON.stringify(people, null, 1) !== sent;
}

function clearPeople() { people = []; peopleSha = null; peopleChanged = false; peopleReady = false; }

function tickBox(parent, value, text, checked) {
  const label = document.createElement('label'), box = document.createElement('input');
  label.style.display = 'block';
  box.type = 'checkbox'; box.value = value; box.checked = checked;
  label.append(box, ' ' + text);
  parent.append(label);
}
const ticked = id => [...el(id).querySelectorAll('input:checked')].map(b => b.value);

// Tick boxes in the event editor: shortlisted people come first, with a star
function buildPicker(chosen) {
  const title = el('t').value.trim();
  const listed = p => p.shortlist.some(x => same(x, title));
  const names = [...people].sort((a, b) => listed(b) - listed(a) || a.name.localeCompare(b.name));
  const extra = chosen.filter(n => !people.some(p => same(p.name, n)));
  el('picker').textContent = names.length || extra.length ? '' : 'No people yet. Add them with the People button.';
  names.forEach(p => tickBox(el('picker'), p.name, (listed(p) ? '★ ' : '') + p.name, chosen.some(n => same(n, p.name))));
  extra.forEach(n => tickBox(el('picker'), n, n, true));
}

function showPerson(person) {
  editing = person;
  el('pick').textContent = '';
  el('pick').add(new Option('+ New person', ''));
  [...people].sort((a, b) => a.name.localeCompare(b.name)).forEach(p => el('pick').add(new Option(p.name, p.name)));
  el('pick').value = person ? person.name : '';
  el('pname').value = person ? person.name : '';
  el('pdel').hidden = !person;
  const titles = [...new Set([...events.map(e => e.title), ...(person ? person.shortlist : [])])]
    .filter(t => !same(t, 'break')).sort();
  el('shortlist').textContent = '';
  titles.forEach(t => tickBox(el('shortlist'), t, t, !!person && person.shortlist.includes(t)));
}

// Keep names on events in step when someone is renamed or deleted
function renameOnEvents(from, to) {
  if (!events.some(e => split(e.people).some(n => same(n, from)))) return;
  save(events.map(e => ({ ...e, people: split(e.people)
    .map(n => same(n, from) ? to : n).filter(Boolean).join(', ') })));
}

el('peopleBtn').onclick = () => {
  if (!peopleReady) return el('status').textContent = 'Could not load the people list: ' + peopleError;
  el('pmsg').textContent = ''; showPerson(null); el('peopleDlg').showModal();
};
el('pick').onchange = () => { el('pmsg').textContent = ''; showPerson(people.find(p => p.name === el('pick').value) || null); };
el('psave').onclick = () => {
  const name = el('pname').value.replace(/,/g, '').trim();
  if (!name) return el('pmsg').textContent = 'Enter a name.';
  if (people.some(p => p !== editing && same(p.name, name))) return el('pmsg').textContent = 'That name is already listed.';
  const old = editing && editing.name;
  const person = { name, shortlist: ticked('shortlist') };
  people = [...people.filter(p => p !== editing), person];
  peopleChanged = true;
  if (old && old !== name) renameOnEvents(old, name);
  showMode(); showPerson(null);
  el('pmsg').textContent = `Saved ${name}. Press Publish changes when done.`;
};
el('pdel').onclick = () => {
  if (!confirm(`Delete ${editing.name}? They will also be removed from events.`)) return;
  const old = editing.name;
  people = people.filter(p => p !== editing);
  peopleChanged = true;
  renameOnEvents(old, '');
  showMode(); showPerson(null);
};
el('t').addEventListener('input', () => buildPicker(ticked('picker')));
