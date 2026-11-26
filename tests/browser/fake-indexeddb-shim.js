/**
 * fake-indexeddb-shim.js — no navegador, usa o IndexedDB real.
 * Cada teste já usa um nome de banco exclusivo; o runner apaga os bancos ao final.
 */
export class IDBFactory {
  constructor() {
    return globalThis.indexedDB;
  }
}
