import { useEffect, useRef, useState } from 'react'
import { AlarmClock, AtSign, Bell, CheckCheck, MessageSquare, UserPlus } from 'lucide-react'
import type { AppState, ID } from '../types'
import type { Action } from '../store'
import { formatDate } from '../store'
import type { Notice, NoticeKind } from '../notifications'
import { notices, unreadNotices } from '../notifications'
import { useMembersContext } from '../projects'
import { Avatar } from './common'

const ICONS: Record<NoticeKind, typeof Bell> = {
  mention: AtSign,
  comment: MessageSquare,
  assigned: UserPlus,
  due: AlarmClock,
  overdue: AlarmClock,
}

/** When a notice happened, in words: 剛剛, 5 分鐘前, 3 小時前, then the date. */
function when(n: Notice, now: number): string {
  if (n.kind === 'due' || n.kind === 'overdue') return formatDate(n.at.slice(0, 10))
  const mins = Math.floor((now - Date.parse(n.at)) / 60000)
  if (mins < 1) return '剛剛'
  if (mins < 60) return `${mins} 分鐘前`
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} 小時前`
  return formatDate(n.at.slice(0, 10))
}

/** The bell in the top bar: unread count, and the list of notifications. */
export function NotificationBell({ state, dispatch, openCard }: { state: AppState; dispatch: (a: Action) => void; openCard: (id: ID) => void }) {
  const members = useMembersContext()
  const me = { ids: members.meIds, names: [members.me?.name, ...members.all.filter((m) => members.meIds.includes(m.id)).map((m) => m.name)].filter(Boolean) as string[] }
  const list = notices(state, me, members.all)
  const unread = unreadNotices(state, list)
  const [open, setOpen] = useState(false)
  // Time used for "5 分鐘前": taken when the panel opens.
  const [now, setNow] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const readIds = new Set(state.notify?.read ?? [])
  return (
    <div className="bell" ref={box}>
      <button
        className={'top-btn icon-only' + (open ? ' active' : '')}
        aria-label={unread.length ? `通知，${unread.length} 則未讀` : '通知'}
        title="通知"
        aria-expanded={open}
        onClick={() => {
          setNow(Date.now())
          setOpen((v) => !v)
        }}
      >
        <Bell size={16} />
        {unread.length > 0 && <span className="nav-dot">{unread.length > 99 ? '99+' : unread.length}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="通知">
          <div className="bell-head">
            <strong>通知</strong>
            <span className="spacer" />
            {unread.length > 0 && (
              <button className="btn small" onClick={() => dispatch({ type: 'readNotices', ids: unread.map((n) => n.id) })}>
                <CheckCheck size={13} /> 全部標為已讀
              </button>
            )}
          </div>
          {list.length === 0 && <p className="muted small bell-empty">目前沒有通知。有人在留言裡 @你、在你的卡片留言、指派卡片給你，或卡片快到期時，會出現在這裡。</p>}
          <ul className="bell-list">
            {list.slice(0, 50).map((n) => {
              const Icon = ICONS[n.kind]
              const by = n.by ? members.all.find((m) => m.id === n.by) : undefined
              return (
                <li key={n.id}>
                  <button
                    className={'bell-item' + (readIds.has(n.id) ? '' : ' unread') + (n.kind === 'overdue' ? ' overdue' : '')}
                    onClick={() => {
                      dispatch({ type: 'readNotices', ids: [n.id] })
                      setOpen(false)
                      openCard(n.cardId)
                    }}
                  >
                    {by ? <Avatar member={by} size={26} /> : <span className="bell-icon"><Icon size={14} /></span>}
                    <span className="bell-body">
                      <span className="bell-text">{n.text}</span>
                      {n.detail && <span className="bell-detail">{n.detail}</span>}
                      <span className="bell-when">
                        <Icon size={11} /> {when(n, now)}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
