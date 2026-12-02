const KEY = 'gt.anki.accounts';

export function accounts() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
export function saveAccounts(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {}
}
export function account(id) { return accounts().find((a) => a.id === id); }
export function updateAccount(id, patch) {
  const list = accounts();
  const a = list.find((x) => x.id === id);
  if (a) Object.assign(a, patch);
  saveAccounts(list);
  return a;
}

let dbp;
function idb() {
  dbp ||= new Promise((ok, err) => {
    const r = indexedDB.open('gt-anki', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('col'); r.result.createObjectStore('media'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => err(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const db = await idb();
  return new Promise((ok, err) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined);
    t.onerror = () => err(t.error);
    t.onabort = () => err(t.error);
  });
}
export const getCol = (id) => tx('col', 'readonly', (s) => s.get(id));
export const putCol = (id, bytes) => tx('col', 'readwrite', (s) => s.put(bytes, id));
export async function deleteAccountData(id) {
  await tx('col', 'readwrite', (s) => s.delete(id));
  await tx('media', 'readwrite', (s) => s.delete(IDBKeyRange.bound(id + '/', id + '/￿')));
}
export const getMedia = (id, name) => tx('media', 'readonly', (s) => s.get(`${id}/${name}`));
export const putMedia = (id, name, blob) => tx('media', 'readwrite', (s) => s.put(blob, `${id}/${name}`));
export async function listMedia(id) {
  const range = IDBKeyRange.bound(id + '/', id + '/￿');
  const keys = await tx('media', 'readonly', (s) => s.getAllKeys(range));
  const vals = await tx('media', 'readonly', (s) => s.getAll(range));
  return keys.map((k, i) => ({ name: k.slice(id.length + 1), blob: vals[i] }));
}
export async function clearMedia(id) {
  await tx('media', 'readwrite', (s) => s.delete(IDBKeyRange.bound(id + '/', id + '/￿')));
}
