// In-app notifications (the bell in the top bar), worked out from the cards this user can see:
//   mention   someone else wrote a comment that @mentions this user
//   comment   someone else commented on a card assigned to this user
//   assigned  a shared project's card was newly assigned to this user (state.assignedNew)
//   due       a card of this user is due today or tomorrow, or is overdue
// Nothing extra is stored on the server: comments, assignments and dates already sync. What this user has read
// is kept in state.notify (synced with their own data), so reading one on the phone clears it on the computer.

import type { AppState, Card, ID, Member } from './types'

export type NoticeKind = 'mention' | 'comment' | 'assigned' | 'due' | 'overdue'

export interface Notice {
  /** Stable id: the same event always gets the same id, so read state sticks. */
  id: string
  kind: NoticeKind
  cardId: ID
  /** Who caused it (comment author), when there is someone. */
  by?: ID
  /** One line, e.g. "Alice 在「登入流程」提到你". */
  text: string
  /** The comment itself, for mentions and comments. */
  detail?: string
  /** When it happened (ISO); due notices use the start of the due day. */
  at: string
}

export interface NotifyState {
  /** Comments before this moment never notify (so turning this on doesn't flood the bell with old ones). */
  since: string
  /** Ids of notices already read. */
  read: string[]
}

/** Who "me" is: every id that means this user (own name tag and account), and the names others write after @. */
export interface Me {
  ids: ID[]
  names: string[]
}

const MAX_READ = 500
const OVERDUE_DAYS = 7

/** Member ids mentioned in a comment: "@名字" for any member whose name appears right after an @. */
export function findMentions(text: string, members: Member[]): ID[] {
  const out: ID[] = []
  // Longest names first, so "@Ann Lee" isn't taken for "@Ann".
  const byLength = [...members].filter((m) => m.name.trim()).sort((a, b) => b.name.length - a.name.length)
  for (let i = text.indexOf('@'); i !== -1; i = text.indexOf('@', i + 1)) {
    const rest = text.slice(i + 1)
    const m = byLength.find((x) => rest.startsWith(x.name))
    if (m && !out.includes(m.id)) out.push(m.id)
  }
  return out
}

/** The "@partial" being typed at the end of a comment, or null. Used for the member picker. */
export function mentionQuery(text: string): string | null {
  const m = /(?:^|\s)@([^\s@]{0,20})$/.exec(text)
  return m ? m[1] : null
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function dayDiff(from: string, to: string): number {
  const [a, b] = [from, to].map((d) => {
    const [y, m, day] = d.split('-').map(Number)
    return Date.UTC(y, m - 1, day)
  })
  return Math.round((b - a) / 86400000)
}

function visibleCards(s: AppState): Card[] {
  const out: Card[] = []
  for (const b of Object.values(s.boards))
    for (const l of b.listIds)
      for (const id of s.lists[l]?.cardIds ?? []) {
        const c = s.cards[id]
        if (c && !c.archived) out.push(c)
      }
  return out
}

const isShared = (s: AppState, c: Card) => Object.values(s.boards).some((b) => b.projectId && b.listIds.includes(c.listId))

export function notices(s: AppState, me: Me, members: Member[], now = new Date()): Notice[] {
  const since = s.notify?.since ?? now.toISOString()
  const name = (id: ID) => members.find((m) => m.id === id)?.name ?? '有人'
  const mine = (ids: ID[]) => ids.some((id) => me.ids.includes(id))
  const today = ymd(now)
  const out: Notice[] = []
  for (const c of visibleCards(s)) {
    for (const cm of c.comments) {
      if (me.ids.includes(cm.memberId) || cm.createdAt < since) continue
      const mentioned = cm.mentions ? mine(cm.mentions) : me.names.some((n) => n && cm.text.includes('@' + n))
      if (mentioned) out.push({ id: 'm:' + cm.id, kind: 'mention', cardId: c.id, by: cm.memberId, text: `${name(cm.memberId)} 在「${c.title}」提到你`, detail: cm.text, at: cm.createdAt })
      else if (mine(c.memberIds))
        out.push({ id: 'c:' + cm.id, kind: 'comment', cardId: c.id, by: cm.memberId, text: `${name(cm.memberId)} 在你的卡片「${c.title}」留言`, detail: cm.text, at: cm.createdAt })
    }
    if (s.assignedNew?.includes(c.id) && !c.completed)
      out.push({ id: 'a:' + c.id, kind: 'assigned', cardId: c.id, text: `「${c.title}」指派給你了`, at: c.createdAt })
    // Due dates: cards assigned to this user, and on their own boards also cards with nobody on them.
    if (c.dueDate && !c.completed && (mine(c.memberIds) || (!c.memberIds.length && !isShared(s, c)))) {
      const d = dayDiff(today, c.dueDate)
      if (d === 0 || d === 1)
        out.push({ id: `d:${c.id}:${c.dueDate}`, kind: 'due', cardId: c.id, text: `「${c.title}」${d === 0 ? '今天' : '明天'}到期`, at: c.dueDate + 'T00:00:00' })
      else if (d < 0 && d >= -OVERDUE_DAYS)
        out.push({ id: `o:${c.id}:${c.dueDate}`, kind: 'overdue', cardId: c.id, text: `「${c.title}」已經逾期 ${-d} 天`, at: c.dueDate + 'T00:00:00' })
    }
  }
  // Newest first; due dates count as happening today, the most urgent (earliest due) first among them.
  const key = (n: Notice) => (n.kind === 'due' || n.kind === 'overdue' ? today + 'T00:00:00' : n.at)
  return out.sort((a, b) => {
    const [ka, kb] = [key(a), key(b)]
    if (ka !== kb) return ka < kb ? 1 : -1
    return a.at < b.at ? -1 : a.at > b.at ? 1 : 0
  })
}

export const unreadNotices = (s: AppState, list: Notice[]) => list.filter((n) => !s.notify?.read.includes(n.id))

/** Read state after marking these ids read; trimmed so it doesn't grow forever. */
export function markRead(n: NotifyState | undefined, ids: string[], now = new Date()): NotifyState {
  const read = [...(n?.read ?? []), ...ids.filter((id) => !n?.read.includes(id))]
  return { since: n?.since ?? now.toISOString(), read: read.slice(-MAX_READ) }
}
