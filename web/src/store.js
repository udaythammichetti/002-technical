import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import {
  clearDeskBoards,
  deleteDeskBoard,
  putDeskBoard,
  readAllDeskBoards,
} from './boardCache'
import {
  CHART_DEFAULT_TF,
  DESKS,
  INTRADAY_TF_IDS,
  TECH_CORE_IDS,
  TECH_INDICATOR_IDS,
  TIMEFRAMES,
  UNIVERSES,
} from './constants'

/** Prefs only in localStorage. Boards (incl. NSE/BSE All) live in IndexedDB — see boardCache.js. */
const PERSIST_KEY = 'signal-desk-react-v6'
const LEGACY_PERSIST_KEYS = [
  'signal-desk-react-v5',
  'signal-desk-react-v4',
  'signal-desk-react-v3',
  'signal-desk-react-v2',
]

function persistBoardSlot(desk, entry) {
  if (!desk || !entry?.board) return
  putDeskBoard(desk, entry).catch(() => {
    /* IndexedDB optional — in-memory board still works until reload */
  })
}

function dropPersistedBoardSlot(desk) {
  if (!desk) return
  deleteDeskBoard(desk).catch(() => {
    /* ignore */
  })
}

function safeLocalStorage() {
  return {
    getItem(name) {
      try {
        return localStorage.getItem(name)
      } catch {
        return null
      }
    },
    setItem(name, value) {
      try {
        localStorage.setItem(name, value)
        return
      } catch {
        /* QuotaExceeded — drop board caches and retry preferences only */
      }
      try {
        const parsed = JSON.parse(value)
        if (parsed?.state && typeof parsed.state === 'object') {
          parsed.state.boardsByDesk = {}
          localStorage.setItem(name, JSON.stringify(parsed))
        }
      } catch {
        try {
          localStorage.removeItem(name)
        } catch {
          /* ignore */
        }
      }
    },
    removeItem(name) {
      try {
        localStorage.removeItem(name)
      } catch {
        /* ignore */
      }
    },
  }
}

function clearLegacyPersistKeys() {
  if (typeof localStorage === 'undefined') return
  for (const key of LEGACY_PERSIST_KEYS) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
}

clearLegacyPersistKeys()

function deskLabel(id) {
  return (DESKS.find((d) => d.id === id) || {}).label || id
}
import * as api from './api'

const defaultIndicators = [...TECH_CORE_IDS]
/** Pre-upgrade defaults — migrate stale saved sets → current TECH_CORE. */
const LEGACY_TECH_CORES = [
  ['rsi', 'macd', 'sma', 'ema'],
  ['rsi', 'macd', 'sma', 'ema', 'stoch', 'adx', 'bb', 'roc'],
]
const TF_SET = new Set(TIMEFRAMES)
const TF_ALIASES = {
  d: '1d',
  day: '1d',
  daily: '1d',
  '1day': '1d',
  '1D': '1d',
  '1d_full': '1df',
  '1dfull': '1df',
  dfull: '1df',
  daily_full: '1df',
  '1d_2y': '1d2',
  '1d2y': '1d2',
  daily_2y: '1d2',
  '1d_3y': '1d3',
  '1d3y': '1d3',
  daily_3y: '1d3',
  '1d_4y': '1d4',
  '1d4y': '1d4',
  daily_4y: '1d4',
  '1d_5y': '1d5',
  '1d5y': '1d5',
  daily_5y: '1d5',
  w: '1w',
  week: '1w',
  weekly: '1w',
  mo: '1m',
  month: '1m',
  monthly: '1m',
  '60m': '1h',
  '3mo': '3m',
  '6mo': '6m',
  '12m': '1y',
}

function clampTechIndicators(list) {
  const allow = new Set(TECH_INDICATOR_IDS)
  const picked = (list || []).filter((id) => allow.has(id))
  if (!picked.length) return [...TECH_CORE_IDS]
  const key = [...picked].sort().join(',')
  // Old saved defaults — lift to current high-value ChartSchool core
  for (const legacy of LEGACY_TECH_CORES) {
    if (key === [...legacy].sort().join(',')) return [...TECH_CORE_IDS]
  }
  return picked
}

function clampTf(tf) {
  const raw = String(tf || '1d')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
  const id = TF_ALIASES[raw] || TF_ALIASES[String(tf || '').trim()] || raw
  return TF_SET.has(id) ? id : '1d'
}

/** Chart patterns use Swing/Long bars only — snap Intraday → 1D. */
function clampTfForDesk(desk, tf) {
  const id = clampTf(tf)
  if (desk === 'chart' && INTRADAY_TF_IDS.has(id)) return CHART_DEFAULT_TF
  return id
}

function clampUniverse(id, list) {
  const ids = (list || []).map((u) => u.id).filter((x) => x !== 'live')
  if (id === 'all' || id === 'live') return ids.includes('nse_all') ? 'nse_all' : ids[0] || 'nifty50'
  if (ids.includes(id)) return id
  return ids.includes('nifty50') ? 'nifty50' : ids[0] || 'nifty50'
}

function clampDeskTab(desk, tab) {
  const allowed = {
    // `bars` / `chart` = Volume symbol detail (Map / Bars views)
    volume: new Set(['trend', 'bullish', 'bearish', 'spike', 'bars', 'chart']),
    tech: new Set(['trend', 'bullish', 'bearish']),
    sci: new Set(['trend', 'bullish', 'consolidating', 'breakout']),
    chart: new Set(['trend', 'bullish', 'bearish', 'breakout', 'support']),
    candle: new Set([
      'trend',
      'bullish',
      'bearish',
      'aligned',
      'turn_up',
      'turn_dn',
      '2d',
      'd2_full',
      'd3_full',
      'day',
      'week',
      'month',
    ]),
  }
  const set = allowed[desk] || allowed.volume
  if (set.has(tab)) return tab
  return 'trend'
}

const DESK_CACHE_IDS = new Set(['volume', 'tech', 'sci', 'chart', 'candle'])
const NAV_DESKS = new Set([...DESK_CACHE_IDS, 'watchlist'])

/** One machine-cache slot per dashboard (desk). */
function readDeskCache(map, desk) {
  const hit = map && map[desk]
  if (!hit || !hit.board) return null
  return hit
}

function dropDeskCache(map, desk) {
  const next = { ...(map || {}) }
  delete next[desk]
  dropPersistedBoardSlot(desk)
  return next
}

function migrateBoardsByDesk(raw) {
  if (!raw || typeof raw !== 'object') return {}
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!v || !v.board) continue
    if (DESK_CACHE_IDS.has(k)) {
      out[k] = v
      continue
    }
    // Legacy keys: "desk|tf|universe|…"
    const desk = String(k).split('|')[0]
    if (DESK_CACHE_IDS.has(desk) && !out[desk]) {
      out[desk] = {
        board: v.board,
        at: v.at || Date.now(),
        tf: v.tf,
        universe: v.universe,
        techIndicators: v.techIndicators,
      }
    }
  }
  return out
}

function stashDeskCache(map, desk, entry) {
  const slot = { ...entry, at: Date.now() }
  persistBoardSlot(desk, slot)
  return { ...(map || {}), [desk]: slot }
}

function boardNeedsMcap(board) {
  const rows = board?.rows
  if (!Array.isArray(rows) || !rows.length) return false
  return rows.some((row) => row && row.mcap == null)
}

async function withMcaps(board, signal) {
  if (!boardNeedsMcap(board)) return board
  const data = await api.fetchMcaps(board.rows, signal)
  const mcaps = data?.mcaps || {}
  if (!Object.keys(mcaps).length) return board
  const rows = board.rows.map((row) => {
    const sym = String(row?.nse || '').toUpperCase()
    const mcap = mcaps[sym]
    return mcap != null ? { ...row, mcap } : row
  })
  return { ...board, rows }
}

export const useDesk = create(
  persist(
    (set, get) => ({
      desk: 'volume',
      mode: 'scan',
      symbol: '',
      scId: '',
      query: '',
      suggestions: [],
      searchEpoch: 0, // bumps to drop stale autosuggest results
      boardEpoch: 0, // bumps to drop stale board/symbol responses (TF/desk races)
      tf: '1d',
      universe: 'nifty50', // shared across Volume · Technical · Lab · Chart · Candles
      universes: UNIVERSES.map((u) => ({ ...u })).filter((u) => u.id !== 'live'),
      tab: 'trend',
      /** Scan desks: dense table by default (cards optional). */
      boardView: 'table', // table | cards
      sortKey: 'score',
      sortDir: 'desc',
      techIndicators: defaultIndicators,
      /** Symbol search window. Day = 1D session. Long = 5-year daily. */
      dossierHorizon: 'day',
      sources: null,
      board: null,
      /** One cache slot per dashboard (IndexedDB). Until Refresh (that desk) or Clear all. */
      boardsByDesk: {},
      /** False until hydrateBoardCaches finishes reading IndexedDB. */
      boardsHydrated: false,
      data: null,
      /** Combined Volume+Tech+Lab+Chart page from common search. */
      dossier: null,
      status: 'Warming engine…',
      loading: false,
      error: null,
      boardInFlight: false,
      _boardAbort: null,
      /** Live Refresh progress from /api/scan-progress. */
      scanProgress: null,
      _progressTimer: null,

      setDesk(desk) {
        if (desk === 'watchlist') {
          try {
            get()._boardAbort?.abort()
          } catch {
            /* ignore */
          }
          if (get()._progressTimer) clearInterval(get()._progressTimer)
          set({
            desk,
            mode: 'scan',
            query: '',
            suggestions: [],
            boardEpoch: get().boardEpoch + 1,
            error: null,
            loading: false,
            boardInFlight: false,
            _boardAbort: null,
            _progressTimer: null,
            scanProgress: null,
            status: 'Watchlist · saved in this browser',
          })
          return
        }
        const sortKey = desk === 'sci' || desk === 'chart' ? 'rank' : 'score'
        const sortDir = desk === 'sci' || desk === 'chart' ? 'asc' : 'desc'
        const cached = readDeskCache(get().boardsByDesk, desk)
        const tf = clampTfForDesk(desk, cached?.tf || get().tf)
        const universe = cached?.universe
          ? clampUniverse(cached.universe, get().universes)
          : get().universe
        const techIndicators =
          desk === 'tech' && Array.isArray(cached?.techIndicators)
            ? clampTechIndicators(cached.techIndicators)
            : get().techIndicators
        set({
          desk,
          mode: 'scan',
          tab: 'trend',
          tf,
          universe,
          techIndicators,
          sortKey,
          sortDir,
          board: cached ? cached.board : null,
          data: null,
          query: '',
          suggestions: [],
          boardEpoch: get().boardEpoch + 1,
          error: null,
          loading: false,
          status: cached
            ? `Cached · ${deskLabel(desk)} dashboard`
            : `Ready · ${deskLabel(desk)} · hit Refresh to scan`,
        })
        if (cached) get()._statusFromBoard(cached.board)
        get().ensureBoardMcaps()
      },

      setTf(tf) {
        const next = clampTfForDesk(get().desk, tf)
        const label = String(next).toUpperCase()
        const desk = get().desk
        const cached = readDeskCache(get().boardsByDesk, desk)
        const same = cached && clampTf(cached.tf || '') === next
        const { mode } = get()
        // Selection only — keep showing current board until Refresh.
        set({
          tf: next,
          data: null,
          error: null,
          loading: false,
          ...(same && cached ? { board: cached.board } : {}),
          status:
            same
              ? `Cached · ${label}`
              : mode === 'symbol'
                ? `Timeframe · ${label} · hit Search to reload`
                : `Timeframe · ${label} · hit Refresh to scan`,
        })
        if (same && cached) get()._statusFromBoard(cached.board)
      },

      setUniverse(universe) {
        const uid = clampUniverse(universe, get().universes)
        if (uid === get().universe) return
        const desk = get().desk
        const cached = readDeskCache(get().boardsByDesk, desk)
        const same = cached && clampUniverse(cached.universe || '', get().universes) === uid
        const uLabel =
          (get().universes || []).find((u) => u.id === uid)?.label || uid
        set({
          universe: uid,
          mode: 'scan',
          tab: 'trend',
          query: '',
          error: null,
          loading: false,
          // Keep matching desk cache; otherwise clear so old 50/50 never sits under BSE All.
          board: same && cached ? cached.board : null,
          status: same
            ? `Cached · ${uLabel}`
            : `Book · ${uLabel} · hit Refresh to scan`,
        })
        if (same && cached) get()._statusFromBoard(cached.board)
      },

      setTab(tab) {
        set({ tab: clampDeskTab(get().desk, tab) })
      },

      setBoardView(view) {
        set({ boardView: view === 'cards' ? 'cards' : 'table' })
      },

      setTechIndicators(techIndicators) {
        set({ techIndicators: clampTechIndicators(techIndicators) })
      },

      applyTechFilter() {
        // Apply only updates the signal set — Refresh runs the scan.
        set({
          mode: 'scan',
          tab: 'trend',
          loading: false,
          error: null,
          status: `Signals · ${get().techIndicators.length} selected · hit Refresh to scan`,
        })
      },

      setSort(key, type) {
        const { sortKey, sortDir } = get()
        if (sortKey === key) {
          set({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' })
        } else {
          set({
            sortKey: key,
            sortDir: type === 'text' || key === 'rank' ? 'asc' : 'desc',
          })
        }
      },

      setQuery(query) {
        set({ query })
      },

      async search(query) {
        if (!query || query.trim().length < 1) {
          set({ suggestions: [] })
          return
        }
        const epoch = get().searchEpoch
        try {
          const results = await api.searchSymbols(query.trim())
          // Drop stale responses (e.g. after a card click / Enter selection).
          if (get().searchEpoch !== epoch) return
          set({ suggestions: results })
        } catch {
          if (get().searchEpoch === epoch) set({ suggestions: [] })
        }
      },

      openSymbol(item) {
        const symbol = (item.nse || item.symbol || get().query || '').toString().trim().toUpperCase()
        const label = item.name || item.label || symbol
        const exchange = (item.exchange || 'NSE').toString().toUpperCase()
        try {
          get()._boardAbort?.abort()
        } catch {
          /* ignore */
        }
        // Common search → combined dossier. Keep current desk.
        set({
          mode: 'symbol',
          symbol,
          scId: item.sc_id || '',
          query: symbol,
          suggestions: [],
          searchEpoch: get().searchEpoch + 1,
          boardEpoch: get().boardEpoch + 1,
          tab: 'trend',
          data: null,
          dossier: null,
          loading: true,
          boardInFlight: false,
          _boardAbort: null,
          error: null,
          status: `Combined signal · ${symbol}${label && label !== symbol ? ' · ' + label : ''}…`,
        })
        get().loadDossier(true, { exchange })
      },

      backToScan() {
        const desk = get().desk
        const cached = readDeskCache(get().boardsByDesk, desk)
        set({
          mode: 'scan',
          tab: 'trend',
          data: null,
          dossier: null,
          query: '',
          suggestions: [],
          searchEpoch: get().searchEpoch + 1,
          board: cached ? cached.board : get().board,
          loading: false,
          status: cached
            ? `Cached · ${deskLabel(desk)} dashboard`
            : `Ready · ${deskLabel(desk)} · hit Refresh to scan`,
        })
        if (cached) get()._statusFromBoard(cached.board)
      },

      async clearAllCache() {
        try {
          await api.clearServerCache()
        } catch {
          /* still clear local even if server is down */
        }
        try {
          await clearDeskBoards()
        } catch {
          /* still clear memory */
        }
        const n = Object.keys(get().boardsByDesk || {}).length
        try {
          get()._boardAbort?.abort()
        } catch {
          /* ignore */
        }
        set({
          boardsByDesk: {},
          board: null,
          data: null,
          dossier: null,
          boardEpoch: get().boardEpoch + 1,
          error: null,
          loading: false,
          boardInFlight: false,
          _boardAbort: null,
          status: n
            ? `Cleared ${n} dashboard caches · Watchlist kept · hit Refresh to scan`
            : 'Dashboard caches cleared · Watchlist kept · hit Refresh to scan',
        })
      },

      /** Load boards from IndexedDB (all books, including NSE/BSE All) after prefs hydrate. */
      async hydrateBoardCaches() {
        let fromIdb = {}
        try {
          fromIdb = (await readAllDeskBoards()) || {}
        } catch {
          fromIdb = {}
        }
        // One-time migrate any small boards still sitting in the old localStorage slot.
        const legacy = migrateBoardsByDesk(get().boardsByDesk || {})
        const map = { ...legacy, ...fromIdb }
        for (const [desk, entry] of Object.entries(legacy)) {
          if (entry?.board && !fromIdb[desk]) persistBoardSlot(desk, entry)
        }
        const desks = migrateBoardsByDesk(map)
        const desk = get().desk
        const hit = desk === 'watchlist' ? null : readDeskCache(desks, desk)
        const patch = {
          boardsByDesk: desks,
          boardsHydrated: true,
        }
        if (hit?.board) {
          patch.board = hit.board
          patch.loading = false
          if (hit.tf) patch.tf = clampTfForDesk(desk, hit.tf)
          if (hit.universe) {
            patch.universe = clampUniverse(hit.universe, get().universes?.length ? get().universes : UNIVERSES)
          }
          if (desk === 'tech' && Array.isArray(hit.techIndicators)) {
            patch.techIndicators = clampTechIndicators(hit.techIndicators)
          }
        }
        set(patch)
        if (hit?.board) get()._statusFromBoard(hit.board)
        else if (!get().board) {
          set({
            loading: false,
            status: `Ready · ${deskLabel(desk)} · hit Refresh to scan`,
          })
        }
      },

      async loadSources(fresh = false) {
        try {
          const sources = await api.fetchSources(fresh)
          const apiUniverses = Array.isArray(sources?.universes)
            ? sources.universes
                .filter((u) => u?.id && u.id !== 'all')
                .map((u) => {
                  const local = UNIVERSES.find((x) => x.id === u.id) || {}
                  return {
                    id: u.id,
                    short: local.short || u.id,
                    label: u.label || local.label || u.id,
                    group: u.group || local.group || 'Nifty',
                    size: u.size,
                    scanable: u.scanable,
                  }
                })
            : null
          // Prefer canonical Book order from constants when API returns the same set.
          const order = new Map(UNIVERSES.map((u, i) => [u.id, i]))
          const universes = (apiUniverses?.length ? apiUniverses : get().universes)
            .slice()
            .sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999))
          const universe = clampUniverse(get().universe, universes)
          set({ sources, universes, universe })
          return sources
        } catch (err) {
          set({ status: err.message || 'Source check failed' })
          return null
        }
      },

      async loadBoard(fresh = false, opts = {}) {
        const silent = Boolean(opts && opts.silent)
        // Soft polls must not stack on an active fetch.
        if (silent && get().boardInFlight) return
        const epoch = get().boardEpoch
        const desk = get().desk
        let tf
        let universe
        let indicators = get().techIndicators
        if (silent) {
          tf = clampTfForDesk(desk, get().tf)
          universe = get().universe
        } else {
          tf = clampTfForDesk(desk, get().tf)
          if (tf !== get().tf) set({ tf })
          universe = clampUniverse(get().universe, get().universes)
          if (universe !== get().universe) set({ universe })
          indicators = desk === 'tech' ? clampTechIndicators(get().techIndicators) : get().techIndicators
          if (desk === 'tech' && indicators.join(',') !== get().techIndicators.join(',')) {
            set({ techIndicators: indicators })
          }
        }
        // One cache per dashboard — soft polls skip when that desk is already saved.
        if (silent && readDeskCache(get().boardsByDesk, desk)) return
        if (fresh) {
          set({ boardsByDesk: dropDeskCache(get().boardsByDesk, desk) })
        }
        const tfLabel =
          (get().sources?.timeframes || []).find((t) => t.id === tf)?.label || String(tf).toUpperCase()
        const hasBoard = Boolean(get().board)
        // Cancel prior in-flight board for this UI slot so desk switches aren't blocked.
        try {
          get()._boardAbort?.abort()
        } catch {
          /* ignore */
        }
        const abort = typeof AbortController !== 'undefined' ? new AbortController() : null
        if (get()._progressTimer) {
          clearInterval(get()._progressTimer)
          set({ _progressTimer: null })
        }
        const job = api.newScanJobId()
        const startStatus =
          desk === 'tech'
            ? `Scanning Technical · ${tfLabel}…`
            : desk === 'sci'
              ? `Scanning Lab · ${tfLabel}…`
              : desk === 'chart'
                ? `Scanning Chart · ${tfLabel}…`
                : desk === 'candle'
                  ? 'Scanning Candles · 3/5/7/12 D W M…'
                  : `Scanning Volume · ${tfLabel}…`
        if (!silent) {
          set({
            loading: true,
            boardInFlight: true,
            _boardAbort: abort,
            error: null,
            status: startStatus,
            scanProgress: { job, state: 'pending', done: 0, total: 0, pct: 0, phase: 'starting', label: '' },
          })
        } else {
          set({ error: null, boardInFlight: true, _boardAbort: abort })
        }

        let progressTimer = null
        if (!silent && job) {
          progressTimer = setInterval(async () => {
            if (get().boardEpoch !== epoch) return
            try {
              const p = await api.fetchScanProgress(job)
              if (get().boardEpoch !== epoch || get().desk !== desk) return
              const done = Number(p.done) || 0
              const total = Number(p.total) || 0
              const pct = Number(p.pct) || (total ? Math.round((100 * done) / total) : 0)
              const phase = p.phase || 'scan'
              const label = p.label || ''
              const countLabel = total ? `${done}/${total}` : `${done}`
              set({
                scanProgress: { ...p, job, pct },
                status:
                  p.state === 'done'
                    ? `Scan complete · ${countLabel}`
                    : label
                      ? `${label} · ${countLabel}${pct ? ` · ${pct}%` : ''} · ${phase}`
                      : `Scanning · ${countLabel}${pct ? ` · ${pct}%` : ''} · ${phase}`,
              })
            } catch {
              /* ignore poll errors while board request runs */
            }
          }, 350)
          set({ _progressTimer: progressTimer })
        }

        try {
          const board = await api.fetchBoard({
            desk,
            tf,
            universe,
            indicators,
            fresh,
            signal: abort?.signal,
            job,
          })
          // One slot per dashboard on this machine until Refresh / Clear all.
          const boardsByDesk = stashDeskCache(get().boardsByDesk, desk, {
            board,
            tf,
            universe,
            techIndicators: desk === 'tech' ? indicators : undefined,
          })
          // Await IndexedDB so a quick page reload still restores NSE/BSE All.
          try {
            await putDeskBoard(desk, boardsByDesk[desk])
          } catch {
            /* memory cache still set */
          }
          const stillActive = get().boardEpoch === epoch && get().desk === desk
          if (progressTimer) clearInterval(progressTimer)
          if (!stillActive) {
            // Finished for a desk the user already left — keep that desk cache.
            set({ boardsByDesk, _progressTimer: null, scanProgress: null })
            return
          }
          const patch = {
            board,
            boardsByDesk,
            loading: false,
            boardInFlight: false,
            _boardAbort: null,
            _progressTimer: null,
            scanProgress: null,
          }
          if (!silent && board.timeframe) {
            patch.tf = clampTf(board.timeframe)
          }
          set(patch)
          get()._statusFromBoard(board)
          // Market cap is a separate lookup — fill after the scan so the board stays fast.
          get().ensureBoardMcaps({ epoch, desk, signal: abort?.signal })
        } catch (err) {
          if (progressTimer) clearInterval(progressTimer)
          if (err.name === 'AbortError') {
            if (get().boardEpoch === epoch)
              set({ boardInFlight: false, _boardAbort: null, _progressTimer: null, scanProgress: null })
            return
          }
          if (get().boardEpoch !== epoch) {
            return
          }
          if (silent && get().board) {
            set({ loading: false, boardInFlight: false, _boardAbort: null, _progressTimer: null, scanProgress: null })
            return
          }
          set({
            loading: false,
            boardInFlight: false,
            _boardAbort: null,
            _progressTimer: null,
            scanProgress: null,
            error: err.message,
            status: err.message || 'Model run failed',
          })
        }
      },

      async ensureBoardMcaps(opts = {}) {
        const desk = opts.desk || get().desk
        // All scan desks (Volume · Technical · Lab · Chart · Candles) — not Watchlist.
        if (!DESK_CACHE_IDS.has(desk)) return
        const epoch = opts.epoch != null ? opts.epoch : get().boardEpoch
        const board = get().board
        if (!boardNeedsMcap(board)) return
        if (get().boardEpoch !== epoch || get().desk !== desk) return
        try {
          const next = await withMcaps(board, opts.signal)
          if (get().boardEpoch !== epoch || get().desk !== desk) return
          if (next === board) return
          const cached = readDeskCache(get().boardsByDesk, desk)
          const boardsByDesk = stashDeskCache(get().boardsByDesk, desk, {
            board: next,
            tf: cached?.tf || get().tf,
            universe: cached?.universe || get().universe,
            techIndicators: desk === 'tech' ? get().techIndicators : cached?.techIndicators,
          })
          set({ board: next, boardsByDesk })
        } catch (err) {
          if (err?.name === 'AbortError') return
          /* mcap is optional — leave blanks */
        }
      },

      async loadSymbol(fresh = false) {
        // Legacy single-volume path — prefer loadDossier for common search.
        return get().loadDossier(fresh)
      },

      setDossierHorizon(horizon) {
        const next = horizon === 'long' ? 'long' : 'day'
        set({ dossierHorizon: next })
        if (get().mode === 'symbol' && get().symbol) get().loadDossier(true)
      },

      async loadDossier(fresh = false, opts = {}) {
        const epoch = get().boardEpoch
        const { symbol, scId, techIndicators } = get()
        const horizon = opts.horizon || get().dossierHorizon || 'day'
        const tf = horizon === 'long' ? '1d5' : '1d'
        const exchange = (opts.exchange || 'NSE').toString().toUpperCase()
        if (!symbol) return
        set({
          loading: true,
          error: null,
          status: `Combined · ${symbol} · ${horizon === 'long' ? 'Long 5Y' : 'Day'}…`,
        })
        try {
          const dossier = await api.fetchDossier({
            symbol,
            scId,
            tf,
            exchange,
            indicators: techIndicators,
            fresh,
          })
          if (get().boardEpoch !== epoch) return
          const vol = dossier.volume || null
          set({
            dossier,
            data: vol,
            loading: false,
            status:
              `${symbol} · ${horizon === 'long' ? 'Long 5Y' : 'Day'} · ${dossier.timeframe_label || tf}` +
              (dossier.cached ? ' · cached' : ' · fresh'),
          })
        } catch (err) {
          if (get().boardEpoch !== epoch) return
          set({ loading: false, error: err.message, status: err.message || 'Combined load failed' })
        }
      },

      _statusFromBoard(board) {
        const { desk } = get()
        const counts = board.counts || {}
        set({
          status:
            `${deskLabel(desk)} ready · ${board.universe_label || ''} · ${board.scanned}` +
            (board.universe_size ? `/${board.universe_size}` : '') +
            ` · ${board.timeframe_label || ''} · ${counts.bullish || 0} bullish / ${counts.bearish || 0} bearish` +
            (board.cached ? ' · server cache' : ' · fresh') +
            ' · dashboard cached',
        })
      },
    }),
    {
      name: PERSIST_KEY,
      storage: createJSONStorage(safeLocalStorage),
      partialize: (s) => ({
        desk: s.desk,
        tf: clampTf(s.tf),
        universe: s.universe,
        tab: s.tab,
        boardView: s.boardView === 'cards' ? 'cards' : 'table',
        sortKey: s.sortKey,
        sortDir: s.sortDir,
        techIndicators: clampTechIndicators(s.techIndicators),
        // Boards (every book, incl. NSE/BSE All) persist in IndexedDB via boardCache.js —
        // not localStorage (size + progress-tick freezes).
        dossierHorizon: s.dossierHorizon === 'long' ? 'long' : 'day',
      }),
      merge: (persisted, current) => {
        // Keep legacy LS boards briefly so hydrateBoardCaches can migrate them to IndexedDB.
        const rawCache = persisted?.boardsByDesk || persisted?.boardsByKey || {}
        const next = {
          ...current,
          ...(persisted || {}),
          techIndicators: clampTechIndicators(persisted?.techIndicators || current.techIndicators),
          universes: current.universes,
          boardsByDesk: migrateBoardsByDesk(rawCache),
          boardsHydrated: false,
          board: null,
        }
        delete next.boardsByKey
        delete next.spurtsDate
        delete next.spurtsArchives
        if (!NAV_DESKS.has(next.desk)) {
          next.desk = 'volume'
          next.tab = 'trend'
        }
        next.tf = clampTf(next.tf)
        next.universe = clampUniverse(next.universe, next.universes?.length ? next.universes : UNIVERSES)
        if (next.tab === 'chg_up') next.tab = 'bullish'
        if (next.tab === 'chg_down') next.tab = 'bearish'
        next.tab = clampDeskTab(next.desk, next.tab)
        // Board restore happens in hydrateBoardCaches (IndexedDB) — not here.
        return next
      },
    },
  ),
)
