// Board automation rules ("when … then …"), like Trello's built-in automation.
//
// Rules live on the board (Board.rules), so they sync with it and, on a shared project, are the same for every
// member. They run inside the reducer right after an action this user took, on the cards that action changed,
// so a rule fires once, on the device of whoever made the change; the result then syncs like any other edit.
// Changes that arrive from elsewhere (hydrate, calendar sync) don't run rules, or every device would run them again.

import type { AppState, Board, Card, ID } from './types'

export type RuleTrigger =
  /** A card is moved into this list (from another list). */
  | { kind: 'movedTo'; listId: ID }
  /** A new card is added to this list. */
  | { kind: 'added'; listId: ID }
  /** A card is marked done. */
  | { kind: 'completed' }
  /** A label is put on a card. */
  | { kind: 'labelAdded'; labelId: ID }
  /** The last open item of a card's checklist is checked. */
  | { kind: 'checklistDone' }

export type RuleAction =
  | { kind: 'complete' }
  | { kind: 'uncomplete' }
  | { kind: 'moveTo'; listId: ID; position: 'top' | 'bottom' }
  | { kind: 'addLabel'; labelId: ID }
  | { kind: 'removeLabel'; labelId: ID }
  | { kind: 'assign'; memberId: ID }
  | { kind: 'unassignAll' }
  /** Due date this many days from today (0 = today). */
  | { kind: 'setDue'; days: number }
  | { kind: 'clearDue' }
  | { kind: 'archive' }

export interface Rule {
  id: ID
  enabled: boolean
  trigger: RuleTrigger
  actions: RuleAction[]
}

/** The reducer steps rules use, passed in so this file doesn't import store.ts. */
export interface RuleSteps {
  updateCard: (s: AppState, cardId: ID, patch: Partial<Card>) => AppState
  moveCard: (s: AppState, cardId: ID, toListId: ID, toIndex: number) => AppState
  log: (s: AppState, boardId: ID, text: string) => AppState
  boardOfList: (s: AppState, listId: ID) => ID | undefined
  today: () => string
  addDays: (date: string, days: number) => string
}

/** Actions taken by the user that may fire rules. */
export const RULE_SOURCES = new Set(['addCard', 'updateCard', 'moveCard', 'ingestInbox'])

const allDone = (c: Card | undefined) => !!c && c.checklist.length > 0 && c.checklist.every((i) => i.done)

/** What happened to one card between two states, as the triggers it matches. */
export function eventsFor(prev: Card | undefined, next: Card): RuleTrigger[] {
  const out: RuleTrigger[] = []
  if (!prev) out.push({ kind: 'added', listId: next.listId })
  else if (prev.listId !== next.listId) out.push({ kind: 'movedTo', listId: next.listId })
  if (next.completed && !prev?.completed) out.push({ kind: 'completed' })
  for (const id of next.labelIds) if (!prev?.labelIds.includes(id)) out.push({ kind: 'labelAdded', labelId: id })
  if (allDone(next) && !allDone(prev)) out.push({ kind: 'checklistDone' })
  return out
}

export function matches(t: RuleTrigger, e: RuleTrigger): boolean {
  if (t.kind !== e.kind) return false
  switch (t.kind) {
    case 'movedTo':
    case 'added':
      return t.listId === (e as typeof t).listId
    case 'labelAdded':
      return t.labelId === (e as typeof t).labelId
    default:
      return true
  }
}

function applyAction(s: AppState, card: Card, a: RuleAction, steps: RuleSteps): AppState {
  switch (a.kind) {
    case 'complete':
      return card.completed ? s : steps.updateCard(s, card.id, { completed: true })
    case 'uncomplete':
      return card.completed ? steps.updateCard(s, card.id, { completed: false }) : s
    case 'moveTo':
      if (!s.lists[a.listId] || card.listId === a.listId) return s
      return steps.moveCard(s, card.id, a.listId, a.position === 'top' ? 0 : Infinity)
    case 'addLabel':
      return card.labelIds.includes(a.labelId) ? s : steps.updateCard(s, card.id, { labelIds: [...card.labelIds, a.labelId] })
    case 'removeLabel':
      return card.labelIds.includes(a.labelId) ? steps.updateCard(s, card.id, { labelIds: card.labelIds.filter((l) => l !== a.labelId) }) : s
    case 'assign':
      return card.memberIds.includes(a.memberId) ? s : steps.updateCard(s, card.id, { memberIds: [...card.memberIds, a.memberId] })
    case 'unassignAll':
      return card.memberIds.length ? steps.updateCard(s, card.id, { memberIds: [] }) : s
    case 'setDue':
      return steps.updateCard(s, card.id, { dueDate: steps.addDays(steps.today(), a.days) })
    case 'clearDue':
      return card.dueDate ? steps.updateCard(s, card.id, { dueDate: null }) : s
    case 'archive':
      return card.archived ? s : steps.updateCard(s, card.id, { archived: true })
  }
}

/** The board whose rules apply to a card: the board of the list it sits in. */
function ruleBoard(s: AppState, card: Card, steps: RuleSteps): Board | undefined {
  const id = steps.boardOfList(s, card.listId)
  return id ? s.boards[id] : undefined
}

/** How many rounds a chain of rules may run (a rule's change can fire another rule), so two rules can't loop. */
const MAX_ROUNDS = 4

/**
 * Runs the rules fired by the change from `prev` to `next`. Each rule fires at most once per card for one user
 * action, which also stops rules that undo each other from going back and forth.
 */
export function runRules(prev: AppState, next: AppState, steps: RuleSteps): AppState {
  const fired = new Set<string>()
  let before = prev
  let s = next
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const changed = Object.keys(s.cards).filter((id) => s.cards[id] !== before.cards[id])
    if (!changed.length) break
    const start = s
    for (const id of changed) {
      const card = s.cards[id]
      if (!card || card.archived) continue
      const board = ruleBoard(s, card, steps)
      const rules = board?.rules?.filter((r) => r.enabled)
      if (!board || !rules?.length) continue
      const events = eventsFor(before.cards[id], card)
      for (const rule of rules) {
        const key = rule.id + '/' + id
        if (fired.has(key) || !events.some((e) => matches(rule.trigger, e))) continue
        fired.add(key)
        for (const action of rule.actions) {
          const current = s.cards[id]
          if (!current) break
          s = applyAction(s, current, action, steps)
        }
        s = steps.log(s, board.id, `自動化：「${card.title}」${describeRule(rule, board, s.lists)}`)
      }
    }
    if (s === start) break
    before = start
  }
  return s
}

// ---- Wording, shared by the settings screen and the activity log ----

const listName = (_board: Board, lists: Record<ID, { title: string }> | undefined, id: ID) => lists?.[id]?.title ?? '某個清單'
const labelName = (board: Board, id: ID) => board.labels.find((l) => l.id === id)?.name || '標籤'

export function describeTrigger(t: RuleTrigger, board: Board, lists?: Record<ID, { title: string }>): string {
  switch (t.kind) {
    case 'movedTo':
      return `移到「${listName(board, lists, t.listId)}」時`
    case 'added':
      return `新增到「${listName(board, lists, t.listId)}」時`
    case 'completed':
      return '標記完成時'
    case 'labelAdded':
      return `加上「${labelName(board, t.labelId)}」標籤時`
    case 'checklistDone':
      return '待辦清單全部勾完時'
  }
}

export function describeAction(a: RuleAction, board: Board, lists?: Record<ID, { title: string }>, members?: { id: ID; name: string }[]): string {
  switch (a.kind) {
    case 'complete':
      return '標記完成'
    case 'uncomplete':
      return '改回未完成'
    case 'moveTo':
      return `移到「${listName(board, lists, a.listId)}」${a.position === 'top' ? '最上面' : '最下面'}`
    case 'addLabel':
      return `加上「${labelName(board, a.labelId)}」`
    case 'removeLabel':
      return `拿掉「${labelName(board, a.labelId)}」`
    case 'assign':
      return `指派給 ${members?.find((m) => m.id === a.memberId)?.name ?? '成員'}`
    case 'unassignAll':
      return '移除所有成員'
    case 'setDue':
      return a.days === 0 ? '到期日設為今天' : `到期日設為 ${a.days} 天後`
    case 'clearDue':
      return '清除到期日'
    case 'archive':
      return '封存'
  }
}

/** One line for the activity log; the settings screen shows trigger and actions with list names instead. */
function describeRule(rule: Rule, board: Board, lists: Record<ID, { title: string }>): string {
  return ' → ' + rule.actions.map((a) => describeAction(a, board, lists)).join('、')
}
