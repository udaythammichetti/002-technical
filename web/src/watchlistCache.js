/** Durable watchlist backup in IndexedDB.

  Kept in its own DB so Clear all caches (board IDB wipe) never touches it.
  localStorage is the primary zustand persist slot; this is a second copy for
  quota / wipe recovery. Only explicit Remove / Delete list clears names.
*/

const DB_NAME = 'signal-desk-watchlist-idb-v1'
const STORE = 'snapshot'
const KEY = 'watchlist'

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'))
  })
}

function idbReq(fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        let settled = false
        const finish = (err, value) => {
          if (settled) return
          settled = true
          try {
            db.close()
          } catch {
            /* ignore */
          }
          if (err) reject(err)
          else resolve(value)
        }
        try {
          fn(db, finish)
        } catch (err) {
          finish(err)
        }
      }),
  )
}

export function putWatchlistSnapshot(payload) {
  if (payload == null) return Promise.resolve()
  return idbReq((db, finish) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.oncomplete = () => finish(null)
    tx.onerror = () => finish(tx.error || new Error('idb put failed'))
    tx.objectStore(STORE).put(payload, KEY)
  })
}

export function readWatchlistSnapshot() {
  return idbReq((db, finish) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(KEY)
    req.onsuccess = () => finish(null, req.result ?? null)
    tx.onerror = () => finish(tx.error || new Error('idb read failed'))
  })
}
