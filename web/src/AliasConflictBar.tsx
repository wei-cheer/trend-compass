import type { ReactElement } from 'react'

export interface AliasConflictBarProps {
  aliasCount: number
  onConfirm: () => void
  onCancel: () => void
}

export default function AliasConflictBar(props: AliasConflictBarProps): ReactElement {
  const { aliasCount, onConfirm, onCancel } = props
  return (
    <div className="watchterm-board__conflict" role="status">
      <p className="watchterm-board__conflict-text">
        该关键词已存在，要把 {aliasCount} 个别名更新到它吗？
      </p>
      <div className="watchterm-board__conflict-actions">
        <button
          type="button"
          className="watchterm-board__conflict-confirm"
          onClick={onConfirm}
        >
          更新别名
        </button>
        <button
          type="button"
          className="watchterm-board__conflict-cancel"
          onClick={onCancel}
        >
          取消
        </button>
      </div>
    </div>
  )
}
