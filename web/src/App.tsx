import { useProbe } from './state/useProbe'
import { useSweepSnapshot } from './state/useSweepSnapshot'
import { useBeaconViews } from './state/useBeaconViews'
import { useFlare } from './state/useFlare'
import { useWatchTerms } from './state/useWatchTerms'
import { useAdminToken } from './state/useAdminToken'
import FlareAlert from './components/FlareAlert'
import ProbeCard from './components/ProbeCard'
import BeaconBoard from './components/BeaconBoard'
import WatchTermBoard from './components/WatchTermBoard'
import AgentChat from './AgentChat'

export default function App() {
  const { probe } = useProbe()
  const sweep = useSweepSnapshot()
  const views = useBeaconViews(sweep.beacons, sweep.matchTags, sweep.audits)
  const { latestFlare, flareEvents } = useFlare()
  const terms = useWatchTerms()
  const { handleAdminToken } = useAdminToken()

  return (
    <main className="compass">
      <aside className="compass__sidebar">
        <div className="compass__brand">
          <span className="compass__seal">罗</span>
          <span className="compass__brand-name">热点罗盘</span>
          <span className="compass__brand-sub">三国热点 Agent</span>
        </div>
        <div className="compass__nav-group">工作台</div>
        <nav className="compass__nav" aria-label="板块导航">
          <a className="compass__nav-item" href="#section-flare">
            烽火急报
          </a>
          <a className="compass__nav-item" href="#section-beacons">
            热点列表
          </a>
          <a className="compass__nav-item" href="#section-terms">
            关键词
          </a>
          <a className="compass__nav-item" href="#section-agent">
            Agent 对话
          </a>
        </nav>
        <button className="compass__token" type="button" onClick={handleAdminToken}>
          访问口令
        </button>
      </aside>
      <div className="compass__content">
        <header className="compass__header">
          <div className="compass__eyebrow">TREND COMPASS · 三国热点聚合</div>
          <h1 className="compass__title">热点罗盘</h1>
          <p className="compass__subtitle">多源热点聚合 · 作战沙盘</p>
        </header>
        <div className="compass__section" id="section-flare">
          <FlareAlert latestFlare={latestFlare} flareEvents={flareEvents} />
        </div>
        <div className="compass__section" id="section-probe">
          <ProbeCard probe={probe} />
        </div>
        <div className="compass__section" id="section-beacons">
          <BeaconBoard {...sweep} {...views} />
        </div>
        <div className="compass__section" id="section-terms">
          <WatchTermBoard {...terms} />
        </div>
        <div className="compass__section" id="section-agent">
          <AgentChat />
        </div>
      </div>
    </main>
  )
}
