// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findMentions, markRead, mentionQuery, notices } from './notifications.ts'

const members = [
  { id: 'me', name: 'Ann Lee', color: '' },
  { id: 'ann', name: 'Ann', color: '' },
  { id: 'bob', name: 'Bob', color: '' },
]
const me = { ids: ['me'], names: ['Ann Lee'] }
const now = new Date('2026-12-10T12:00:00')
const card = (id: string, extra = {}) => ({ id, listId: 'l', title: id, memberIds: [], comments: [], labelIds: [], checklist: [], completed: false, archived: false, dueDate: null, ...extra })
const state = (cards: any[], extra = {}): any => ({
  boards: { b: { id: 'b', listIds: ['l'] } },
  lists: { l: { id: 'l', cardIds: cards.map((c) => c.id) } },
  cards: Object.fromEntries(cards.map((c) => [c.id, c])),
  notify: { since: '2026-12-01T00:00:00Z', read: [] },
  ...extra,
})

test('the longest matching name wins, each member once', () => {
  assert.deepEqual(findMentions('@Ann Lee 和 @Bob，還有 @Ann Lee', members), ['me', 'bob'])
  assert.deepEqual(findMentions('@Ann 你好', members), ['ann'])
  assert.deepEqual(findMentions('email a@b.com', members), [])
})

test('the @ being typed is picked up only at the end', () => {
  assert.equal(mentionQuery('請 @Bo'), 'Bo')
  assert.equal(mentionQuery('@'), '')
  assert.equal(mentionQuery('@Bob 好'), null)
})

test('mentions, comments on my cards and due dates notify; my own comments and old ones do not', () => {
  const s = state([
    card('a', { comments: [{ id: 'c1', memberId: 'bob', text: '@Ann Lee 看一下', createdAt: '2026-12-09T10:00:00Z', mentions: ['me'] }] }),
    card('b', { memberIds: ['me'], comments: [{ id: 'c2', memberId: 'bob', text: '好了', createdAt: '2026-12-09T11:00:00Z' }, { id: 'c3', memberId: 'me', text: '收到', createdAt: '2026-12-09T12:00:00Z' }] }),
    card('c', { comments: [{ id: 'c4', memberId: 'bob', text: '@Ann Lee 舊的', createdAt: '2026-11-01T00:00:00Z', mentions: ['me'] }] }),
    card('d', { dueDate: '2026-12-10' }),
    card('e', { dueDate: '2026-12-07', memberIds: ['me'] }),
    card('f', { dueDate: '2026-12-11', memberIds: ['bob'] }),
  ])
  const kinds = notices(s, me, members, now).map((n) => `${n.kind}:${n.cardId}`)
  assert.deepEqual(kinds.sort(), ['comment:b', 'due:d', 'mention:a', 'overdue:e'])
})

test('read notices stay read and the list is trimmed', () => {
  let n = markRead(undefined, ['x'], now)
  n = markRead(n, ['x', 'y'])
  assert.deepEqual(n.read, ['x', 'y'])
  for (let i = 0; i < 600; i++) n = markRead(n, ['k' + i])
  assert.equal(n.read.length, 500)
})
