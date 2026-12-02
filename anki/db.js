let S;
const td = new TextDecoder();

async function init() {
  if (!S) {
    const mod = await import(globalThis.SQLITE_URL || './vendor/sqlite3.mjs');
    S = await mod.default({ print: () => {}, printErr: () => {} });
  }
  return S;
}

export class Db {
  static async open(bytes) {
    const s = await init();
    const db = new s.oo1.DB(':memory:', 'c');
    if (bytes && bytes.length) {
      const b = new Uint8Array(bytes);
      if (b[18] === 2) { b[18] = 1; b[19] = 1; }
      const p = s.wasm.allocFromTypedArray(b);
      db.checkRc(s.capi.sqlite3_deserialize(db.pointer, 'main', p, b.length, b.length, s.capi.SQLITE_DESERIALIZE_FREEONCLOSE | s.capi.SQLITE_DESERIALIZE_RESIZEABLE));
    }
    const fold = (p, n) => td.decode(s.wasm.heap8u().slice(p, p + n)).toLowerCase();
    db.checkRc(s.capi.sqlite3_create_collation_v2(db.pointer, 'unicase', s.capi.SQLITE_UTF8, 0, (_, n1, p1, n2, p2) => {
      const a = fold(p1, n1), b2 = fold(p2, n2);
      return a < b2 ? -1 : a > b2 ? 1 : 0;
    }, 0));
    return new Db(db);
  }
  constructor(db) { this.db = db; }
  all(sql, bind = []) { return this.db.exec({ sql, bind, rowMode: 'object', returnValue: 'resultRows' }); }
  rows(sql, bind = []) { return this.db.exec({ sql, bind, rowMode: 'array', returnValue: 'resultRows' }); }
  run(sql, bind = []) { this.db.exec({ sql, bind }); }
  export() { return S.capi.sqlite3_js_db_export(this.db.pointer); }
  close() { this.db.close(); }
}
