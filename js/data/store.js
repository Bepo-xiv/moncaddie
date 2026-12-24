// Données en mémoire, enregistrées dans IndexedDB après chaque modification.
// Les écrans lisent la mémoire (instantané) ; l'écriture sur disque suit en arrière-plan.
import { TABLES, DEFAULT_SETTINGS } from './model.js';

export class Store {
  /** persist(changes) reçoit {tables: {nom: lignes}, settings?, seq} et les écrit sur disque. */
  constructor(persist = null) {
    this.persist = persist;
    this.version = 0;
    this.listeners = new Set();
    this.dirty = new Set();
    this.settingsDirty = false;
    this.scheduled = false;
    this.pending = Promise.resolve();
    this.reset();
  }

  reset() {
    this.t = {};
    for (const n of Object.keys(TABLES)) this.t[n] = [];
    this.seq = {};
    this.settings = { ...DEFAULT_SETTINGS };
  }

  /** Charge un instantané {tables, settings, seq} lu sur disque. */
  load(snap) {
    this.reset();
    for (const [n, def] of Object.entries(TABLES)) {
      this.t[n] = (snap?.tables?.[n] ?? []).map((r) => def.make(r));
    }
    this.settings = { ...DEFAULT_SETTINGS, ...(snap?.settings ?? {}) };
    this.seq = { ...(snap?.seq ?? {}) };
    this.version++;
  }

  all(table) { return this.t[table]; }

  find(table, id) { return this.t[table].find((r) => r.id === id) ?? null; }

  nextId(table) {
    const max = this.t[table].reduce((m, r) => Math.max(m, r.id ?? 0), 0);
    const n = Math.max(max, this.seq[table] ?? 0) + 1;
    this.seq[table] = n;
    return n;
  }

  /** Ajoute ou remplace une ligne ; renvoie son identifiant (attribué si 0). */
  save(table, row) {
    const def = TABLES[table];
    const r = def.make(row);
    const list = this.t[table];
    if (def.key) {
      const i = list.findIndex((x) => def.key.every((k) => x[k] === r[k]));
      if (i >= 0) list[i] = r; else list.push(r);
      this.touch(table);
      return null;
    }
    if (!r.id) r.id = this.nextId(table);
    const i = list.findIndex((x) => x.id === r.id);
    if (i >= 0) list[i] = r; else list.push(r);
    this.touch(table);
    return r.id;
  }

  saveAll(table, rows) { return rows.map((r) => this.save(table, r)); }

  /** Supprime les lignes qui vérifient pred ; renvoie leur nombre. */
  remove(table, pred) {
    const before = this.t[table].length;
    this.t[table] = this.t[table].filter((r) => !pred(r));
    const n = before - this.t[table].length;
    if (n > 0) this.touch(table);
    return n;
  }

  /** Remplace toutes les données (import d'une sauvegarde). */
  replaceAll(tables, settings = null) {
    for (const [n, def] of Object.entries(TABLES)) {
      this.t[n] = (tables[n] ?? []).map((r) => def.make(r));
      this.dirty.add(n);
    }
    this.seq = {};
    for (const n of Object.keys(TABLES)) {
      if (!TABLES[n].key) this.seq[n] = this.t[n].reduce((m, r) => Math.max(m, r.id ?? 0), 0);
    }
    if (settings) this.setSettings(settings);
    this.changed();
  }

  setSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.settingsDirty = true;
    this.changed();
  }

  touch(table) {
    this.dirty.add(table);
    this.changed();
  }

  changed() {
    this.version++;
    for (const l of this.listeners) l();
    if (this.persist && !this.scheduled) {
      this.scheduled = true;
      queueMicrotask(() => this.flush());
    }
  }

  /** Écrit sur disque les tables modifiées ; renvoie une promesse terminée quand c'est fait. */
  flush() {
    this.scheduled = false;
    if (!this.persist || (this.dirty.size === 0 && !this.settingsDirty)) return this.pending;
    const tables = {};
    for (const n of this.dirty) tables[n] = this.t[n].map((r) => ({ ...r }));
    const change = { tables, seq: { ...this.seq } };
    if (this.settingsDirty) change.settings = { ...this.settings };
    this.dirty.clear();
    this.settingsDirty = false;
    this.pending = this.pending.then(() => this.persist(change)).catch((e) => console.error('Enregistrement impossible', e));
    return this.pending;
  }
}

// ---------- IndexedDB ----------

const DB_NAME = 'moncaddie';
const KV = 'kv';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(KV);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Ouvre la base du navigateur et renvoie un Store relié à elle. */
export async function openStore() {
  const db = await openDb();
  const snap = await new Promise((resolve, reject) => {
    const tx = db.transaction(KV, 'readonly');
    const kv = tx.objectStore(KV);
    const out = { tables: {} };
    const names = [...Object.keys(TABLES), 'settings', 'seq'];
    for (const n of names) {
      const r = kv.get(n);
      r.onsuccess = () => {
        if (r.result === undefined) return;
        if (n === 'settings' || n === 'seq') out[n] = r.result; else out.tables[n] = r.result;
      };
    }
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
  });
  const persist = (change) => new Promise((resolve, reject) => {
    const tx = db.transaction(KV, 'readwrite');
    const kv = tx.objectStore(KV);
    for (const [n, rows] of Object.entries(change.tables)) kv.put(rows, n);
    kv.put(change.seq, 'seq');
    if (change.settings) kv.put(change.settings, 'settings');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const store = new Store(persist);
  store.load(snap);
  return store;
}
