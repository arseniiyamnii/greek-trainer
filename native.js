const plugins = () => globalThis.Capacitor?.Plugins || {};
const prefs = () => { try { return JSON.parse(localStorage.getItem('gt.settings')) || {}; } catch { return {}; } };

export const isApp = () => !!globalThis.Capacitor?.isNativePlatform?.();
export const speech = () => (isApp() ? plugins().Speech || null : null);
export const canRecognize = () => !!speech()?.recognize;
export const canNotify = () => isApp() && !!plugins().LocalNotifications;
export const notifier = () => plugins().LocalNotifications;

export const audioBoost = () => Math.max(1, Math.min(3, +prefs().audioBoost || 1));
export const duckMusic = () => prefs().duckMusic !== false;

let studying = false;
export function applyAudio(on = studying) {
  studying = on;
  const s = speech();
  if (!s?.setAudio) return;
  const visible = document.visibilityState === 'visible';
  s.setAudio({ boost: audioBoost(), duck: visible && on && duckMusic() }).catch(() => {});
}
document.addEventListener('visibilitychange', () => applyAudio());

let actx = null;
export function boosted(a) {
  const b = audioBoost();
  if (b <= 1) return a;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const src = actx.createMediaElementSource(a);
    const g = actx.createGain();
    g.gain.value = b;
    const lim = actx.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.12;
    src.connect(g).connect(lim).connect(actx.destination);
  } catch {}
  return a;
}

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
