import { useState } from 'react'
import { BOOK_GROUPS, TECH_CORE_IDS, TECH_INDICATORS, tfGroupsForDesk } from '../constants'
import { useDesk } from '../store'
import { fetchMcaps } from '../api'
import { downloadCsv, filterRows } from '../utils'
import { colsForDesk } from './ScanTable'

function boardCell(row, key, desk) {
  if (desk === 'candle' && /^[dwm]\d+$/.test(key)) {
    const bias = row[key]
    if (!bias) return ''
    const word = bias === 'bull' ? 'Bull' : bias === 'bear' ? 'Bear' : 'Flat'
    const size = Number(key.slice(1))
    const count = bias === 'bear' ? row[`${key}_down`] : row[`${key}_up`]
    const net = row[`${key}_net`]
    const body = count != null && size ? `${word} (${count}/${size})` : word
    return net != null ? `${body} ${net}%` : body
  }
  if (key === 'turn_score') {
    const n = Number(row.turn_score)
    if (!n) return ''
    return (n > 0 ? '↑' : '↓') + Math.abs(n)
  }
  const value = row[key]
  if (value == null || typeof value === 'object') return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return value
}

function bookOptions(universes) {
  const list = (universes || []).filter((u) => u.id !== 'live' && u.id !== 'all')
  const byGroup = new Map()
  for (const u of list) {
    const g = u.group || 'Nifty'
    if (!byGroup.has(g)) byGroup.set(g, [])
    byGroup.get(g).push(u)
  }
  const ordered = []
  for (const g of BOOK_GROUPS) {
    const items = byGroup.get(g.id)
    if (items?.length) ordered.push({ group: g.label, items })
    byGroup.delete(g.id)
  }
  for (const [group, items] of byGroup) {
    if (items.length) ordered.push({ group, items })
  }
  return ordered
}

export default function Toolbar() {
  const desk = useDesk((s) => s.desk)
  const tf = useDesk((s) => s.tf)
  const boardTf = useDesk((s) => s.board?.timeframe)
  const universe = useDesk((s) => s.universe)
  const universes = useDesk((s) => s.universes)
  const techIndicators = useDesk((s) => s.techIndicators)
  const setTf = useDesk((s) => s.setTf)
  const setUniverse = useDesk((s) => s.setUniverse)
  const setTechIndicators = useDesk((s) => s.setTechIndicators)
  const applyTechFilter = useDesk((s) => s.applyTechFilter)
  const loadBoard = useDesk((s) => s.loadBoard)
  const loading = useDesk((s) => s.loading)
  const boardInFlight = useDesk((s) => s.boardInFlight)
  const scanProgress = useDesk((s) => s.scanProgress)
  const board = useDesk((s) => s.board)
  const boardsByDesk = useDesk((s) => s.boardsByDesk)
  const backToScan = useDesk((s) => s.backToScan)
  const mode = useDesk((s) => s.mode)
  const tab = useDesk((s) => s.tab)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(techIndicators)
  const [saving, setSaving] = useState(false)

  const hideTf = desk === 'candle' || desk === 'watchlist'
  const hideScan = desk === 'watchlist' || mode === 'symbol'
  const tfGroups = tfGroupsForDesk(desk)
  const cached = boardsByDesk?.[desk]
  const selectionStale =
    mode === 'scan' &&
    Boolean(
      !board ||
        (cached &&
          ((!hideTf && cached.tf && String(cached.tf).toLowerCase() !== String(tf).toLowerCase()) ||
            (cached.universe && cached.universe !== universe))),
    )
  // Highlight the TF the board actually returned (guards against stale/race UI).
  const activeTf =
    !hideTf && boardTf && String(boardTf).toLowerCase() === String(tf).toLowerCase()
      ? String(boardTf).toLowerCase()
      : String(tf || '1d').toLowerCase()
  async function downloadBoard() {
    const rows = filterRows(board?.rows || [], desk, tab)
    if (!rows.length || saving) return
    setSaving(true)
    let mcaps = {}
    try {
      const data = await fetchMcaps(rows)
      mcaps = data?.mcaps || {}
    } catch {
      mcaps = {}
    }
    try {
      const cols = colsForDesk(desk, board?.tf_meta).filter((col) => col.key !== 'spark' && col.key !== 'heat')
      const headers = ['Name', 'MCAP Cr', ...cols.map((col) => col.label)]
      const records = rows.map((row) => {
        const symbol = String(row.nse || '').toUpperCase()
        return [row.name || '', mcaps[symbol] ?? '', ...cols.map((col) => boardCell(row, col.key, desk))]
      })
      const day = new Date().toISOString().slice(0, 10)
      const book = String(board?.universe || universe || 'book').replace(/[^\w.-]+/g, '-')
      downloadCsv(`${desk}-${book}-${day}.csv`, headers, records)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="chrome-bar">
      {mode === 'symbol' && (
        <button type="button" className="chip-btn chrome-back" onClick={backToScan} title="Back to dashboard">
          ← Dashboard
        </button>
      )}
      {!hideTf && tfGroups.length > 0 && (
        <div className="tf-panel" aria-label="Timeframe">
          {tfGroups.map((group) => (
            <div key={group.id} className="tf-group">
              <span className="tf-group-label">{group.label}</span>
              <div className="tf-chips" role="group" aria-label={group.label}>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={activeTf === item.id ? 'is-on' : ''}
                    title={
                      item.title ||
                      (desk === 'chart'
                        ? `${item.label} · ChartSchool pattern bars on this resolution`
                        : item.label)
                    }
                    onClick={() => setTf(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {!hideScan && (
      <div className="chrome-actions">
        {desk === 'tech' && (
          <details
            className="ind-filter"
            open={open}
            onToggle={(e) => {
              setOpen(e.target.open)
              if (e.target.open) setDraft(techIndicators)
            }}
          >
            <summary title="Default: RSI · PPO · SMA 20/50 · EMA 20 · Stoch · ADX · Aroon · %B · ROC">
              Signals {techIndicators.length}/{TECH_INDICATORS.length}
            </summary>
            <div className="ind-filter-panel">
              <div className="ind-filter-list">
                {TECH_INDICATORS.map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      checked={draft.includes(item.id)}
                      onChange={(e) => {
                        setDraft((prev) =>
                          e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                        )
                      }}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
              <div className="ind-filter-actions">
                <button
                  type="button"
                  onClick={() => setDraft([...TECH_CORE_IDS])}
                  title="RSI · MACD · PPO · SMA · 50/200 · EMA · Stoch · ADX · Aroon · %B · ROC (board ranks on PPO)"
                >
                  Core
                </button>
                <button type="button" onClick={() => setDraft(TECH_INDICATORS.map((i) => i.id))}>
                  All
                </button>
                <button type="button" onClick={() => setDraft([])}>
                  None
                </button>
                <button
                  type="button"
                  className="is-primary"
                  onClick={() => {
                    setTechIndicators(draft)
                    setOpen(false)
                    applyTechFilter()
                  }}
                >
                  Apply
                </button>
              </div>
            </div>
          </details>
        )}
        {hideScan ? null : (
        <label
          className="universe-label"
          title="Nifty · Cap · BSE Group A/B · NSE/BSE All · refreshed Monday 07:00 IST"
        >
          <span className="universe-tag">Book</span>
          <select value={universe} onChange={(e) => setUniverse(e.target.value)} aria-label="Book">
            {bookOptions(universes).map((block) => (
              <optgroup key={block.group} label={block.group}>
                {block.items.map((u) => (
                  <option
                    key={u.id}
                    value={u.id}
                    title={
                      u.size != null
                        ? `${u.label} · ${u.size} names` +
                          (u.scanable != null ? ` · ${u.scanable} scanable` : '')
                        : u.label
                    }
                  >
                    {u.label}
                    {u.size != null ? ` · ${u.size}` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        )}
        {hideScan ? null : (
        <button
          type="button"
          className={
            'chip-btn' +
            (selectionStale && !loading && !boardInFlight ? ' is-pending' : '') +
            (loading || boardInFlight ? ' is-running' : '')
          }
          onClick={() => loadBoard(true)}
          disabled={loading || boardInFlight}
          title={
            loading || boardInFlight
              ? 'Scan in progress'
              : selectionStale
                ? 'Selection changed — click Refresh to scan'
                : 'Rebuild this dashboard only and replace its cache'
          }
        >
          {loading || boardInFlight
            ? scanProgress?.total
              ? `Scanning ${scanProgress.done}/${scanProgress.total}`
              : 'Scanning…'
            : selectionStale
              ? 'Refresh · scan'
              : 'Refresh'}
        </button>
        )}
        {hideScan ? null : (
        <button
          type="button"
          className="chip-btn"
          onClick={downloadBoard}
          disabled={!board?.rows?.length || loading || boardInFlight || saving}
          title="Download this view as CSV, with market cap in crore after the name."
        >
          {saving ? 'Preparing…' : 'Download'}
        </button>
        )}
      </div>
      )}
    </div>
  )
}
