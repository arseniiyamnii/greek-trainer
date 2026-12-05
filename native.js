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
