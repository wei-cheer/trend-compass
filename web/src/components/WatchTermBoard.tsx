import type { Dispatch, FormEvent, ReactElement, SetStateAction } from 'react'
import AliasConflictBar from '../AliasConflictBar'
import { mergeAliases } from '../watchterm-save'
import { CATEGORY_LABELS } from '../constants'
import type { WatchCategory, WatchTerm } from '../types'

export interface WatchTermBoardProps {
  terms: WatchTerm[]
  termsFailed: boolean
  newText: string
  newAliases: string
  newCategory: WatchCategory
  formError: string
  expanding: boolean
  expandError: string
  conflictTermId: string | null
  handleAdd: (event: FormEvent<HTMLFormElement>) => Promise<void>
  handleCancelConflict: () => void
  handleUpdateAliases: () => Promise<void>
  handleToggle: (id: string) => Promise<void>
  handleRemove: (id: string) => Promise<void>
  handleExpand: () => Promise<void>
  setNewText: Dispatch<SetStateAction<string>>
  setNewAliases: Dispatch<SetStateAction<string>>
  setNewCategory: Dispatch<SetStateAction<WatchCategory>>
}

export default function WatchTermBoard(props: WatchTermBoardProps): ReactElement {
  const {
    terms,
    termsFailed,
    newText,
    newAliases,
    newCategory,
    formError,
    expanding,
    expandError,
    conflictTermId,
    handleAdd,
    handleCancelConflict,
    handleUpdateAliases,
    handleToggle,
    handleRemove,
    handleExpand,
    setNewText,
    setNewAliases,
    setNewCategory,
  } = props
  return (
    <section className="watchterm-board">
      <h2 className="watchterm-board__title">关键词 · 监控清单</h2>
      <form className="watchterm-form" onSubmit={handleAdd}>
        <input
          className="watchterm-form__input"
          type="text"
          value={newText}
          placeholder="输入要盯的关键词"
          onChange={(event) => setNewText(event.target.value)}
        />
        <input
          className="watchterm-form__aliases"
          type="text"
          value={newAliases}
          placeholder="别名（可选，逗号分隔）"
          onChange={(event) => setNewAliases(event.target.value)}
        />
        {/* Step 19: AI 生成别名按钮 —— type="button" 防 form submit */}
        <button
          type="button"
          className="watchterm-form__expand"
          onClick={() => void handleExpand()}
          disabled={expanding}
        >
          {expanding ? '生成中…' : 'AI 生成别名'}
        </button>
        <select
          className="watchterm-form__select"
          value={newCategory}
          onChange={(event) => setNewCategory(event.target.value as WatchCategory)}
        >
          <option value="official">官方更新</option>
          <option value="other-game">其他游戏</option>
          <option value="outside">圈外热点</option>
        </select>
        <button className="watchterm-form__submit" type="submit">
          添加
        </button>
      </form>
      {formError && <p className="watchterm-board__error">{formError}</p>}
      {/* Step 20: 冲突处理条 —— 与 formError 互斥 */}
      {conflictTermId && (() => {
        const conflictTerm = terms.find((t) => t.id === conflictTermId)
        // 与 handleUpdateAliases 里 PATCH 的 aliases 同源，保证"显示几个"就是"写入几个"
        const merged = mergeAliases(conflictTerm?.aliases ?? [], newAliases)
        return (
          <AliasConflictBar
            aliasCount={merged.length}
            onConfirm={() => void handleUpdateAliases()}
            onCancel={handleCancelConflict}
          />
        )
      })()}
      {expandError && <p className="watchterm-board__error">{expandError}</p>}
      {termsFailed && <p className="beacon-board__hint">关键词拉取失败</p>}
      {!termsFailed && terms.length === 0 && (
        <p className="beacon-board__hint">暂无关键词，先添加一个吧</p>
      )}
      {terms.map((term) => (
        <article key={term.id} className={`watchterm-item${term.isActive ? '' : ' watchterm-item--off'}`}>
          <div className="watchterm-item__main">
            <span className="watchterm-item__text">{term.text}</span>
            {term.aliases && term.aliases.length > 0 && (
              <span className="watchterm-item__aliases">别名：{term.aliases.join('、')}</span>
            )}
            <span className="watchterm-item__category">{CATEGORY_LABELS[term.category]}</span>
          </div>
          <div className="watchterm-item__actions">
            <button
              className="watchterm-item__toggle"
              type="button"
              onClick={() => void handleToggle(term.id)}
            >
              {term.isActive ? '停用' : '启用'}
            </button>
            <button
              className="watchterm-item__remove"
              type="button"
              onClick={() => void handleRemove(term.id)}
            >
              删除
            </button>
          </div>
        </article>
      ))}
    </section>
  )
}
