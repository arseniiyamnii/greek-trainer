import { unzipSync, zipSync } from './vendor/fflate.mjs';
import { zstdRaw, unzstd } from './zstd.js';
import { pb, pbStr, pbInt, PbWriter } from './proto.js';

export class PackageError extends Error {}

const td = new TextDecoder();

export function readPackage(bytes) {
  let files;
  try { files = unzipSync(bytes); } catch { throw new PackageError('Это не архив Anki (.apkg/.colpkg)'); }
  const meta = files.meta ? pb(files.meta) : null;
  const version = meta ? pbInt(meta, 1) : files['collection.anki21'] ? 2 : 1;
  if (version !== 3) {
    if (files['collection.anki21b']) return readPackageLatest(files);
    throw new PackageError('Файл в старом формате Anki (до 2.1.50). Экспортируй его заново без галки «Поддержка старых версий Anki» — AnkiDroid и Anki на компьютере так делают по умолчанию.');
  }
  return readPackageLatest(files);
}

function readPackageLatest(files) {
  const col = files['collection.anki21b'];
  if (!col) throw new PackageError('В архиве нет коллекции');
  const media = [];
  if (files.media) {
    const raw = unzstd(files.media);
    if (raw[0] === 0x7b) {
      for (const [k, name] of Object.entries(JSON.parse(td.decode(raw)))) if (files[k]) media.push({ name, data: unzstd(files[k]) });
    } else {
      (pb(raw)[1] || []).forEach((e, i) => {
        const f = pb(e);
        const idx = f[255] ? pbInt(f, 255) : i;
        const data = files[String(idx)];
        if (data) media.push({ name: pbStr(f, 1), data: unzstd(data) });
      });
    }
  }
  return { col: unzstd(col), media };
}

export async function writePackage(colBytes, media) {
  const files = { meta: [new PbWriter().int(1, 3).done(), { level: 0 }] };
  files['collection.anki21b'] = [zstdRaw(colBytes), { level: 0 }];
  const entries = new PbWriter();
  for (let i = 0; i < media.length; i++) {
    const { name, data } = media[i];
    const sha1 = new Uint8Array(await crypto.subtle.digest('SHA-1', data));
    entries.msg(1, new PbWriter().str(1, name).int(2, data.length).bytes(3, sha1));
    files[String(i)] = [zstdRaw(data), { level: 0 }];
  }
  files.media = [zstdRaw(entries.done()), { level: 0 }];
  return zipSync(files);
}
