// Almacén clave-valor sencillo sobre IndexedDB.
// IndexedDB es independiente de localStorage y de las cookies.

const DB_NAME = "todo-db";
const STORE = "kv";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function kvGet(key) {
  try {
    return await run("readonly", s => s.get(key));
  } catch (err) {
    console.error("IndexedDB get:", err);
    return undefined;
  }
}

export async function kvSet(key, value) {
  try {
    await run("readwrite", s => s.put(value, key));
  } catch (err) {
    console.error("IndexedDB set:", err);
  }
}

export async function kvDel(key) {
  try {
    await run("readwrite", s => s.delete(key));
  } catch (err) {
    console.error("IndexedDB delete:", err);
  }
}