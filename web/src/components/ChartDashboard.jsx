import { useDesk } from '../store'

/** ChartSchool book KPIs — gaps and patterns stay split (not one bucket). */
export default function ChartDashboard() {
  const board = useDesk((s) => s.board)
  if (!board || board.desk !== 'chart') return null

  const dash = board.dashboard || {}
  const sources = board.chart_sources || []
  const chart = board.tf_meta?.chart
  const toc =
    board.toc || 'https://chartschool.stockcharts.com/table-of-contents/chart-analysis'
  const meta = [board.universe_label, board.timeframe_label, board.scanned != null ? `${board.scanned}` : null]
    .filter(Boolean)
    .join(' · ')
  const lookback = chart
    ? [
        board.tf_meta?.resolution_label,
        chart.sr_look != null ? `look=${chart.sr_look}` : null,
        chart.sr != null ? `S/R=${chart.sr}` : null,
        chart.rvol != null ? `RVOL=${chart.rvol}` : null,
        chart.near_pct != null ? `near≤${chart.near_pct}%` : null,
        chart.trend_touches != null ? `trend≥${chart.trend_touches}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null

  const groups = [
    {
      title: 'Bias',
      items: [
        { label: 'Bull', value: dash.bullish ?? 0, tone: 'pos' },
        { label: 'Bear', value: dash.bearish ?? 0, tone: 'neg' },
        { label: 'High edge', value: dash.high_edge ?? 0, tone: 'pos' },
        {
          label: 'Avg score',
          value: dash.avg_score != null ? dash.avg_score : '—',
          tone: dash.avg_score >= 60 ? 'pos' : dash.avg_score <= 40 ? 'neg' : '',
        },
        {
          label: 'Avg conf',
          value: dash.avg_confluence != null ? dash.avg_confluence : '—',
          tone: '',
        },
      ],
    },
    {
      title: 'S/R · Setup',
      items: [
        { label: 'Near S', value: dash.near_support ?? 0, tone: 'pos' },
        { label: 'Near R', value: dash.near_resistance ?? 0, tone: 'neg' },
        { label: 'Break↑', value: dash.breakout ?? 0, tone: 'pos' },
        { label: 'Break↓', value: dash.breakdown ?? 0, tone: 'neg' },
        { label: 'Vol break', value: dash.vol_break ?? 0, tone: '' },
      ],
    },
    {
      title: 'Trend',
      items: [
        { label: 'Up', value: dash.trend_up ?? 0, tone: 'pos' },
        { label: 'Down', value: dash.trend_down ?? 0, tone: 'neg' },
        { label: 'Valid', value: dash.trend_valid ?? 0, tone: '' },
      ],
    },
    {
      title: 'Gaps',
      items: [
        { label: 'All', value: dash.gaps ?? 0, tone: '' },
        { label: 'Breakaway', value: dash.gap_breakaway ?? 0, tone: '' },
        { label: 'Runaway', value: dash.gap_runaway ?? 0, tone: '' },
        { label: 'Exhaustion', value: dash.gap_exhaustion ?? 0, tone: '' },
        { label: 'Common', value: dash.gap_common ?? 0, tone: '' },
      ],
    },
    {
      title: 'Patterns',
      items: [
        { label: 'All', value: dash.patterns ?? 0, tone: '' },
        { label: 'Cont', value: dash.pattern_cont ?? 0, tone: '' },
        { label: 'Rev', value: dash.pattern_rev ?? 0, tone: '' },
        { label: 'Confirmed', value: dash.pattern_confirmed ?? 0, tone: 'pos' },
        { label: 'Fib zone', value: dash.fib_zone ?? 0, tone: '' },
      ],
    },
    {
      title: 'Candles · History',
      items: [
        { label: 'Candle', value: dash.candles ?? 0, tone: '' },
        { label: 'Bull cndl', value: dash.candle_bull ?? 0, tone: 'pos' },
        { label: 'Bear cndl', value: dash.candle_bear ?? 0, tone: 'neg' },
        { label: 'Context', value: dash.candle_context ?? 0, tone: '' },
        { label: 'Thin', value: dash.thin ?? 0, tone: 'neg' },
        { label: 'Partial', value: dash.partial ?? 0, tone: '' },
      ],
    },
  ]

  return (
    <section className="desk-dash is-plain" aria-label="Chart dashboard">
      <div className="desk-dash-head">
        <h2 className="desk-dash-title">Chart</h2>
        <p className="desk-dash-meta">
          {meta}
          {' · '}
          <a href={toc} target="_blank" rel="noreferrer">
            ChartSchool
          </a>
        </p>
      </div>
      {lookback ? <p className="desk-dash-meta lookback">{lookback}</p> : null}
      <div className="desk-dash-groups">
        {groups.map((g) => (
          <div key={g.title} className="desk-dash-group">
            <h3>{g.title}</h3>
            <div className="desk-dash-line">
              <p>
                {g.items.map((t) => (
                  <span key={t.label} className={t.tone || undefined}>
                    <em>{t.label}</em> <strong>{t.value}</strong>
                  </span>
                ))}
              </p>
            </div>
          </div>
        ))}
      </div>
      {sources.length > 0 ? (
        <details className="desk-dash-more">
          <summary>ChartSchool sources</summary>
          <ul>
            {sources.map((s) => (
              <li key={s.id}>
                <strong>{s.name}</strong>
                <span> — {s.ref}</span>
                {s.lookback ? <span className="src-lookback"> · {s.lookback}</span> : null}
                {Array.isArray(s.columns) && s.columns.length ? (
                  <span className="src-cols"> · {s.columns.join(' · ')}</span>
                ) : null}
                {s.url ? (
                  <>
                    {' '}
                    <a href={s.url} target="_blank" rel="noreferrer">
                      ref
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}
