// CHANGE THESE THREE to match your repository
const OWNER = 'leotheleopardnz';
const REPO = 'leotheleopardnz.github.io';
const BRANCH = 'main';

const URL_ = `https://api.github.com/repos/${OWNER}/${REPO}/contents/schedule.json`;
let sha = null; // version of the file we last read

async function github(url, token, options = {}) {
  const res = await fetch(url, { ...options, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(
    res.status === 401 ? 'Wrong or expired key' :
    res.status === 403 ? 'Key is not allowed to do that' :
    res.status === 404 ? 'Repository or file not found (check github.js and the key)' :
    res.status === 409 ? 'The schedule changed somewhere else. Reload and redo your edits' :
    'GitHub error ' + res.status);
  return res.json();
}

// Editor: read the newest copy directly from the repository
async function readRepo(token) {
  const file = await github(`${URL_}?ref=${BRANCH}`, token);
  sha = file.sha;
  const bytes = Uint8Array.from(atob(file.content.replace(/\n/g, '')), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function writeRepo(token, events) {
  const bytes = new TextEncoder().encode(JSON.stringify(events, null, 1));
  const result = await github(URL_, token, { method: 'PUT', body: JSON.stringify({
    message: 'Update schedule', branch: BRANCH, sha,
    content: btoa(String.fromCharCode(...bytes)) }) });
  sha = result.content.sha;
}
