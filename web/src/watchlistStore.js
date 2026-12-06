import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { putWatchlistSnapshot, readWatchlistSnapshot } from './watchlistCache'

const PERSIST_KEY = 'signal-desk-watchlist-v1'

function todayIst() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function keyOf(item) {
  return `${String(item?.symbol || '').toUpperCase()}|${String(item?.exchange || 'NSE').toUpperCase()}`
}

function newId() {
  return 'wl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

function blankList(items = []) {
  return { id: 'default', name: 'Default', items }
}

function itemCount(lists) {
  if (!Array.isArray(lists)) return 0
  return lists.reduce((n, list) => n + (Array.isArray(list?.items) ? list.items.length : 0), 0)
}

/** Accept bare state or `{ state, version }` wrappers. */
function unwrapPersisted(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (raw.state && typeof raw.state === 'object' && (raw.lists == null || raw.activeId == null)) {
    return raw.state
  }
  return raw
}

function normalizeLists(raw) {
  const data = unwrapPersisted(raw) || {}
  const source =
    Array.isArray(data.lists) && data.lists.length
      ? data.lists
      : [blankList(Array.isArray(data.items) ? data.items : [])]
  const lists = source
    .map((list, index) => ({
      id: String(list?.id || (index === 0 ? 'default' : newId())),
      name: String(list?.name || (index === 0 ? 'Default' : 'List')).trim().slice(0, 32) || 'List',
      items: Array.isArray(list?.items) ? list.items : [],
    }))
    .filter((list, index, all) => all.findIndex((other) => other.id === list.id) === index)
  const activeId = lists.some((list) => list.id === data.activeId) ? data.activeId : lists[0].id
  return { lists, activeId }
}

function currentList(state) {
  return state.lists.find((list) => list.id === state.activeId) || state.lists[0]
}

function packPayload(lists, activeId) {
  return JSON.stringify({ state: { lists, activeId }, version: 0 })
}

function readLocalPayload() {
  try {
    const raw = localStorage.getItem(PERSIST_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function writeLocalPayload(payload) {
  const str = typeof payload === 'string' ? payload : JSON.stringify(payload)
  try {
    localStorage.setItem(PERSIST_KEY, str)
  } catch {
    /* quota — IDB still tried */
  }
  putWatchlistSnapshot(str).catch(() => {
    /* optional */
  })
}

/** Flush live store to LS + IDB. Survives process kill / page reload. */
function flushWatchlist() {
  try {
    const { lists, activeId } = useWatchlist.getState()
    writeLocalPayload(packPayload(lists, activeId))
  } catch {
    /* ignore */
  }
}

/**
 * createJSONStorage stringifies { state, version } for us.
 * Dual-write to localStorage + IndexedDB; never removeItem the watchlist key.
 */
const watchlistPersistStorage = createJSONStorage(() => ({
  getItem(name) {
    try {
      return localStorage.getItem(name)
    } catch {
      return null
    }
  },
  setItem(name, value) {
    // value is already JSON string from createJSONStorage
    try {
      const parsed = JSON.parse(value)
      const next = normalizeLists(parsed)
      const prev = normalizeLists(readLocalPayload())
      if (
        itemCount(prev.lists) > 0 &&
        itemCount(next.lists) === 0 &&
        !Array.isArray(unwrapPersisted(parsed)?.lists)
      ) {
        return
      }
    } catch {
      /* still write */
    }
    writeLocalPayload(value)
  },
  removeItem(name) {
    if (name === PERSIST_KEY) return
    try {
      localStorage.removeItem(name)
    } catch {
      /* ignore */
    }
  },
}))

export const useWatchlist = create(
  persist(
    (set, get) => ({
      lists: [blankList()],
      activeId: 'default',
      /** False until LS (+ optional IDB) restore finishes — UI should wait. */
      ready: false,

      setActive(id) {
        if (!get().lists.some((list) => list.id === id)) return
        set({ activeId: id })
      },

      createList(name) {
        const label = String(name || '').trim().slice(0, 32)
        if (!label) return false
        if (get().lists.some((list) => list.name.toLowerCase() === label.toLowerCase())) return false
        const id = newId()
        set({
          lists: [...get().lists, { id, name: label, items: [] }],
          activeId: id,
        })
        flushWatchlist()
        return true
      },

      deleteList(id) {
        const lists = get().lists.filter((list) => list.id !== id)
        if (!lists.length || lists.length === get().lists.length) return
        const activeId = lists.some((list) => list.id === get().activeId) ? get().activeId : lists[0].id
        set({ lists, activeId })
        flushWatchlist()
      },

      add(item) {
        const symbol = String(item?.symbol || item?.nse || '')
          .trim()
          .toUpperCase()
        if (!symbol) return false
        const exchange = 'NSE'
        const id = `${symbol}|${exchange}`
        const list = currentList(get())
        if (!list) return false
        if (list.items.some((row) => keyOf(row) === id)) return false
        const next = {
          symbol,
          name: String(item?.name || '').trim(),
          exchange,
          sc_id: String(item?.sc_id || '').trim(),
          added_on: todayIst(),
          added_price: null,
        }
        set({
          lists: get().lists.map((entry) =>
            entry.id === list.id ? { ...entry, items: [next, ...entry.items] } : entry,
          ),
        })
        flushWatchlist()
        return true
      },

      remove(symbol, exchange) {
        const id = `${String(symbol || '').toUpperCase()}|${String(exchange || 'NSE').toUpperCase()}`
        const list = currentList(get())
        if (!list) return
        set({
          lists: get().lists.map((entry) =>
            entry.id === list.id
              ? { ...entry, items: entry.items.filter((row) => keyOf(row) !== id) }
              : entry,
          ),
        })
        flushWatchlist()
      },

      hydrate(rows) {
        const list = currentList(get())
        if (!list) return
        const byId = new Map((rows || []).map((row) => [keyOf(row), row]))
        let changed = false
        const items = list.items.map((item) => {
          const row = byId.get(keyOf(item))
          if (!row) return item
          const next = { ...item }
          if (next.added_price == null && row.added_price != null) {
            next.added_price = row.added_price
            changed = true
          }
          if (!next.name && row.name && row.name !== next.symbol) {
            next.name = row.name
            changed = true
          }
          return next
        })
        if (!changed) return
        set({
          lists: get().lists.map((entry) => (entry.id === list.id ? { ...entry, items } : entry)),
        })
        flushWatchlist()
      },
    }),
    {
      name: PERSIST_KEY,
      storage: watchlistPersistStorage,
      partialize: (s) => ({ lists: s.lists, activeId: s.activeId }),
      merge: (persisted, current) => ({
        ...current,
        ...normalizeLists(persisted || {}),
        ready: false,
      }),
      onRehydrateStorage: () => (_state, error) => {
        ;(async () => {
          try {
            const fromLs = normalizeLists(readLocalPayload())
            let best = fromLs
            try {
              const backup = await readWatchlistSnapshot()
              if (backup) {
                const fromIdb = normalizeLists(typeof backup === 'string' ? JSON.parse(backup) : backup)
                if (itemCount(fromIdb.lists) > itemCount(best.lists)) best = fromIdb
              }
            } catch {
              /* IDB optional */
            }
            const live = normalizeLists(useWatchlist.getState())
            if (itemCount(best.lists) > itemCount(live.lists)) {
              useWatchlist.setState({ lists: best.lists, activeId: best.activeId })
            } else if (itemCount(live.lists) > itemCount(best.lists)) {
              best = live
            }
            writeLocalPayload(packPayload(best.lists, best.activeId))
          } catch {
            /* ignore */
          } finally {
            useWatchlist.setState({ ready: true })
          }
        })()
        if (error) useWatchlist.setState({ ready: true })
      },
    },
  ),
)

// Survive tab close / process stop — flush before the page goes away.
if (typeof window !== 'undefined') {
  const save = () => flushWatchlist()
  window.addEventListener('pagehide', save)
  window.addEventListener('beforeunload', save)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save()
  })
}
