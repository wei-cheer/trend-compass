import { useProbe } from './state/useProbe'
import { useSweepSnapshot } from './state/useSweepSnapshot'
import { useBeaconViews } from './state/useBeaconViews'
import { useFlare } from './state/useFlare'
import { useWatchTerms } from './state/useWatchTerms'
import { useSources } from './state/useSources'
import { useAdminToken } from './state/useAdminToken'
import { useActiveView } from './state/useActiveView'
import { viewHref } from './views'
import FlareAlert from './components/FlareAlert'
import ProbeCard from './components/ProbeCard'
import BeaconBoard from './components/BeaconBoard'
import WatchTermBoard from './components/WatchTermBoard'
import SourceBoard from './components/SourceBoard'
import AgentChat from './AgentChat'

export default function App() {
  const { probe } = useProbe()
  const sweep = useSweepSnapshot()
  const views = useBeaconViews(sweep.beacons, sweep.matchTags, sweep.audits)
  const { latestFlare, flareEvents } = useFlare()
  const terms = useWatchTerms()
  const sources = useSources()
  const { handleAdminToken } = useAdminToken()
  const view = useActiveView()

  return (
    <main className="compass">
      <aside className="compass__sidebar">
        <div className="compass__brand">
          <span className="compass__seal">罗</span>
          <span className="compass__brand-name">热点罗盘</span>
          <span className="compass__brand-sub">三国热点 Agent</span>
        </div>
        <div className="compass__nav-group">工作台</div>
        <nav className="compass__nav" aria-label="工作台导航">
          <a className="compass__nav-item" href={viewHref('chat')} aria-current={view === 'chat' ? 'page' : undefined}>
            对话
          </a>
          <a className="compass__nav-item" href={viewHref('flare')} aria-current={view === 'flare' ? 'page' : undefined}>
            烽火急报
          </a>
          <a className="compass__nav-item" href={viewHref('beacons')} aria-current={view === 'beacons' ? 'page' : undefined}>
            热点列表
          </a>
        </nav>
        <div className="compass__nav-group">治理</div>
        <nav className="compass__nav" aria-label="治理导航">
          <a className="compass__nav-item" href={viewHref('terms')} aria-current={view === 'terms' ? 'page' : undefined}>
            关键词
          </a>
          <a className="compass__nav-item" href={viewHref('sources')} aria-current={view === 'sources' ? 'page' : undefined}>
            信息源
          </a>
        </nav>
        <button className="compass__token" type="button" onClick={handleAdminToken}>
          访问口令
        </button>
      </aside>
      <div className="compass__content">
        <header className="compass__header" hidden={view === 'chat'}>
          <div className="compass__eyebrow">TREND COMPASS · 三国热点聚合</div>
          <h1 className="compass__title">热点罗盘</h1>
          <p className="compass__subtitle">多源热点聚合 · 作战沙盘</p>
        </header>
        <div className="compass__view" data-view="chat" hidden={view !== 'chat'}>
          <AgentChat />
        </div>
        <div className="compass__view" data-view="flare" hidden={view !== 'flare'}>
          <FlareAlert latestFlare={latestFlare} flareEvents={flareEvents} />
        </div>
        <div className="compass__view" data-view="beacons" hidden={view !== 'beacons'}>
          <ProbeCard probe={probe} />
          <BeaconBoard {...sweep} {...views} />
        </div>
        <div className="compass__view" data-view="terms" hidden={view !== 'terms'}>
          <WatchTermBoard {...terms} />
        </div>
        <div className="compass__view" data-view="sources" hidden={view !== 'sources'}>
          <SourceBoard {...sources} />
        </div>
      </div>
    </main>
  )
}
