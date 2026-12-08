const plugins = () => globalThis.Capacitor?.Plugins || {};

export const isApp = () => !!globalThis.Capacitor?.isNativePlatform?.();
export const speech = () => (isApp() ? plugins().Speech || null : null);
export const canRecognize = () => !!speech()?.recognize;
export const canNotify = () => isApp() && !!plugins().LocalNotifications;
export const notifier = () => plugins().LocalNotifications;
export const canWidget = () => isApp() && !!plugins().Widget;
export const widgetUpdate = (data) => (canWidget() ? plugins().Widget.update({ data }).catch(() => {}) : Promise.resolve());

export async function recognize(lang = 'el-GR') {
  const s = speech();
  if (!s?.recognize) throw new Error('Распознавание речи есть только в приложении');
  const r = await s.recognize({ lang });
  return (r?.matches || []).filter(Boolean);
}
export function onListen(fn) {
  const s = speech();
  if (!s?.addListener) return () => {};
  const h = s.addListener('listen', fn);
  return () => { Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}); };
}
export const stopRecognize = () => speech()?.stopRecognize?.().catch(() => {});

const shell = () => (isApp() ? plugins().Shell || null : null);
const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
export const canPortrait = () => !!shell() || (standalone() && !!screen.orientation?.lock);
export async function setPortrait(on) {
  if (shell()) return shell().orientation({ portrait: !!on }).catch(() => {});
  try { if (on) await screen.orientation.lock('portrait'); else screen.orientation.unlock(); } catch {}
}

const REPO = 'arseniiyamnii/study-app';
const UPD = 'gt.appUpdate';
const verNum = (v) => String(v || '').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
export async function appVersion() {
  if (!isApp()) return null;
  try { return (await plugins().App.getInfo()).version; } catch { return null; }
}
export function cachedUpdate() {
  try { return JSON.parse(localStorage.getItem(UPD)) || null; } catch { return null; }
}
export async function checkUpdate(force = false) {
  if (!isApp()) return null;
  const c = cachedUpdate();
  const cur = await appVersion();
  if (!force && c && Date.now() - c.checkedAt < 6 * 3600e3) return c.tag && cur && newer(c.tag, cur) ? { ...c, cur } : null;
  let info;
  try {
    const r = await fetch(new URL('app-release.json', import.meta.url), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    info = { ...(await r.json()), checkedAt: Date.now() };
  } catch {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: 'no-store' });
    if (r.status === 403) throw new Error('GitHub временно ограничил проверки с этого адреса, попробуй через час');
    if (!r.ok) throw new Error('GitHub: HTTP ' + r.status);
    const j = await r.json();
    const apk = (j.assets || []).find((a) => /\.apk$/i.test(a.name));
    info = { tag: j.tag_name, url: apk?.browser_download_url || null, page: j.html_url, notes: (j.body || '').slice(0, 600), checkedAt: Date.now() };
  }
  localStorage.setItem(UPD, JSON.stringify(info));
  return info.url && cur && newer(info.tag, cur) ? { ...info, cur } : null;
}
export const canSelfInstall = () => !!shell()?.install;
export async function installUpdate(url, onPct) {
  const s = shell();
  const h = s.addListener ? await s.addListener('progress', (e) => onPct?.(e.pct)) : null;
  try { return await s.install({ url }); } finally { h?.remove?.(); }
}
