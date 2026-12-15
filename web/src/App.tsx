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

export default function App() {
  const { probe } = useProbe()
  const sweep = useSweepSnapshot()
  const views = useBeaconViews(sweep.beacons, sweep.matchTags, sweep.audits)
  const { latestFlare, flareEvents } = useFlare()
  const terms = useWatchTerms()
  const { handleAdminToken } = useAdminToken()

  return (
    <main className="compass">
      <header className="compass__header">
        <h1 className="compass__title">热点罗盘</h1>
        <p className="compass__subtitle">多源热点聚合 · 作战沙盘</p>
        <button className="compass__token" type="button" onClick={handleAdminToken}>
          访问口令
        </button>
      </header>
      <FlareAlert latestFlare={latestFlare} flareEvents={flareEvents} />
      <ProbeCard probe={probe} />
      <BeaconBoard {...sweep} {...views} />
      <WatchTermBoard {...terms} />
    </main>
  )
}
