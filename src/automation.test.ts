// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runRules } from './automation.ts'
import type { Rule, RuleSteps } from './automation.ts'

// A tiny state with one board and three lists; the steps below stand in for the store's reducer.
type S = any
const card = (id: string, listId: string, extra = {}) => ({ id, listId, title: id, labelIds: [], memberIds: [], checklist: [], completed: false, archived: false, dueDate: null, ...extra })
function state(rules: Rule[], cards: any[]): S {
  const lists: any = { todo: { id: 'todo', title: '待辦', cardIds: [] }, doing: { id: 'doing', title: '進行中', cardIds: [] }, done: { id: 'done', title: '完成', cardIds: [] } }
  for (const c of cards) lists[c.listId].cardIds.push(c.id)
  return { boards: { b: { id: 'b', listIds: ['todo', 'doing', 'done'], labels: [{ id: 'urgent', name: '急', color: 'red' }], rules } }, lists, cards: Object.fromEntries(cards.map((c) => [c.id, c])), activity: [] }
}
const steps: RuleSteps = {
  updateCard: (s: S, id, patch) => ({ ...s, cards: { ...s.cards, [id]: { ...s.cards[id], ...patch } } }),
  moveCard: (s: S, id, to) => {
    const from = s.cards[id].listId
    const lists = { ...s.lists, [from]: { ...s.lists[from], cardIds: s.lists[from].cardIds.filter((c: string) => c !== id) }, [to]: { ...s.lists[to], cardIds: [...s.lists[to].cardIds, id] } }
    return { ...s, lists, cards: { ...s.cards, [id]: { ...s.cards[id], listId: to } } }
  },
  log: (s: S, boardId, text) => ({ ...s, activity: [{ boardId, text }, ...s.activity] }),
  boardOfList: () => 'b',
  today: () => '2026-12-10',
  addDays: (d, n) => `${d}+${n}`,
}
const move = (s: S, id: string, to: string) => steps.moveCard(s, id, to, Infinity)

test('moving a card into 完成 marks it done', () => {
  const rule: Rule = { id: 'r', enabled: true, trigger: { kind: 'movedTo', listId: 'done' }, actions: [{ kind: 'complete' }] }
  const before = state([rule], [card('a', 'doing')])
  const after = runRules(before, move(before, 'a', 'done'), steps)
  assert.equal(after.cards.a.completed, true)
  assert.match(after.activity[0].text, /自動化/)
})

test('a disabled rule does nothing', () => {
  const rule: Rule = { id: 'r', enabled: false, trigger: { kind: 'movedTo', listId: 'done' }, actions: [{ kind: 'complete' }] }
  const before = state([rule], [card('a', 'doing')])
  const moved = move(before, 'a', 'done')
  assert.equal(runRules(before, moved, steps), moved)
})

test('rules chain: completing moves the card, and the move adds a label', () => {
  const rules: Rule[] = [
    { id: 'r1', enabled: true, trigger: { kind: 'completed' }, actions: [{ kind: 'moveTo', listId: 'done', position: 'bottom' }] },
    { id: 'r2', enabled: true, trigger: { kind: 'movedTo', listId: 'done' }, actions: [{ kind: 'removeLabel', labelId: 'urgent' }, { kind: 'setDue', days: 0 }] },
  ]
  const before = state(rules, [card('a', 'doing', { labelIds: ['urgent'] })])
  const after = runRules(before, steps.updateCard(before, 'a', { completed: true }), steps)
  assert.equal(after.cards.a.listId, 'done')
  assert.deepEqual(after.cards.a.labelIds, [])
  assert.equal(after.cards.a.dueDate, '2026-12-10+0')
})

test('two rules that undo each other stop instead of looping', () => {
  const rules: Rule[] = [
    { id: 'r1', enabled: true, trigger: { kind: 'movedTo', listId: 'done' }, actions: [{ kind: 'moveTo', listId: 'todo', position: 'top' }] },
    { id: 'r2', enabled: true, trigger: { kind: 'movedTo', listId: 'todo' }, actions: [{ kind: 'moveTo', listId: 'done', position: 'top' }] },
  ]
  const before = state(rules, [card('a', 'doing')])
  const after = runRules(before, move(before, 'a', 'done'), steps)
  assert.ok(['todo', 'done'].includes(after.cards.a.listId))
})

test('a new card in a list and a checked-off checklist fire their rules', () => {
  const rules: Rule[] = [
    { id: 'r1', enabled: true, trigger: { kind: 'added', listId: 'todo' }, actions: [{ kind: 'assign', memberId: 'me' }] },
    { id: 'r2', enabled: true, trigger: { kind: 'checklistDone' }, actions: [{ kind: 'complete' }] },
  ]
  const before = state(rules, [card('b', 'doing', { checklist: [{ id: 'i', text: 'x', done: false }] })])
  const withNew = { ...before, cards: { ...before.cards, a: card('a', 'todo') }, lists: { ...before.lists, todo: { ...before.lists.todo, cardIds: ['a'] } } }
  assert.deepEqual(runRules(before, withNew, steps).cards.a.memberIds, ['me'])
  const checked = steps.updateCard(before, 'b', { checklist: [{ id: 'i', text: 'x', done: true }] })
  assert.equal(runRules(before, checked, steps).cards.b.completed, true)
})
