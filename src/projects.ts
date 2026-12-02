import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { AppState, Board, ID, Member } from './types'
import { setActivityActor, setReadOnlyProjects } from './store'
import { reloadDocs, supabase, usesSupabase } from './supabase'
import { logSync } from './synclog'

/**
 * Shared projects (supabase/shared.sql): who is in which project with which role, display names, invite
 * links. The boards themselves sync like any other document (sync.ts, docids.ts).
 */

export type Role = 'owner' | 'member' | 'viewer'

export const ROLE_NAMES: Record<Role, string> = { owner: '擁有者', member: '成員', viewer: '檢視者' }

export interface ProjectMember {
  userId: string
  role: Role
  name: string
  color: string
}

export interface ProjectInfo {
  id: string
  name: string
  myRole: Role
  members: ProjectMember[]
}

export interface Invite {
  id: string
  role: Role
  expiresAt: string
  uses: number
  maxUses: number | null
  revoked: boolean
}

export interface Projects {
  /** Whether shared projects can be used here (Supabase site with shared.sql run). */
  available: boolean
  /** This user's account id. */
  me: string | null
  profile: { name: string; color: string } | null
  projects: Record<string, ProjectInfo>
  refresh: () => void
}

const empty: Projects = { available: false, me: null, profile: null, projects: {}, refresh: () => {} }

const MESSAGES: [RegExp, string][] = [
  [/invite link is invalid or expired/, '邀請連結無效、已過期或已被撤銷。請跟專案擁有者要一條新的。'],
  [/only owners can invite/, '只有擁有者可以邀請成員。'],
  [/at least one owner/, '專案至少要有一位擁有者。請先把另一位成員設成擁有者。'],
  [/invalid email/, 'Email 格式不正確。'],
  [/add_member_by_email|claim_email_invites|project_email_invites/, '要用 Email 加入成員，請管理員在 Supabase 再執行一次最新的 supabase/shared.sql。'],
  [/row-level security|permission denied/, '你沒有權限做這件事。'],
  [/does not exist|schema cache/, '這個網站的資料庫還沒啟用共用專案（需要執行 supabase/shared.sql）。'],
]

function friendly(e: { message?: string } | null | undefined): Error {
  const msg = e?.message ?? ''
  for (const [re, text] of MESSAGES) if (re.test(msg)) return new Error(text)
  return new Error(msg || '連不上雲端，請稍後再試。')
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('只有自架（Supabase）版本可以使用共用專案。')
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw friendly(error)
  return data as T
}

async function run(q: PromiseLike<{ error: { message?: string } | null }>) {
  const { error } = await q
  if (error) throw friendly(error)
}

export function useProjects(userId: string | undefined): Projects {
  const enabled = !!userId && usesSupabase()
  const [data, setData] = useState<Omit<Projects, 'refresh'>>(empty)
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    setActivityActor(enabled ? userId! : null)
  }, [enabled, userId])

  // Projects this user's e-mail address was added to before they had an account (add_member_by_email).
  useEffect(() => {
    if (!enabled || !supabase) return
    void supabase.rpc('claim_email_invites').then(({ data, error }) => {
      if (error) return // shared.sql from before e-mail invites: nothing to claim
      if (typeof data === 'number' && data > 0) {
        logSync(`用 Email 加入了 ${data} 個共用專案`)
        refresh()
        reloadDocs()
      }
    })
  }, [enabled, userId, refresh])

  useEffect(() => {
    if (!enabled || !supabase) return
    let stopped = false
    void (async () => {
      const sb = supabase!
      const [members, projects, profiles] = await Promise.all([
        sb.from('project_members').select('project_id, user_id, role'),
        sb.from('projects').select('id, name'),
        sb.from('profiles').select('user_id, display_name, color'),
      ])
      if (stopped) return
      const error = members.error ?? projects.error ?? profiles.error
      if (error) {
        logSync(`讀不到共用專案：${error.message}`)
        setData({ ...empty, me: userId! })
        setReadOnlyProjects([])
        return
      }
      const names = new Map((profiles.data ?? []).map((p) => [p.user_id as string, { name: (p.display_name as string) || '', color: p.color as string }]))
      const list: Record<string, ProjectInfo> = {}
      for (const p of projects.data ?? []) list[p.id as string] = { id: p.id as string, name: p.name as string, myRole: 'viewer', members: [] }
      for (const m of members.data ?? []) {
        const project = list[m.project_id as string]
        if (!project) continue
        const who = names.get(m.user_id as string)
        project.members.push({ userId: m.user_id as string, role: m.role as Role, name: who?.name || '（未命名）', color: who?.color ?? '#8e8e93' })
        if (m.user_id === userId) project.myRole = m.role as Role
      }
      const order: Record<Role, number> = { owner: 0, member: 1, viewer: 2 }
      for (const p of Object.values(list)) p.members.sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name))
      setReadOnlyProjects(Object.values(list).filter((p) => p.myRole === 'viewer').map((p) => p.id))
      const mine = names.get(userId!)
      setData({ available: true, me: userId!, profile: mine ?? null, projects: list })
    })()
    return () => {
      stopped = true
    }
  }, [enabled, userId, tick])

  // Someone joined, left, was removed or got another role: read the list (and, for this user, the boards) again.
  useEffect(() => {
    if (!enabled || !supabase) return
    const sb = supabase
    const channel = sb
      .channel('project-members-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_members' }, (payload) => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as { user_id?: string; project_id?: string }
        refresh()
        if (row.user_id === userId) reloadDocs()
      })
      .subscribe()
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      void sb.removeChannel(channel)
    }
  }, [enabled, userId, refresh])

  return useMemo(() => ({ ...data, refresh }), [data, refresh])
}

export const ProjectsContext = createContext<Projects>(empty)
export const useProjectsContext = () => useContext(ProjectsContext)

// ---- Actions (each one throws an Error with a message to show) ----

export const createProject = (name: string) => rpc<string>('create_project', { p_name: name })

export const createInvite = (projectId: string, role: Role, days: number) =>
  rpc<string>('create_invite', { p_project: projectId, p_role: role, p_days: days })

export async function joinProject(code: string): Promise<{ projectId: string; name: string; role: Role; already: boolean }> {
  const r = await rpc<{ project_id: string; name: string; role: Role; already: boolean }>('join_project', { p_code: code })
  return { projectId: r.project_id, name: r.name, role: r.role, already: r.already }
}

export const setMemberRole = (projectId: string, userId: string, role: Role) =>
  run(supabase!.from('project_members').update({ role }).eq('project_id', projectId).eq('user_id', userId))

export const removeMember = (projectId: string, userId: string) =>
  run(supabase!.from('project_members').delete().eq('project_id', projectId).eq('user_id', userId))

export const deleteProject = (projectId: string) => run(supabase!.from('projects').delete().eq('id', projectId))

export const renameProject = (projectId: string, name: string) => run(supabase!.from('projects').update({ name }).eq('id', projectId))

export async function listInvites(projectId: string): Promise<Invite[]> {
  const { data, error } = await supabase!
    .from('project_invites')
    .select('id, role, expires_at, uses, max_uses, revoked')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
  if (error) throw friendly(error)
  return data.map((r) => ({
    id: r.id as string,
    role: r.role as Role,
    expiresAt: r.expires_at as string,
    uses: r.uses as number,
    maxUses: r.max_uses as number | null,
    revoked: r.revoked as boolean,
  }))
}

/** 'added': they have an account and are in the project now; 'pending': added when they first sign in. */
export const addMemberByEmail = (projectId: string, email: string, role: Role) =>
  rpc<'added' | 'pending'>('add_member_by_email', { p_project: projectId, p_email: email, p_role: role })

export async function listEmailInvites(projectId: string): Promise<{ email: string; role: Role }[]> {
  const { data, error } = await supabase!.from('project_email_invites').select('email, role').eq('project_id', projectId).order('created_at')
  if (error) throw friendly(error)
  return data.map((r) => ({ email: r.email as string, role: r.role as Role }))
}

export const removeEmailInvite = (projectId: string, email: string) =>
  run(supabase!.from('project_email_invites').delete().eq('project_id', projectId).eq('email', email))

export const revokeInvite = (id: string) => run(supabase!.from('project_invites').update({ revoked: true }).eq('id', id))

export async function saveProfile(userId: string, name: string, color: string) {
  await run(supabase!.from('profiles').upsert({ user_id: userId, display_name: name.slice(0, 40), color, updated_at: new Date().toISOString() }))
}

// ---- Invite links ----

const JOIN_KEY = 'mothership:join'

export const inviteLink = (code: string) => `${location.origin}${location.pathname}#join=${code}`

/**
 * Keeps the code of an invite link that was opened (`…#join=<code>`) until the person has signed in, also
 * across signing up and confirming their e-mail address. Runs before the app renders.
 */
export function capturePendingJoin() {
  const m = /^#join=([A-Za-z0-9]+)$/.exec(location.hash)
  if (!m) return
  try {
    localStorage.setItem(JOIN_KEY, m[1])
  } catch {
    // no storage: the code is lost after signing in; the link can be opened again
  }
  history.replaceState(null, '', location.pathname + location.search)
}

export function takePendingJoin(): string | null {
  try {
    const code = localStorage.getItem(JOIN_KEY)
    localStorage.removeItem(JOIN_KEY)
    return code
  } catch {
    return null
  }
}

// ---- Members shown on cards ----

/**
 * Members for cards: a shared project's cards are assigned to its members (account ids), the user's own
 * boards keep using their own name tags (state.members).
 */
export interface Members {
  /** Everyone a card may name, for showing avatars. */
  all: Member[]
  /** Who can be picked on a card of this board. */
  forBoard: (board: Board | undefined) => Member[]
  /** "Me" on this board: the account on a shared project, otherwise the user's own member. */
  meFor: (board: Board | undefined) => ID
  /** Every id that means "me", for the 指派給我 filter. */
  meIds: ID[]
  /**
   * People to filter by across all boards (雙層模式): like `all`, but this user once. Their own "me" tag and
   * their account are the same person, so picking that one avatar filters by both.
   */
  everyone: Member[]
  /** This user, with the name and color others see in shared projects when one is set. */
  me: Member | undefined
  /** Name tags from before accounts (state.members other than "me"): only on this user's own data. */
  tags: Member[]
}

export function useMembers(state: AppState, { projects, me, profile }: Projects): Members {
  return useMemo(() => {
    const asMember = (m: ProjectMember): Member => ({ id: m.userId, name: m.name, color: m.color })
    const shared = new Map<ID, Member>()
    for (const p of Object.values(projects)) for (const m of p.members) shared.set(m.userId, asMember(m))
    // "Me" on this user's own boards looks the same as their account in shared projects.
    const own = state.members.map((m) => (m.id === state.currentMemberId && profile?.name ? { ...m, name: profile.name, color: profile.color } : m))
    const meMember = own.find((m) => m.id === state.currentMemberId)
    const tags = own.filter((m) => m.id !== state.currentMemberId)
    const forBoard = (board: Board | undefined) =>
      board?.projectId ? (projects[board.projectId]?.members ?? []).map(asMember) : own
    const others = [...shared.values()].filter((m) => m.id !== me && !own.some((o) => o.id === m.id))
    return {
      all: [...own, ...shared.values()],
      everyone: [...own, ...others],
      forBoard,
      meFor: (board) => (board?.projectId && me ? me : state.currentMemberId),
      meIds: me ? [state.currentMemberId, me] : [state.currentMemberId],
      me: meMember,
      tags,
    }
  }, [projects, me, profile, state.members, state.currentMemberId])
}

export const MembersContext = createContext<Members>({ all: [], everyone: [], forBoard: () => [], meFor: () => '', meIds: [], me: undefined, tags: [] })
/** Members as provided by App (see useMembers). */
export const useMembersContext = () => useContext(MembersContext)
