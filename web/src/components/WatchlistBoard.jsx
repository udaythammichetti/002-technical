import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchWatchLive, fetchWatchlist, searchSymbols } from '../api'
import { downloadCsv, fmtNum, shortCompany, sortRowsBy } from '../utils'
import { useWatchlist } from '../watchlistStore'
import Sparkline from './Sparkline'

const BUCKETS = [
  { label: '< −5%', bg: '#7f1d1d', fg: '#fff' },
  { label: '−5% to −2%', bg: '#dc4c4c', fg: '#fff' },
  { label: '−2% to 0%', bg: '#f3b4ae', fg: '#5c2420' },
  { label: '0 to 2%', bg: '#b7e0cb', fg: '#145c40' },
  { label: '2% to 5%', bg: '#1f9d6a', fg: '#fff' },
  { label: '> 5%', bg: '#0b7a5a', fg: '#fff' },
]

function bucketIndex(n) {
  if (n < -5) return 0
  if (n < -2) return 1
  if (n < 0) return 2
  if (n <= 2) return 3
  if (n <= 5) return 4
  return 5
}

function signedPct(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  const v = Number(n)
  return (v > 0 ? '+' : '') + v.toFixed(2) + '%'
}

function toneOf(n) {
  if (n == null || Number.isNaN(Number(n)) || Number(n) === 0) return ''
  return Number(n) > 0 ? 'up' : 'down'
}

function fmtMcap(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—'
  return Number(n).toLocaleString('en-IN', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  })
}

const TICKER_RE = /^[A-Z0-9][A-Z0-9.&-]{0,24}$/

function nseTicker(item) {
  const nse = String(item?.nse || item?.symbol || '')
    .trim()
    .toUpperCase()
  const sc = String(item?.sc_id || '')
    .trim()
    .toUpperCase()
  if (!TICKER_RE.test(nse)) return ''
  // Moneycontrol ids such as SMM01 are not NSE tickers.
  if (sc && nse === sc && /\d/.test(nse)) return ''
  return nse
}

function bestMatch(query, results) {
  const q = String(query || '').trim().toUpperCase()
  const list = (results || [])
    .map((item) => ({ ...item, ticker: nseTicker(item) }))
    .filter((item) => item.ticker)
  if (!q) return null
  return (
    list.find((item) => item.ticker === q) ||
    list.find((item) => String(item.name || '').trim().toUpperCase() === q) ||
    list.find(
      (item) => String(item.name || '').toUpperCase().startsWith(q) || item.ticker.startsWith(q),
    ) ||
    (TICKER_RE.test(q) ? { ticker: q, name: '', sc_id: '' } : list[0] || null)
  )
}

function summarize(rows, pick) {
  const values = rows
    .map(pick)
    .filter((n) => n != null && n !== '' && Number.isFinite(Number(n)))
    .map(Number)
  const counts = [0, 0, 0, 0, 0, 0]
  for (const n of values) counts[bucketIndex(n)] += 1
  const avg = values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null
  return { avg, counts, n: values.length }
}

function Meter({ counts }) {
  const total = counts.reduce((sum, n) => sum + n, 0)
  if (!total) return <div className="wl-meter is-empty" />
  return (
    <div className="wl-meter" aria-hidden="true">
      {counts.map((count, i) =>
        count ? (
          <i key={BUCKETS[i].label} style={{ flexGrow: count, background: BUCKETS[i].bg, color: BUCKETS[i].fg }}>
            {count}
          </i>
        ) : null,
      )}
    </div>
  )
}

function Stat({ label, summary }) {
  const tone = toneOf(summary.avg)
  return (
    <section className="wl-stat">
      <header>
        <span>{label}</span>
        <strong className={tone}>{signedPct(summary.avg)}</strong>
      </header>
      <Meter counts={summary.counts} />
    </section>
  )
}

function RangeCell({ range, ltp }) {
  if (!range || (range.low == null && range.high == null && range.chg == null)) return '—'
  const tone = toneOf(range.chg)
  let pos = null
  if (range.low != null && range.high != null && ltp != null && range.high > range.low) {
    pos = Math.min(100, Math.max(0, ((Number(ltp) - range.low) / (range.high - range.low)) * 100))
  }
  return (
    <div className={'wl-range' + (tone ? ` is-${tone}` : '')}>
      <div className="wl-range-top">
        <span>L {range.low != null ? fmtNum(range.low) : '—'}</span>
        <strong className={tone}>{signedPct(range.chg)}</strong>
        <span>H {range.high != null ? fmtNum(range.high) : '—'}</span>
      </div>
      <div className="wl-range-track">{pos != null ? <i style={{ left: `${pos}%` }} /> : null}</div>
    </div>
  )
}

const COLUMNS = [
  { key: 'symbol', label: 'Stock', type: 'text' },
  { key: 'spark', label: '3M', type: 'text' },
  { key: 'since_pct', label: 'Since added', type: 'num' },
  { key: 'mcap', label: 'MCAP Cr', type: 'num' },
  { key: 'day', label: 'Day H/L', type: 'num' },
  { key: 'week', label: 'Week H/L', type: 'num' },
  { key: 'month', label: 'Month H/L', type: 'num' },
  { key: 'quarter', label: 'Qtr H/L', type: 'num' },
  { key: 'year', label: 'Year H/L', type: 'num' },
  { key: 'y3', label: '3Y H/L', type: 'num' },
  { key: 'y5', label: '5Y H/L', type: 'num' },
]

function trendlyneUrl(symbol) {
  return `https://trendlyne.com/equity/${encodeURIComponent(String(symbol || '').trim())}/x/`
}

function cashSessionOpen(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  )
  if (parts.weekday === 'Sat' || parts.weekday === 'Sun') return false
  const minutes = Number(parts.hour) * 60 + Number(parts.minute)
  return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30
}

function pctFrom(price, anchor) {
  if (price == null || anchor == null || !Number(anchor) || !Number.isFinite(Number(anchor))) return null
  return Math.round(((Number(price) - Number(anchor)) / Number(anchor)) * 10000) / 100
}

function retargetPct(chg, oldPrice, newPrice, cachedAnchor) {
  if (newPrice == null) return { chg, anchor: cachedAnchor }
  let anchor = cachedAnchor
  if (anchor == null) {
    if (chg == null || oldPrice == null || !Number(oldPrice)) return { chg, anchor: null }
    const denom = 1 + Number(chg) / 100
    if (!denom) return { chg, anchor: null }
    anchor = Number(oldPrice) / denom
  }
  if (!Number.isFinite(anchor) || !anchor) return { chg, anchor: null }
  return { chg: pctFrom(newPrice, anchor), anchor }
}

function widenRange(range, low, high, oldPrice, newPrice, chg) {
  if (!range) return range
  let lo = range.low
  let hi = range.high
  for (const n of [low, high, newPrice]) {
    if (n == null || Number.isNaN(Number(n))) continue
    const value = Number(n)
    if (lo == null || value < lo) lo = value
    if (hi == null || value > hi) hi = value
  }
  if (chg != null) {
    return { ...range, low: lo, high: hi, chg }
  }
  const next = retargetPct(range.chg, oldPrice, newPrice, range._anchor)
  return {
    ...range,
    low: lo,
    high: hi,
    chg: next.chg,
    _anchor: next.anchor,
  }
}

function applyLive(rows, quotes) {
  const byKey = new Map((quotes || []).map((quote) => [`${quote.symbol}|${quote.exchange}`, quote]))
  return (rows || []).map((row) => {
    const quote = byKey.get(`${row.symbol}|${row.exchange}`)
    if (!quote || quote.ltp == null) return row
    const previous = row.ltp
    const quarter = widenRange(row.quarter, quote.day_low, quote.day_high, previous, quote.ltp)
    return {
      ...row,
      ltp: quote.ltp,
      quote_at: quote.quote_at || row.quote_at,
      since_pct:
        row.added_price != null && Number(row.added_price) > 0
          ? pctFrom(quote.ltp, row.added_price)
          : retargetPct(row.since_pct, previous, quote.ltp).chg,
      day: widenRange(row.day, quote.day_low, quote.day_high, previous, quote.ltp, quote.day_chg),
      week: widenRange(row.week, quote.day_low, quote.day_high, previous, quote.ltp),
      month: widenRange(row.month, quote.day_low, quote.day_high, previous, quote.ltp),
      quarter,
      m3_pct: quarter?.chg ?? row.m3_pct,
      year: widenRange(row.year, quote.day_low, quote.day_high, previous, quote.ltp),
      y3: widenRange(row.y3, quote.day_low, quote.day_high, previous, quote.ltp),
      y5: widenRange(row.y5, quote.day_low, quote.day_high, previous, quote.ltp),
    }
  })
}

function rangeCsv(range) {
  if (!range) return ['', '', '']
  return [range.low ?? '', range.high ?? '', range.chg ?? '']
}

function downloadWatchlist(name, rows) {
  const headers = [
    'Symbol',
    'Name',
    'MCAP Cr',
    'LTP',
    'Added price',
    'Since %',
    'Day low',
    'Day high',
    'Day %',
    'Week low',
    'Week high',
    'Week %',
    'Month low',
    'Month high',
    'Month %',
    'Quarter low',
    'Quarter high',
    'Quarter %',
    'Year low',
    'Year high',
    'Year %',
    '3Y low',
    '3Y high',
    '3Y %',
    '5Y low',
    '5Y high',
    '5Y %',
  ]
  const records = (rows || []).map((row) => [
    row.symbol || '',
    row.name || '',
    row.mcap ?? '',
    row.ltp ?? '',
    row.added_price ?? '',
    row.since_pct ?? '',
    ...rangeCsv(row.day),
    ...rangeCsv(row.week),
    ...rangeCsv(row.month),
    ...rangeCsv(row.quarter),
    ...rangeCsv(row.year),
    ...rangeCsv(row.y3),
    ...rangeCsv(row.y5),
  ])
  const day = new Date().toISOString().slice(0, 10)
  const file = String(name || 'watchlist').replace(/[^\w.-]+/g, '-')
  downloadCsv(`${file}-${day}.csv`, headers, records)
}

export default function WatchlistBoard() {
  const lists = useWatchlist((s) => s.lists)
  const activeId = useWatchlist((s) => s.activeId)
  const ready = useWatchlist((s) => s.ready)
  const setActive = useWatchlist((s) => s.setActive)
  const createList = useWatchlist((s) => s.createList)
  const deleteList = useWatchlist((s) => s.deleteList)
  const add = useWatchlist((s) => s.add)
  const remove = useWatchlist((s) => s.remove)
  const hydrate = useWatchlist((s) => s.hydrate)
  const active = lists.find((list) => list.id === activeId) || lists[0]
  const items = active?.items || []

  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [asOf, setAsOf] = useState('')
  const [nonce, setNonce] = useState(0)
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [focused, setFocused] = useState(false)
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [confirmList, setConfirmList] = useState(false)
  const [pendingStock, setPendingStock] = useState('')
  const [sortKey, setSortKey] = useState(null)
  const [sortDir, setSortDir] = useState('desc')
  const timer = useRef(null)
  const loadingRef = useRef(false)
  loadingRef.current = loading

  const identity = `${active?.id || ''}\n${items
    .map((item) => `${item.symbol}|${item.exchange}|${item.added_on}`)
    .join('\n')}`
  const listKey = useRef(identity)

  useEffect(() => {
    setConfirmList(false)
    setPendingStock('')
  }, [activeId])

  useEffect(() => {
    if (!items.length) {
      listKey.current = identity
      setRows([])
      setLoading(false)
      setError(null)
      setAsOf('')
      return undefined
    }
    const ac = new AbortController()
    let dead = false
    if (listKey.current !== identity) {
      listKey.current = identity
      setRows([])
      setAsOf('')
    }
    setLoading(true)
    setError(null)
    fetchWatchlist(items, ac.signal)
      .then((data) => {
        if (dead) return
        const next = data.rows || []
        setRows(next)
        setAsOf(data.as_of || '')
        hydrate(next)
      })
      .catch((err) => {
        if (dead || err?.name === 'AbortError') return
        setError(err.message || 'Watchlist refresh failed')
      })
      .finally(() => {
        if (!dead) setLoading(false)
      })
    return () => {
      dead = true
      ac.abort()
    }
    // identity + nonce cover the list. hydrate only fills saved prices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, nonce])

  useEffect(() => {
    if (!items.length) return undefined
    let stop = false
    const timerId = setInterval(() => {
      if (stop || loadingRef.current || document.hidden || !cashSessionOpen()) return
      fetchWatchLive(items)
        .then((data) => {
          if (stop) return
          setRows((prev) => applyLive(prev, data.rows || []))
          if (data.as_of) setAsOf(data.as_of)
        })
        .catch(() => {})
    }, 15000)
    return () => {
      stop = true
      clearInterval(timerId)
    }
    // identity changes when the saved list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity])

  useEffect(() => {
    clearTimeout(timer.current)
    const q = query.trim()
    if (!focused || q.length < 1) {
      setSuggestions([])
      return undefined
    }
    timer.current = setTimeout(() => {
      searchSymbols(q)
        .then((results) => setSuggestions(results || []))
        .catch(() => setSuggestions([]))
    }, 220)
    return () => clearTimeout(timer.current)
  }, [query, focused])

  async function commit(item) {
    let chosen = item && nseTicker(item) ? { ...item, ticker: nseTicker(item) } : null
    if (!chosen) {
      const q = query.trim()
      let results = suggestions
      if (q && !results.length) {
        try {
          results = await searchSymbols(q)
        } catch {
          results = []
        }
      }
      chosen = bestMatch(q, results)
    }
    if (!chosen?.ticker) {
      setNotice('Pick an NSE stock from the suggestions.')
      return
    }
    const ok = add({
      symbol: chosen.ticker,
      nse: chosen.ticker,
      name: chosen.name || '',
      sc_id: chosen.sc_id || '',
    })
    setNotice(ok ? '' : `${chosen.ticker} is already on ${active?.name || 'this list'}`)
    setQuery('')
    setSuggestions([])
    setFocused(false)
  }

  const merged = useMemo(() => {
    const byId = new Map(rows.map((row) => [`${row.symbol}|${row.exchange}`, row]))
    return items.map((item) => {
      const hit = byId.get(`${item.symbol}|${item.exchange}`)
      return {
        ...item,
        ...(hit || {}),
        symbol: item.symbol,
        exchange: item.exchange,
        name: hit?.name || item.name,
        added_on: item.added_on,
        sc_id: item.sc_id,
      }
    })
  }, [items, rows])

  const ordered = useMemo(() => {
    if (!sortKey) return merged
    return sortRowsBy(merged, sortKey, sortDir, (row) => {
      if (sortKey === 'symbol') return row.symbol || ''
      if (sortKey === 'day') return row.day?.chg ?? null
      if (sortKey === 'week') return row.week?.chg ?? null
      if (sortKey === 'month') return row.month?.chg ?? null
      if (sortKey === 'quarter') return row.quarter?.chg ?? row.m3_pct ?? null
      if (sortKey === 'year') return row.year?.chg ?? null
      if (sortKey === 'y3') return row.y3?.chg ?? null
      if (sortKey === 'y5') return row.y5?.chg ?? null
      const v = row[sortKey]
      if (v == null || v === '') return null
      return typeof v === 'number' ? v : String(v)
    })
  }, [merged, sortKey, sortDir])

  const since = summarize(ordered, (row) => row.since_pct)
  const day = summarize(ordered, (row) => row.day?.chg)
  const quarter = summarize(ordered, (row) => row.quarter?.chg ?? row.m3_pct)

  function makeList(event) {
    event.preventDefault()
    const ok = createList(draftName)
    setNotice(ok || !draftName.trim() ? '' : `${draftName.trim()} already exists`)
    if (ok) {
      setDraftName('')
      setCreating(false)
      setQuery('')
    }
  }

  function toggleSort(key, type) {
    if (sortKey === key) setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir(type === 'text' ? 'asc' : 'desc')
    }
  }

  const listName = active?.name || 'Watchlist'
  const stockCount = items.length === 1 ? '1 stock' : `${items.length} stocks`

  return (
    <div className="wl-board">
      <header className="wl-bar">
        <div className="wl-title">
          <h2>{listName}</h2>
          <p>
            {!ready ? 'Restoring saved list…' : stockCount}
            {asOf ? ` · ${asOf}` : ''}
            {loading ? ' · refreshing' : ''}
          </p>
        </div>
        <div className="wl-tools">
          {confirmList ? (
            <div className="wl-confirm" role="alertdialog" aria-label={`Delete ${listName}`}>
              <p>
                Delete {listName}? {stockCount} will leave this browser.
              </p>
              <button
                type="button"
                className="wl-danger"
                onClick={() => {
                  if (active) deleteList(active.id)
                  setConfirmList(false)
                }}
              >
                Delete
              </button>
              <button type="button" className="wl-keep" onClick={() => setConfirmList(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <label className="wl-pick">
                <span>List</span>
                <select
                  value={active?.id || ''}
                  onChange={(e) => setActive(e.target.value)}
                  aria-label="Watchlist"
                >
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name} · {list.items.length}
                    </option>
                  ))}
                </select>
              </label>
              {lists.length > 1 ? (
                <button
                  type="button"
                  className="wl-text-btn"
                  aria-label={`Remove ${listName}`}
                  title={`Remove ${listName}`}
                  onClick={() => {
                    setCreating(false)
                    setConfirmList(true)
                  }}
                >
                  ×
                </button>
              ) : null}
              {creating ? (
                <form className="wl-new" onSubmit={makeList}>
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="List name"
                    aria-label="New watchlist name"
                    autoFocus
                    maxLength={32}
                  />
                  <button type="submit" className="chip-btn wl-add-btn">
                    Create
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => {
                      setCreating(false)
                      setDraftName('')
                    }}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button type="button" className="wl-list-new" onClick={() => setCreating(true)}>
                  + New
                </button>
              )}
            </>
          )}
          <form
            className="wl-add"
            onSubmit={(e) => {
              e.preventDefault()
              commit(null)
            }}
          >
          <div className="wl-search">
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setNotice('')
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 150)}
              placeholder="Add a stock…"
              aria-label="Add a symbol to the watchlist"
              autoComplete="off"
            />
            {focused && suggestions.some((item) => nseTicker(item)) ? (
              <div className="suggestions" role="listbox">
                {suggestions
                  .filter((item) => nseTicker(item))
                  .slice(0, 8)
                  .map((item) => (
                    <button
                      key={(item.nse || '') + (item.sc_id || '')}
                      type="button"
                      role="option"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => commit(item)}
                    >
                      <span className="sug-sym">{nseTicker(item)}</span>
                      {item.name ? <span className="sug-name">{shortCompany(item.name)}</span> : null}
                    </button>
                  ))}
              </div>
            ) : null}
          </div>
          <button type="submit" className="chip-btn wl-add-btn">
            Add
          </button>
          <button
            type="button"
            className={'chip-btn' + (loading ? ' is-running' : '')}
            onClick={() => setNonce((n) => n + 1)}
            disabled={!items.length || loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => downloadWatchlist(listName, ordered)}
            disabled={!items.length}
            title="Download this list as a CSV file"
          >
            Download
          </button>
          </form>
        </div>
      </header>

      {notice ? <p className="wl-notice">{notice}</p> : null}
      {error ? <p className="wl-notice is-error">{error}</p> : null}

      {!ready ? (
        <p className="empty wl-empty">Restoring watchlist from this machine…</p>
      ) : !items.length ? (
        <p className="empty wl-empty">
          Add a stock. Saved on this machine — survives quit, reload, Refresh, and Clear caches. Only Remove deletes it.
        </p>
      ) : (
        <>
      <section className="wl-summary">
      <div className="wl-stats">
        <Stat label="Since added" summary={since} />
        <Stat label="1 day change" summary={day} />
        <Stat label="3 month change" summary={quarter} />
      </div>
      <div className="wl-legend">
        {BUCKETS.map((bucket) => (
          <span key={bucket.label}>
            <i style={{ background: bucket.bg }} />
            {bucket.label}
          </span>
        ))}
      </div>
      </section>

        <div className="tape scan-tape wl-tape" tabIndex={0} role="region" aria-label="Watchlist">
          <table>
            <thead>
              <tr>
                {COLUMNS.map((col) => {
                  const isRange = ['day', 'week', 'month', 'quarter', 'year', 'y3', 'y5'].includes(col.key)
                  return (
                  <th
                    key={col.key}
                    className={
                      (col.key === 'symbol' ? 'stock ' : '') +
                      (col.type === 'num' && !isRange ? 'num ' : '') +
                      (isRange ? 'wl-range-col ' : '') +
                      (col.key === 'year' ? 'wl-span' : '')
                    }
                  >
                    <button
                      type="button"
                      className={'sort-btn' + (sortKey === col.key ? ' is-on' : '')}
                      onClick={() => col.key !== 'spark' && toggleSort(col.key, col.type)}
                    >
                      {col.label}
                      {sortKey === col.key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                  )
                })}
                <th />
              </tr>
            </thead>
            <tbody>
              {ordered.map((row) => {
                const label = shortCompany(row.name) || row.symbol
                return (
                  <tr key={`${row.symbol}|${row.exchange}`}>
                    <td className="stock-cell">
                      <div className="wl-stock">
                        <a
                          className="stock-name"
                          href={trendlyneUrl(row.symbol)}
                          target="_blank"
                          rel="noreferrer"
                          title={row.error ? `${row.symbol} · ${row.error}` : `Open ${row.symbol} on Trendlyne`}
                        >
                          {label}
                        </a>
                      </div>
                    </td>
                    <td className="spark-cell">
                      {row.error ? (
                        <span className="wl-missing" title={row.error}>
                          —
                        </span>
                      ) : (
                        <Sparkline points={row.spark} up={row.spark_up !== false && (row.m3_pct == null || row.m3_pct >= 0)} width={88} height={28} />
                      )}
                    </td>
                    <td className={toneOf(row.since_pct)}>
                      <div className="wl-since">
                        <span>{row.added_price != null ? fmtNum(row.added_price) : '—'}</span>
                        <strong>{signedPct(row.since_pct)}</strong>
                      </div>
                    </td>
                    <td className="num">{fmtMcap(row.mcap)}</td>
                    {['day', 'week', 'month', 'quarter', 'year', 'y3', 'y5'].map((key) => (
                      <td key={key} className={key === 'year' ? 'wl-span' : undefined}>
                        <RangeCell range={row[key]} ltp={row.ltp} />
                      </td>
                    ))}
                    <td>
                      {pendingStock === `${row.symbol}|${row.exchange}` ? (
                        <div className="wl-row-confirm">
                          <span>Remove {row.symbol}?</span>
                          <button
                            type="button"
                            className="wl-danger"
                            onClick={() => {
                              remove(row.symbol, row.exchange)
                              setPendingStock('')
                            }}
                          >
                            Delete
                          </button>
                          <button type="button" className="wl-keep" onClick={() => setPendingStock('')}>
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="wl-remove"
                          aria-label={`Remove ${row.symbol}`}
                          onClick={() => setPendingStock(`${row.symbol}|${row.exchange}`)}
                        >
                          ×
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
      <p className="wl-foot">
        Saved in this browser. Only Remove deletes a stock. Day is the session move. Week and month are versus the previous completed period. Quarter is about 63 sessions. Year, 3-year, and 5-year are trailing windows versus the close at the start of each window. Research only.
      </p>
    </div>
  )
}
