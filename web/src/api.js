async function getJson(url, opts = {}) {
  const res = await fetch(url, opts)
  const text = await res.text()
  let data
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    throw new Error('Signal Desk is still on an older run. Restart it, then add the stock again.')
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

export function fetchSources(fresh = false) {
  return getJson(`/api/sources${fresh ? '?fresh=1' : ''}`)
}

export function clearServerCache() {
  return getJson('/api/cache/clear')
}

export function fetchBoard({ desk, tf, universe, indicators, fresh, signal, job }) {
  const params = new URLSearchParams()
  params.set('tf', String(tf || '1d').trim().toLowerCase())
  params.set('universe', universe || 'nifty50')
  if (fresh) params.set('fresh', '1')
  if (desk === 'tech' && Array.isArray(indicators)) params.set('indicators', indicators.join(','))
  if (job) params.set('job', job)

  const endpoint =
    desk === 'tech'
      ? '/api/tech-board?'
      : desk === 'sci'
        ? '/api/sci-board?'
        : desk === 'chart'
          ? '/api/chart-board?'
          : desk === 'candle'
            ? '/api/candle-board?'
            : '/api/board?'

  return getJson(endpoint + params.toString(), { signal })
}

export function fetchScanProgress(job, signal) {
  if (!job) return Promise.resolve({ state: 'idle', done: 0, total: 0, pct: 0 })
  return getJson('/api/scan-progress?job=' + encodeURIComponent(job), { signal })
}

export function newScanJobId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '')
  return 'job' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

export function fetchVolume({ symbol, scId, tf, fresh, signal }) {
  const params = new URLSearchParams({
    symbol,
    sc_id: scId || '',
    kind: 'stock',
    tf: String(tf || '1d').trim().toLowerCase(),
  })
  if (fresh) params.set('fresh', '1')
  return getJson('/api/volume?' + params.toString(), { signal })
}

/** Combined Volume + Technical + Lab + Chart for one symbol. */
export function fetchDossier({ symbol, scId, tf, exchange, indicators, fresh, signal }) {
  const params = new URLSearchParams({
    symbol: symbol || '',
    sc_id: scId || '',
    tf: String(tf || '1d').trim().toLowerCase(),
    exchange: exchange || 'NSE',
  })
  if (fresh) params.set('fresh', '1')
  if (Array.isArray(indicators) && indicators.length) {
    params.set('indicators', indicators.join(','))
  }
  return getJson('/api/symbol-dossier?' + params.toString(), { signal })
}

export function searchSymbols(q, signal) {
  return getJson('/api/search?q=' + encodeURIComponent(q), { signal }).then((d) => d.results || [])
}

/** Live quote, since-added, and day/week/month/quarter ranges for a saved list. */
/** Market cap in crore, keyed by symbol. Used by CSV export only. */
export function fetchMcaps(items, signal) {
  return getJson('/api/mcap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: (items || []).map((item) => ({
        nse: item.nse || item.symbol || '',
        sc_id: item.sc_id || '',
        exchange: item.exchange || 'NSE',
      })),
    }),
    signal,
  })
}

/** Latest traded price for names already on a watchlist. */
export function fetchWatchLive(items, signal) {
  return getJson('/api/watchlist/live', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: (items || []).map((item) => ({
        symbol: item.symbol,
        exchange: item.exchange || 'NSE',
        sc_id: item.sc_id || '',
      })),
    }),
    signal,
  })
}

export function fetchWatchlist(items, signal) {
  return getJson('/api/watchlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: (items || []).map((item) => ({
        symbol: item.symbol,
        name: item.name || '',
        exchange: item.exchange || 'NSE',
        sc_id: item.sc_id || '',
        added_on: item.added_on || '',
        added_price: item.added_price,
      })),
    }),
    signal,
  })
}
