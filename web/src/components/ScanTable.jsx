import { useMemo } from 'react'
import { useDesk } from '../store'
import { displayStock, fmtCompact, fmtMcap, fmtNum, fmtVol, sortRowsBy } from '../utils'
import Sparkline from './Sparkline'
import StockLink from './StockLink'

/** Map heat mirrors the window columns: Day 2/3/5/7/12 · Week 3/5/7/12 · Month 3/5/7/12. */
const CANDLE_HEAT_DAY = ['d2', 'd3', 'd5', 'd7', 'd12']
const CANDLE_HEAT_WEEK = ['w3', 'w5', 'w7', 'w12']
const CANDLE_HEAT_MONTH = ['m3', 'm5', 'm7', 'm12']
const CANDLE_HEAT_KEYS = [...CANDLE_HEAT_DAY, ...CANDLE_HEAT_WEEK, ...CANDLE_HEAT_MONTH]
const CANDLE_WINDOW_KEYS = CANDLE_HEAT_KEYS

function candleHeatCell(row, key) {
  const v = row[key]
  // Missing windows use heat-na — never class "empty" (page .empty padding blows Map apart).
  const tone = v === 'bull' ? 'up' : v === 'bear' ? 'down' : v ? 'flat' : 'heat-na'
  const green = row[`${key}_up`]
  const red = row[`${key}_down`]
  const win = Number(String(key).slice(1))
  const shown = v === 'bear' ? red : green
  const tip = [
    key.toUpperCase(),
    v === 'bull' ? 'Bull' : v === 'bear' ? 'Bear' : v ? 'Flat' : 'no data',
    shown != null && win
      ? v === 'bear'
        ? `${shown}/${win} red`
        : `${shown}/${win} green`
      : null,
    row[`${key}_net`] != null ? `${row[`${key}_net`] >= 0 ? '+' : ''}${row[`${key}_net`]}%` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return <span key={key} className={'candle-heat-cell ' + tone} title={tip} aria-hidden="true" />
}

function CandleHeat({ row }) {
  return (
    <span className="candle-heat" aria-label="Window map D · W · M">
      <span className="candle-heat-group">{CANDLE_HEAT_DAY.map((key) => candleHeatCell(row, key))}</span>
      <span className="candle-heat-group">{CANDLE_HEAT_WEEK.map((key) => candleHeatCell(row, key))}</span>
      <span className="candle-heat-group">{CANDLE_HEAT_MONTH.map((key) => candleHeatCell(row, key))}</span>
    </span>
  )
}

function scoreLabel(score, desk) {
  if (score == null || Number.isNaN(Number(score))) return '—'
  const n = Number(score)
  const body = Number.isInteger(n) ? String(n) : n.toFixed(1)
  // Chart / Lab project 0…100 (mid ~50) — no signed '+' prefix.
  if (desk === 'chart' || desk === 'sci') return body
  // Candles Score = bull−bear across 12 windows (−12…+12).
  if (desk === 'candle') return (n > 0 ? '+' : '') + body + '/12'
  return (n > 0 ? '+' : '') + body
}

function candleWindowSize(key) {
  const n = Number(String(key || '').slice(1))
  return Number.isFinite(n) && n > 0 ? n : null
}

function Chip({ value }) {
  if (value == null || value === '—') return '—'
  return value
}

/** ChartSchool oscillator chip tones: center lean vs published OB/OS extremes. */
function oscTone(n, { midHi, midLo, hotHi, hotLo }) {
  if (n == null || Number.isNaN(Number(n))) return ''
  const v = Number(n)
  if (hotHi != null && v >= hotHi) return 'up-ext'
  if (hotLo != null && v <= hotLo) return 'down-ext'
  if (midHi != null && v >= midHi) return 'up'
  if (midLo != null && v <= midLo) return 'down'
  return 'neutral'
}

function OscChip({ value, tip, tone }) {
  const chipTone = tone === 'up' || tone === 'up-ext' ? 'up' : tone === 'down' || tone === 'down-ext' ? 'down' : tone === 'neutral' ? 'neutral' : ''
  const node = (
    <span title={tip || undefined} className={'metric-chip' + (chipTone ? ` ${chipTone}` : '')}>
      {value}
    </span>
  )
  return { node, tdClass: tone && tone !== 'neutral' ? tone : '' }
}

function todayCol() {
  return {
    key: 'today_chg',
    label: 'Today %',
    type: 'num',
    title: 'Live session change vs previous close',
  }
}

function chgCol(tfMeta, fallbackTitle) {
  return {
    key: 'change_pct',
    label: tfMeta?.change_label || 'Chg %',
    type: 'num',
    title: tfMeta?.change_title || fallbackTitle || 'Price change %',
  }
}

/** Stock · Today % · (WTD/MTD/Bar % when chip is not daily session). */
function leadChgCols(tfMeta, fallbackTitle) {
  const cols = [todayCol()]
  // Daily chips: Today % already is 1D — skip duplicate column.
  if (tfMeta?.change_mode && tfMeta.change_mode !== 'session') {
    cols.push(chgCol(tfMeta, fallbackTitle))
  } else if (!tfMeta?.change_mode) {
    cols.push(chgCol(tfMeta, fallbackTitle))
  }
  return cols
}

export function colsForDesk(desk, tfMeta) {
  if (desk === 'tech') {
    // Lead fixed · then ChartSchool KPIs by scan usefulness
    const t = tfMeta?.tech
    return [
      { key: 'nse', label: 'Stock', type: 'text', title: 'Symbol · market cap ₹ Cr' },
      ...leadChgCols(tfMeta, 'WTD/MTD/Bar % for this chip'),
      { key: 'score', label: 'Score', type: 'num' },
      { key: 'bias', label: 'Bias', type: 'text' },
      { key: 'setup', label: 'Setup', type: 'text' },
      { key: 'rsi', label: t?.rsi != null ? `RSI(${t.rsi})` : 'RSI', type: 'num' },
      {
        key: 'ppo_hist',
        label: t?.ppo != null ? `PPO(${t.ppo})` : 'PPO',
        type: 'num',
        title: 'PPO hist — % form of MACD · ChartSchool preferred for ranking across prices',
      },
      { key: 'sma', label: t?.sma != null ? `SMA(${t.sma})` : 'SMA', type: 'num' },
      {
        key: 'sma200',
        label: t?.sma200 != null && String(t.sma200) !== '50/200' ? `50/200(${t.sma200})` : '50/200',
        type: 'num',
      },
      { key: 'ema', label: t?.ema != null ? `EMA(${t.ema})` : 'EMA', type: 'num' },
      {
        key: 'stoch_k',
        label: t?.stoch != null ? `Stoch(${t.stoch})` : 'Stoch',
        type: 'num',
        title: 'Full Stochastic %K / %D · sort by %K · OB ≥80 · OS ≤20',
      },
      {
        key: 'adx',
        label: t?.adx != null ? `ADX(${t.adx})` : 'ADX',
        type: 'num',
        title: 'ADX strength · sort by +DI − −DI · ADX≥25 = strong trend',
      },
      { key: 'aroon_osc', label: t?.aroon != null ? `Aroon(${t.aroon})` : 'Aroon', type: 'num' },
      { key: 'bb_pctb', label: t?.bb != null ? `%B(${t.bb})` : '%B', type: 'num' },
      { key: 'roc', label: t?.roc != null ? `ROC(${t.roc})` : 'ROC', type: 'num' },
      { key: 'cci', label: t?.cci != null ? `CCI(${t.cci})` : 'CCI', type: 'num' },
      { key: 'willr', label: t?.willr != null ? `%R(${t.willr})` : '%R', type: 'num' },
      { key: 'atr_pct', label: t?.atr != null ? `ATR%(${t.atr})` : 'ATR%', type: 'num' },
    ]
  }
  if (desk === 'sci') {
    const lab = tfMeta?.lab
    return [
      { key: 'nse', label: 'Stock', type: 'text', title: 'Symbol · market cap ₹ Cr' },
      ...leadChgCols(tfMeta, 'WTD/MTD/Bar % for this chip'),
      { key: 'pattern', label: 'Pattern', type: 'text' },
      { key: 'bull_score', label: 'Bullish', type: 'num' },
      { key: 'consol_score', label: 'Coil', type: 'num' },
      { key: 'range_pct', label: lab?.donchian != null ? `Range%(${lab.donchian})` : 'Range%', type: 'num' },
      { key: 'rvol', label: lab?.rvol != null ? `RVOL(${lab.rvol})` : 'RVOL', type: 'num' },
      { key: 'cmf', label: lab?.cmf != null ? `CMF(${lab.cmf})` : 'CMF', type: 'num' },
      { key: 'obv_rising', label: lab?.obv != null ? `OBV(${lab.obv})` : 'OBV', type: 'text' },
      { key: 'higher_lows', label: 'HL', type: 'text' },
      { key: 'atr_pct', label: lab?.atr != null ? `ATR%(${lab.atr})` : 'ATR%', type: 'num' },
      { key: 'squeeze', label: lab?.bb != null ? `Squeeze(${lab.bb})` : 'Squeeze', type: 'text' },
    ]
  }
  if (desk === 'candle') {
    const tip = 'Bull shows green/window · Bear shows red/window. Hover for net % and both counts.'
    const stretch = (key, label, horizon, group) => ({
      key,
      label,
      type: 'text',
      title: `${label} · last ${candleWindowSize(key)} ${horizon} candles. ${tip}`,
      horizon: group,
    })
    const lean = (key, label, horizon) => ({
      key,
      label,
      type: 'text',
      title: `${horizon} lean · ≥3 of 4 windows Bull / Bear on that horizon`,
    })
    return [
      { key: 'nse', label: 'Stock', type: 'text' },
      todayCol(),
      { key: 'spark', label: '30D', type: 'text', title: 'Last 30 daily closes' },
      { key: 'close', label: 'Close', type: 'num', title: 'Last daily close · green if up · red if down' },
      {
        key: 'mcap',
        label: 'MCAP Cr',
        type: 'num',
        title: 'Market cap in ₹ crore (Moneycontrol)',
      },
      {
        key: 'score',
        label: 'Score',
        type: 'num',
        title: 'Bull windows − bear windows across 3/5/7/12 × D/W/M (−12…+12). Bullish ≥+4 · bearish ≤−4.',
      },
      { key: 'bias', label: 'Bias', type: 'text', title: 'Bullish when Score ≥ +4 · bearish when Score ≤ −4' },
      {
        key: 'turn_score',
        label: 'Turn',
        type: 'num',
        title:
          'Turnaround vs month · ↑N = month weak + days recovering · ↓N = month strong + days rolling over · strength 1…3 · not in Score',
      },
      lean('d_lean', 'D', 'Day'),
      lean('w_lean', 'W', 'Week'),
      lean('m_lean', 'M', 'Month'),
      {
        key: 'heat',
        label: 'Map',
        type: 'text',
        title:
          'Heat · Day 2/3/5/7/12 · Week 3/5/7/12 · Month 3/5/7/12 · green = Bull · red = Bear · grey = Flat · matches the window columns',
      },
      stretch('d2', '2D', 'daily', 'day'),
      stretch('d3', '3D', 'daily', 'day'),
      stretch('d5', '5D', 'daily', 'day'),
      stretch('d7', '7D', 'daily', 'day'),
      stretch('d12', '12D', 'daily', 'day'),
      stretch('w3', '3W', 'weekly', 'week'),
      stretch('w5', '5W', 'weekly', 'week'),
      stretch('w7', '7W', 'weekly', 'week'),
      stretch('w12', '12W', 'weekly', 'week'),
      stretch('m3', '3M', 'monthly', 'month'),
      stretch('m5', '5M', 'monthly', 'month'),
      stretch('m7', '7M', 'monthly', 'month'),
      stretch('m12', '12M', 'monthly', 'month'),
    ]
  }
  if (desk === 'chart') {
    // ChartSchool Chart Analysis columns — labels carry scan lookbacks from tf_meta.chart
    const c = tfMeta?.chart
    const rvol = c?.rvol
    const fib = c?.fib_swing
    const touches = c?.trend_touches
    const near = c?.near_pct
    return [
      { key: 'nse', label: 'Stock', type: 'text', title: 'Symbol · market cap ₹ Cr' },
      ...leadChgCols(tfMeta, 'WTD % on weekly · MTD % on monthly'),
      { key: 'close', label: 'Close', type: 'num', title: 'Last close — read Sup, Res, Demand, and Supply against this price' },
      {
        key: 'score',
        label: 'Score',
        type: 'num',
        title: 'Projected 0…100 from ChartSchool edges · ≥60 bull · ≤40 bear · T/P = short history',
      },
      { key: 'bias', label: 'Bias', type: 'text', title: 'bullish ≥60 · bearish ≤40 · else neutral' },
      {
        key: 'high_edge',
        label: 'Edge',
        type: 'text',
        title: 'High when top ChartSchool edge or |Conf|≥3 · hover for edges',
      },
      {
        key: 'confluence',
        label: 'Conf',
        type: 'num',
        title: 'Bull edges − bear edges · |Conf|≥3 Murphy bonus',
      },
      {
        key: 'setup',
        label: 'Setup',
        type: 'text',
        title: 'breakout / breakdown / near support|resistance / fib zone · T/P = thin/partial',
      },
      {
        key: 'support',
        label: 'Sup',
        type: 'num',
        title: 'Nearest swing shelf at or under the close · hover for touches and flip',
      },
      {
        key: 'resistance',
        label: 'Res',
        type: 'num',
        title: 'Nearest swing high at or above the close · 5-bar swings on this chart',
      },
      {
        key: 'dist_support_pct',
        label: 'Dist S%',
        type: 'num',
        title: `% above support · near ≤${near ?? 1.25}%`,
      },
      {
        key: 'dist_resistance_pct',
        label: 'Dist R%',
        type: 'num',
        title: `% below resistance · near ≤${near ?? 1.25}%`,
      },
      {
        key: 'demand',
        label: 'Demand',
        type: 'text',
        title: 'Bottom 20% of this chart — visible-range demand zone',
      },
      {
        key: 'supply',
        label: 'Supply',
        type: 'text',
        title: 'Top 20% of this chart — visible-range supply zone',
      },
      {
        key: 'range_pos_pct',
        label: 'Loc',
        type: 'num',
        title: 'Where the close sits from demand (0) to supply (100). Demand / Supply when price is inside that zone',
      },
      {
        key: 'range_width_pct',
        label: 'S/R%',
        type: 'num',
        title: 'Width between nearest support and resistance · 100×(Res−Sup)/mid',
      },
      {
        key: 'trend',
        label: 'Trend',
        type: 'text',
        title: 'up / down / sideways · hover for validation',
      },
      {
        key: 'trend_touches',
        label: touches != null ? `Touches(≥${touches})` : 'Touches',
        type: 'num',
        title: `Trend-line touches · validated at ≥${touches ?? 3} (2 if thin)`,
      },
      { key: 'higher_lows', label: 'HL', type: 'text', title: 'Higher pivot lows — bullish structure' },
      { key: 'lower_highs', label: 'LH', type: 'text', title: 'Lower pivot highs — bearish structure' },
      {
        key: 'pattern',
        label: 'Pattern',
        type: 'text',
        title: 'rectangle · triangles · double · flag',
      },
      {
        key: 'gap',
        label: 'Gap',
        type: 'text',
        title: `Gap type · breakaway needs RVOL≥${c?.gap_rvol ?? 1.4}× · Gap% on hover`,
      },
      {
        key: 'fib_nearest',
        label: 'Fib',
        type: 'text',
        title: `Nearest Fib on this chart${fib != null ? ` (${fib} bars)` : ''} · highlight ≤1% of 38.2/50/61.8`,
      },
      {
        key: 'candle',
        label: 'Candle',
        type: 'text',
        title: 'Hammer / engulfing / star / doji · quality on hover',
      },
      {
        key: 'rvol',
        label: rvol != null ? `RVOL(${rvol})` : 'RVOL',
        type: 'num',
        title: `V ÷ SMA(prior ${rvol ?? 50}) · confirms gaps/breaks ≥${c?.gap_rvol ?? 1.4}×`,
      },
    ]
  }
  // Priority: fixed lead · then score-weighted volume KPIs · raw volume last
  const vol = tfMeta?.volume
  return [
    { key: 'nse', label: 'Stock', type: 'text', title: 'Symbol · market cap ₹ Cr' },
    ...leadChgCols(tfMeta, 'WTD % on weekly · MTD % on monthly'),
    { key: 'score', label: 'Score', type: 'num' },
    { key: 'bias', label: 'Bias', type: 'text' },
    { key: 'er', label: 'E/R', type: 'text' },
    { key: 'breakout', label: 'Break', type: 'text' },
    { key: 'rvol', label: vol?.rvol != null ? `RVOL(${vol.rvol})` : 'RVOL', type: 'num' },
    { key: 'vol_z', label: vol?.vol_z != null ? `VolZ(${vol.vol_z})` : 'VolZ', type: 'num' },
    { key: 'cmf', label: vol?.cmf != null ? `CMF(${vol.cmf})` : 'CMF', type: 'num' },
    { key: 'mfi', label: vol?.mfi != null ? `MFI(${vol.mfi})` : 'MFI', type: 'num' },
    { key: 'obv_rising', label: vol?.obv_delta != null ? `OBV(${vol.obv_delta})` : 'OBV', type: 'text' },
    { key: 'chaikin', label: vol?.chaikin != null ? `ChOsc(${vol.chaikin})` : 'ChOsc', type: 'num' },
    { key: 'pvo_hist', label: vol?.pvo != null ? `PVO(${vol.pvo})` : 'PVO', type: 'num' },
    { key: 'force', label: vol?.force != null ? `Force(${vol.force})` : 'Force', type: 'num' },
    { key: 'vol_ratio', label: vol?.uv_dv != null ? `UV/DV(${vol.uv_dv})` : 'UV/DV', type: 'num' },
    { key: 'ad', label: vol?.ad_delta != null ? `A/D(${vol.ad_delta})` : 'A/D', type: 'num' },
    { key: 'emv', label: vol?.emv != null ? `EMV(${vol.emv})` : 'EMV', type: 'num' },
    { key: 'vol_osc', label: vol?.vol_osc != null ? `VOsc(${vol.vol_osc})` : 'VOsc', type: 'num' },
    { key: 'vpt', label: 'VPT', type: 'num' },
    { key: 'volume', label: 'Volume', type: 'num' },
  ]
}

function sortValue(row, key, desk) {
  if (key === 'nse') {
    const { sym } = displayStock(row, { short: true })
    return String(sym || row.nse || '').toUpperCase()
  }
  if (key === 'obv_rising') {
    if (row.obv_rising === true) return 1
    if (row.obv_rising === false) return 0
    return null
  }
  if (key === 'setup' && desk === 'tech') {
    const label = String(row.setup || '')
    const base = label.split(' · ')[0]
    const rank = {
      'Trend↑': 5,
      'Momentum↑': 4,
      Oversold: 3,
      Thin: 1,
      Range: 0,
      Overbought: -3,
      'Momentum↓': -4,
      'Trend↓': -5,
    }
    return Object.prototype.hasOwnProperty.call(rank, base) ? rank[base] : null
  }
  if (key === 'er') {
    const rank = {
      'Confirm↑': 6,
      'Confirm↓': -6,
      'Effort↑': 4,
      'Effort↓': -4,
      'Result↑': 3,
      'Result↓': -3,
      NoSupply: 2,
      NoDemand: -2,
      Absorb: 1,
      Fight: 0,
      Clash: 0,
    }
    return Object.prototype.hasOwnProperty.call(rank, row.er) ? rank[row.er] : null
  }
  if (key === 'breakout') {
    const rank = { 'Correct↑': 4, 'Correct↓': -4, 'Weak↑': 2, 'Weak↓': -2, 'False↑': -1, 'False↓': 1 }
    return Object.prototype.hasOwnProperty.call(rank, row.breakout) ? rank[row.breakout] : null
  }
  if (key === 'higher_lows' || key === 'squeeze' || key === 'vol_dry') {
    if (row[key] === true) return 1
    if (row[key] === false) return 0
    return null
  }
  if (key === 'adx') {
    if (row.plus_di == null || row.minus_di == null) {
      return row.adx != null ? Number(row.adx) : null
    }
    // Sort by DI direction (signed), then by ADX strength magnitude.
    const lean = Number(row.plus_di) - Number(row.minus_di)
    const adx = row.adx != null ? Number(row.adx) : 0
    return lean + Math.sign(lean || 1) * (adx / 1000)
  }
  if (key === 'sma') {
    if (row.sma20 == null || row.sma50 == null) return null
    return Number(row.sma20) - Number(row.sma50)
  }
  if (key === 'sma200') {
    if (row.sma50 == null || row.sma200 == null) return null
    return Number(row.sma50) - Number(row.sma200)
  }
  if (key === 'ema') {
    if (row.close == null || row.ema20 == null) return null
    return Number(row.close) - Number(row.ema20)
  }
  if (key === 'heat' && desk === 'candle') {
    return row.score
  }
  if (key === 'turn_score') {
    return row.turn_score != null ? Number(row.turn_score) : null
  }
  if (key === 'd_lean' || key === 'w_lean' || key === 'm_lean') {
    const v = row[key]
    if (v === 'bull') return 1
    if (v === 'bear') return -1
    if (v === 'flat') return 0
    return null
  }
  if (key === 'spark' && desk === 'candle') {
    return row.today_chg ?? row.change_pct
  }
  if (CANDLE_WINDOW_KEYS.includes(key)) {
    const v = row[key]
    if (v === 'bull') return 1
    if (v === 'bear') return -1
    if (v === 'neutral') return 0
    return null
  }
  if (key === 'pattern' && desk === 'sci') {
    const p = row.pattern || ''
    if (p === 'bull_breakout') return 'Breakout'
    if (p === 'bull_base') return 'Bull base'
    if (p === 'consolidating') return 'Coil'
    return ''
  }
  const v = row[key]
  if (v == null || v === '' || v === 'none') return null
  if (typeof v === 'number') return v
  return String(v).toUpperCase()
}

function cellSpec(row, key, desk) {
  if (key === 'nse') {
    // Market cap sits next to the ticker on every scan desk except Candles
    // (Candles keeps its own MCAP Cr column).
    const showMcap = desk !== 'candle'
    const mcapNode =
      showMcap ? (
        <span className="stock-mcap" title="Market cap · ₹ crore">
          {row.mcap != null && Number.isFinite(Number(row.mcap)) ? fmtMcap(row.mcap) : '—'}
        </span>
      ) : null
    return {
      node: (
        <span className="stock-with-mcap">
          <StockLink row={row} short showName={false} />
          {mcapNode}
        </span>
      ),
      tdClass: 'stock-cell',
    }
  }

  if (key === 'today_chg' || key === 'change_pct') {
    const n = key === 'today_chg' ? row.today_chg : row.change_pct
    if (n == null) return { node: '—', tdClass: '' }
    const tone = n > 0 ? 'up' : n < 0 ? 'down' : 'neutral'
    return {
      node: <Chip value={(n >= 0 ? '+' : '') + fmtNum(n, 1) + '%'} tone={tone} />,
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'score' || key === 'bull_score') {
    const n = row[key]
    let tone = ''
    if (key === 'bull_score') {
      tone = n != null && n >= 45 ? 'up' : ''
    } else if (desk === 'chart' || desk === 'sci') {
      // Projected 0…100 — green ≥60 / red ≤40 (not signed ±).
      tone = n == null ? '' : n >= 60 ? 'up' : n <= 40 ? 'down' : 'neutral'
    } else if (desk === 'candle') {
      tone = n == null ? '' : n >= 4 ? 'up' : n <= -4 ? 'down' : 'neutral'
    } else if (n == null) {
      tone = ''
    } else if (n > 0 || row.bias === 'bullish') {
      tone = 'up'
    } else if (n < 0 || row.bias === 'bearish') {
      tone = 'down'
    } else {
      tone = 'neutral'
    }
    const hist = row.history || (row.partial_history ? 'partial' : null)
    const skip = Array.isArray(row.skipped) && row.skipped.length ? ` · skip ${row.skipped.join(',')}` : ''
    const showHist = hist && hist !== 'full'
    const tip = showHist
      ? `${hist} history · ${row.bars_used != null ? row.bars_used + ' bars' : '—'}${
          row.history_need != null ? ` · need ${row.history_need}` : ''
        }${skip}`
      : skip
        ? `skip ${row.skipped.join(',')}`
        : desk === 'candle'
          ? `Score = bull windows − bear windows · ${row.windows != null ? row.windows + '/12 filled' : '12 windows'} · Bias from ±4`
          : desk === 'chart' && Array.isArray(row.edges) && row.edges.length
            ? row.edges.join(' · ')
            : undefined
    const chipTone = tone === 'up' ? 'up' : tone === 'down' ? 'down' : tone === 'neutral' ? 'neutral' : ''
    return {
      node: (
        <span title={tip}>
          {desk === 'candle' ? (
            <span className={'metric-chip' + (chipTone ? ` ${chipTone}` : '')}>{scoreLabel(n, desk)}</span>
          ) : (
            <Chip value={scoreLabel(n, desk)} tone={tone === 'neutral' ? '' : tone} />
          )}
          {showHist && hist === 'thin' ? <sup className="hist-tag">T</sup> : null}
          {showHist && hist === 'partial' ? <sup className="hist-tag">P</sup> : null}
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'consol_score') {
    return { node: <Chip value={scoreLabel(row.consol_score)} />, tdClass: '' }
  }

  if (key === 'bias') {
    const b = row.bias || '—'
    const tone = b === 'bullish' ? 'bullish' : b === 'bearish' ? 'bearish' : 'neutral'
    return {
      node: <Chip value={b} tone={tone} />,
      tdClass: tone === 'neutral' ? '' : tone === 'bullish' ? 'up' : 'down',
    }
  }

  if (key === 'high_edge') {
    const on = row.high_edge === true
    const tip = Array.isArray(row.edges) && row.edges.length ? row.edges.join(' · ') : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={on ? 'High' : '—'} tone={on ? 'up' : ''} />
        </span>
      ),
      tdClass: on ? 'up' : '',
    }
  }

  if (key === 'confluence') {
    const n = row.confluence
    const tone = n == null ? '' : n >= 2 ? 'up' : n <= -2 ? 'down' : 'neutral'
    const tip = Array.isArray(row.edges) && row.edges.length ? row.edges.join(' · ') : undefined
    return {
      node: (
        <span title={tip}>
          <Chip
            value={n != null ? (n > 0 ? '+' : '') + String(n) : '—'}
            tone={tone === 'neutral' ? '' : tone}
          />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'setup' && desk === 'tech') {
    const v = row.setup || '—'
    const hist = row.history || (row.partial_history ? 'partial' : 'full')
    const base = String(v).split(' · ')[0]
    const tone =
      base === 'Trend↑' || base === 'Momentum↑' || base === 'Oversold'
        ? 'up'
        : base === 'Trend↓' || base === 'Momentum↓' || base === 'Overbought'
          ? 'down'
          : base === 'Thin'
            ? 'up'
            : 'neutral'
    const tip =
      hist === 'thin'
        ? `Recent listing · ${row.bars_used ?? '—'} bars · periods shrunk`
        : hist === 'partial'
          ? `Partial history · ${row.bars_used ?? '—'} bars · some Signals adapted/skipped`
          : String(v).includes(' · OB')
            ? 'Trend/momentum with ChartSchool overbought extreme tagged'
            : String(v).includes(' · OS')
              ? 'Trend/momentum with ChartSchool oversold extreme tagged'
              : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={v} tone={tone === 'neutral' ? '' : tone} />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'er') {
    const v = row.er || '—'
    const t = row.er_tone || ''
    const td = t === 'bull' ? 'up' : t === 'bear' ? 'down' : t === 'warn' ? 'neutral' : ''
    const tip = [row.effort && `Effort ${row.effort}`, row.result && `Result ${row.result}`, row.spread_x != null && `Spread ${row.spread_x}×`]
      .filter(Boolean)
      .join(' · ')
    return {
      node: <span title={tip || undefined}><Chip value={v} /></span>,
      tdClass: td,
    }
  }

  if (key === 'breakout') {
    const v = row.breakout || '—'
    const q = row.bo_quality
    const td = q === 'correct' ? (row.bo_side === 'down' ? 'down' : 'up') : q === 'false' ? 'down' : q === 'weak' ? 'neutral' : ''
    const tip = row.bo_level != null ? `Level ${row.bo_level}` : undefined
    return {
      node: <span title={tip}><Chip value={v} /></span>,
      tdClass: td,
    }
  }

  if (key === 'rvol') {
    const n = row.rvol
    const tone = n != null && n >= 1.5 ? 'up' : ''
    const tip =
      row.periods?.rvol != null
        ? `RVOL(${row.periods.rvol}) · V ÷ SMA(prior bars) · current excluded`
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? n.toFixed(1) + '×' : '—'} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'vol_z') {
    const n = row.vol_z
    const tone = n == null ? '' : n >= 2 ? 'up' : n <= -1 ? 'down' : 'neutral'
    return {
      node: <Chip value={n != null ? (n >= 0 ? '+' : '') + n.toFixed(1) + 'σ' : '—'} tone={tone === 'neutral' ? '' : tone} />,
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'force' || key === 'emv' || key === 'vol_osc' || key === 'chaikin' || key === 'pvo_hist') {
    const n = row[key]
    const tone = n == null ? '' : n > 0 ? 'up' : n < 0 ? 'down' : 'neutral'
    let label = '—'
    if (n != null) {
      if (key === 'force' || key === 'chaikin') label = fmtCompact(n)
      else if (key === 'emv') label = Number(n).toFixed(2)
      else if (key === 'pvo_hist') label = (n >= 0 ? '+' : '') + Number(n).toFixed(1)
      else label = Number(n).toFixed(1) + '%'
    }
    return {
      node: <Chip value={label} tone={tone === 'neutral' ? '' : tone} />,
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'vol_ratio') {
    const n = row.vol_ratio
    const tone = n == null ? '' : n >= 1.2 ? 'up' : n <= 0.83 ? 'down' : 'neutral'
    return {
      node: <Chip value={n != null ? n.toFixed(2) : '—'} tone={tone === 'neutral' ? '' : tone} />,
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'obv_rising') {
    const v = row.obv_rising
    const label = v === true ? '↑' : v === false ? '↓' : '—'
    const tone = v === true ? 'up' : v === false ? 'down' : ''
    return { node: <Chip value={label} tone={tone} />, tdClass: tone }
  }

  if (key === 'higher_lows' || key === 'lower_highs' || key === 'squeeze' || key === 'vol_dry') {
    const v = row[key]
    const label = v === true ? 'Yes' : v === false ? 'No' : '—'
    const tip =
      key === 'squeeze' && row.periods
        ? `BB(${row.periods.bb}) · ATR(${row.periods.atr}) on adapted lookback`
        : key === 'higher_lows' && (row.periods?.hl != null || row.periods?.trend_touches != null)
          ? `Higher pivot lows · need ${row.periods.hl ?? row.periods.trend_touches}`
          : key === 'lower_highs' && row.periods?.trend_touches != null
            ? `Lower pivot highs · need ${row.periods.trend_touches}`
            : undefined
    const tone = v === true ? (key === 'lower_highs' ? 'down' : 'up') : ''
    return {
      node: (
        <span title={tip}>
          <Chip value={label} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'ad') {
    if (row.ad_rising === true) return { node: '↑', tdClass: 'up' }
    if (row.ad_rising === false) return { node: '↓', tdClass: 'down' }
    return { node: row.ad != null ? fmtCompact(row.ad) : '—', tdClass: '' }
  }

  if (key === 'vpt') {
    return { node: row.vpt != null ? fmtCompact(row.vpt) : '—', tdClass: '' }
  }

  if (key === 'cmf') {
    const n = row.cmf
    const tone = n == null ? '' : n > 0 ? 'up' : n < 0 ? 'down' : 'neutral'
    const tip =
      row.periods?.cmf != null
        ? `CMF(${row.periods.cmf}) · ChartSchool ignores prior close (gap-down near high can still raise CMF)`
        : 'ChartSchool CMF ignores prior close (gap-down near high can still raise CMF)'
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? n.toFixed(2) : '—'} tone={tone === 'neutral' ? '' : tone} />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'rsi') {
    const n = row.rsi
    return OscChip({
      value: n != null ? Number(n).toFixed(0) : '—',
      tip: 'Wilder RSI · center 50 · OB ≥70 · OS ≤30',
      tone: oscTone(n, { midHi: 55, midLo: 45, hotHi: 70, hotLo: 30 }),
    })
  }

  if (key === 'mfi') {
    const n = row.mfi
    return OscChip({
      value: n != null ? Number(n).toFixed(0) : '—',
      tip: 'MFI · volume-weighted RSI · OB ≥80 · OS ≤20',
      tone: oscTone(n, { midHi: 55, midLo: 45, hotHi: 80, hotLo: 20 }),
    })
  }

  if (key === 'stoch_k') {
    const n = row.stoch_k
    const d = row.stoch_d
    const label =
      n == null ? '—' : d != null ? `${Number(n).toFixed(0)}/${Number(d).toFixed(0)}` : Number(n).toFixed(0)
    return OscChip({
      value: label,
      tip: d != null ? `Full Stoch %K/%D · OB ≥80 · OS ≤20` : 'Stoch %K · OB ≥80 · OS ≤20',
      tone: oscTone(n, { midHi: 50, midLo: 49.999, hotHi: 80, hotLo: 20 }),
    })
  }

  if (key === 'adx') {
    const n = row.adx
    const diUp = row.plus_di != null && row.minus_di != null && row.plus_di > row.minus_di
    const diDn = row.plus_di != null && row.minus_di != null && row.plus_di < row.minus_di
    const strong = n != null && n >= 25
    const tone = !strong ? 'neutral' : diUp ? 'up' : diDn ? 'down' : 'neutral'
    const tip =
      row.plus_di != null && row.minus_di != null
        ? `+DI ${row.plus_di} · −DI ${row.minus_di} · ADX≥25 = strong`
        : 'ADX≥25 = strong trend'
    return OscChip({
      value: n != null ? Number(n).toFixed(0) : '—',
      tip,
      tone,
    })
  }

  if (key === 'bb_pctb') {
    const n = row.bb_pctb
    return OscChip({
      value: n != null ? Number(n).toFixed(2) : '—',
      tip: 'Bollinger %B · ≥0.80 near upper · ≤0.20 near lower · >1 outside upper band',
      tone: oscTone(n, { midHi: 0.5, midLo: 0.499, hotHi: 0.8, hotLo: 0.2 }),
    })
  }

  if (key === 'roc') {
    const n = row.roc
    const tone = n == null ? '' : n > 0 ? 'up' : n < 0 ? 'down' : 'neutral'
    return {
      node: (
        <Chip
          value={n != null ? (n >= 0 ? '+' : '') + Number(n).toFixed(1) + '%' : '—'}
          tone={tone === 'neutral' ? '' : tone}
        />
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'cci') {
    const n = row.cci
    return OscChip({
      value: n != null ? Number(n).toFixed(0) : '—',
      tip: 'CCI · center 0 · strong ≥100 / ≤−100',
      tone: oscTone(n, { midHi: 0, midLo: -0.0001, hotHi: 100, hotLo: -100 }),
    })
  }

  if (key === 'willr') {
    const n = row.willr
    return OscChip({
      value: n != null ? Number(n).toFixed(0) : '—',
      tip: 'Williams %R · OB ≥−20 · OS ≤−80',
      tone: oscTone(n, { midHi: -50, midLo: -50.0001, hotHi: -20, hotLo: -80 }),
    })
  }

  if (key === 'atr_pct') {
    const n = row.atr_pct
    const tip = row.periods?.atr != null ? `ATR(${row.periods.atr})/Close %` : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? Number(n).toFixed(2) + '%' : '—'} />
        </span>
      ),
      tdClass: '',
    }
  }

  if (key === 'macd_hist' || key === 'ppo_hist') {
    const n = row[key]
    const tone = n == null ? '' : n > 0 ? 'up' : n < 0 ? 'down' : 'neutral'
    return {
      node: <Chip value={n != null ? Number(n).toFixed(key === 'ppo_hist' ? 3 : 2) : '—'} tone={tone} />,
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'aroon_osc') {
    const n = row.aroon_osc
    const tip =
      row.aroon_up != null && row.aroon_down != null
        ? `Up ${row.aroon_up} · Down ${row.aroon_down}`
        : undefined
    const tone = n == null ? '' : n >= 50 ? 'up' : n <= -50 ? 'down' : n > 0 ? 'up' : n < 0 ? 'down' : 'neutral'
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? Number(n).toFixed(0) : '—'} tone={tone === 'neutral' ? '' : tone} />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'volume') {
    return { node: fmtVol(row.volume), tdClass: '' }
  }

  if (key === 'range_pct') {
    const n = row.range_pct
    const tone = n != null && n <= 12 ? 'up' : ''
    const tip =
      row.periods?.donchian != null
        ? `Donchian(${row.periods.donchian}) · 100×(prior HH−LL)/mid`
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? n.toFixed(1) : '—'} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'close') {
    const n = row.close
    return {
      node: <Chip value={n != null ? fmtNum(n) : '—'} />,
      tdClass: '',
    }
  }

  if (key === 'range_pos_pct') {
    const n = row.range_pos_pct
    const where = row.at_demand ? 'Demand' : row.at_supply ? 'Supply' : n != null ? `Mid ${n.toFixed(0)}%` : '—'
    const tone = row.at_demand ? 'up' : row.at_supply ? 'down' : ''
    const tip = n != null ? `Close is ${n.toFixed(0)}% of the way from demand to supply` : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={where} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'support' || key === 'resistance') {
    const n = row[key]
    const isSup = key === 'support'
    const touches = isSup ? row.support_touches : row.resistance_touches
    const from = isSup ? row.support_from : row.resistance_from
    const tip =
      row.periods?.sr != null
        ? [
            isSup ? 'Support ≤ close' : 'Resistance ≥ close',
            from === 'flip' ? 'flipped S⇄R' : from === 'range' ? 'range extreme' : 'swing zone',
            touches != null ? `${touches} touch${touches === 1 ? '' : 'es'}` : null,
            `look ${row.periods.sr_look}`,
          ]
            .filter(Boolean)
            .join(' · ')
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? fmtNum(n) : '—'} />
        </span>
      ),
      tdClass: '',
    }
  }

  if (key === 'demand' || key === 'supply') {
    const lo = key === 'demand' ? row.demand_lo : row.supply_lo
    const hi = key === 'demand' ? row.demand_hi : row.supply_hi
    const on = key === 'demand' ? row.at_demand : row.at_supply
    const label = lo != null && hi != null ? `${fmtNum(lo)}–${fmtNum(hi)}` : '—'
    const tip = on ? `Close is on this ${key} zone` : `Visible-range ${key} of the selected chart`
    return {
      node: (
        <span title={tip}>
          <Chip value={label} tone={on ? (key === 'demand' ? 'up' : 'down') : ''} />
        </span>
      ),
      tdClass: on ? (key === 'demand' ? 'up' : 'down') : '',
    }
  }

  if (key === 'dist_support_pct' || key === 'dist_resistance_pct') {
    const n = row[key]
    const nearLim = row.periods?.near_pct ?? 1.25
    const near = n != null && n <= nearLim
    const tone = near ? (key === 'dist_support_pct' ? 'up' : 'down') : ''
    const tip = near ? `Near · ≤${nearLim}%` : `Dist · near ≤${nearLim}%`
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? n.toFixed(2) + '%' : '—'} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'range_width_pct') {
    const n = row.range_width_pct
    const tip =
      row.periods?.sr_look != null
        ? `S/R range width · look ${row.periods.sr_look} · base ${row.periods.sr}`
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={n != null ? n.toFixed(1) : '—'} />
        </span>
      ),
      tdClass: '',
    }
  }

  if (key === 'trend_touches') {
    const n = row.trend_touches
    const need = row.periods?.trend_touches
    const valid = row.trend_valid
    const tip = [valid ? 'validated' : 'unvalidated', need != null ? `need ≥${need}` : null]
      .filter(Boolean)
      .join(' · ')
    return {
      node: (
        <span title={tip || undefined}>
          <Chip value={n != null ? String(n) : '—'} tone={valid ? 'up' : ''} />
        </span>
      ),
      tdClass: valid ? 'up' : '',
    }
  }

  if (key === 'fib_nearest') {
    const tone = row.fib_zone ? 'up' : ''
    const tip = [
      row.fib_context,
      row.fib_dist_pct != null ? `${row.fib_dist_pct}% away` : null,
      row.periods?.fib_swing != null ? `swing ${row.periods.fib_swing}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      node: (
        <span title={tip || undefined}>
          <Chip value={row.fib_nearest != null ? row.fib_nearest + '%' : '—'} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'setup') {
    const v = row.setup || '—'
    const tone =
      v === 'breakout'
        ? 'up'
        : v === 'breakdown'
          ? 'down'
          : v === 'near_support' || v === 'fib_zone'
            ? 'up'
            : v === 'near_resistance'
              ? 'down'
              : 'neutral'
    const label = v && v !== 'none' ? String(v).replace(/_/g, ' ') : '—'
    const hist = row.history || (row.partial_history ? 'partial' : null)
    const tip =
      desk === 'chart' && row.periods
        ? [
            `S/R ${row.periods.sr} · look ${row.periods.sr_look}/${row.periods.preferred_look ?? '—'} · near≤${row.periods.near_pct}%`,
            row.periods.adapted || hist === 'thin' || hist === 'partial'
              ? `adapted to ${row.periods.available ?? row.bars_used ?? '—'} bars (${hist || 'short'})`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={label} tone={tone === 'neutral' ? '' : tone} />
          {desk === 'chart' && hist === 'thin' ? <sup className="hist-tag">T</sup> : null}
          {desk === 'chart' && hist === 'partial' ? <sup className="hist-tag">P</sup> : null}
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'trend') {
    const v = row.trend || '—'
    const tone = v === 'up' ? 'up' : v === 'down' ? 'down' : 'neutral'
    const tip =
      desk === 'chart'
        ? [
            row.trend_valid ? 'validated' : 'unvalidated',
            row.trend_touches != null ? `${row.trend_touches} touches` : null,
            row.periods?.trend_touches != null ? `need ≥${row.periods.trend_touches}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || undefined
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={v} tone={tone === 'neutral' ? '' : tone} />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'gap') {
    const raw = row.gap || 'none'
    const label =
      raw === 'none'
        ? '—'
        : String(raw).replace(/_/g, ' ').replace('up ', '↑').replace('down ', '↓')
    const tone = String(raw).startsWith('up') ? 'up' : String(raw).startsWith('down') ? 'down' : ''
    const tip =
      desk === 'chart' && row.periods?.gap_rvol != null
        ? `Gap · RVOL≥${row.periods.gap_rvol}× (prior ${row.periods.rvol})${
            row.gap_pct != null ? ` · ${row.gap_pct}%` : ''
          }`
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={label} tone={tone} />
        </span>
      ),
      tdClass: tone,
    }
  }

  if (key === 'candle') {
    const raw = row.candle || 'none'
    const label = raw === 'none' ? '—' : String(raw).replace(/_/g, ' ')
    const tone =
      raw === 'hammer' || raw === 'inverted_hammer' || raw.includes('bull')
        ? 'up'
        : raw === 'shooting_star' || raw === 'hanging_man' || raw.includes('bear')
          ? 'down'
          : raw === 'doji'
            ? 'neutral'
            : ''
    const tip =
      row.candle_quality && row.candle_quality !== raw
        ? `Quality ${String(row.candle_quality).replace(/_/g, ' ')}`
        : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={label} tone={tone === 'neutral' ? '' : tone} />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'pattern') {
    const p = row.pattern || 'none'
    let label = '—'
    let tone = ''
    if (desk === 'sci') {
      if (p === 'bull_breakout') {
        label = 'Breakout'
        tone = 'up'
      } else if (p === 'bull_base') {
        label = 'Bull base'
        tone = 'up'
      } else if (p === 'consolidating') {
        label = 'Coil'
        tone = 'neutral'
      }
    } else if (p !== 'none') {
      label = String(p).replace(/_/g, ' ')
      if (desk === 'chart' && row.pattern_confirmed) label += ' ✓'
      if (label.includes('bull') || label.includes('asc') || label.includes('bottom')) tone = 'up'
      else if (label.includes('bear') || label.includes('desc') || label.includes('top')) tone = 'down'
    }
    const tip =
      desk === 'sci' && row.periods
        ? `D${row.periods.donchian} · R${row.periods.rvol} · CMF${row.periods.cmf} · BB(${row.periods.bb}) · ATR${row.periods.atr}`
        : desk === 'chart' && p && p !== 'none'
          ? [row.pattern_role && row.pattern_role !== 'none' ? row.pattern_role : null, row.pattern_confirmed ? 'confirmed break' : 'forming']
              .filter(Boolean)
              .join(' · ')
          : undefined
    return {
      node: (
        <span title={tip}>
          <Chip value={label} tone={tone === 'neutral' ? '' : tone} />
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'heat' && desk === 'candle') {
    return { node: <CandleHeat row={row} />, tdClass: 'candle-heat-cell-td' }
  }

  if (key === 'turn_score' && desk === 'candle') {
    const n = Number(row.turn_score)
    if (!n) return { node: '—', tdClass: '' }
    const up = n > 0
    const tip = up
      ? `Bull turn · strength ${Math.abs(n)} · month weak, days recovering`
      : `Bear turn · strength ${Math.abs(n)} · month strong, days rolling over`
    return {
      node: (
        <span title={tip} className={'metric-chip ' + (up ? 'up' : 'down')}>
          {(up ? '↑' : '↓') + String(Math.abs(n))}
        </span>
      ),
      tdClass: up ? 'up' : 'down',
    }
  }

  if ((key === 'd_lean' || key === 'w_lean' || key === 'm_lean') && desk === 'candle') {
    const v = row[key]
    if (v == null) return { node: '—', tdClass: '' }
    const word = v === 'bull' ? '↑' : v === 'bear' ? '↓' : '·'
    const tone = v === 'bull' ? 'up' : v === 'bear' ? 'down' : 'neutral'
    return {
      node: (
        <span title={v === 'bull' ? 'Bull lean' : v === 'bear' ? 'Bear lean' : 'Flat lean'} className={'metric-chip ' + tone}>
          {word}
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'spark' && desk === 'candle') {
    if (!row.spark?.length) return { node: '—', tdClass: 'spark-cell' }
    return {
      node: <Sparkline points={row.spark} up={row.spark_up !== false} width={72} height={22} />,
      tdClass: 'spark-cell',
    }
  }

  if (CANDLE_WINDOW_KEYS.includes(key)) {
    const v = row[key]
    if (v == null) return { node: '—', tdClass: '' }
    const word = v === 'bull' ? 'Bull' : v === 'bear' ? 'Bear' : 'Flat'
    const tone = v === 'bull' ? 'up' : v === 'bear' ? 'down' : 'neutral'
    const net = row[`${key}_net`]
    const upN = row[`${key}_up`]
    const downN = row[`${key}_down`]
    const win = candleWindowSize(key)
    const green = upN != null ? Number(upN) : null
    const red = downN != null ? Number(downN) : null
    const shown = v === 'bear' ? red : green
    const label =
      shown != null && win != null ? `${word} (${shown}/${win})` : word
    const tip = [
      net != null ? `close ${net >= 0 ? '+' : ''}${Number(net).toFixed(2)}%` : null,
      green != null ? `${green} green` : null,
      downN != null ? `${downN} red` : null,
      win != null ? `${win} candles` : null,
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      node: (
        <span title={tip || undefined} className={'metric-chip' + (tone ? ` ${tone}` : '')}>
          {label}
        </span>
      ),
      tdClass: tone === 'neutral' ? '' : tone,
    }
  }

  if (key === 'close' && desk === 'candle') {
    if (row.close == null) return { node: '—', tdClass: '' }
    const chg = row.today_chg ?? row.change_pct
    const tone = chg == null ? '' : chg > 0 ? 'up' : chg < 0 ? 'down' : ''
    return {
      node: <span className={tone ? `metric-chip ${tone}` : undefined}>{fmtNum(row.close)}</span>,
      tdClass: tone,
    }
  }

  if (key === 'mcap') {
    if (row.mcap == null || !Number.isFinite(Number(row.mcap))) {
      return { node: '—', tdClass: 'num' }
    }
    return {
      node: <span title="Market cap · ₹ crore">{fmtMcap(row.mcap)}</span>,
      tdClass: 'num',
    }
  }

  if (key === 'sma') {
    const a = row.sma20
    const b = row.sma50
    if (a == null || b == null) return { node: <Chip value="—" />, tdClass: '' }
    if (a > b) return { node: <Chip value="20>50" tone="up" />, tdClass: 'up' }
    if (a < b) return { node: <Chip value="20<50" tone="down" />, tdClass: 'down' }
    return { node: <Chip value="flat" tone="neutral" />, tdClass: '' }
  }

  if (key === 'sma200') {
    const a = row.sma50
    const b = row.sma200
    if (a == null || b == null)
      return { node: <span title="Needs ≥200 bars"><Chip value="—" /></span>, tdClass: '' }
    if (a > b) return { node: <Chip value="Gold" tone="up" />, tdClass: 'up' }
    if (a < b) return { node: <Chip value="Death" tone="down" />, tdClass: 'down' }
    return { node: <Chip value="flat" tone="neutral" />, tdClass: '' }
  }

  if (key === 'ema') {
    if (row.close == null || row.ema20 == null) return { node: <Chip value="—" />, tdClass: '' }
    if (row.close > row.ema20) return { node: <Chip value="above" tone="up" />, tdClass: 'up' }
    if (row.close < row.ema20) return { node: <Chip value="below" tone="down" />, tdClass: 'down' }
    return { node: <Chip value="at" tone="neutral" />, tdClass: '' }
  }

  const v = row[key]
  if (v == null) return { node: '—', tdClass: '' }
  if (typeof v === 'number') return { node: fmtCompact(v), tdClass: '' }
  return { node: String(v), tdClass: '' }
}

function rowTone(row, desk) {
  if (desk === 'sci') {
    const p = row.pattern || ''
    if (p === 'bull_breakout' || p === 'bull_base') return 'is-bullish'
    return ''
  }
  if (desk === 'chart') {
    if (row.setup === 'breakout' || row.setup === 'near_support' || row.setup === 'fib_zone') return 'is-bullish'
    if (row.setup === 'breakdown' || row.setup === 'near_resistance') return 'is-bearish'
    return ''
  }
  if (row.bias === 'bullish') return 'is-bullish'
  if (row.bias === 'bearish') return 'is-bearish'
  return ''
}

export default function ScanTable({ rows }) {
  const desk = useDesk((s) => s.desk)
  const board = useDesk((s) => s.board)
  const openSymbol = useDesk((s) => s.openSymbol)
  const sortKey = useDesk((s) => s.sortKey)
  const sortDir = useDesk((s) => s.sortDir)
  const setSort = useDesk((s) => s.setSort)
  const tfMeta = board?.tf_meta
  const cols = useMemo(() => colsForDesk(desk, tfMeta), [desk, tfMeta])

  const sorted = useMemo(() => {
    const active = cols.find((c) => c.key === sortKey) || cols.find((c) => c.key === 'score') || cols[0]
    return sortRowsBy(rows, active.key, sortDir, (row) => sortValue(row, active.key, desk))
  }, [rows, cols, sortKey, sortDir, desk])

  return (
    <div className="tape scan-tape" tabIndex={0} role="region" aria-label="Scan table — scroll sideways for more columns">
      <table>
        <thead>
          <tr>
            {cols.map((c) => {
              const horizon =
                c.horizon === 'day' ? ' horizon-day' : c.horizon === 'week' ? ' horizon-week' : c.horizon === 'month' ? ' horizon-month' : ''
              const start =
                c.key === 'd2' || c.key === 'w3' || c.key === 'm3' || c.key === 'heat' ? ' horizon-start' : ''
              return (
                <th
                  key={c.key}
                  className={
                    (c.key === 'nse' ? 'stock' : c.type === 'num' ? 'num' : '') + horizon + start
                  }
                >
                  <button
                    type="button"
                    className={'sort-btn' + (sortKey === c.key ? ' is-on' : '')}
                    onClick={() => setSort(c.key, c.type)}
                    title={c.title || `Sort by ${c.label}`}
                  >
                    {c.label}
                    {sortKey === c.key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const clickable = Boolean(row.sc_id || row.nse)
            return (
              <tr
                key={(row.nse || '') + (row.sc_id || '') + (row.setup || row.pattern || '')}
                className={rowTone(row, desk) + (clickable ? ' is-clickable' : '')}
                onClick={() => {
                  if (clickable) openSymbol(row)
                }}
              >
                {cols.map((c) => {
                  const { node, tdClass } = cellSpec(row, c.key, desk)
                  const horizon =
                    c.horizon === 'day'
                      ? 'horizon-day'
                      : c.horizon === 'week'
                        ? 'horizon-week'
                        : c.horizon === 'month'
                          ? 'horizon-month'
                          : ''
                  const start =
                    c.key === 'd2' || c.key === 'w3' || c.key === 'm3' || c.key === 'heat' ? 'horizon-start' : ''
                  const cls = [tdClass, c.type === 'num' ? 'num' : '', horizon, start].filter(Boolean).join(' ')
                  return (
                    <td key={c.key} className={cls || undefined}>
                      {node}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
