import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Braces,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  HardDriveDownload,
  LayoutGrid,
  Mail,
  Monitor,
  Moon,
  NotebookPen,
  Palette,
  Paperclip,
  ScrollText,
  RotateCcw,
  Sparkles,
  SquareStack,
  Sun,
  Type,
  Users,
  X,
} from 'lucide-react'
import type { AppState, TabId, Theme } from '../types'
import type { Action } from '../store'
import { ACCENT_SWATCHES, FONT_NAMES, THEME_PRESETS, defaultTheme, isTheme } from '../theme'
import { ColorPicker, Segmented, Slider, Toggle } from './controls'
import { DataTransfer } from './DataTransfer'
import { MembersSettings } from './MembersSettings'
import { BeamupConnect } from './BeamupConnect'
import { CalendarConnect } from './CalendarConnect'
import { SyncLogPanel } from './SyncLogPanel'
import { CompanyCalendarSettings, FolioSettings } from './ExtensionSettings'
import { GrabitConnect } from './GrabitConnect'
import { MailConnect } from './MailConnect'
import { TAB_NAMES, VIEW_NAMES, extensionsOf, folioUrl, tabOrder, viewOrder } from '../extensions'
import type { CalendarAccount } from '../calendar'

interface Props {
  state: AppState
  dispatch: (a: Action) => void
  onClose: () => void
  /** Signed-in Supabase user; enables the Beamup and calendar connections. */
  userId?: string
  calendar?: { accounts: CalendarAccount[] | null; error: string; syncNow: () => void }
  /** Opens a board (from the shared project list under 成員與共用). */
  onOpenBoard?: (id: string) => void
  /** Page to open on (a link such as #company-calendar from the QR code on that page). */
  initialPage?: Page
}

export type Page = 'theme' | 'text' | 'layout' | 'card' | 'calendar' | 'beamup' | 'members' | 'backup' | 'json' | 'synclog' | 'auto' | 'folio' | 'company' | 'grabit' | 'tabs' | 'mail'

const PAGE_TITLES: Record<Page, string> = {
  theme: '主題與顏色',
  text: '文字',
  layout: '版面',
  card: '卡片',
  calendar: '行事曆同步',
  beamup: 'Beamup',
  members: '成員與共用',
  backup: '備份與搬家',
  json: '分享外觀',
  synclog: '同步紀錄',
  auto: '自動整理',
  folio: 'Folio 筆記',
  company: '公司行事曆',
  grabit: 'Grabit',
  tabs: '排列上方的分頁',
  mail: 'Outlook 郵件',
}
const MODE_NAMES: Record<Theme['mode'], string> = { light: '淺色', dark: '深色', system: '跟隨系統' }
const CARD_STYLE_NAMES: Record<Theme['cardStyle'], string> = { shadow: '陰影', flat: '平面', outline: '線框', glass: '玻璃' }
const PROVIDER_SHORT: Record<CalendarAccount['provider'], string> = { google: 'Google', microsoft: 'Outlook', icloud: 'iCloud' }

/** A titled block of rows, like an iOS settings group, with a line saying what the group is for. */
function SettingsGroup({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="settings-group">
      <div className="settings-group-title">{title}</div>
      <div className="settings-rows">{children}</div>
      {note && <p className="settings-group-note">{note}</p>}
    </div>
  )
}

/** One setting: its name, one line on what it does, and its current value. */
function Row({ icon, color, label, hint, value, onClick }: { icon: ReactNode; color: string; label: string; hint: string; value?: ReactNode; onClick: () => void }) {
  return (
    <button className="settings-row" onClick={onClick}>
      <span className="settings-icon" style={{ background: color }}>
        {icon}
      </span>
      <span className="settings-text">
        <span className="settings-label">{label}</span>
        <span className="settings-hint">{hint}</span>
      </span>
      {value !== undefined && value !== '' && <span className="settings-value">{value}</span>}
      <ChevronRight size={16} className="settings-chevron" />
    </button>
  )
}

/** What each page is for, shown at its top (pages that explain themselves at length are left out). */
const PAGE_INTROS: Partial<Record<Page, string>> = {
  theme: '選一組現成的配色，或自己挑淺色／深色和主色。',
  text: '換字型，或把整個 App 的字放大縮小。',
  layout: '調整清單的寬度、圓角、顏色深淺和疏密。',
  card: '卡片的外框樣式，以及標籤要顯示文字還是只顯示色條。',
  json: '把目前的外觀存成一段文字，傳給朋友；朋友貼上就能套用一樣的外觀。',
  auto: '讓卡片自己移動，不用每天手動整理。',
  tabs: '決定畫面最上方的按鈕，和打開看板後那排檢視（看板、表格…）要顯示哪些、怎麼排。用箭頭往前、往後移。',
}

/** Settings drawer: a menu of grouped rows; each opens its own page. */
export function AppearancePanel({ state, dispatch, onClose, userId, calendar, onOpenBoard, initialPage }: Props) {
  const sharedCount = Object.values(state.boards).filter((b) => b.projectId).length
  const t = state.theme
  const set = (patch: Partial<Theme>) => dispatch({ type: 'setTheme', patch })
  const [json, setJson] = useState('')
  const [jsonError, setJsonError] = useState('')
  const [page, setPage] = useState<Page | null>(initialPage ?? null)

  // Escape goes back a page first, then closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (page) setPage(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, page])

  return (
    <div className="drawer-backdrop" onMouseDown={onClose}>
      <aside className="drawer" onMouseDown={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          {page ? (
            <button className="settings-back" onClick={() => setPage(null)}>
              <ChevronLeft size={20} /> 設定
            </button>
          ) : (
            <span />
          )}
          <h3>{page ? PAGE_TITLES[page] : '設定'}</h3>
          <button className="btn close-btn" onClick={onClose} aria-label="關閉">
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body" key={page ?? 'home'}>
          {page === null && (
            <div className="settings-home">
              <SettingsGroup title="我與同事">
                <Row
                  icon={<Users size={16} />}
                  color="#007aff"
                  label="成員與共用"
                  hint="你的名字，以及和同事一起用的專案"
                  value={sharedCount ? `${sharedCount} 個專案` : ''}
                  onClick={() => setPage('members')}
                />
              </SettingsGroup>
              <SettingsGroup title="外觀" note="只改變你自己看到的樣子，不會影響同事。">
                <Row icon={<Palette size={16} />} color="#ff9500" label="主題與顏色" hint="淺色或深色、主要顏色" value={<><i className="dot" style={{ background: t.accent }} />{MODE_NAMES[t.mode]}</>} onClick={() => setPage('theme')} />
                <Row icon={<Type size={16} />} color="#5856d6" label="文字" hint="字型和字的大小" value={`${t.fontScale}%`} onClick={() => setPage('text')} />
                <Row icon={<LayoutGrid size={16} />} color="#34c759" label="版面" hint="清單寬度、圓角、疏密" onClick={() => setPage('layout')} />
                <Row icon={<SquareStack size={16} />} color="#ff2d55" label="卡片" hint="卡片的樣式和標籤顯示方式" value={CARD_STYLE_NAMES[t.cardStyle]} onClick={() => setPage('card')} />
                <Row icon={<Braces size={16} />} color="#636366" label="分享外觀" hint="把你的外觀設定傳給朋友，或套用別人的" onClick={() => setPage('json')} />
              </SettingsGroup>
              <SettingsGroup title="上方的分頁" note="Folio 和公司行事曆打開後，畫面最上方會多一個按鈕，一鍵切換過去。">
                <Row
                  icon={<ArrowUpDown size={16} />}
                  color="#5e5ce6"
                  label="排列與顯示"
                  hint="調整上方按鈕和看板檢視的順序，或把用不到的藏起來"
                  onClick={() => setPage('tabs')}
                />
                <Row
                  icon={<NotebookPen size={16} />}
                  color="#af52de"
                  label="Folio 筆記"
                  hint="在這裡直接打開你的 Folio 筆記（電腦和平板）"
                  value={extensionsOf(state.extensions).folio.enabled ? '開' : '關'}
                  onClick={() => setPage('folio')}
                />
                {userId && (
                  <Row
                    icon={<Building2 size={16} />}
                    color="#ff9f0a"
                    label="公司行事曆"
                    hint="用 iPhone 把公司的行程帶進來，和卡片一起看"
                    value={extensionsOf(state.extensions).companyCalendar.enabled ? '開' : '關'}
                    onClick={() => setPage('company')}
                  />
                )}
              </SettingsGroup>
              {userId && (
                <SettingsGroup title="和其他 App 連動">
                  {calendar && (
                    <Row
                      icon={<CalendarDays size={16} />}
                      color="#ff3b30"
                      label="行事曆同步"
                      hint="有日期的卡片和 Google／Outlook／iCloud 行事曆互相同步"
                      value={calendar.accounts?.length ? calendar.accounts.map((a) => PROVIDER_SHORT[a.provider]).join('、') : '未連接'}
                      onClick={() => setPage('calendar')}
                    />
                  )}
                  <Row icon={<Sparkles size={16} />} color="#30b0c7" label="Beamup" hint="在 Beamup 記下的待辦，自動變成這裡的卡片" onClick={() => setPage('beamup')} />
                  <Row icon={<Mail size={16} />} color="#0a84ff" label="Outlook 郵件" hint="公司信箱收到的行程信，自動變成卡片" onClick={() => setPage('mail')} />
                  <Row icon={<Paperclip size={16} />} color="#34c759" label="Grabit" hint="把 LINE 裡收到的檔案，加到卡片當附件" onClick={() => setPage('grabit')} />
                </SettingsGroup>
              )}
              <SettingsGroup title="自動整理">
                <Row
                  icon={<Clock size={16} />}
                  color="#0a84ff"
                  label="開始日自動移到進行中"
                  hint="卡片的開始日一到，自己跑到上方「進行中」"
                  value={state.automation?.startToDoing ? '開' : '關'}
                  onClick={() => setPage('auto')}
                />
              </SettingsGroup>
              <SettingsGroup title="資料與說明">
                <Row icon={<HardDriveDownload size={16} />} color="#8e8e93" label="備份與搬家" hint="把全部資料存一份，或搬到另一個地方" onClick={() => setPage('backup')} />
                <Row icon={<ScrollText size={16} />} color="#48484a" label="同步紀錄" hint="卡片不見或跑掉時，用來查發生了什麼" onClick={() => setPage('synclog')} />
                <Row icon={<GraduationCap size={16} />} color="#5856d6" label="教朋友架一份" hint="一步一步的圖文教學，讓朋友也有自己的 Mothership" onClick={() => window.open(window.claude ? 'https://antony910911.github.io/program_manager/setup.html' : './setup.html', '_blank', 'noopener')} />
              </SettingsGroup>
            </div>
          )}
          {page && PAGE_INTROS[page] && <p className="settings-intro">{PAGE_INTROS[page]}</p>}
          {page === 'theme' && (
            <>
            <section>
              <div className="field-label">主題預設</div>
              <div className="preset-grid">
                {THEME_PRESETS.map((p) => {
                  const accent = p.theme.accent ?? t.accent
                  const dark = p.theme.mode === 'dark'
                  return (
                    <button key={p.name} className="preset" onClick={() => set({ ...defaultTheme, ...p.theme })}>
                      <span
                        className="preset-preview"
                        style={{ background: dark ? '#111827' : '#f1f5f9', borderRadius: Math.min(p.theme.radius ?? 12, 12) }}
                      >
                        <span style={{ background: accent }} />
                        <span style={{ background: dark ? '#374151' : '#fff' }} />
                        <span style={{ background: dark ? '#374151' : '#fff' }} />
                      </span>
                      {p.name}
                    </button>
                  )
                })}
              </div>
            </section>
            <section>
              <div className="field-label">模式</div>
              <Segmented
                value={t.mode}
                onChange={(mode) => set({ mode })}
                options={[
                  {
                    value: 'light',
                    label: (
                      <>
                        <Sun size={14} /> 淺色
                      </>
                    ),
                  },
                  {
                    value: 'dark',
                    label: (
                      <>
                        <Moon size={14} /> 深色
                      </>
                    ),
                  },
                  {
                    value: 'system',
                    label: (
                      <>
                        <Monitor size={14} /> 系統
                      </>
                    ),
                  },
                ]}
              />
            </section>
            <section>
              <div className="field-label">主色</div>
              <ColorPicker value={t.accent} swatches={ACCENT_SWATCHES} onChange={(accent) => set({ accent })} />
            </section>
            <button className="btn wide" onClick={() => set(defaultTheme)}>
              <RotateCcw size={14} /> 還原預設外觀
            </button>
            </>
          )}
          {page === 'text' && (
            <>
            <section>
              <Segmented
                value={t.font}
                onChange={(font) => set({ font })}
                options={(Object.keys(FONT_NAMES) as Theme['font'][]).map((f) => ({ value: f, label: FONT_NAMES[f] }))}
              />
              <Slider
                label="文字大小"
                value={t.fontScale}
                min={85}
                max={125}
                step={5}
                unit="%"
                onChange={(fontScale) => set({ fontScale })}
              />
            </section>
            </>
          )}
          {page === 'layout' && (
            <>
            <section>
              <Slider label="圓角" value={t.radius} min={10} max={28} unit="px" onChange={(radius) => set({ radius })} />
              <Slider
                label="清單寬度"
                value={t.listWidth}
                min={220}
                max={380}
                step={10}
                unit="px"
                onChange={(listWidth) => set({ listWidth })}
              />
              <Slider
                label="清單與卡片顏色飽和度"
                value={t.colorStrength}
                min={20}
                max={100}
                step={5}
                unit="%"
                onChange={(colorStrength) => set({ colorStrength })}
              />
              <Slider
                label="清單不透明度"
                value={t.listOpacity}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(listOpacity) => set({ listOpacity })}
              />
              <div className="field-label">密度</div>
              <Segmented
                value={t.density}
                onChange={(density) => set({ density })}
                options={[
                  { value: 'compact', label: '緊湊' },
                  { value: 'comfortable', label: '適中' },
                  { value: 'spacious', label: '寬鬆' },
                ]}
              />
              <Toggle label="毛玻璃效果" checked={t.blur} onChange={(blur) => set({ blur })} />
            <div className="field-label">首頁面板</div>
            <Segmented
              value={t.panels ?? 'solid'}
              onChange={(panels) => set({ panels })}
              options={[
                { value: 'solid', label: '實色' },
                { value: 'glass', label: '玻璃' },
                { value: 'clear', label: '透明' },
              ]}
            />
            </section>
            </>
          )}
          {page === 'card' && (
            <>
            <section>
              <div className="field-label">卡片樣式</div>
              <Segmented
                value={t.cardStyle}
                onChange={(cardStyle) => set({ cardStyle })}
                options={[
                  { value: 'shadow', label: '陰影' },
                  { value: 'flat', label: '平面' },
                  { value: 'outline', label: '線框' },
                  { value: 'glass', label: '玻璃' },
                ]}
              />
              <div className="field-label">標籤顯示</div>
              <Segmented
                value={t.labelStyle}
                onChange={(labelStyle) => set({ labelStyle })}
                options={[
                  { value: 'pill', label: '顯示文字' },
                  { value: 'bar', label: '色條' },
                ]}
              />
            </section>
            </>
          )}
          {page === 'calendar' && userId && calendar && <CalendarConnect {...calendar} />}
          {page === 'beamup' && userId && <BeamupConnect userId={userId} />}
          {page === 'members' && <MembersSettings state={state} dispatch={dispatch} onOpenBoard={onOpenBoard} />}
          {page === 'backup' && <DataTransfer state={state} dispatch={dispatch} />}
          {page === 'synclog' && <SyncLogPanel />}
          {page === 'folio' && <FolioSettings state={state} dispatch={dispatch} />}
          {page === 'grabit' && userId && <GrabitConnect userId={userId} />}
          {page === 'mail' && userId && <MailConnect state={state} userId={userId} />}
          {page === 'tabs' && <TabsSettings state={state} dispatch={dispatch} userId={userId} />}
          {page === 'company' && <CompanyCalendarSettings state={state} dispatch={dispatch} userId={userId} />}
          {page === 'auto' && (
            <section>
              <Toggle
                label="開始日自動移到「進行中」"
                checked={!!state.automation?.startToDoing}
                onChange={(startToDoing) => dispatch({ type: 'setAutomation', startToDoing })}
              />
              <p className="muted small">
                專案裡設了開始日的卡片，到了開始那天會自己移到雙層模式上面的「進行中」清單，卡片還是記得它屬於哪個專案。已完成或封存的卡片不會動。
              </p>
              <p className="muted small">
                移上去之後你再把它拖回專案，它就不會再被拉上去，除非你把開始日改到更後面的日子。打開這個開關之前就已經開始的卡片不會一次全部湧上來。
              </p>
              <p className="muted small">打開 App 時、切回 App 時，以及開著的時候每 10 分鐘檢查一次。</p>
            </section>
          )}
          {page === 'json' && (
            <>
            <section>
              <div className="row">
                <button className="btn" onClick={() => setJson(JSON.stringify(t, null, 2))}>
                  匯出目前主題
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    try {
                      const parsed: unknown = JSON.parse(json)
                      if (!isTheme(parsed)) throw new Error()
                      set({ ...defaultTheme, ...parsed })
                      setJsonError('')
                    } catch {
                      setJsonError('JSON 格式不正確')
                    }
                  }}
                >
                  套用 JSON
                </button>
              </div>
              <textarea
                className="mono"
                rows={6}
                placeholder="貼上主題 JSON，或按「匯出」取得目前設定，複製分享給別人"
                value={json}
                onChange={(e) => setJson(e.target.value)}
              />
              {jsonError && <div className="error-text">{jsonError}</div>}
            </section>
            </>
          )}
        </div>
        <footer className="drawer-foot">
          <button className="btn primary wide" onClick={onClose}>
            完成
          </button>
          <div className="build-tag">版本 {__BUILD__}</div>
        </footer>
      </aside>
    </div>
  )
}

/** Rows to put in order (arrows) and show or hide (switch). `locked` ones can't be hidden. */
function OrderList<T extends string>({
  order,
  hidden,
  names,
  notes = {},
  locked = [],
  onChange,
}: {
  order: T[]
  hidden: T[]
  names: Record<T, string>
  notes?: Partial<Record<T, string>>
  locked?: T[]
  onChange: (next: { order: T[]; hidden: T[] }) => void
}) {
  const move = (i: number, by: number) => {
    const next = [...order]
    const [t] = next.splice(i, 1)
    next.splice(i + by, 0, t)
    onChange({ order: next, hidden })
  }
  return (
    <div className="tab-order">
      {order.map((t, i) => (
        <div key={t} className="tab-order-row">
          <div className="tab-order-text">
            <strong>{names[t]}</strong>
            {notes[t] && <span className="muted small">{notes[t]}</span>}
          </div>
          <button className="icon-btn" disabled={i === 0} aria-label={`${names[t]}往前`} title="往前" onClick={() => move(i, -1)}>
            <ArrowUp size={16} />
          </button>
          <button className="icon-btn" disabled={i === order.length - 1} aria-label={`${names[t]}往後`} title="往後" onClick={() => move(i, 1)}>
            <ArrowDown size={16} />
          </button>
          {locked.includes(t) ? (
            <span className="tab-order-locked muted small">一定顯示</span>
          ) : (
            <Toggle
              label="顯示"
              checked={!hidden.includes(t)}
              onChange={(on) => onChange({ order, hidden: on ? hidden.filter((x) => x !== t) : [...hidden, t] })}
            />
          )}
        </div>
      ))}
    </div>
  )
}

/** 設定 › 上方的分頁 › 排列與顯示: the top buttons, and the view tabs inside a board. */
function TabsSettings({ state, dispatch, userId }: { state: AppState; dispatch: (a: Action) => void; userId?: string }) {
  // Folio and the company calendar show only once they are set up on their own pages.
  const notReady: Partial<Record<TabId, string>> = {
    folio: folioUrl(state.extensions) ? '手機上不顯示' : '還沒打開：到「Folio 筆記」填好網址後才會出現（手機上不顯示）',
    company: userId && extensionsOf(state.extensions).companyCalendar.enabled ? undefined : '還沒打開：到「公司行事曆」打開後才會出現',
  }
  return (
    <>
      <section>
        <div className="field-label">畫面最上方的按鈕</div>
        <OrderList
          order={tabOrder(state.tabs)}
          hidden={state.tabs?.hidden ?? []}
          names={TAB_NAMES}
          notes={notReady}
          onChange={(tabs) => dispatch({ type: 'setTabs', tabs })}
        />
        <p className="muted small">藏起來的按鈕不會消失：左上角的 Mothership 標誌一樣可以回到看板首頁。</p>
      </section>
      <section>
        <div className="field-label">打開看板後的檢視（看板、表格、行事曆…）</div>
        <OrderList
          order={viewOrder(state.views)}
          hidden={state.views?.hidden ?? []}
          names={VIEW_NAMES}
          locked={['board']}
          onChange={(views) => dispatch({ type: 'setViews', views })}
        />
      </section>
    </>
  )
}
