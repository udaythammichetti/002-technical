import { useEffect } from 'react'
import DeskGuide from './components/DeskGuide'
import ScanProgress from './components/ScanProgress'
import Stage from './components/Stage'
import Toolbar from './components/Toolbar'
import TopBar from './components/TopBar'
import { useDesk } from './store'

export default function App() {
  const loadSources = useDesk((s) => s.loadSources)
  const desk = useDesk((s) => s.desk)
  const mode = useDesk((s) => s.mode)
  const watchHome = desk === 'watchlist' && mode !== 'symbol'

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      // Wait for localStorage prefs before IndexedDB boards (avoids empty-cache race).
      const persistApi = useDesk.persist
      if (persistApi?.hasHydrated && !persistApi.hasHydrated()) {
        await new Promise((resolve) => {
          const unsub = persistApi.onFinishHydration?.(() => {
            unsub?.()
            resolve()
          })
          if (persistApi.hasHydrated()) {
            unsub?.()
            resolve()
          }
        })
      }
      if (cancelled) return
      await loadSources(false)
      if (cancelled) return
      // Restore boards from IndexedDB (all books, including NSE/BSE All). Never auto-scan.
      await useDesk.getState().hydrateBoardCaches()
      if (cancelled) return
      const state = useDesk.getState()
      if (!state.board) {
        useDesk.setState({
          loading: false,
          status: state.boardsByDesk?.[state.desk]?.board
            ? `Cached · ready`
            : 'Ready · hit Refresh to scan',
        })
      }
      if (!cancelled) useDesk.getState().ensureBoardMcaps()
    })()
    return () => {
      cancelled = true
    }
    // boot once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="shell">
      <div className="app">
        <TopBar />
        {watchHome ? null : <Toolbar />}
        {desk === 'watchlist' ? null : <ScanProgress />}
        {desk === 'watchlist' || mode === 'symbol' ? null : <DeskGuide />}
        <Stage />
      </div>
    </div>
  )
}
