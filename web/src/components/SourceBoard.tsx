import type { SourceConfig, SourceTestResult } from '../types'

export interface SourceBoardProps {
  sources: SourceConfig[]
  sourcesFailed: boolean
  testResults: Record<string, SourceTestResult>
  testingId: string | null
  handleToggle: (id: string) => void
  handleRemove: (id: string) => void
  handleTest: (id: string) => void
}

const KIND_LABELS: Record<SourceConfig['kind'], string> = {
  'html-list': 'HTML 列表',
  'json-api': 'JSON API',
}

export default function SourceBoard(props: SourceBoardProps) {
  const { sources, sourcesFailed, testResults, testingId, handleToggle, handleRemove, handleTest } = props

  return (
    <section className="source-board">
      <h2 className="source-board__title">信息源 · 采集清单</h2>
      {sourcesFailed && <p className="source-board__hint">信息源拉取失败</p>}
      {!sourcesFailed && sources.length === 0 && (
        <p className="source-board__hint">暂无信息源，去对话里说「把某个列表页加为信息源」试试</p>
      )}
      {sources.map((source) => {
        const result = testResults[source.id]
        return (
          <article
            key={source.id}
            className={`source-item${source.enabled ? '' : ' source-item--off'}`}
          >
            <div className="source-item__main">
              <span className="source-item__name">{source.name}</span>
              <span className="source-item__kind">{KIND_LABELS[source.kind] ?? source.kind}</span>
              <span className="source-item__state">{source.enabled ? '已启用' : '已停用'}</span>
            </div>
            <div className="source-item__meta">
              <span className="source-item__id">{source.id}</span>
              <span className="source-item__url">{source.url}</span>
            </div>
            <div className="source-item__actions">
              <button
                className="source-item__test"
                type="button"
                onClick={() => void handleTest(source.id)}
                disabled={testingId === source.id}
              >
                {testingId === source.id ? '试抓中…' : '试抓'}
              </button>
              <button
                className="source-item__toggle"
                type="button"
                onClick={() => void handleToggle(source.id)}
              >
                {source.enabled ? '停用' : '启用'}
              </button>
              <button
                className="source-item__remove"
                type="button"
                onClick={() => void handleRemove(source.id)}
              >
                删除
              </button>
            </div>
            {result && (
              <div className="source-item__result">
                {result.ok ? (
                  <>
                    <p className="source-item__result-ok">{`抓到 ${result.count} 条`}</p>
                    {result.sample.map((item, index) => (
                      <p key={index} className="source-item__sample">{item.title}</p>
                    ))}
                  </>
                ) : (
                  <>
                    <p className="source-item__result-fail">试抓未通过</p>
                    {result.reasons.map((reason, index) => (
                      <p key={index} className="source-item__reason">{reason}</p>
                    ))}
                  </>
                )}
              </div>
            )}
          </article>
        )
      })}
    </section>
  )
}
