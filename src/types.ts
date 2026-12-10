import type { Rule } from './automation'
import type { NotifyState } from './notifications'

export type ID = string

export interface Label {
  id: ID
  name: string
  color: string
}

export interface Member {
  id: ID
  name: string
  color: string
}

export interface ChecklistItem {
  id: ID
  text: string
  done: boolean
}

export interface Comment {
  id: ID
  memberId: ID
  text: string
  createdAt: string
  /** Member ids @mentioned in the text (notifications.ts). */
  mentions?: ID[]
}

/** A file attached to a card. Only a reference: the file stays in Grabit, opened with each viewer's own Grabit key. */
export interface CardAttachment {
  provider: 'grabit'
  /** Grabit file id (stable across moves and renames). */
  fileId: number
  /** File name when attached, shown even to people who can't open it. */
  name: string
  /** LINE group it came from, when attached. */
  source?: string
  /** Grabit address the file lives on (https origin), for opening it via `share`. */
  url?: string
  /**
   * Share pass for this one file, made with the attacher's access: anyone who can see the card can open the file
   * with it, without a Grabit account. Absent on attachments made before sharing existed (then each viewer's own key is used).
   */
  share?: string
  linkedAt: string
  /** Member id of who attached it. */
  linkedBy?: string
}

/** A file uploaded to a card; the file itself is in Supabase Storage at `path` (files.ts). */
export interface CardFile {
  id: ID
  name: string
  size: number
  /** MIME type, '' when the browser didn't know. */
  type: string
  path: string
  uploadedAt: string
  /** Account that uploaded it. */
  uploadedBy?: string
}

export interface Card {
  id: ID
  listId: ID
  title: string
  description: string
  labelIds: ID[]
  memberIds: ID[]
  startDate: string | null // YYYY-MM-DD
  dueDate: string | null // YYYY-MM-DD
  completed: boolean
  /** Day the card was marked done (YYYY-MM-DD); missing for cards completed before this was recorded. */
  completedAt?: string | null
  checklist: ChecklistItem[]
  comments: Comment[]
  /** Custom field values keyed by CustomField id (Premium feature). */
  customFields: Record<ID, string>
  /** Grabit files attached to this card (references only). */
  attachments?: CardAttachment[]
  /** Files uploaded to this card (Supabase Storage, see files.ts). */
  files?: CardFile[]
  /** Card cover color (Premium feature); null = no cover. */
  cover: string | null
  /** Project (board) the card belongs to; kept while it sits in a focus list. */
  homeBoardId: ID | null
  /** Project list the card last sat in, so it can be sent back from a focus list. */
  homeListId: ID | null
  archived: boolean
  createdAt: string
  /** Fingerprint of what was last written to the calendar for this card; null/missing = not on a calendar. */
  calHash?: string | null
  /** Time of day from a timed calendar event ("14:00–15:30"); display only. */
  time?: string | null
  /** Start date for which the card was already moved to 進行中 automatically (it isn't pulled again for it). */
  autoStarted?: string | null
  /** Id of the todo this card came from in Beamup (thought-task-entry), so later edits update it. */
  sourceId?: string
  /** Outlook message id of the e-mail this card was made from (supabase/mail.sql), so it is made once. */
  mailId?: string
}

export interface List {
  id: ID
  title: string
  cardIds: ID[]
  /** Custom list color; null = theme default. */
  color: string | null
  /**
   * Shared project the list was loaded from (set by sync.ts, never saved). Lists of a shared board follow
   * their board; this only matters for a list whose board hasn't arrived yet.
   */
  projectId?: string
  /**
   * Split mode's top lists only: shared project cards shown here for this user. The card itself stays in its
   * project (so every member keeps seeing it there); this is only where it shows up on top for this person.
   */
  pins?: Pin[]
}

/** A shared card shown in a top list, placed before the card `before` (an own or pinned card; null = at the end). */
export interface Pin {
  id: ID
  before: ID | null
}

export type CustomFieldType = 'text' | 'number' | 'select' | 'checkbox' | 'date'

export interface CustomField {
  id: ID
  name: string
  /** checkbox stores '1' / ''; date stores YYYY-MM-DD. */
  type: CustomFieldType
  options: string[]
  /** Show the value on the card tile in the board (like Trello's "show field on front of card"). */
  showOnCard?: boolean
}

export interface BoardBackground {
  type: 'color' | 'gradient' | 'image'
  color: string
  color2: string
  angle: number
  image: string
}

export interface Board {
  id: ID
  title: string
  /** Primary board color, used for tiles and charts. */
  color: string
  background: BoardBackground
  listIds: ID[]
  labels: Label[]
  customFields: CustomField[]
  /** Automation rules ("when … then …"), see automation.ts. */
  rules?: Rule[]
  /** Folded away below 雙層模式 (e.g. last year's project); the board itself is unchanged. */
  hiddenInSplit?: boolean
  /**
   * Shared project (supabase/shared.sql) this board is, if any. Its board and lists are stored in the project
   * for every member instead of in this user's own documents. Set from where the board was loaded, never saved.
   */
  projectId?: string
}

export interface ActivityEntry {
  id: ID
  boardId: ID
  text: string
  at: string
  /** Account that did it, on a shared project's board (shown as the member's name). */
  by?: ID
}

export interface Theme {
  mode: 'light' | 'dark' | 'system'
  accent: string
  font: 'sans' | 'rounded' | 'serif' | 'mono'
  fontScale: number // percent, 85–125
  radius: number // px, 0–20
  density: 'compact' | 'comfortable' | 'spacious'
  cardStyle: 'shadow' | 'flat' | 'outline' | 'glass'
  listWidth: number // px
  listOpacity: number // percent, 0–100
  labelStyle: 'bar' | 'pill'
  blur: boolean
  /** How saturated list and card colors look, percent 20–100. */
  colorStrength: number
  /** Home page panels (greeting, alien stage, shortcuts): solid, frosted glass, or see-through with just an outline. */
  panels?: 'solid' | 'glass' | 'clear'
  /** Appearance defaults revision, used to upgrade saved themes once. */
  rev?: number
}

/** The home-screen alien (ported from Beamup): care stats, unlocks and the latest thing it was fed for. */
export interface PetState {
  alien: string
  xp: number
  energy: number
  energyAt: string | null
  streak: number
  best: number
  lastDay: string | null
  days: string[]
  /** `lists` was added later; migrate fills it in from the lists already there. */
  stats: { todosAdded: number; todosDone: number; notes: number; events: number; lists: number }
  unlocked: string[]
  equipped: string | null
  /** Most recent reward, so the alien can celebrate it when the home screen is shown. */
  lastEvent: { text: string; at: number } | null
}

/** A deleted card, kept for TRASH_DAYS so it can be restored. */
export interface TrashItem {
  card: Card
  /** Where it was, for display (the list or board may be gone by now). */
  listTitle: string
  boardTitle: string
  deletedAt: string
}

/**
 * Extension tabs (擴充分頁): optional tabs each person turns on for themselves in 設定 → 擴充分頁.
 * Stored with the rest of this person's data, so the choice follows them to every device.
 */
export interface Extensions {
  /** Folio notebook (antony910911/folio), embedded from the person's own Folio address. */
  folio: { enabled: boolean; url: string }
  /** Read-only company calendar sent from the person's iPhone (supabase/company-calendar.sql). */
  companyCalendar: {
    enabled: boolean
    /** Color for company events; '' or absent = follow the theme's accent color. */
    eventColor?: string
    /** Color for the person's own cards on the grid; '' or absent = each card's own color. */
    cardColor?: string
  }
}

export type ExtensionKind = keyof Extensions

export interface AppState {
  theme: Theme
  pet: PetState
  /** Hidden board holding split mode's top lists (待辦 / 進行中 / 急件 by default, fully editable). */
  focusBoardId: ID
  boards: Record<ID, Board>
  boardOrder: ID[]
  lists: Record<ID, List>
  cards: Record<ID, Card>
  members: Member[]
  currentMemberId: ID
  activity: ActivityEntry[]
  trash: TrashItem[]
  /** Project cards move to the top 進行中 list on their start date (start dates from `since` on). */
  automation?: { startToDoing: boolean; since: string }
  /** Missing until the person first opens 設定 → 擴充分頁; every tab is off by default. */
  extensions?: Extensions
  /** The buttons at the top (看板, 雙層模式, Folio, 公司行事曆): their order, and which ones are hidden. */
  tabs?: { order: TabId[]; hidden: TabId[] }
  /** The view tabs inside a board (看板, 表格, …): their order, and which ones are hidden (看板 never is). */
  views?: { order: ViewKind[]; hidden: ViewKind[] }
  /** The home page panels: their order (dragged by the person), and which ones are folded. */
  home?: { order: string[]; collapsed: string[] }
  /** Shared cards already moved up to 進行中 on their start date for this user (card id → that start date). */
  sharedStarted?: Record<ID, string>
  /** Shared cards assigned to this user on their own calendar: what was last written there (card id → hash). */
  sharedCalHash?: Record<ID, string | null>
  /** Newly assigned shared cards not opened yet: they carry a red dot. */
  assignedNew?: ID[]
  /** Shared cards assigned to this user that were already put in the top 待辦 list once (not put there again). */
  assignedSeen?: ID[]
  /** Notifications this user has read (the bell, notifications.ts). */
  notify?: NotifyState
}

/** A button in the top bar. */
export type TabId = 'home' | 'split' | 'folio' | 'company'

export type ViewKind = 'board' | 'table' | 'calendar' | 'timeline' | 'dashboard' | 'review'

export interface Filter {
  text: string
  labelIds: ID[]
  memberIds: ID[]
  due: 'all' | 'overdue' | 'week' | 'none'
}
