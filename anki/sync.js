import { zstdRaw, unzstd } from './zstd.js';

const te = new TextEncoder(), td = new TextDecoder();
export const CLIENT = 'greektrainer,0.1 (anki-pwa),android';
export const ANKIWEB = 'https://sync.ankiweb.net/';
const SV = 11;

export class SyncError extends Error {
  constructor(status, text, step = '', extra = '') {
    super(status === 403 ? 'Неверный логин или пароль, либо вход устарел — войди заново' : `HTTP ${status} на шаге ${step}${text ? `: ${text}` : ''}${extra ? ` (${extra})` : ''}`);
    this.status = status;
    this.step = step;
  }
}

export const nativeHttp = () => globalThis.Capacitor?.Plugins?.NativeHttp || null;

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) {
  const bin = atob(s || '');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function rawPost(url, headers, body) {
  const N = nativeHttp();
  if (N) {
    const r = await N.request({ url, method: 'POST', headers, body: b64(body), timeout: 600000 });
    return { status: r.status, url: r.url || url, body: unb64(r.body), location: r.headers?.location || '', redirects: r.redirects || [] };
  }
  const r = await fetch(url, { method: 'POST', headers, body });
  return { status: r.status, url: r.url || url, body: new Uint8Array(await r.arrayBuffer()), location: r.headers.get('location') || '', redirects: [] };
}

export class SyncClient {
  constructor(base, hkey = '') {
    this.base = (base || ANKIWEB).replace(/\/?$/, '/');
    this.hkey = hkey;
    this.skey = Math.random().toString(36).slice(2, 10);
    this.log = () => {};
    this.onEndpoint = () => {};
  }
  async post(path, payload, { raw = false, base } = {}) {
    const body = zstdRaw(payload instanceof Uint8Array ? payload : te.encode(JSON.stringify(payload)));
    const url = (base || this.base) + path;
    const headers = { 'anki-sync': JSON.stringify({ v: SV, k: this.hkey, c: CLIENT, s: this.skey }), 'content-type': 'application/octet-stream' };
    const r = await rawPost(url, headers, body);
    if (r.status < 200 || r.status >= 300) {
      const extra = [r.location && `→ ${r.location}`, r.redirects.length && `переходы: ${r.redirects.join(' | ')}`].filter(Boolean).join('; ');
      throw new SyncError(r.status, td.decode(r.body).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200), path, extra);
    }
    if (!base && r.url && r.url !== url && r.url.endsWith(path)) {
      this.base = r.url.slice(0, r.url.length - path.length);
      this.onEndpoint(this.base);
    }
    const out = unzstd(r.body);
    this.log(path, raw ? `${out.length} B` : path.endsWith('hostKey') ? 'ok' : td.decode(out).slice(0, 200));
    return raw ? out : JSON.parse(td.decode(out) || 'null');
  }
  async login(user, pass) {
    const r = await this.post('sync/hostKey', { u: user, p: pass });
    this.hkey = r.key;
    return r.key;
  }
  meta() { return this.post('sync/meta', { v: SV, cv: CLIENT }); }
  download() { return this.post('sync/download', {}, { raw: true }); }
  async upload(bytes) {
    const r = td.decode(await this.post('sync/upload', bytes, { raw: true }));
    if (r !== 'OK') throw new Error('Сервер не принял коллекцию: ' + r);
  }
  start(minUsn, lnewer) { return this.post('sync/start', { minUsn, lnewer }); }
  applyGraves(chunk) { return this.post('sync/applyGraves', { chunk }); }
  applyChanges(changes) { return this.post('sync/applyChanges', { changes }); }
  chunk() { return this.post('sync/chunk', {}); }
  applyChunk(chunk) { return this.post('sync/applyChunk', { chunk }); }
  sanityCheck(client) { return this.post('sync/sanityCheck2', { client }); }
  finish() { return this.post('sync/finish', {}); }
  abort() { return this.post('sync/abort', {}).catch(() => {}); }
}
