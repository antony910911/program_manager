import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Archive,
  Building2,
  ChartColumn,
  ChartGantt,
  ChevronDown,
  ExternalLink,
  CalendarDays,
  Cloud,
  CloudAlert,
  CloudOff,
  History,
  House,
  ArrowLeft,
  LogOut,
  NotebookPen,
  RefreshCw,
  Image,
  LayoutGrid,
  Plus,
  Rows2,
  Search,
  Settings,
  SquareKanban,
  Table2,
  Tag,
  Trash2,
  Type,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import type { Board, BoardBackground, CustomFieldType, ExtensionKind, Filter, ID, ViewKind } from './types'
import { datedCards } from './views/companyCards'
import { BOARD_TEMPLATES, FIELD_TYPE_NAMES, LABEL_COLORS, assignedCards, boardCards, cardBoard, unreadAssigned, emptyFilter, useAppStore } from './store'
import type { Action } from './store'
import { RulesEditor } from './components/RulesEditor'
import { NotificationBell } from './components/NotificationBell'
import { BACKGROUND_PRESETS, backgroundCss, defaultBackground, labelStyle, themeVars } from './theme'
import { Avatar, BrandMark, InlineEdit } from './components/common'
import { useEscapeToClose } from './components/useEscapeToClose'
import { CardModal } from './components/CardModal'
import { AppearancePanel } from './components/AppearancePanel'
import { TrashModal } from './components/TrashModal'
import { BackgroundEditor } from './components/BackgroundEditor'
import { AlienHero } from './components/AlienHero'
import { cheer } from './alien'
import { ConfirmButton } from './components/controls'
import { BoardView } from './views/BoardView'
import { TableView } from './views/TableView'
import { CalendarView } from './views/CalendarView'
import { TimelineView } from './views/TimelineView'
import { DashboardView } from './views/DashboardView'
import { ReviewView } from './views/ReviewView'
import { SplitView } from './views/SplitView'
import { FolioView } from './views/FolioView'
import { CompanyCalendarView } from './views/CompanyCalendarView'
import { extensionsOf, folioUrl, tabOrder, viewOrder } from './extensions'
import { offlineMode, useCloudSync } from './sync'
import { useInbox } from './inbox'
import { useCalendarSync } from './calendar'
import type { SyncStatus } from './sync'
import { MembersContext, ProjectsContext, joinProject, takePendingJoin, useMembers, useProjects } from './projects'
import type { Members } from './projects'
import { isReadOnlyBoard } from './store'
import { reloadDocs, usesSupabase } from './supabase'
import { ShareDialog } from './components/ShareDialog'
import { HomeDashboard } from './components/HomeDashboard'

const VIEWS: { kind: ViewKind; name: string; icon: ReactNode }[] = [
  { kind: 'board', name: '看板', icon: <SquareKanban size={15} /> },
  { kind: 'table', name: '表格', icon: <Table2 size={15} /> },
  { kind: 'calendar', name: '行事曆', icon: <CalendarDays size={15} /> },
  { kind: 'timeline', name: '時間軸', icon: <ChartGantt size={15} /> },
  { kind: 'dashboard', name: '儀表板', icon: <ChartColumn size={15} /> },
  { kind: 'review', name: '回顧', icon: <History size={15} /> },
]

export interface Account {
  id: string
  email: string
  signOut: () => void
}

export default function App({ account }: { account: Account | null }) {
  const [state, dispatch] = useAppStore(account?.id)
  const sync = useCloudSync(state, dispatch)
  useInbox(account?.id, sync.status, dispatch)
  const calendar = useCalendarSync(account?.id, sync.status, state, dispatch)
  const projects = useProjects(account?.id)
  const members = useMembers(state, projects)
  const [shareOpen, setShareOpen] = useState(false)

  // Shared cards newly assigned to this user show up once in the top 待辦 list (after the cloud copy has
  // loaded, so cards already handled on another device aren't put back).
  const assignedIds = projects.me && sync.status === 'synced' ? assignedCards(state, projects.me).map((c) => c.id) : []
  const unseen = assignedIds.filter((id) => !state.assignedSeen?.includes(id)).join(',')
  useEffect(() => {
    if (unseen) dispatch({ type: 'seeAssigned', cardIds: unseen.split(',') })
  }, [unseen, dispatch])
  const [joinNotice, setJoinNotice] = useState<{ ok: boolean; message: string } | null>(null)

  // An invite link opened before signing in (projects.ts capturePendingJoin): join once signed in.
  useEffect(() => {
    if (!account || !usesSupabase()) return
    if (offlineMode()) return
    const code = takePendingJoin()
    if (!code) return
    joinProject(code).then(
      (r) => {
        setJoinNotice({
          ok: true,
          message: r.already ? `你已經在「${r.name}」裡了。` : `已加入共用專案「${r.name}」，它會出現在你的看板列表。`,
        })
        projects.refresh()
        reloadDocs()
      },
      (e: Error) => setJoinNotice({ ok: false, message: e.message }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id])

  // Daily visit for the alien, and a celebration for each new reward earned in this session.
  const [startedAt] = useState(() => Date.now())
  // Only once the cloud copy has loaded: loading replaces the whole state, so a visit counted before it would
  // be lost. Again whenever the app comes back to the front, for a PWA left open overnight (one per day).
  const settled = sync.status !== 'connecting'
  useEffect(() => {
    if (!settled) return
    // Also moves project cards whose start date has come to 進行中 (store.ts autoStart).
    const daily = () => {
      dispatch({ type: 'petVisit' })
      dispatch({ type: 'autoStart' })
    }
    daily()
    const onShow = () => {
      if (document.visibilityState === 'visible') daily()
    }
    document.addEventListener('visibilitychange', onShow)
    const timer = setInterval(() => dispatch({ type: 'autoStart' }), 10 * 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      clearInterval(timer)
    }
  }, [dispatch, settled])
  const lastEvent = state.pet.lastEvent
  useEffect(() => {
    if (lastEvent && lastEvent.at >= startedAt) cheer(lastEvent.text)
  }, [lastEvent, startedAt])
  const [boardId, setBoardIdRaw] = useState<ID | null>(null)
  const [view, setView] = useState<ViewKind>('board')
  const [filter, setFilter] = useState<Filter>(emptyFilter)
  // Label ids are per board, so a filter never carries over to another board.
  const setBoardId = (id: ID | null) => {
    setExt(null)
    setBoardIdRaw(id)
    setFilter(emptyFilter)
    setReviewAll(false)
  }
  /** The all-boards year review, opened from the home page. */
  const [reviewAll, setReviewAll] = useState(false)
  /** Open extension tab (擴充分頁), shown in place of the home page or board. */
  const [ext, setExt] = useState<ExtensionKind | null>(null)
  // Folio stays loaded after it is first opened, so going back to a board and returning keeps its page.
  const [folioLoaded, setFolioLoaded] = useState(false)
  const [companyLoaded, setCompanyLoaded] = useState(false)
  const [openCardId, setOpenCardId] = useState<ID | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // #company-calendar (the QR code on 設定 › 擴充分頁 › 公司行事曆) opens that settings page straight away.
  const [linkedPage] = useState(() => (window.location.hash === '#company-calendar' ? ('company' as const) : undefined))
  /** Settings page to open on: from the QR link, or the company calendar tab's "go pick calendars" button. */
  const [settingsPage, setSettingsPage] = useState<'company' | undefined>(linkedPage)
  const [appearanceOpen, setAppearanceOpen] = useState(!!linkedPage)
  useEffect(() => {
    if (linkedPage) history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [linkedPage])
  const [trashOpen, setTrashOpen] = useState(false)
  const [bgOpen, setBgOpen] = useState(false)
  const bgRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!bgOpen) return
    const close = (e: MouseEvent) => {
      if (!bgRef.current?.contains(e.target as Node)) setBgOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [bgOpen])

  // Theme mode lives on <html> so native controls and scrollbars follow it too.
  useEffect(() => {
    const root = document.documentElement
    if (state.theme.mode === 'system') delete root.dataset.theme
    else root.dataset.theme = state.theme.mode
    for (const [k, v] of Object.entries(themeVars(state.theme))) root.style.setProperty(k, v)
    root.dataset.cardStyle = state.theme.cardStyle
    root.dataset.labelStyle = state.theme.labelStyle
    root.dataset.panels = state.theme.panels ?? 'solid'
  }, [state.theme])

  const board = boardId ? state.boards[boardId] : undefined
  const isSplit = !!board && board.id === state.focusBoardId
  const phone = usePhone()
  // Folio is a whole notebook app; on a phone it's too cramped inside Mothership, so the tab isn't offered there.
  const folio = phone ? null : folioUrl(state.extensions)
  // Needs the self-hosted site's Supabase sign-in: the phone sends the calendar there (supabase/company-calendar.sql).
  const companyOn = !!account && usesSupabase() && extensionsOf(state.extensions).companyCalendar.enabled
  const showCompany = ext === 'companyCalendar' && companyOn
  const showExt = (ext === 'folio' && !!folio) || showCompany
  const showFolio = ext === 'folio' && !!folio
  /** Top bar's reload button on Folio / 公司行事曆. */
  const [extReloads, setExtReloads] = useState(0)
  const openFolio = () => {
    setExt('folio')
    setFolioLoaded(true)
  }
  const openCard = openCardId ? state.cards[openCardId] : undefined
  // Opening a newly assigned card clears its red dot.
  useEffect(() => {
    if (openCardId) dispatch({ type: 'readAssigned', cardId: openCardId })
  }, [openCardId, dispatch])
  const unread = unreadAssigned(state).length
  const me = state.members.find((m) => m.id === state.currentMemberId)
  const shared = board?.projectId ? projects.projects[board.projectId] : undefined
  const readOnly = isReadOnlyBoard(board)

  return (
    <ProjectsContext.Provider value={projects}>
    <MembersContext.Provider value={members}>
    <div
      className={(board && !showExt ? 'app on-board' : 'app') + (isSplit && !showExt ? ' split-mode' : '') + (showExt ? ' on-ext' : '')}
      style={board && !showExt ? { background: backgroundCss(board.background) } : undefined}
    >
      <header className="topbar">
        <button className="brand" onClick={() => setBoardId(null)}>
          <span className="brand-mark">
            <BrandMark size={24} />
          </span>
          <span className="brand-text">Mothership</span>
        </button>
        {/* Where to go: the person's own order (設定 › 上方的分頁 › 排列與顯示), never changing on its own. */}
        <nav className="top-nav" aria-label="切換畫面">
          {tabOrder(state.tabs)
            .filter((t) => !state.tabs?.hidden.includes(t))
            .map((t) =>
              t === 'home' ? (
                <button key={t} className={'top-btn' + (!board && !showExt ? ' active' : '')} aria-pressed={!board && !showExt} title="所有看板" onClick={() => setBoardId(null)}>
                  <House size={16} /> <span className="btn-label">看板</span>
                </button>
              ) : t === 'split' ? (
                <button key={t} className={'top-btn' + (isSplit && !showExt ? ' active' : '')} aria-pressed={isSplit && !showExt} title="雙層模式" onClick={() => setBoardId(state.focusBoardId)}>
                  <Rows2 size={16} /> <span className="btn-label">雙層模式</span>
                  {unread > 0 && (
                    <span className="nav-dot" title={`${unread} 張新指派給你的卡片`} aria-label={`${unread} 張新指派給你的卡片`}>
                      {unread}
                    </span>
                  )}
                </button>
              ) : t === 'folio' ? (
                folio && (
                  <button key={t} className={'top-btn' + (showFolio ? ' active' : '')} aria-pressed={showFolio} title="Folio 筆記" onClick={openFolio}>
                    <NotebookPen size={16} /> <span className="btn-label">Folio</span>
                  </button>
                )
              ) : (
                companyOn && (
                  <button
                    key={t}
                    className={'top-btn' + (showCompany ? ' active' : '')}
                    aria-pressed={showCompany}
                    title="公司行事曆"
                    onClick={() => {
                      setExt('companyCalendar')
                      setCompanyLoaded(true)
                    }}
                  >
                    <Building2 size={16} /> <span className="btn-label">公司行事曆</span>
                  </button>
                )
              ),
            )}
        </nav>
        {board && !showExt && (
          // On a phone only the board's first character shows; tapping it opens the list with the full names.
          <label className="board-switch-wrap" title={`切換看板（目前：${isSplit ? '雙層模式' : board.title}）`}>
            <span className="board-switch-short" aria-hidden="true">
              {isSplit ? '雙' : shortName(board.title)}
              <ChevronDown size={12} />
            </span>
            <select className="board-switch" value={board.id} onChange={(e) => setBoardId(e.target.value)} aria-label="切換看板">
              <option value={state.focusBoardId}>雙層模式</option>
              {state.boardOrder.map((id) => (
                <option key={id} value={id}>
                  {state.boards[id].title}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="spacer" />
        {showExt && (
          <button className="top-btn icon-only" title={showFolio ? '重新載入 Folio' : '重新讀取公司行事曆'} aria-label="重新載入" onClick={() => setExtReloads((n) => n + 1)}>
            <RefreshCw size={16} />
          </button>
        )}
        {showFolio && (
          <a className="top-btn icon-only" href={folio} target="_blank" rel="noopener noreferrer" title="在新視窗開啟 Folio" aria-label="在新視窗開啟 Folio">
            <ExternalLink size={16} />
          </a>
        )}
        <NotificationBell state={state} dispatch={dispatch} openCard={setOpenCardId} />
        <button
          className="top-btn"
          title={showCompany ? '設定（公司行事曆）' : '設定'}
          onClick={() => {
            if (showCompany) setSettingsPage('company')
            setAppearanceOpen(true)
          }}
        >
          <Settings size={16} /> <span className="btn-label">設定</span>
        </button>
        <SyncBadge status={sync.status} error={sync.error} />
        {account && (
          <button className="top-btn" onClick={account.signOut} title={`${account.email}，按這裡登出`}>
            <LogOut size={15} /> <span className="btn-label">登出</span>
          </button>
        )}
        {(members.me ?? me) && <Avatar member={(members.me ?? me)!} size={30} />}
      </header>

      {folio && folioLoaded && <FolioView url={folio} hidden={!showFolio} reloads={extReloads} />}
      {account && companyOn && companyLoaded && <CompanyCalendarView
          userId={account.id}
          hidden={!showCompany}
          cards={datedCards(state)}
          openCard={setOpenCardId}
          reloads={extReloads}
          colors={extensionsOf(state.extensions).companyCalendar}
          onColors={(patch) => dispatch({ type: 'setExtension', kind: 'companyCalendar', patch })}
          onSetup={() => {
            setSettingsPage('company')
            setAppearanceOpen(true)
          }}
        />}
      {showExt ? null : !board && reviewAll ? (
        <main className="home review-page">
          <button className="btn" onClick={() => setReviewAll(false)}>
            <ArrowLeft size={15} /> 回首頁
          </button>
          <ReviewView state={state} initialScope="all" openCard={setOpenCardId} />
        </main>
      ) : !board ? (
        <Home
          state={state}
          dispatch={dispatch}
          onOpen={(id) => setBoardId(id)}
          onReview={() => setReviewAll(true)}
          onTrash={() => setTrashOpen(true)}
          onOpenCard={setOpenCardId}
          synced={sync.status !== 'local'}
          companyOn={companyOn}
        />
      ) : (
        <main className="board-page">
          <div className="board-bar">
            {isSplit ? (
              <>
                <span className="board-title static">
                  <Rows2 size={18} /> 雙層模式
                </span>
                <span className="split-hint">上方與下方的清單都能改名、新增、刪除，卡片與清單可上下互相拖曳</span>
              </>
            ) : (
              <>
                <InlineEdit
                  className="board-title"
                  value={board.title}
                  onSave={(title) => dispatch({ type: 'renameBoard', boardId: board.id, title })}
                />
                <nav className="tabs">
                  {viewOrder(state.views)
                    .filter((k) => !state.views?.hidden.includes(k) || k === view)
                    .map((k) => VIEWS.find((v) => v.kind === k)!)
                    .map((v) => (
                    <button key={v.kind} className={view === v.kind ? 'tab active' : 'tab'} onClick={() => setView(v.kind)}>
                      {v.icon}
                      <span>{v.name}</span>
                    </button>
                  ))}
                </nav>
              </>
            )}
            <span className="spacer" />
            <div className="popover-anchor" ref={bgRef}>
              <button className="glass-btn" onClick={() => setBgOpen((o) => !o)}>
                <Image size={15} /> 背景
              </button>
              {bgOpen && (
                <div className="popover">
                  <div className="popover-head">
                    <strong>{isSplit ? '雙層模式背景' : '看板背景'}</strong>
                    <button className="icon-btn" aria-label="關閉" onClick={() => setBgOpen(false)}>
                      <X size={16} />
                    </button>
                  </div>
                  <BackgroundEditor
                    value={board.background}
                    onChange={(patch) => dispatch({ type: 'setBoardBackground', boardId: board.id, patch })}
                  />
                </div>
              )}
            </div>
            {!isSplit && usesSupabase() && (
              <button className="glass-btn" onClick={() => setShareOpen(true)} title={shared ? '成員與邀請' : '和同事共用這個看板'}>
                {shared ? (
                  <span className="share-avatars">
                    {shared.members.slice(0, 4).map((m) => (
                      <Avatar key={m.userId} member={{ id: m.userId, name: m.name, color: m.color }} size={20} />
                    ))}
                    {shared.members.length > 4 && <span className="muted small">+{shared.members.length - 4}</span>}
                  </span>
                ) : (
                  <Users size={15} />
                )}{' '}
                {shared ? '成員' : '共用'}
              </button>
            )}
            <button className="glass-btn" onClick={() => setSettingsOpen(true)}>
              <Settings size={15} /> 看板設定
            </button>
          </div>
          {readOnly && <div className="readonly-banner">你是這個共用專案的檢視者，只能看、不能修改。</div>}
          <FilterBar
            board={isSplit ? undefined : board}
            members={isSplit ? members.everyone : members.forBoard(board)}
            meIds={isSplit ? members.meIds : [members.meFor(board)]}
            filter={filter}
            setFilter={setFilter}
          />

          {isSplit ? (
            <SplitView state={state} filter={filter} dispatch={dispatch} openCard={setOpenCardId} openBoard={(id) => setBoardId(id)} />
          ) : (
            <>
              {view === 'board' && <BoardView state={state} board={board} filter={filter} dispatch={dispatch} openCard={setOpenCardId} />}
              {view === 'table' && <TableView state={state} board={board} filter={filter} openCard={setOpenCardId} />}
              {view === 'calendar' && (
                <CalendarView state={state} board={board} filter={filter} dispatch={dispatch} openCard={setOpenCardId} />
              )}
              {view === 'timeline' && <TimelineView state={state} board={board} filter={filter} openCard={setOpenCardId} />}
              {view === 'dashboard' && <DashboardView state={state} board={board} filter={filter} />}
              {view === 'review' && <ReviewView key={board.id} state={state} initialScope={board.id} openCard={setOpenCardId} />}
            </>
          )}
        </main>
      )}

      {openCard && (
        <CardModal
          key={openCard.id}
          state={state}
          board={cardBoard(state, openCard)}
          card={openCard}
          dispatch={dispatch}
          onClose={() => setOpenCardId(null)}
        />
      )}
      {board && settingsOpen && (
        <BoardSettings
          state={state}
          board={board}
          dispatch={dispatch}
          onClose={() => setSettingsOpen(false)}
          onTrash={() => {
            setSettingsOpen(false)
            setTrashOpen(true)
          }}
          onDeleted={() => {
            setSettingsOpen(false)
            setBoardId(null)
          }}
        />
      )}
      {calendar.notice && (
        <div className={'app-notice' + (calendar.notice.ok ? '' : ' error')} role="status">
          <span>{calendar.notice.message}</span>
          <button className="icon-btn" onClick={calendar.clearNotice} aria-label="關閉">
            <X size={16} />
          </button>
        </div>
      )}
      {offlineMode() && (
        <div className="app-notice error" role="status">
          <span>離線檢視：沒有連到雲端，這裡是這台裝置上存的資料，改了也不會同步。要備份請到「設定 › 備份」複製。</span>
        </div>
      )}
      {joinNotice && (
        <div className={'app-notice' + (joinNotice.ok ? '' : ' error')} role="status">
          <span>{joinNotice.message}</span>
          <button className="icon-btn" onClick={() => setJoinNotice(null)} aria-label="關閉">
            <X size={16} />
          </button>
        </div>
      )}
      {board && shareOpen && (
        <ShareDialog
          board={board}
          dispatch={dispatch}
          onClose={() => setShareOpen(false)}
          onGone={() => {
            setShareOpen(false)
            setBoardId(null)
          }}
        />
      )}
      {trashOpen && <TrashModal state={state} dispatch={dispatch} onClose={() => setTrashOpen(false)} />}
      {appearanceOpen && <AppearancePanel state={state} dispatch={dispatch} onClose={() => {
        setAppearanceOpen(false)
        setSettingsPage(undefined)
      }} userId={account?.id} calendar={calendar} initialPage={settingsPage} onOpenBoard={(id) => {
        setAppearanceOpen(false)
        setBoardId(id)
      }} />}
    </div>
    </MembersContext.Provider>
    </ProjectsContext.Provider>
  )
}

function Home({
  state,
  dispatch,
  onOpen,
  onReview,
  onTrash,
  onOpenCard,
  synced,
  companyOn,
}: {
  state: ReturnType<typeof useAppStore>[0]
  dispatch: (a: Action) => void
  onOpen: (id: ID) => void
  onReview: () => void
  onTrash: () => void
  onOpenCard: (id: ID) => void
  synced: boolean
  companyOn: boolean
}) {
  const [title, setTitle] = useState('')
  const [template, setTemplate] = useState(0)
  const [nextYear] = useState(() => new Date().getFullYear() + 1)
  const [bg, setBg] = useState<BoardBackground>({ ...defaultBackground('#000'), ...BACKGROUND_PRESETS[0].bg })
  const [newOpen, setNewOpen] = useState(false)
  const [greeting] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? '早安' : hour < 18 ? '午安' : '晚安'
  })
  return (
    <main className="home">
      <AlienHero state={state} dispatch={dispatch} greeting={greeting} />
      <HomeDashboard state={state} dispatch={dispatch} openCard={onOpenCard} openBoard={onOpen} openReview={onReview} companyOn={companyOn} />
      <h2 className="section-title home-boards-title">
        <LayoutGrid size={17} /> 你的看板 <span className="section-count">{state.boardOrder.length}</span>
      </h2>
      <div className="board-grid">
        {state.boardOrder.map((id) => {
          const b = state.boards[id]
          const cards = boardCards(state, id)
          const done = cards.filter((c) => c.completed).length
          return (
            <button key={id} className="board-tile" style={{ background: backgroundCss(b.background) }} onClick={() => onOpen(id)}>
              <span className="board-tile-lists">
                {b.listIds.slice(0, 12).map((l) => (
                  <i key={l} style={{ background: state.lists[l].color ?? 'rgba(255,255,255,.75)' }} />
                ))}
              </span>
              <strong>
                {b.projectId && <Users size={14} aria-label="共用專案" />} {b.title}
              </strong>
              <span className="board-tile-meta">
                {cards.length - done} 張未完成 · 共 {cards.length} 張
              </span>
              <span className="board-tile-progress">
                <span style={{ width: `${cards.length ? (done / cards.length) * 100 : 0}%` }} />
              </span>
            </button>
          )
        })}
        {newOpen ? (
          <form
            className="board-tile new"
            onSubmit={(e) => {
              e.preventDefault()
              if (!title.trim()) return
              dispatch({ type: 'addBoard', title: title.trim(), background: bg, lists: BOARD_TEMPLATES[template].lists })
              setTitle('')
              setNewOpen(false)
            }}
          >
            <span className="new-preview" style={{ background: backgroundCss(bg) }} />
            <input autoFocus placeholder={`新看板名稱，例：${nextYear} 年度專案`} value={title} onChange={(e) => setTitle(e.target.value)} />
            <select value={template} onChange={(e) => setTemplate(Number(e.target.value))} title="初始清單">
              {BOARD_TEMPLATES.map((t, i) => (
                <option key={t.name} value={i}>
                  {t.name}
                </option>
              ))}
            </select>
            <div className="bg-presets small">
              {BACKGROUND_PRESETS.map((p) => {
                const next = { ...defaultBackground('#000'), ...p.bg }
                return (
                  <button
                    type="button"
                    key={p.name}
                    title={p.name}
                    className={next.color === bg.color && next.color2 === bg.color2 ? 'bg-preset on' : 'bg-preset'}
                    style={{ background: backgroundCss(next) }}
                    onClick={() => setBg(next)}
                  />
                )
              })}
            </div>
            <div className="row">
              <button className="btn primary">
                <Plus size={15} /> 建立看板
              </button>
              <button type="button" className="btn" onClick={() => setNewOpen(false)}>
                取消
              </button>
            </div>
          </form>
        ) : (
          <button className="board-tile add" onClick={() => setNewOpen(true)}>
            <Plus size={20} />
            <span>新增看板</span>
          </button>
        )}
      </div>
      <p className="muted small home-foot">
        {synced ? '資料會同步到你的帳號，登入同一個帳號的手機、電腦、iPad 都看得到。' : '資料只存在這個瀏覽器裡。'}
        <button className="link-btn" onClick={onTrash}>
          垃圾桶{state.trash.length ? `（${state.trash.length}）` : ''}
        </button>
      </p>
    </main>
  )
}

function FilterBar({
  board,
  members,
  meIds,
  filter,
  setFilter,
}: {
  board?: Board
  members: ReturnType<typeof useAppStore>[0]['members']
  /** Ids that mean "me" here, for 指派給我. */
  meIds: Members['meIds']
  filter: Filter
  setFilter: (f: Filter) => void
}) {
  const toggle = (arr: ID[], v: ID) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const mine = meIds.length > 0 && filter.memberIds.length === meIds.length && meIds.every((id) => filter.memberIds.includes(id))
  const active = filter.text || filter.labelIds.length || filter.memberIds.length || filter.due !== 'all'
  return (
    <div className="filter-bar">
      <label className="search">
        <Search size={15} />
        <input placeholder="搜尋卡片…" value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} />
      </label>
      <div className="chips">
        {(board?.labels ?? []).map((l) => (
          <button
            key={l.id}
            className={'label-toggle small' + (filter.labelIds.includes(l.id) ? ' on' : '')}
            style={labelStyle(l.color)}
            onClick={() => setFilter({ ...filter, labelIds: toggle(filter.labelIds, l.id) })}
          >
            {l.name || ' '}
          </button>
        ))}
      </div>
      <div className="chips">
        <button
          className={'glass-btn small assigned-me' + (mine ? ' on' : '')}
          aria-pressed={mine}
          onClick={() => setFilter({ ...filter, memberIds: mine ? [] : meIds })}
        >
          <UserRound size={14} /> 指派給我
        </button>
        {members.map((m) => {
          // "Me" may be two ids (own tag + account); one avatar stands for both.
          const ids = meIds.includes(m.id) ? meIds : [m.id]
          const on = ids.every((id) => filter.memberIds.includes(id))
          return (
          <button
            key={m.id}
            title={m.name}
            className={'avatar-toggle' + (on ? ' on' : '')}
            aria-pressed={on}
            onClick={() =>
              setFilter({
                ...filter,
                memberIds: on ? filter.memberIds.filter((id) => !ids.includes(id)) : [...filter.memberIds.filter((id) => !ids.includes(id)), ...ids],
              })
            }
          >
            <Avatar member={m} size={22} />
          </button>
          )
        })}
      </div>
      <select className="glass-select" value={filter.due} onChange={(e) => setFilter({ ...filter, due: e.target.value as Filter['due'] })}>
        <option value="all">所有日期</option>
        <option value="overdue">已逾期</option>
        <option value="week">7 天內到期</option>
        <option value="none">沒有到期日</option>
      </select>
      {active ? (
        <button className="glass-btn" onClick={() => setFilter(emptyFilter)}>
          <X size={14} /> 清除篩選
        </button>
      ) : null}
    </div>
  )
}

function BoardSettings({
  state,
  board,
  dispatch,
  onClose,
  onTrash,
  onDeleted,
}: {
  state: ReturnType<typeof useAppStore>[0]
  board: Board
  dispatch: (a: Action) => void
  onClose: () => void
  onTrash: () => void
  onDeleted: () => void
}) {
  useEscapeToClose(onClose)
  const [fieldName, setFieldName] = useState('')
  const [fieldType, setFieldType] = useState<CustomFieldType>('text')
  const [fieldOptions, setFieldOptions] = useState('')
  const isFocus = board.id === state.focusBoardId
  const archived = Object.values(state.cards).filter(
    (c) => c.archived && (board.listIds.includes(c.listId) || (!isFocus && c.homeBoardId === board.id)),
  )
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal narrow" onMouseDown={(e) => e.stopPropagation()}>
        <button className="modal-close icon-btn" aria-label="關閉" onClick={onClose}>
          <X size={18} />
        </button>
        <h3>{isFocus ? '雙層模式設定' : '看板設定'}</h3>

        <section>
          <h4>
            <Image size={15} /> 背景
          </h4>
          <BackgroundEditor
            value={board.background}
            onChange={(patch) => dispatch({ type: 'setBoardBackground', boardId: board.id, patch })}
          />
        </section>

        <section>
          <h4>
            <Tag size={15} /> 標籤
          </h4>
          {board.labels.map((l) => (
            <div key={l.id} className="row">
              <input
                type="color"
                value={l.color}
                onChange={(e) => dispatch({ type: 'upsertLabel', boardId: board.id, label: { ...l, color: e.target.value } })}
              />
              <input
                value={l.name}
                placeholder="標籤名稱"
                onChange={(e) => dispatch({ type: 'upsertLabel', boardId: board.id, label: { ...l, name: e.target.value } })}
              />
              <button className="icon-btn" aria-label="刪除標籤" onClick={() => dispatch({ type: 'deleteLabel', boardId: board.id, labelId: l.id })}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          <button
            className="btn"
            onClick={() =>
              dispatch({
                type: 'upsertLabel',
                boardId: board.id,
                label: { name: '', color: LABEL_COLORS[board.labels.length % LABEL_COLORS.length] },
              })
            }
          >
            <Plus size={14} /> 新增標籤
          </button>
        </section>

        <section>
          <h4>
            <Type size={15} /> 自訂欄位
          </h4>
          {board.customFields.map((f) => (
            <div key={f.id} className="row">
              <span>
                {f.name}{' '}
                <span className="muted small">
                  （{FIELD_TYPE_NAMES[f.type]}
                  {f.options.length ? `：${f.options.join('、')}` : ''}）
                </span>
              </span>
              <span className="spacer" />
              <label className="inline-check small" title="在看板的卡片上顯示這個欄位的值">
                <input
                  type="checkbox"
                  checked={!!f.showOnCard}
                  onChange={(e) => dispatch({ type: 'updateCustomField', boardId: board.id, fieldId: f.id, patch: { showOnCard: e.target.checked } })}
                />
                顯示在卡片上
              </label>
              <button className="icon-btn" aria-label="刪除欄位" onClick={() => dispatch({ type: 'deleteCustomField', boardId: board.id, fieldId: f.id })}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          <form
            className="row wrap"
            onSubmit={(e) => {
              e.preventDefault()
              if (!fieldName.trim()) return
              const options = fieldOptions
                .split(',')
                .map((o) => o.trim())
                .filter(Boolean)
              dispatch({
                type: 'addCustomField',
                boardId: board.id,
                name: fieldName.trim(),
                fieldType,
                options: fieldType === 'select' ? options : [],
              })
              setFieldName('')
              setFieldOptions('')
            }}
          >
            <input placeholder="欄位名稱" value={fieldName} onChange={(e) => setFieldName(e.target.value)} />
            <select value={fieldType} onChange={(e) => setFieldType(e.target.value as typeof fieldType)}>
              <option value="text">文字</option>
              <option value="number">數字</option>
              <option value="select">下拉選單</option>
              <option value="checkbox">勾選框</option>
              <option value="date">日期</option>
            </select>
            {fieldType === 'select' && (
              <input placeholder="選項，用逗號分隔" value={fieldOptions} onChange={(e) => setFieldOptions(e.target.value)} />
            )}
            <button className="btn primary">新增欄位</button>
          </form>
        </section>

        <RulesEditor state={state} board={board} dispatch={dispatch} readOnly={isReadOnlyBoard(board)} />

        <section>
          <h4>
            <Archive size={15} /> 已封存的卡片
          </h4>
          {archived.length === 0 && <p className="muted small">沒有封存的卡片</p>}
          {archived.map((c) => (
            <div key={c.id} className="row">
              <span>{c.title}</span>
              <span className="spacer" />
              <button className="btn small" onClick={() => dispatch({ type: 'updateCard', cardId: c.id, patch: { archived: false } })}>
                還原
              </button>
            </div>
          ))}
          <button className="btn small trash-link" onClick={onTrash}>
            <Trash2 size={13} /> 垃圾桶（刪除的卡片，{state.trash.length} 張）
          </button>
        </section>

        {isFocus ? (
          <p className="muted small">上方清單用的標籤與自訂欄位設定在這裡；從下方看板拖上來的卡片仍沿用原看板的標籤。</p>
        ) : board.projectId ? (
          <p className="muted small">這是共用專案。要離開或刪除，請到看板上方的「成員」。</p>
        ) : (
          <section>
            <h4>危險區域</h4>
            <ConfirmButton
              className="btn danger"
              confirmText={`再按一次刪除「${board.title}」（卡片會放進垃圾桶）`}
              onConfirm={() => {
                dispatch({ type: 'deleteBoard', boardId: board.id })
                onDeleted()
              }}
            >
              刪除看板
            </ConfirmButton>
          </section>
        )}
      </div>
    </div>
  )
}

const SYNC_LABELS: Record<SyncStatus, string> = {
  local: '只存在這台裝置',
  connecting: '連線到雲端…',
  synced: '已同步',
  saving: '同步中…',
  error: '同步發生問題',
}

function SyncBadge({ status, error }: { status: SyncStatus; error: string }) {
  const icon =
    status === 'synced' ? (
      <Cloud size={16} />
    ) : status === 'error' ? (
      <CloudAlert size={16} />
    ) : status === 'local' ? (
      <CloudOff size={16} />
    ) : (
      <RefreshCw size={15} className="spin" />
    )
  return (
    <span className={'sync-badge ' + status} title={error || SYNC_LABELS[status]} role="status">
      {icon}
      <span className="btn-label">{SYNC_LABELS[status]}</span>
    </span>
  )
}

/** Whether the screen is phone-sized (the same width where the top bar drops its labels). */
function usePhone() {
  const query = '(max-width: 720px)'
  const [phone, setPhone] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const on = () => setPhone(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

/** One character for a board on a phone: its first letter (2026 年度專案 → 年), or its first character. */
function shortName(title: string): string {
  const t = title.trim()
  return t.match(/\p{L}/u)?.[0] ?? (Array.from(t)[0] || '板')
}
