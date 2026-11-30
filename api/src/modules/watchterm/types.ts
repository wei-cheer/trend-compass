export type WatchCategory = 'official' | 'other-game' | 'outside'

export interface WatchTerm {
  id: string
  text: string
  category: WatchCategory
  isActive: boolean
  createdAt: string
  // 别名：参与匹配但 matchedTerms 仍返回 text；老数据没有该字段时读库补 []
  aliases: string[]
}
