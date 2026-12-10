import { useEffect, useState } from 'react'
import { Check, Copy, Link2, LogOut, Mail, Trash2, Undo2, UserRound, Users, X } from 'lucide-react'
import type { Board } from '../types'
import type { Action } from '../store'
import { formatDateTime } from '../store'
import { ACCENT_SWATCHES } from '../theme'
import {
  ROLE_NAMES,
  addMemberByEmail,
  createInvite,
  createProject,
  deleteProject,
  inviteLink,
  listEmailInvites,
  listInvites,
  removeEmailInvite,
  removeMember,
  revokeInvite,
  saveProfile,
  setMemberRole,
  useProjectsContext,
} from '../projects'
import type { Invite, Role } from '../projects'
import { reloadDocs, supabase } from '../supabase'
import { Avatar } from './common'
import { ColorPicker, ConfirmButton, Segmented } from './controls'

/**
 * 共用與成員: turn a board into a shared project, invite people with a link, manage members and roles,
 * leave or delete the project. Also where each person sets the name others see.
 */
export function ShareDialog({ board, dispatch, onClose, onGone }: { board: Board; dispatch: (a: Action) => void; onClose: () => void; onGone: () => void }) {
  const ctx = useProjectsContext()
  const project = board.projectId ? ctx.projects[board.projectId] : undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const act = async (f: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await f()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal narrow share-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <button className="modal-close icon-btn" aria-label="關閉" onClick={onClose}>
          <X size={18} />
        </button>
        <h3>
          <Users size={18} /> 共用與成員
        </h3>

        {!ctx.available ? (
          <p className="muted">
            這個網站的資料庫還沒啟用共用專案。請管理員在 Supabase 的 SQL Editor 執行 <code>supabase/shared.sql</code>（步驟在 setup.html）。
          </p>
        ) : !board.projectId ? (
          <section>
            <p>
              把「{board.title}」轉成共用專案後，你可以用邀請連結請同事加入。加入的人會在自己的看板列表看到這個專案，一起編輯、互相指派卡片。你其他的看板還是只有你看得到。
            </p>
            <ul className="muted small share-notes">
              <li>停在上方待辦／進行中／急件裡、屬於這個看板的卡片，會先送回看板裡，讓每個人都看得到。</li>
              <li>共用專案的卡片一樣可以拉到你的上方清單；同事那邊它還是在專案裡。指派給你的卡片會同步到你的行事曆。</li>
              <li>卡片上原本的成員標籤會保留，但只有你看得到；之後請改成指派給加入的同事。</li>
            </ul>
            <button
              className="btn primary wide"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const id = await createProject(board.title)
                  dispatch({ type: 'shareBoard', boardId: board.id, projectId: id })
                  ctx.refresh()
                })
              }
            >
              <Users size={15} /> 轉成共用專案
            </button>
          </section>
        ) : !project ? (
          <p className="muted">讀取專案中…</p>
        ) : (
          <>
            <section>
              <h4>成員（{project.members.length}）</h4>
              {project.members.map((m) => {
                const self = m.userId === ctx.me
                return (
                  <div key={m.userId} className="row share-member">
                    <Avatar member={{ id: m.userId, name: m.name, color: m.color }} size={28} />
                    <span className="share-name">
                      {m.name}
                      {self && <span className="muted small">（你）</span>}
                    </span>
                    <span className="spacer" />
                    {project.myRole === 'owner' && !self ? (
                      <>
                        <select
                          value={m.role}
                          disabled={busy}
                          aria-label={`${m.name} 的角色`}
                          onChange={(e) => act(async () => {
                            await setMemberRole(project.id, m.userId, e.target.value as Role)
                            ctx.refresh()
                          })}
                        >
                          {(['owner', 'member', 'viewer'] as Role[]).map((r) => (
                            <option key={r} value={r}>
                              {ROLE_NAMES[r]}
                            </option>
                          ))}
                        </select>
                        <ConfirmButton
                          className="icon-btn"
                          label={`移除 ${m.name}`}
                          confirmText="再按一次移除"
                          onConfirm={() => act(async () => {
                            await removeMember(project.id, m.userId)
                            ctx.refresh()
                          })}
                        >
                          <Trash2 size={15} />
                        </ConfirmButton>
                      </>
                    ) : (
                      <span className="muted small">{ROLE_NAMES[m.role]}</span>
                    )}
                  </div>
                )
              })}
              <p className="muted small">擁有者可以邀請、移除成員和刪除專案；成員可以編輯卡片和清單；檢視者只能看。</p>
            </section>

            {project.myRole === 'owner' && <AddByEmail projectId={project.id} onAdded={ctx.refresh} />}
            {project.myRole === 'owner' && <InviteSection projectId={project.id} />}

            <ProfileSection />

            <section>
              <h4>離開或刪除</h4>
              <div className="row wrap">
                <ConfirmButton
                  className="btn"
                  confirmText="再按一次離開這個專案"
                  onConfirm={() => act(async () => {
                    await removeMember(project.id, ctx.me!)
                    ctx.refresh()
                    reloadDocs()
                    onGone()
                  })}
                >
                  <LogOut size={14} /> 離開專案
                </ConfirmButton>
                {project.myRole === 'owner' && project.members.length === 1 && (
                  <ConfirmButton
                    className="btn"
                    confirmText="再按一次轉回個人看板"
                    onConfirm={() => act(async () => {
                      dispatch({ type: 'unshareBoard', boardId: board.id })
                      // The project is deleted only once the board is safely saved as this user's own again.
                      if (!(await savedAsOwn(ctx.me!, board))) throw new Error('看板還沒存好，專案先保留著。等右上角顯示已同步後再按一次。')
                      await deleteProject(project.id)
                      ctx.refresh()
                      onClose()
                    })}
                  >
                    <Undo2 size={14} /> 轉回個人看板
                  </ConfirmButton>
                )}
                {project.myRole === 'owner' && (
                  <ConfirmButton
                    className="btn danger"
                    confirmText={`再按一次：所有人都會失去「${board.title}」`}
                    onConfirm={() => act(async () => {
                      await deleteProject(project.id)
                      ctx.refresh()
                      reloadDocs()
                      onGone()
                    })}
                  >
                    <Trash2 size={14} /> 刪除專案
                  </ConfirmButton>
                )}
              </div>
              <p className="muted small">
                {project.members.length === 1 && project.myRole === 'owner' && '只剩你一個人時，可以把專案轉回個人看板，卡片都會留著。'}
                離開後這個專案會從你的看板列表消失，其他人不受影響；要回來需要新的邀請連結。刪除專案會把看板和卡片從每個人那裡永久移除，無法復原。
              </p>
            </section>
          </>
        )}
        {error && <p className="error-text">{error}</p>}
      </div>
    </div>
  )
}

/** Like Grabit: the owner types a colleague's e-mail address; they're in as soon as they sign in. */
function AddByEmail({ projectId, onAdded }: { projectId: string; onAdded: () => void }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('member')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, setPending] = useState<{ email: string; role: Role }[]>([])
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let stopped = false
    listEmailInvites(projectId).then(
      (list) => !stopped && setPending(list),
      () => !stopped && setPending([]),
    )
    return () => {
      stopped = true
    }
  }, [projectId, tick])

  return (
    <section>
      <h4>
        <Mail size={15} /> 用 Email 加入成員
      </h4>
      <p className="muted small">輸入同事登入 Mothership 用的 Email。已經有帳號的人會直接加入；還沒註冊的，等他用這個 Email 註冊並登入後就會自動加入，不用點任何連結。</p>
      <form
        className="row wrap"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!email.trim()) return
          setBusy(true)
          setNote(null)
          try {
            const r = await addMemberByEmail(projectId, email.trim(), role)
            setNote({
              ok: true,
              text: r === 'added' ? `已加入 ${email.trim()}。` : `${email.trim()} 還沒有帳號，請他用這個 Email 註冊，登入後就會自動加入。`,
            })
            setEmail('')
            setTick((t) => t + 1)
            onAdded()
          } catch (err) {
            setNote({ ok: false, text: (err as Error).message })
          } finally {
            setBusy(false)
          }
        }}
      >
        <input type="email" placeholder="同事的 Email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="同事的 Email" />
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="角色">
          {(['member', 'viewer', 'owner'] as Role[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_NAMES[r]}
            </option>
          ))}
        </select>
        <button className="btn primary" disabled={busy || !email.trim()}>
          加入
        </button>
      </form>
      {note && <p className={note.ok ? 'ok-text' : 'error-text'}>{note.text}</p>}
      {pending.length > 0 && (
        <>
          <h5 className="muted small">等對方註冊後加入</h5>
          {pending.map((p) => (
            <div key={p.email} className="row small">
              <span>
                {p.email} · {ROLE_NAMES[p.role]}
              </span>
              <span className="spacer" />
              <ConfirmButton
                className="btn small"
                confirmText="再按一次取消"
                onConfirm={async () => {
                  try {
                    await removeEmailInvite(projectId, p.email)
                    setTick((t) => t + 1)
                  } catch (err) {
                    setNote({ ok: false, text: (err as Error).message })
                  }
                }}
              >
                取消
              </ConfirmButton>
            </div>
          ))}
        </>
      )}
    </section>
  )
}

function InviteSection({ projectId }: { projectId: string }) {
  const [role, setRole] = useState<Role>('member')
  const [days, setDays] = useState('7')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [invites, setInvites] = useState<Invite[]>([])
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [now] = useState(() => new Date().toISOString())

  useEffect(() => {
    let stopped = false
    listInvites(projectId).then(
      (list) => !stopped && setInvites(list),
      (e: Error) => !stopped && setError(e.message),
    )
    return () => {
      stopped = true
    }
  }, [projectId, tick])

  const active = invites.filter((i) => !i.revoked && i.expiresAt > now && (i.maxUses === null || i.uses < i.maxUses))

  return (
    <section>
      <h4>
        <Link2 size={15} /> 或用邀請連結
      </h4>
      <p className="muted small">不知道對方的 Email 時，可以產生一條連結，用 LINE、Teams 或 Email 傳給同事。對方登入（或註冊）後就會加入，之後直接登入就看得到這個專案，不用再點連結。</p>
      <div className="row wrap">
        <Segmented<Role>
          value={role}
          onChange={setRole}
          options={[
            { value: 'member', label: '成員' },
            { value: 'viewer', label: '檢視者' },
          ]}
        />
        <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="有效期限">
          <option value="1">1 天內有效</option>
          <option value="7">7 天內有效</option>
          <option value="30">30 天內有效</option>
        </select>
        <button
          className="btn primary"
          onClick={async () => {
            setError('')
            setCopied(false)
            try {
              const code = await createInvite(projectId, role, Number(days))
              setLink(inviteLink(code))
              setTick((t) => t + 1)
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          產生連結
        </button>
      </div>
      {link && (
        <div className="row invite-link">
          <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="邀請連結" />
          <button
            className="btn"
            onClick={() => {
              void navigator.clipboard?.writeText(link).then(() => setCopied(true))
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '已複製' : '複製'}
          </button>
        </div>
      )}
      {link && <p className="muted small">這條連結只會顯示這一次。拿到連結的人都能加入，請只傳給要邀請的人。</p>}
      {active.length > 0 && (
        <>
          <h5 className="muted small">有效的邀請連結</h5>
          {active.map((i) => (
            <div key={i.id} className="row small">
              <span>
                {ROLE_NAMES[i.role]} · 到 {formatDateTime(i.expiresAt).split(' ')[0]} · 已用 {i.uses} 次
              </span>
              <span className="spacer" />
              <ConfirmButton
                className="btn small"
                confirmText="再按一次撤銷"
                onConfirm={async () => {
                  try {
                    await revokeInvite(i.id)
                    setTick((t) => t + 1)
                  } catch (e) {
                    setError((e as Error).message)
                  }
                }}
              >
                撤銷
              </ConfirmButton>
            </div>
          ))}
        </>
      )}
      {error && <p className="error-text">{error}</p>}
    </section>
  )
}

/** The name and color others see on cards and in member lists. */
export function ProfileSection() {
  const ctx = useProjectsContext()
  const [name, setName] = useState(ctx.profile?.name ?? '')
  const [color, setColor] = useState(ctx.profile?.color ?? ACCENT_SWATCHES[0])
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const changed = name.trim() !== (ctx.profile?.name ?? '') || color !== (ctx.profile?.color ?? '')
  return (
    <section>
      <h4>
        <UserRound size={15} /> 你在共用專案裡的名字
      </h4>
      <div className="row">
        <Avatar member={{ id: 'me', name: name || '?', color }} size={28} />
        <input value={name} maxLength={40} placeholder="顯示名稱" onChange={(e) => setName(e.target.value)} />
        <button
          className="btn"
          disabled={!name.trim() || !changed}
          onClick={async () => {
            try {
              await saveProfile(ctx.me!, name.trim(), color)
              setNote({ ok: true, text: '已儲存。' })
              ctx.refresh()
            } catch (e) {
              setNote({ ok: false, text: (e as Error).message })
            }
          }}
        >
          儲存
        </button>
      </div>
      <ColorPicker value={color} swatches={ACCENT_SWATCHES} onChange={setColor} />
      {note && <p className={note.ok ? 'ok-text' : 'error-text'}>{note.text}</p>}
    </section>
  )
}

/** Waits (up to about 20 seconds) until the board and its lists are stored among this user's own documents. */
async function savedAsOwn(userId: string, board: Board): Promise<boolean> {
  if (!supabase) return false
  const want = ['board-' + board.id, ...board.listIds.map((l) => 'list-' + l)]
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    const { data } = await supabase.from('user_docs').select('doc_id').eq('user_id', userId).in('doc_id', want)
    if ((data ?? []).length === want.length) return true
  }
  return false
}
