/** IndexedDB board cache — holds NSE/BSE All and every other book across page reloads.

  localStorage is too small (~5MB) and re-stringifying multi‑MB boards on every
  zustand tick froze All-book scans. Prefs stay in localStorage; boards live here.
*/

const DB_NAME = 'signal-desk-board-cache-v1'
const STORE = 'desks'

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

/** Save one desk cache slot (board + tf + universe + …). */
export function putDeskBoard(desk, entry) {
  if (!desk || !entry) return Promise.resolve()
  return idbReq((db, finish) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.oncomplete = () => finish(null)
    tx.onerror = () => finish(tx.error || new Error('idb put failed'))
    tx.objectStore(STORE).put(entry, desk)
  })
}

/** Drop one desk slot. */
export function deleteDeskBoard(desk) {
  if (!desk) return Promise.resolve()
  return idbReq((db, finish) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.oncomplete = () => finish(null)
    tx.onerror = () => finish(tx.error || new Error('idb delete failed'))
    tx.objectStore(STORE).delete(desk)
  })
}

/** Clear every desk board cache. */
export function clearDeskBoards() {
  return idbReq((db, finish) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.oncomplete = () => finish(null)
    tx.onerror = () => finish(tx.error || new Error('idb clear failed'))
    tx.objectStore(STORE).clear()
  })
}

/** Read all desk → entry. */
export function readAllDeskBoards() {
  return idbReq((db, finish) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).openCursor()
    const out = {}
    req.onsuccess = () => {
      const cursor = req.result
      if (!cursor) return
      out[cursor.key] = cursor.value
      cursor.continue()
    }
    tx.oncomplete = () => finish(null, out)
    tx.onerror = () => finish(tx.error || new Error('idb read failed'))
  })
}
