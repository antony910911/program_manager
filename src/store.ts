import { useEffect, useReducer } from 'react'
import type { AppState, Board, BoardBackground, Card, CustomField, CustomFieldType, ExtensionKind, Extensions, Filter, ID, List, Member, PetState, Theme, TrashItem } from './types'
import { defaultExtensions } from './extensions'
import { RULE_SOURCES, runRules } from './automation'
import { markRead } from './notifications'
import type { Rule, RuleSteps } from './automation'
import { checkUnlocks, gain as petGain, visit as petVisit } from './alien/pet'
import { BACKGROUND_PRESETS, COVER_COLORS, defaultBackground, defaultTheme } from './theme'

const STORAGE_KEY = 'program-manager:v1'

export const uid = () => Math.random().toString(36).slice(2, 10)
/** Format a Date as local YYYY-MM-DD (toISOString would shift by the UTC offset). */
export function ymd(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const parseYmd = (date: string) => new Date(date + 'T00:00:00')
export const today = () => ymd(new Date())

export function addDays(date: string, days: number): string {
  const d = parseYmd(date)
  d.setDate(d.getDate() + days)
  return ymd(d)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000)
}

export const LABEL_COLORS = ['#61bd4f', '#f2d600', '#ff9f1a', '#eb5a46', '#c377e0', '#0079bf', '#00c2e0', '#ff78cb']
export const BOARD_COLORS = ['#0079bf', '#d29034', '#519839', '#b04632', '#89609e', '#cd5a91', '#4bbf6b', '#00aecc']

/** Initial top lists of split mode; like every list they can be renamed, added or removed. */
export const FOCUS_LISTS: { title: string; color: string }[] = [
  { title: '待辦', color: '#fbbf24' },
  { title: '進行中', color: '#60a5fa' },
  { title: '急件', color: '#f87171' },
]

/** List templates offered when creating a board. */
export const BOARD_TEMPLATES: { name: string; lists: string[] }[] = [
  { name: '空白（自己新增清單）', lists: [] },
  { name: '年度專案（每個專案一個清單）', lists: ['專案 A', '專案 B', '專案 C'] },
  { name: '待辦／進行中／完成', lists: ['待辦', '進行中', '完成'] },
]

function newList(title: string, color: string | null = null): List {
  return { id: uid(), title, cardIds: [], color }
}

function newFocusBoard(): { board: Board; lists: List[] } {
  const lists = FOCUS_LISTS.map((l) => newList(l.title, l.color))
  const board: Board = {
    id: uid(),
    title: '雙層模式',
    color: '#334155',
    background: { ...defaultBackground('#334155'), ...BACKGROUND_PRESETS[7].bg },
    listIds: lists.map((l) => l.id),
    labels: [
      { id: uid(), name: '重要', color: LABEL_COLORS[3] },
      { id: uid(), name: '等待回覆', color: LABEL_COLORS[1] },
      { id: uid(), name: '個人', color: LABEL_COLORS[5] },
    ],
    customFields: [],
  }
  return { board, lists }
}

function newCard(listId: ID, title: string, extra: Partial<Card> = {}): Card {
  return {
    id: uid(),
    listId,
    homeBoardId: null,
    homeListId: null,
    title,
    description: '',
    labelIds: [],
    memberIds: [],
    startDate: null,
    dueDate: null,
    completed: false,
    checklist: [],
    comments: [],
    customFields: {},
    cover: null,
    archived: false,
    createdAt: new Date().toISOString(),
    ...extra,
  }
}

function seed(): AppState {
  const t = today()
  const year = new Date().getFullYear()
  const members = [
    { id: 'm1', name: '我', color: '#0079bf' },
    { id: 'm2', name: 'Alice', color: '#eb5a46' },
    { id: 'm3', name: 'Bob', color: '#61bd4f' },
  ]
  const labels = [
    { id: 'l1', name: '設計', color: LABEL_COLORS[4] },
    { id: 'l2', name: '開發', color: LABEL_COLORS[0] },
    { id: 'l3', name: '待確認', color: LABEL_COLORS[1] },
    { id: 'l4', name: '高優先', color: LABEL_COLORS[3] },
  ]
  // A yearly board: one list per project.
  const lists: List[] = [
    newList('官網改版', '#a78bfa'),
    newList('行動 App', '#60a5fa'),
    newList('年度行銷活動', '#fb923c'),
    newList('內部系統升級', '#4ade80'),
  ]
  const [web, app, mkt, sys] = lists.map((l) => l.id)
  const focus = newFocusBoard()
  const [todo, doing, urgent] = focus.lists.map((l) => l.id)
  const cards: Card[] = [
    newCard(web, '首頁視覺提案', { cover: COVER_COLORS[4], labelIds: ['l1'], memberIds: ['m2'], startDate: t, dueDate: addDays(t, 5) }),
    newCard(web, '產品頁文案', { labelIds: ['l3'], startDate: addDays(t, 3), dueDate: addDays(t, 10) }),
    newCard(app, '登入流程重做', {
      labelIds: ['l2', 'l4'],
      memberIds: ['m1'],
      startDate: addDays(t, -4),
      dueDate: addDays(t, 2),
      description: '改成手機號碼 + 簡訊驗證碼登入。',
      checklist: [
        { id: uid(), text: '流程圖', done: true },
        { id: uid(), text: 'API 串接', done: false },
        { id: uid(), text: '測試', done: false },
      ],
    }),
    newCard(app, '推播通知設定頁', { labelIds: ['l1'], memberIds: ['m3'], startDate: addDays(t, 6), dueDate: addDays(t, 14) }),
    newCard(mkt, '春季活動企劃', { labelIds: ['l3'], memberIds: ['m1', 'm2'], startDate: addDays(t, -8), dueDate: addDays(t, 20) }),
    newCard(sys, '資料庫備份機制', {
      labelIds: ['l2'],
      memberIds: ['m3'],
      startDate: addDays(t, -14),
      dueDate: addDays(t, -9),
      completed: true,
    }),
    // Already pulled up into the split-mode lists.
    newCard(urgent, '客戶回報：App 無法登入', { cover: COVER_COLORS[3], labelIds: ['l4'], memberIds: ['m1'], dueDate: t }),
    newCard(doing, '活動主視覺確認', { labelIds: ['l1'], memberIds: ['m2'], dueDate: addDays(t, 2) }),
    newCard(todo, '整理本週會議記錄', { dueDate: addDays(t, 1) }),
  ]
  const boardId = uid()
  // The two pulled-up cards came from these projects; the meeting notes belong to none.
  const pulledFrom: (ID | undefined)[] = [app, mkt]
  const allLists = [...lists, ...focus.lists]
  cards.forEach((c, i) => {
    allLists.find((l) => l.id === c.listId)!.cardIds.push(c.id)
    const homeListId = lists.some((l) => l.id === c.listId) ? c.listId : pulledFrom[i - 6]
    if (homeListId) Object.assign(c, { homeBoardId: boardId, homeListId })
  })

  const board: Board = {
    id: boardId,
    title: `${year} 年度專案`,
    color: BOARD_COLORS[0],
    background: { ...defaultBackground(BOARD_COLORS[0]), ...BACKGROUND_PRESETS[1].bg },
    listIds: lists.map((l) => l.id),
    labels,
    customFields: [
      { id: 'cf1', name: '預算（萬）', type: 'number', options: [] },
      { id: 'cf2', name: '優先級', type: 'select', options: ['P0', 'P1', 'P2'] },
    ],
  }
  return {
    theme: defaultTheme,
    focusBoardId: focus.board.id,
    boards: { [board.id]: board, [focus.board.id]: focus.board },
    boardOrder: [board.id],
    lists: Object.fromEntries(allLists.map((l) => [l.id, l])),
    cards: Object.fromEntries(cards.map((c) => [c.id, c])),
    members,
    currentMemberId: 'm1',
    activity: [],
    trash: [],
    pet: newPet(),
    automation: { startToDoing: true, since: t },
  }
}

export function newPet(): PetState {
  return {
    alien: 'blip',
    xp: 0,
    energy: 60,
    energyAt: null,
    streak: 0,
    best: 0,
    lastDay: null,
    days: [],
    stats: { todosAdded: 0, todosDone: 0, notes: 0, events: 0, lists: 0 },
    unlocked: [],
    equipped: null,
    lastEvent: null,
  }
}

export type Action =
  | { type: 'addBoard'; title: string; background: BoardBackground; lists: string[] }
  | { type: 'setBoardBackground'; boardId: ID; patch: Partial<BoardBackground> }
  | { type: 'setTheme'; patch: Partial<Theme> }
  | { type: 'setTabs'; tabs: NonNullable<AppState['tabs']> }
  | { type: 'setViews'; views: NonNullable<AppState['views']> }
  | { type: 'setHome'; home: NonNullable<AppState['home']> }
  | { type: 'setExtension'; kind: ExtensionKind; patch: Partial<Extensions[ExtensionKind]> }
  | { type: 'addMember'; name: string; color: string }
  | { type: 'updateMember'; memberId: ID; patch: Partial<Member> }
  | { type: 'deleteMember'; memberId: ID }
  | { type: 'renameBoard'; boardId: ID; title: string }
  | { type: 'moveBoard'; boardId: ID; toIndex: number }
  | { type: 'setBoardHiddenInSplit'; boardId: ID; hidden: boolean }
  | { type: 'deleteBoard'; boardId: ID }
  | { type: 'addList'; boardId: ID; title: string }
  | { type: 'renameList'; listId: ID; title: string }
  | { type: 'setListColor'; listId: ID; color: string | null }
  | { type: 'deleteList'; boardId: ID; listId: ID }
  | { type: 'moveList'; listId: ID; toBoardId: ID; toIndex: number }
  /** `id` and `patch`: a card made from something else (a Grabit file), opened right after. */
  | { type: 'addCard'; listId: ID; title: string; id?: ID; patch?: Partial<Card> }
  | { type: 'updateCard'; cardId: ID; patch: Partial<Card> }
  | { type: 'moveCard'; cardId: ID; toListId: ID; toIndex: number }
  | { type: 'deleteCard'; cardId: ID }
  /** `memberId`: who wrote it, when not this app's own member (a shared project's account id). */
  | { type: 'addComment'; cardId: ID; text: string; memberId?: ID; mentions?: ID[] }
  | { type: 'readNotices'; ids: string[] }
  | { type: 'upsertLabel'; boardId: ID; label: { id?: ID; name: string; color: string } }
  | { type: 'deleteLabel'; boardId: ID; labelId: ID }
  | { type: 'addCustomField'; boardId: ID; name: string; fieldType: CustomFieldType; options: string[]; showOnCard?: boolean }
  | { type: 'updateCustomField'; boardId: ID; fieldId: ID; patch: Partial<Omit<CustomField, 'id'>> }
  | { type: 'deleteCustomField'; boardId: ID; fieldId: ID }
  | { type: 'setRules'; boardId: ID; rules: Rule[] }
  | { type: 'reset' }
  | { type: 'petVisit' }
  | { type: 'autoStart' }
  | { type: 'setAutomation'; startToDoing: boolean }
  | { type: 'setAlien'; alien: string }
  | { type: 'equip'; accessory: string | null }
  | { type: 'restoreTrash'; cardId: ID }
  /** Changes pulled from the connected calendars (see calendar.ts). */
  | { type: 'calendarApply'; changes: CalendarChange[] }
  /** Cards whose calendar write went through, with the fingerprint now on the calendar (null = removed). */
  | { type: 'calendarSynced'; hashes: Record<ID, string | null> }
  /** Delete one trashed card for good, or empty the trash when cardId is omitted. */
  | { type: 'purgeTrash'; cardId?: ID }
  /** Todos sent over from Beamup (see inbox.ts). */
  | { type: 'ingestInbox'; items: (InboxTodo | InboxEvent | InboxMail)[] }
  /** Replace everything with state loaded from the cloud. */
  | { type: 'hydrate'; state: AppState }
  /** A board became a shared project (supabase/shared.sql); its board and lists move there on the next save. */
  | { type: 'shareBoard'; boardId: ID; projectId: string }
  /** An old name tag handed over to a person's account: their cards are assigned to it, the tag is removed. */
  | { type: 'bindMember'; memberId: ID; toId: ID }
  /** Shows a shared card in a top list (only for this user), before `before` (null = at the end). */
  | { type: 'pinCard'; cardId: ID; listId: ID; before: ID | null }
  /** Takes a shared card off the top lists; it stays in its project. */
  | { type: 'unpinCard'; cardId: ID }
  /** Shared cards newly assigned to this user: shown in the top 待辦 list once. */
  | { type: 'seeAssigned'; cardIds: ID[] }
  /** The red dot of a newly assigned card was seen (the card was opened). */
  | { type: 'readAssigned'; cardId: ID }
  /** A shared project with only this user left becomes their own board again (ShareDialog deletes the project). */
  | { type: 'unshareBoard'; boardId: ID }

export function boardOfList(s: AppState, listId: ID): ID | undefined {
  return Object.keys(s.boards).find((b) => s.boards[b].listIds.includes(listId))
}

/** Shared project a list belongs to (null for this user's own lists). */
export function projectOfList(s: AppState, listId: ID): string | null {
  const b = boardOfList(s, listId)
  return (b ? s.boards[b]?.projectId : s.lists[listId]?.projectId) ?? null
}

/** Whether a card sits in a shared project's list. */
export const isSharedCard = (s: AppState, card: Card) => projectOfList(s, card.listId) !== null

/**
 * Shared projects this user may only look at (viewer role). Set from the project list (projects.ts); the
 * reducer then leaves those boards unchanged, as the database would refuse the save anyway.
 */
let readOnlyProjects = new Set<string>()
export function setReadOnlyProjects(ids: Iterable<string>) {
  readOnlyProjects = new Set(ids)
}
export const isReadOnlyBoard = (b: Board | undefined) => !!b?.projectId && readOnlyProjects.has(b.projectId)

/** The project a card belongs to (null for cards created directly in a focus list). */
function projectOf(s: AppState, listId: ID): ID | null {
  const b = boardOfList(s, listId)
  return b && b !== s.focusBoardId ? b : null
}

/** Board whose labels and custom fields apply to a card. */
export function cardBoard(s: AppState, card: Card): Board {
  return s.boards[card.homeBoardId ?? ''] ?? s.boards[boardOfList(s, card.listId) ?? ''] ?? s.boards[s.focusBoardId]
}

/**
 * Every card that is really on a list and not archived. Counts start from here, so a card left behind by a sync
 * (in `cards` but on no list) is never counted.
 */
export function liveCards(s: AppState): Card[] {
  const out: Card[] = []
  for (const l of Object.values(s.lists)) for (const id of l.cardIds) if (s.cards[id] && !s.cards[id].archived) out.push(s.cards[id])
  return out
}

/** The top list a shared card is pinned to, if any. */
export function pinnedIn(s: AppState, cardId: ID): ID | undefined {
  return s.boards[s.focusBoardId]?.listIds.find((l) => s.lists[l]?.pins?.some((p) => p.id === cardId))
}

/** `s` with the card taken off every top list it is pinned to. */
function unpin(s: AppState, cardId: ID): AppState {
  const from = pinnedIn(s, cardId)
  if (!from) return s
  const list = s.lists[from]
  return { ...s, lists: { ...s.lists, [from]: { ...list, pins: (list.pins ?? []).filter((p) => p.id !== cardId) } } }
}

/** Account id written on activity of shared boards (set by projects.ts once signed in). */
let actor: ID | null = null
/** This user's account id, once signed in to a site with shared projects. */
export const currentAccount = () => actor
export function setActivityActor(id: ID | null) {
  actor = id
}

function log(s: AppState, boardId: ID | undefined, text: string): AppState {
  if (!boardId) return s
  const by = s.boards[boardId]?.projectId && actor ? { by: actor } : {}
  const entry = { id: uid(), boardId, text, at: new Date().toISOString(), ...by }
  // Kept per place: this user's own boards, and each shared project (whose activity everyone in it shares),
  // so a busy personal day never pushes a project's history out.
  const counts = new Map<string, number>()
  const activity = [entry, ...s.activity].filter((a) => {
    const place = s.boards[a.boardId]?.projectId ?? ''
    const n = (counts.get(place) ?? 0) + 1
    counts.set(place, n)
    return n <= (place ? 100 : 200)
  })
  return { ...s, activity }
}

function baseReducer(s: AppState, a: Action): AppState {
  switch (a.type) {
    case 'addBoard': {
      const id = uid()
      const lists: List[] = a.lists.map((title) => newList(title))
      const board: Board = {
        id,
        title: a.title,
        color: a.background.color,
        background: a.background,
        listIds: lists.map((l) => l.id),
        labels: LABEL_COLORS.slice(0, 4).map((color) => ({ id: uid(), name: '', color })),
        customFields: [],
      }
      return {
        ...s,
        boards: { ...s.boards, [id]: board },
        boardOrder: [...s.boardOrder, id],
        lists: { ...s.lists, ...Object.fromEntries(lists.map((l) => [l.id, l])) },
      }
    }
    case 'setBoardBackground': {
      const board = s.boards[a.boardId]
      const background = { ...board.background, ...a.patch }
      return { ...s, boards: { ...s.boards, [a.boardId]: { ...board, background, color: background.color } } }
    }
    case 'setTheme':
      return { ...s, theme: { ...s.theme, ...a.patch } }
    case 'addMember':
      return { ...s, members: [...s.members, { id: uid(), name: a.name, color: a.color }] }
    case 'updateMember':
      return { ...s, members: s.members.map((m) => (m.id === a.memberId ? { ...m, ...a.patch } : m)) }
    case 'deleteMember': {
      if (a.memberId === s.currentMemberId) return s
      const cards = Object.fromEntries(
        Object.entries(s.cards).map(([id, c]) => [id, c.memberIds.includes(a.memberId) ? { ...c, memberIds: c.memberIds.filter((m) => m !== a.memberId) } : c]),
      )
      return { ...s, cards, members: s.members.filter((m) => m.id !== a.memberId) }
    }
    case 'renameBoard':
      return { ...s, boards: { ...s.boards, [a.boardId]: { ...s.boards[a.boardId], title: a.title } } }
    case 'moveBoard': {
      const rest = s.boardOrder.filter((b) => b !== a.boardId)
      if (rest.length === s.boardOrder.length) return s
      rest.splice(Math.max(0, Math.min(a.toIndex, rest.length)), 0, a.boardId)
      return { ...s, boardOrder: rest }
    }
    case 'setBoardHiddenInSplit': {
      const board = s.boards[a.boardId]
      if (!board) return s
      const next = { ...board, hiddenInSplit: a.hidden || undefined }
      if (!a.hidden) delete next.hiddenInSplit
      return { ...s, boards: { ...s.boards, [a.boardId]: next } }
    }
    case 'deleteBoard': {
      // A shared project is deleted (or left) through the project itself (ShareDialog), not here.
      if (a.boardId === s.focusBoardId || s.boards[a.boardId]?.projectId) return s
      const board = s.boards[a.boardId]
      const lists = { ...s.lists }
      const cards = { ...s.cards }
      // Cards of this project parked in the focus lists stay, detached from the project.
      for (const [id, c] of Object.entries(cards)) if (c.homeBoardId === a.boardId) cards[id] = { ...c, homeBoardId: null }
      const trashed: TrashItem[] = []
      for (const lid of board.listIds) {
        for (const cid of lists[lid].cardIds) {
          trashed.push(trashItem(cards[cid], lists[lid].title, board.title))
          delete cards[cid]
        }
        delete lists[lid]
      }
      const boards = { ...s.boards }
      delete boards[a.boardId]
      return {
        ...s,
        trash: [...trashed, ...s.trash],
        boards,
        lists,
        cards,
        boardOrder: s.boardOrder.filter((b) => b !== a.boardId),
        activity: s.activity.filter((e) => e.boardId !== a.boardId),
      }
    }
    case 'addList': {
      const list = newList(a.title)
      const board = s.boards[a.boardId]
      return log(
        {
          ...s,
          lists: { ...s.lists, [list.id]: list },
          boards: { ...s.boards, [a.boardId]: { ...board, listIds: [...board.listIds, list.id] } },
        },
        a.boardId,
        `新增清單「${a.title}」`,
      )
    }
    case 'renameList':
      return { ...s, lists: { ...s.lists, [a.listId]: { ...s.lists[a.listId], title: a.title } } }
    case 'setListColor':
      return { ...s, lists: { ...s.lists, [a.listId]: { ...s.lists[a.listId], color: a.color } } }
    case 'deleteList': {
      const board = s.boards[a.boardId]
      const lists = { ...s.lists }
      const cards = { ...s.cards }
      const title = lists[a.listId].title
      const trashed = lists[a.listId].cardIds.map((cid) => trashItem(cards[cid], title, board.title))
      for (const cid of lists[a.listId].cardIds) delete cards[cid]
      delete lists[a.listId]
      return log(
        {
          ...s,
          trash: [...trashed, ...s.trash],
          lists,
          cards,
          boards: { ...s.boards, [a.boardId]: { ...board, listIds: board.listIds.filter((l) => l !== a.listId) } },
        },
        a.boardId,
        `刪除清單「${title}」`,
      )
    }
    case 'moveList': {
      const list = s.lists[a.listId]
      const fromId = boardOfList(s, a.listId)
      if (!fromId) return s
      // Lists don't move between a shared project and this user's own boards (or another project).
      if ((s.boards[fromId].projectId ?? null) !== (s.boards[a.toBoardId]?.projectId ?? null)) return s
      const boards = { ...s.boards, [fromId]: { ...s.boards[fromId], listIds: s.boards[fromId].listIds.filter((l) => l !== a.listId) } }
      const to = boards[a.toBoardId]
      const ids = [...to.listIds]
      ids.splice(Math.min(a.toIndex, ids.length), 0, a.listId)
      boards[a.toBoardId] = { ...to, listIds: ids }
      if (fromId === a.toBoardId) return { ...s, boards }
      // Lists moved into a project make their cards part of it; lists moved up keep their cards' projects.
      const cards = { ...s.cards }
      if (a.toBoardId !== s.focusBoardId)
        for (const cid of list.cardIds) cards[cid] = { ...cards[cid], homeBoardId: a.toBoardId, homeListId: a.listId }
      return log({ ...s, boards, cards }, a.toBoardId, `將清單「${list.title}」從「${s.boards[fromId].title}」移入`)
    }
    case 'addCard': {
      const project = projectOf(s, a.listId)
      const card = newCard(a.listId, a.title, { ...a.patch, ...(a.id ? { id: a.id } : {}), homeBoardId: project, homeListId: project ? a.listId : null })
      const list = s.lists[a.listId]
      return log(
        {
          ...s,
          cards: { ...s.cards, [card.id]: card },
          lists: { ...s.lists, [a.listId]: { ...list, cardIds: [...list.cardIds, card.id] } },
        },
        boardOfList(s, a.listId),
        `新增卡片「${a.title}」到「${list.title}」`,
      )
    }
    case 'updateCard': {
      const card = s.cards[a.cardId]
      return { ...s, cards: { ...s.cards, [a.cardId]: { ...card, ...a.patch, ...completion(card, a.patch.completed) } } }
    }
    case 'moveCard': {
      const card = s.cards[a.cardId]
      // Shared cards stay in their project, so every member keeps seeing them (on top they are pinned instead,
      // see pinCard). An own card may go into a shared project: from then on it belongs to the project.
      const fromProject = projectOfList(s, card.listId)
      if (fromProject && fromProject !== projectOfList(s, a.toListId)) return s
      const from = s.lists[card.listId]
      const lists = { ...s.lists, [from.id]: { ...from, cardIds: from.cardIds.filter((c) => c !== a.cardId) } }
      const to = lists[a.toListId]
      const ids = [...to.cardIds]
      ids.splice(Math.min(a.toIndex, ids.length), 0, a.cardId)
      lists[a.toListId] = { ...to, cardIds: ids }
      const project = projectOf(s, a.toListId)
      const homeBoardId = project ?? card.homeBoardId
      const homeListId = project ? a.toListId : card.homeListId
      const next = { ...s, lists, cards: { ...s.cards, [a.cardId]: { ...card, listId: a.toListId, homeBoardId, homeListId } } }
      return from.id === a.toListId
        ? next
        : log(next, homeBoardId ?? s.focusBoardId, `將「${card.title}」從「${from.title}」移到「${to.title}」`)
    }
    case 'deleteCard': {
      const card = s.cards[a.cardId]
      const list = s.lists[card.listId]
      const cards = { ...s.cards }
      delete cards[a.cardId]
      const boardTitle = s.boards[card.homeBoardId ?? boardOfList(s, list.id) ?? '']?.title ?? ''
      return log(
        {
          ...s,
          cards,
          lists: { ...s.lists, [list.id]: { ...list, cardIds: list.cardIds.filter((c) => c !== a.cardId) } },
          trash: [trashItem(card, list.title, boardTitle), ...s.trash],
        },
        boardOfList(s, list.id),
        `刪除卡片「${card.title}」`,
      )
    }
    case 'addComment': {
      const card = s.cards[a.cardId]
      const comment = {
        id: uid(),
        memberId: a.memberId ?? s.currentMemberId,
        text: a.text,
        createdAt: new Date().toISOString(),
        ...(a.mentions?.length ? { mentions: a.mentions } : {}),
      }
      return { ...s, cards: { ...s.cards, [a.cardId]: { ...card, comments: [...card.comments, comment] } } }
    }
    case 'upsertLabel': {
      const board = s.boards[a.boardId]
      const { id, ...rest } = a.label
      const labels = id ? board.labels.map((l) => (l.id === id ? { ...l, ...rest } : l)) : [...board.labels, { id: uid(), ...rest }]
      return { ...s, boards: { ...s.boards, [a.boardId]: { ...board, labels } } }
    }
    case 'deleteLabel': {
      const board = s.boards[a.boardId]
      const cards = Object.fromEntries(
        Object.entries(s.cards).map(([id, c]) => [id, { ...c, labelIds: c.labelIds.filter((l) => l !== a.labelId) }]),
      )
      return {
        ...s,
        cards,
        boards: { ...s.boards, [a.boardId]: { ...board, labels: board.labels.filter((l) => l.id !== a.labelId) } },
      }
    }
    case 'addCustomField': {
      const board = s.boards[a.boardId]
      const field: CustomField = { id: uid(), name: a.name, type: a.fieldType, options: a.options, showOnCard: a.showOnCard ?? false }
      return { ...s, boards: { ...s.boards, [a.boardId]: { ...board, customFields: [...board.customFields, field] } } }
    }
    case 'readNotices':
      return { ...s, notify: markRead(s.notify, a.ids) }
    case 'setRules': {
      const board = s.boards[a.boardId]
      if (!board) return s
      return { ...s, boards: { ...s.boards, [a.boardId]: { ...board, rules: a.rules } } }
    }
    case 'updateCustomField': {
      const board = s.boards[a.boardId]
      if (!board) return s
      const customFields = board.customFields.map((f) => (f.id === a.fieldId ? { ...f, ...a.patch } : f))
      return { ...s, boards: { ...s.boards, [a.boardId]: { ...board, customFields } } }
    }
    case 'deleteCustomField': {
      const board = s.boards[a.boardId]
      return {
        ...s,
        boards: {
          ...s.boards,
          [a.boardId]: { ...board, customFields: board.customFields.filter((f) => f.id !== a.fieldId) },
        },
      }
    }
    case 'autoStart': {
      // Project cards whose start date has come move to the top 進行中 list, once per start date.
      const auto = s.automation
      if (!auto?.startToDoing) return s
      const t = today()
      const doing = s.boards[s.focusBoardId]?.listIds.find((id) => s.lists[id]?.title.trim() === '進行中')
      if (!doing) return s
      let next = s
      for (const board of Object.values(s.boards)) {
        if (board.id === s.focusBoardId) continue
        // Shared project cards stay in their project; the ones assigned to this user show up on top for them
        // (pinCard). Remembered here, per user, so the shared card itself isn't changed for everyone.
        if (board.projectId) {
          if (!actor) continue
          for (const lid of board.listIds)
            for (const cid of s.lists[lid]?.cardIds ?? []) {
              const c = s.cards[cid]
              if (!c || c.completed || c.archived || !c.startDate || c.startDate > t || c.startDate < auto.since) continue
              if (!c.memberIds.includes(actor) || next.sharedStarted?.[cid] === c.startDate) continue
              next = baseReducer(next, { type: 'pinCard', cardId: cid, listId: doing, before: null })
              next = { ...next, sharedStarted: { ...next.sharedStarted, [cid]: c.startDate } }
            }
          continue
        }
        for (const lid of board.listIds)
          for (const cid of s.lists[lid]?.cardIds ?? []) {
            const c = s.cards[cid]
            if (!c || c.completed || c.archived || !c.startDate || c.startDate > t || c.startDate < auto.since || c.autoStarted === c.startDate) continue
            next = baseReducer(next, { type: 'moveCard', cardId: cid, toListId: doing, toIndex: Infinity })
            next = { ...next, cards: { ...next.cards, [cid]: { ...next.cards[cid], autoStarted: c.startDate } } }
          }
      }
      return next
    }
    case 'setAutomation':
      // Turning it on counts start dates from today, so it doesn't pull up every card that started long ago.
      return { ...s, automation: { startToDoing: a.startToDoing, since: a.startToDoing ? today() : (s.automation?.since ?? today()) } }
    case 'setTabs':
      return { ...s, tabs: a.tabs }
    case 'setHome':
      return { ...s, home: a.home }
    case 'setViews':
      return { ...s, views: { ...a.views, hidden: a.views.hidden.filter((v) => v !== 'board') } }
    case 'setExtension': {
      const ext = s.extensions ?? defaultExtensions()
      return { ...s, extensions: { ...ext, [a.kind]: { ...ext[a.kind], ...a.patch } } }
    }
    case 'reset': {
      // Every card goes to the trash first, so a reset by mistake can be undone for TRASH_DAYS.
      // Shared projects belong to everyone in them and are kept as they are.
      const trashed: TrashItem[] = []
      for (const board of Object.values(s.boards)) {
        if (board.projectId) continue
        for (const lid of board.listIds)
          for (const cid of s.lists[lid]?.cardIds ?? []) {
            const card = s.cards[cid]
            if (card) trashed.push(trashItem(card, s.lists[lid].title, board.title))
          }
      }
      return keepShared(s, { ...seed(), theme: s.theme, pet: s.pet, automation: s.automation, extensions: s.extensions, trash: [...trashed, ...s.trash] })
    }
    case 'petVisit': {
      const pet = structuredClone(s.pet)
      const r = petVisit(pet)
      if (!r.firstToday) return s
      return { ...s, pet: { ...pet, lastEvent: rewardLine(r, r.streak > 1 ? `連續 ${r.streak} 天見面了！` : '今天也來看我了！') } }
    }
    case 'setAlien':
      return { ...s, pet: { ...s.pet, alien: a.alien } }
    case 'equip':
      return { ...s, pet: { ...s.pet, equipped: a.accessory } }
    case 'restoreTrash': {
      const item = s.trash.find((t) => t.card.id === a.cardId)
      if (!item) return s
      const rest = s.trash.filter((t) => t !== item)
      // Back to its list if that still exists, otherwise to the top 待辦 list.
      const listId = s.lists[item.card.listId] ? item.card.listId : inboxList(s, 'normal')
      if (!listId) return s
      // A shared project card that can't go back to its project becomes this user's own card.
      const home = item.card.homeBoardId ? s.boards[item.card.homeBoardId] : undefined
      const keepHome = !!home && (home.projectId ?? null) === projectOfList(s, listId)
      const card: Card = {
        ...item.card,
        listId,
        homeBoardId: keepHome ? item.card.homeBoardId : projectOf(s, listId),
        homeListId: keepHome && item.card.homeListId && s.lists[item.card.homeListId] ? item.card.homeListId : null,
      }
      const list = s.lists[listId]
      return log(
        {
          ...s,
          trash: rest,
          cards: { ...s.cards, [card.id]: card },
          lists: { ...s.lists, [listId]: { ...list, cardIds: [...list.cardIds, card.id] } },
        },
        boardOfList(s, listId),
        `從垃圾桶救回「${card.title}」到「${list.title}」`,
      )
    }
    case 'calendarApply':
      return a.changes.reduce(applyCalendarChange, s)
    case 'calendarSynced': {
      const cards = { ...s.cards }
      const sharedCalHash = { ...s.sharedCalHash }
      for (const [id, h] of Object.entries(a.hashes)) {
        if (cards[id] && isSharedCard(s, cards[id])) sharedCalHash[id] = h
        else if (cards[id]) cards[id] = { ...cards[id], calHash: h }
        // Gone from this user's view (left the project, card deleted by someone): its event was removed.
        else if (id in sharedCalHash) delete sharedCalHash[id]
      }
      const trash = s.trash.map((t) => (t.card.id in a.hashes && a.hashes[t.card.id] === null ? { ...t, card: { ...t.card, calHash: null } } : t))
      return { ...s, cards, trash, sharedCalHash }
    }
    case 'purgeTrash':
      return { ...s, trash: a.cardId ? s.trash.filter((t) => t.card.id !== a.cardId) : [] }
    case 'ingestInbox':
      return a.items.reduce(
        (acc: AppState, item) =>
          item?.type === 'mail'
            ? ingestMail(acc, item)
            : String(item?.type).startsWith('event.')
              ? ingestEvent(acc, item as InboxEvent)
              : ingestTodo(acc, item as InboxTodo),
        s,
      )
    case 'hydrate':
      return migrate(a.state)
    case 'bindMember': {
      if (a.memberId === s.currentMemberId || a.memberId === a.toId) return s
      // Cards of boards this user may only look at keep the tag (it is still shown, as long as it exists).
      const locked = new Set<ID>()
      for (const b of Object.values(s.boards)) if (isReadOnlyBoard(b)) for (const l of b.listIds) for (const c of s.lists[l]?.cardIds ?? []) locked.add(c)
      let kept = false
      const cards = { ...s.cards }
      for (const [id, c] of Object.entries(s.cards)) {
        if (!c.memberIds.includes(a.memberId)) continue
        if (locked.has(id)) {
          kept = true
          continue
        }
        const ids = c.memberIds.filter((m) => m !== a.memberId)
        cards[id] = { ...c, memberIds: ids.includes(a.toId) ? ids : [...ids, a.toId] }
      }
      const comments = (c: Card) => c.comments.some((x) => x.memberId === a.memberId)
      for (const [id, c] of Object.entries(cards))
        if (!locked.has(id) && comments(c)) cards[id] = { ...c, comments: c.comments.map((x) => (x.memberId === a.memberId ? { ...x, memberId: a.toId } : x)) }
      return { ...s, cards, members: kept ? s.members : s.members.filter((m) => m.id !== a.memberId) }
    }
    case 'pinCard': {
      const card = s.cards[a.cardId]
      const target = s.lists[a.listId]
      if (!card || !target || !isSharedCard(s, card) || !s.boards[s.focusBoardId]?.listIds.includes(a.listId)) return s
      const next = unpin(s, a.cardId)
      const list = next.lists[a.listId]
      const pins = [...(list.pins ?? [])]
      const at = a.before ? pins.findIndex((p) => p.id === a.before) : -1
      // Before another pinned card: keep its place in the order; otherwise anchored to the own card after it.
      const pin = { id: a.cardId, before: at >= 0 ? pins[at].before : a.before }
      if (at >= 0) pins.splice(at, 0, pin)
      else pins.push(pin)
      return { ...next, lists: { ...next.lists, [a.listId]: { ...list, pins } } }
    }
    case 'unpinCard':
      return unpin(s, a.cardId)
    case 'seeAssigned': {
      const seen = new Set(s.assignedSeen ?? [])
      const fresh = a.cardIds.filter((id) => !seen.has(id))
      if (!fresh.length) return s
      // The very first time (just updated to this version) they aren't news; afterwards each one gets a red dot.
      const news = s.assignedSeen ? fresh : []
      let next: AppState = { ...s, assignedSeen: [...(s.assignedSeen ?? []), ...fresh], assignedNew: [...(s.assignedNew ?? []), ...news] }
      const inbox = inboxList(s, 'normal')
      for (const id of fresh) if (inbox && !pinnedIn(next, id)) next = baseReducer(next, { type: 'pinCard', cardId: id, listId: inbox, before: null })
      return next
    }
    case 'unshareBoard': {
      const board = s.boards[a.boardId]
      if (!board?.projectId) return s
      const { projectId: _p, ...own } = board
      const lists = { ...s.lists }
      const cards = { ...s.cards }
      for (const l of board.listIds) {
        if (!lists[l]) continue
        const { projectId: _lp, ...list } = lists[l]
        lists[l] = list
        // Cards assigned to this user's account go back to their own "me".
        for (const c of list.cardIds)
          if (actor && cards[c]?.memberIds.includes(actor))
            cards[c] = { ...cards[c], memberIds: [...new Set(cards[c].memberIds.map((m) => (m === actor ? s.currentMemberId : m)))] }
      }
      // Pinned on top: now an own card, it simply moves up there.
      let next: AppState = { ...s, boards: { ...s.boards, [a.boardId]: own }, lists, cards }
      for (const fl of s.boards[s.focusBoardId].listIds)
        for (const p of s.lists[fl]?.pins ?? []) {
          const c = next.cards[p.id]
          if (!c || !board.listIds.includes(c.listId)) continue
          next = unpin(next, p.id)
          next = baseReducer(next, { type: 'moveCard', cardId: p.id, toListId: fl, toIndex: Infinity })
        }
      return log(next, a.boardId, `把「${board.title}」轉回個人看板`)
    }
    case 'readAssigned':
      return s.assignedNew?.includes(a.cardId) ? { ...s, assignedNew: s.assignedNew.filter((id) => id !== a.cardId) } : s
    case 'shareBoard': {
      const board = s.boards[a.boardId]
      if (!board || board.projectId || a.boardId === s.focusBoardId) return s
      // Its cards parked in the top lists go back to the project, where everyone can see them.
      let next: AppState = { ...s, boards: { ...s.boards, [a.boardId]: { ...board, projectId: a.projectId } } }
      for (const lid of s.boards[s.focusBoardId].listIds)
        for (const cid of s.lists[lid].cardIds) {
          const c = s.cards[cid]
          if (c?.homeBoardId !== a.boardId || !board.listIds.length) continue
          const to = c.homeListId && board.listIds.includes(c.homeListId) ? c.homeListId : board.listIds[0]
          const from = next.lists[lid]
          const target = next.lists[to]
          next = {
            ...next,
            lists: {
              ...next.lists,
              [lid]: { ...from, cardIds: from.cardIds.filter((x) => x !== cid) },
              [to]: { ...target, cardIds: [...target.cardIds, cid] },
            },
            cards: { ...next.cards, [cid]: { ...c, listId: to, homeListId: to } },
          }
        }
      return log(next, a.boardId, `把「${board.title}」轉成共用專案`)
    }
  }
}

/** `next` plus the shared projects of `prev` (their boards, lists and cards), for actions that replace everything. */
export function keepShared(prev: AppState, next: AppState): AppState {
  const shared = Object.values(prev.boards).filter((b) => b.projectId)
  if (!shared.length) return next
  const out = { ...next, boards: { ...next.boards }, lists: { ...next.lists }, cards: { ...next.cards } }
  // Shared boards that came along in `next` (e.g. inside an imported backup) are dropped first.
  for (const b of Object.values(next.boards))
    if (b.projectId) {
      delete out.boards[b.id]
      for (const l of b.listIds) {
        for (const c of next.lists[l]?.cardIds ?? []) delete out.cards[c]
        delete out.lists[l]
      }
    }
  for (const b of shared) {
    out.boards[b.id] = b
    for (const l of b.listIds) {
      if (!prev.lists[l]) continue
      out.lists[l] = prev.lists[l]
      for (const c of prev.lists[l].cardIds) if (prev.cards[c]) out.cards[c] = prev.cards[c]
    }
  }
  out.boardOrder = [...next.boardOrder.filter((id) => out.boards[id]), ...shared.map((b) => b.id).filter((id) => !next.boardOrder.includes(id))]
  return out
}

/** Whether an action changed a viewer-only shared board, its lists or its cards. */
function touchesReadOnly(prev: AppState, next: AppState): boolean {
  for (const b of Object.values(prev.boards)) {
    if (!isReadOnlyBoard(b)) continue
    if (next.boards[b.id] !== b) return true
    for (const l of b.listIds) {
      if (next.lists[l] !== prev.lists[l]) return true
      for (const c of prev.lists[l]?.cardIds ?? []) if (next.cards[c] !== prev.cards[c]) return true
    }
  }
  return false
}

export const TRASH_DAYS = 30

/** A change from a calendar, as the calendar function reports it. */
export type CalendarChange =
  | {
      type: 'upsert'
      cardId: ID
      isNew: boolean
      title: string
      description: string
      completed: boolean
      startDate: string | null
      dueDate: string
      time: string | null
    }
  | { type: 'delete'; cardId: ID }

/** What a card puts on the calendar (shared with the calendar function, which syncs while the app is closed). */
import { calendarHash } from '../supabase/functions/calendar/cardhash.ts'
import { mailCard } from '../supabase/functions/calendar/mail.ts'
import type { InboxMail } from '../supabase/functions/calendar/mail.ts'
export { calendarHash }

const CALENDAR_LIST = '行事曆'

function applyCalendarChange(s: AppState, ch: CalendarChange): AppState {
  const card = s.cards[ch.cardId]
  // A shared card on this user's calendar goes one way, from here to the calendar (it belongs to everyone in
  // the project): a change made there is written over again on the next sync.
  if (card && isSharedCard(s, card)) return { ...s, sharedCalHash: { ...s.sharedCalHash, [card.id]: null } }
  if (!card && s.sharedCalHash && ch.cardId in s.sharedCalHash) return s
  if (ch.type === 'delete') {
    if (!card) return s
    // Deleted on the calendar: into the trash, without deleting it on the calendar again.
    const next = baseReducer({ ...s, cards: { ...s.cards, [card.id]: { ...card, calHash: null } } }, { type: 'deleteCard', cardId: card.id })
    return { ...next, trash: next.trash.map((t) => (t.card.id === card.id ? { ...t, card: { ...t.card, calHash: null } } : t)) }
  }
  const fields = {
    title: ch.title,
    description: ch.description,
    startDate: ch.startDate,
    dueDate: ch.dueDate,
    completed: ch.completed,
    time: ch.time,
  }
  if (card) {
    const updated = { ...card, ...fields, ...completion(card, ch.completed) }
    return { ...s, cards: { ...s.cards, [card.id]: { ...updated, calHash: calendarHash(updated) } } }
  }
  // A card deleted here while its event was edited there stays deleted.
  if (s.trash.some((t) => t.card.id === ch.cardId)) return s
  const created = newCard('', ch.title, { ...fields, id: ch.cardId, completedAt: ch.completed ? today() : null })
  const added = addToCalendarList(s, created, `從行事曆收到「${ch.title}」`)
  // Already on the calendar: mark it as written so it isn't sent back.
  return { ...added, cards: { ...added.cards, [created.id]: { ...added.cards[created.id], calHash: calendarHash(added.cards[created.id]) } } }
}

/** Adds a card to the top 行事曆 list, creating that list the first time. */
function addToCalendarList(s: AppState, card: Card, activity: string): AppState {
  let next = s
  let listId = next.boards[next.focusBoardId].listIds.find((id) => next.lists[id].title === CALENDAR_LIST)
  if (!listId) {
    next = baseReducer(next, { type: 'addList', boardId: next.focusBoardId, title: CALENDAR_LIST })
    listId = next.boards[next.focusBoardId].listIds.at(-1)!
    next = { ...next, lists: { ...next.lists, [listId]: { ...next.lists[listId], color: '#a78bfa' } } }
  }
  const list = next.lists[listId]
  return log(
    {
      ...next,
      cards: { ...next.cards, [card.id]: { ...card, listId } },
      lists: { ...next.lists, [listId]: { ...list, cardIds: [...list.cardIds, card.id] } },
    },
    next.focusBoardId,
    activity,
  )
}

function trashItem(card: Card, listTitle: string, boardTitle: string): TrashItem {
  return { card, listTitle, boardTitle, deletedAt: new Date().toISOString() }
}

/** Records the day a card is checked off, and forgets it when unchecked. */
function completion(card: Card, completed: boolean | undefined): Partial<Card> {
  if (completed === undefined || completed === card.completed) return {}
  return { completedAt: completed ? today() : null }
}

export type { InboxMail }

/** A todo as Beamup sends it (see thought_task_entry js/sync/todo.js). */
export interface InboxTodo {
  type: 'todo.created' | 'todo.updated' | 'todo.deleted'
  id: string
  title: string
  note?: string
  due?: string | null
  priority?: 'low' | 'normal' | 'high'
  tags?: string[]
  done?: boolean
}

/** An event (行程) as Beamup sends it in Mothership mode: instants in ISO, end exclusive for all-day ones. */
export interface InboxEvent {
  type: 'event.created' | 'event.updated' | 'event.deleted'
  id: string
  title: string
  notes?: string
  allDay?: boolean
  start?: string
  end?: string
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const hhmm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`

/** A Beamup event becomes a card in the 行事曆 list, carrying its time; calendar sync puts it on the calendar. */
function ingestEvent(s: AppState, e: InboxEvent): AppState {
  if (!e || typeof e.id !== 'string') return s
  const sourceId = 'ev:' + e.id
  const existing = Object.values(s.cards).find((c) => c.sourceId === sourceId)
  if (e.type === 'event.deleted') return existing ? baseReducer(s, { type: 'deleteCard', cardId: existing.id }) : s
  const start = new Date(e.start ?? '')
  let end = new Date(e.end ?? '')
  if (typeof e.title !== 'string' || isNaN(start.getTime())) return s
  if (isNaN(end.getTime()) || end < start) end = start
  // All-day events end at midnight after their last day; timed ones may end exactly at midnight too.
  const last = new Date(Math.max(start.getTime(), end.getTime() - (e.allDay ? 86400000 : 1)))
  const first = ymd(start)
  const due = ymd(last)
  const fields: Partial<Card> = {
    title: e.title,
    description: (e.notes ?? '').trim(),
    startDate: first !== due ? first : null,
    dueDate: due,
    time: e.allDay ? null : `${hhmm(start)}–${hhmm(end)}`,
  }
  if (existing) return { ...s, cards: { ...s.cards, [existing.id]: { ...existing, ...fields, archived: false } } }
  return addToCalendarList(s, newCard('', e.title, { ...fields, sourceId }), `從 Beamup 收到行程「${e.title}」`)
}

/** The split-mode list a Beamup todo lands in: 急件 for high priority, otherwise 待辦 (or the first top list). */
function inboxList(s: AppState, priority: InboxTodo['priority']): ID {
  const ids = s.boards[s.focusBoardId].listIds
  const named = (t: string) => ids.find((id) => s.lists[id].title.trim() === t)
  return (priority === 'high' ? named('急件') : undefined) ?? named('待辦') ?? ids[0]
}

function ingestTodo(s: AppState, t: InboxTodo): AppState {
  if (!t || typeof t.id !== 'string' || typeof t.title !== 'string') return s
  const existing = Object.values(s.cards).find((c) => c.sourceId === t.id)
  const description = [t.note?.trim(), t.tags?.length ? t.tags.map((x) => '#' + x).join(' ') : '']
    .filter(Boolean)
    .join('\n\n')
  const due = typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : null
  if (existing) {
    // Deleting in Beamup archives the card rather than removing it: it may have been worked on here.
    const patch: Partial<Card> =
      t.type === 'todo.deleted'
        ? { archived: true }
        : { title: t.title, description, dueDate: due, completed: !!t.done, archived: false, ...completion(existing, !!t.done) }
    return { ...s, cards: { ...s.cards, [existing.id]: { ...existing, ...patch } } }
  }
  if (t.type === 'todo.deleted') return s
  let next = s
  if (!s.boards[s.focusBoardId].listIds.length) next = baseReducer(s, { type: 'addList', boardId: s.focusBoardId, title: '待辦' })
  const listId = inboxList(next, t.priority)
  const list = next.lists[listId]
  const card = newCard(listId, t.title, { description, dueDate: due, completed: !!t.done, completedAt: t.done ? today() : null, sourceId: t.id })
  return log(
    {
      ...next,
      cards: { ...next.cards, [card.id]: card },
      lists: { ...next.lists, [listId]: { ...list, cardIds: [...list.cardIds, card.id] } },
    },
    next.focusBoardId,
    `從 Beamup 收到「${t.title}」`,
  )
}

/** An e-mail from the Outlook flow (supabase/mail.sql) becomes a card in a top list, once. */
function ingestMail(s: AppState, t: InboxMail): AppState {
  const mail = mailCard(t, (iso) => {
    const d = new Date(iso)
    return `${ymd(d)} ${hhmm(d)}`
  })
  if (!mail) return s
  if (Object.values(s.cards).some((c) => c.mailId === mail.mailId) || s.trash.some((i) => i.card.mailId === mail.mailId)) return s
  const named = (st: AppState) => st.boards[st.focusBoardId].listIds.find((id) => st.lists[id].title.trim() === mail.list)
  let next = s
  if (!named(next)) next = baseReducer(next, { type: 'addList', boardId: next.focusBoardId, title: mail.list })
  const listId = named(next)
  if (!listId) return s
  const list = next.lists[listId]
  const card = newCard(listId, mail.title, { description: mail.description, dueDate: mail.dueDate, mailId: mail.mailId })
  return log(
    {
      ...next,
      cards: { ...next.cards, [card.id]: card },
      lists: { ...next.lists, [listId]: { ...list, cardIds: [...list.cardIds, card.id] } },
    },
    next.focusBoardId,
    `從 Outlook 收到信「${mail.title}」`,
  )
}

/** Fill in fields added after data was first saved. */
type PetKind = 'todo.add' | 'todo.done' | 'note.add' | 'event.add' | 'list.add'

/** Which care reward (if any) an action earns the alien, and what it says about it. */
function rewardFor(prev: AppState, next: AppState, a: Action): { kind: PetKind; text: string; count?: number } | null {
  switch (a.type) {
    case 'addCard':
      return { kind: 'todo.add', text: `收到新卡片「${a.title}」` }
    case 'addComment':
      return { kind: 'note.add', text: '謝謝你的留言～' }
    case 'addList':
      return { kind: 'list.add', text: `新清單「${a.title}」！` }
    case 'ingestInbox': {
      const mails = a.items.filter((t) => t?.type === 'mail').length
      if (mails && next.cards !== prev.cards)
        return { kind: 'todo.add', text: mails > 1 ? `Outlook 送來 ${mails} 封信！` : '收到 Outlook 的信！', count: mails }
      const n = a.items.filter((t) => t?.type === 'todo.created').length
      if (n) return { kind: 'todo.add', text: n > 1 ? `Beamup 送來 ${n} 件待辦！` : '收到 Beamup 的待辦！', count: n }
      return a.items.some((t) => t?.type === 'event.created') ? { kind: 'event.add', text: '收到 Beamup 的行程！' } : null
    }
    case 'updateCard': {
      const before = prev.cards[a.cardId]
      const after = next.cards[a.cardId]
      if (!before || !after) return null
      if (after.completed && !before.completed) return { kind: 'todo.done', text: `完成「${after.title}」了！` }
      const done = (c: Card) => c.checklist.filter((i) => i.done).length
      if (done(after) > done(before)) return { kind: 'todo.done', text: '又勾掉一項，好棒！' }
      if (after.dueDate && !before.dueDate) return { kind: 'event.add', text: '記下到期日了' }
      return null
    }
    default:
      return null
  }
}

function rewardLine(r: { levelUp?: number | null; unlocked?: { name: string }[] }, text: string) {
  if (r.unlocked?.length) text = `解鎖了${r.unlocked.map((x) => x.name).join('、')}！`
  else if (r.levelUp) text = `升到 Lv.${r.levelUp} 了！`
  return { text, at: Date.now() }
}

const ruleSteps: RuleSteps = {
  updateCard: (s, cardId, patch) => baseReducer(s, { type: 'updateCard', cardId, patch }),
  moveCard: (s, cardId, toListId, toIndex) => baseReducer(s, { type: 'moveCard', cardId, toListId, toIndex }),
  log: (s, boardId, text) => log(s, boardId, text),
  boardOfList: (s, listId) => boardOfList(s, listId),
  today,
  addDays,
}

export function reducer(s: AppState, a: Action): AppState {
  let next = baseReducer(s, a)
  if (next !== s && RULE_SOURCES.has(a.type)) next = runRules(s, next, ruleSteps)
  if (a.type !== 'hydrate' && next !== s && readOnlyProjects.size && touchesReadOnly(s, next)) return s
  const reward = next === s ? null : rewardFor(s, next, a)
  if (!reward) return next
  const pet = structuredClone(next.pet)
  const r = petGain(pet, reward.kind)
  // A batch from Beamup feeds once but counts every card it brought.
  if (reward.kind === 'todo.add' && reward.count) pet.stats.todosAdded += reward.count - 1
  return { ...next, pet: { ...pet, lastEvent: rewardLine(r, reward.text) } }
}

export function migrate(s: AppState): AppState {
  const boards = Object.fromEntries(
    Object.entries(s.boards).map(([id, b]) => [id, { ...b, background: b.background ?? defaultBackground(b.color) }]),
  )
  // `fixed` came from an earlier version where the split-mode lists could not be edited.
  const lists = Object.fromEntries(
    Object.entries(s.lists).map(([id, l]) => {
      const { fixed: _fixed, ...rest } = l as List & { fixed?: boolean }
      return [id, { ...rest, color: l.color ?? null }]
    }),
  )
  let focusBoardId = s.focusBoardId
  if (!focusBoardId || !boards[focusBoardId]) {
    const focus = newFocusBoard()
    focusBoardId = focus.board.id
    boards[focusBoardId] = focus.board
    for (const l of focus.lists) lists[l.id] = l
  }
  const listBoard: Record<ID, ID> = {}
  for (const b of Object.values(boards)) for (const l of b.listIds) listBoard[l] = b.id
  const cards = Object.fromEntries(
    Object.entries(s.cards).map(([id, c]) => {
      const owner = listBoard[c.listId]
      const homeBoardId = c.homeBoardId !== undefined ? c.homeBoardId : owner && owner !== focusBoardId ? owner : null
      const homeListId = c.homeListId !== undefined ? c.homeListId : homeBoardId && owner === homeBoardId ? c.listId : null
      return [id, { ...c, cover: c.cover ?? null, homeBoardId, homeListId }]
    }),
  )
  const theme = { ...defaultTheme, ...s.theme }
  if ((s.theme?.rev ?? 0) < 3) {
    // Cards and lists are always rounded rectangles now; lift saved themes to the new minimum.
    theme.radius = Math.max(theme.radius, 18)
    theme.rev = 3
  }
  if ((s.theme?.rev ?? 0) < 4) {
    // The top 待辦 list used to default to gray; give it the livelier amber unless it was recolored.
    for (const id of boards[focusBoardId].listIds)
      if (lists[id].color === '#94a3b8' && lists[id].title === '待辦') lists[id] = { ...lists[id], color: '#fbbf24' }
    theme.rev = 4
  }
  // Deleted cards stay in the trash for TRASH_DAYS.
  const cutoff = Date.now() - TRASH_DAYS * 86400000
  const trash = (s.trash ?? []).filter((t) => Date.parse(t.deletedAt) > cutoff)
  const pet = { ...newPet(), ...s.pet }
  // Counting new lists started later: give credit for the ones already made.
  if (pet.stats.lists == null) {
    pet.stats = { ...pet.stats, lists: Object.keys(lists).length }
    pet.unlocked = [...pet.unlocked]
    checkUnlocks(pet) // an accessory whose goal changed may already be earned
  }
  // On by default, counting start dates from the first day this version runs.
  const automation = s.automation ?? { startToDoing: true, since: today() }
  // Shared projects joined on another device (or just now) aren't in this user's board order yet.
  let boardOrder = (s.boardOrder ?? []).filter((id) => boards[id] && id !== focusBoardId)
  const missing = Object.keys(boards).filter((id) => id !== focusBoardId && !boardOrder.includes(id))
  if (missing.length || boardOrder.length !== s.boardOrder?.length) boardOrder = [...boardOrder, ...missing]
  else boardOrder = s.boardOrder
  // Notifications start from the first time this version runs: older comments don't fill the bell.
  const notify = s.notify ?? { since: new Date().toISOString(), read: [] }
  return { ...s, focusBoardId, boards, lists, cards, theme, trash, pet, automation, boardOrder, notify }
}

function load(key: string): AppState {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return migrate(JSON.parse(raw) as AppState)
  } catch {
    // ignore corrupted or unavailable storage
  }
  return seed()
}

/** `userId` keeps each signed-in account's local copy separate on a shared browser. */
export function useAppStore(userId?: string) {
  const key = userId ? `${STORAGE_KEY}:${userId}` : STORAGE_KEY
  const [state, dispatch] = useReducer(reducer, key, load)
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state))
    } catch {
      // storage full or unavailable; keep working in memory
    }
  }, [state, key])
  return [state, dispatch] as const
}

/**
 * Cards of a board in list order, plus its cards moved up to a top list (雙層模式), excluding archived ones.
 * Every per-project number (home tile, 共用專案 progress, table, dashboard) counts from this, so they agree.
 */
export function boardCards(s: AppState, boardId: ID): Card[] {
  const on = (lid: ID) => (s.lists[lid]?.cardIds ?? []).map((cid) => s.cards[cid]).filter(Boolean)
  const own = (s.boards[boardId]?.listIds ?? []).flatMap(on)
  const parked = boardId === s.focusBoardId ? [] : (s.boards[s.focusBoardId]?.listIds ?? []).flatMap(on).filter((c) => c.homeBoardId === boardId)
  return [...own, ...parked].filter((c) => !c.archived)
}

export function isOverdue(c: Card): boolean {
  return !!c.dueDate && !c.completed && c.dueDate < today()
}

export function matchesFilter(c: Card, f: Filter): boolean {
  if (f.text && !(c.title + ' ' + c.description).toLowerCase().includes(f.text.toLowerCase())) return false
  if (f.labelIds.length && !f.labelIds.some((l) => c.labelIds.includes(l))) return false
  if (f.memberIds.length && !f.memberIds.some((m) => c.memberIds.includes(m))) return false
  if (f.due === 'overdue' && !isOverdue(c)) return false
  if (f.due === 'none' && c.dueDate) return false
  if (f.due === 'week') {
    if (!c.dueDate) return false
    const t = today()
    if (c.dueDate < t || c.dueDate > addDays(t, 7)) return false
  }
  return true
}

export const emptyFilter: Filter = { text: '', labelIds: [], memberIds: [], due: 'all' }

/** A day as "12月10日"; a day in another year also shows the year ("2027年1月5日"), so it can't be mistaken for this year's. */
export function formatDate(d: string): string {
  const date = parseYmd(d)
  const year = date.getFullYear() !== new Date().getFullYear() ? `${date.getFullYear()}年` : ''
  return `${year}${date.getMonth() + 1}月${date.getDate()}日`
}

/** A moment as "12月10日 11:29" (the year too when it isn't this year). */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const year = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}年` : ''
  return `${year}${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Local calendar day of an ISO timestamp. */
export const dayOf = (iso: string) => ymd(new Date(iso))

/**
 * When a done card was finished. Cards checked off before completion dates were recorded fall back to
 * their due date, then their creation day; `exact` says whether the date is the recorded one.
 */
export function doneDate(c: Card): { date: string; exact: boolean } {
  if (c.completedAt) return { date: c.completedAt, exact: true }
  return { date: c.dueDate ?? dayOf(c.createdAt), exact: false }
}

/** Every card that belongs to a board (its own lists, plus its cards parked in the focus lists), archived ones included. */
export function allBoardCards(s: AppState, boardId: ID): Card[] {
  return Object.values(s.cards).filter((c) =>
    boardId === s.focusBoardId
      ? s.boards[boardId].listIds.includes(c.listId) && !c.homeBoardId
      : s.boards[boardId].listIds.includes(c.listId) || c.homeBoardId === boardId,
  )
}

/** Open cards of shared projects assigned to an account, soonest due first (no due date last). */
export function assignedCards(s: AppState, accountId: ID): Card[] {
  const out: Card[] = []
  for (const id of s.boardOrder) {
    const b = s.boards[id]
    if (!b?.projectId) continue
    for (const l of b.listIds)
      for (const c of s.lists[l]?.cardIds ?? []) {
        const card = s.cards[c]
        if (card && !card.completed && !card.archived && card.memberIds.includes(accountId)) out.push(card)
      }
  }
  return out.sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
}

/** Newly assigned shared cards this user hasn't opened yet (red dots), still open and in their project. */
export function unreadAssigned(s: AppState): ID[] {
  return (s.assignedNew ?? []).filter((id) => {
    const c = s.cards[id]
    return c && !c.completed && !c.archived && isSharedCard(s, c)
  })
}

/** Chinese name of a custom field type, for settings. */
export const FIELD_TYPE_NAMES: Record<CustomFieldType, string> = {
  text: '文字',
  number: '數字',
  select: '下拉選單',
  checkbox: '勾選框',
  date: '日期',
}

/** A custom field value as text for the table and the card tile; '' when empty. */
export function fieldText(field: CustomField, value: string | undefined): string {
  if (!value) return ''
  if (field.type === 'checkbox') return value === '1' ? '✓' : ''
  if (field.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value
  return value
}
