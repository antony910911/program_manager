import { useEffect, useRef, useState } from 'react'
import type { AppState } from './types'
import type { Action } from './store'
import { migrate } from './store'
import { mergeDoc } from './merge'
import { describeDoc, logSync } from './synclog'
import { supabase, supabaseCollection, usesSupabase } from './supabase'
import { docName, sharedDocId, splitDocId } from './docids'

/**
 * Cloud sync through the claude.ai artifact database, or Supabase on the self-hosted site (see supabase.ts).
 *
 * Everything lives in the viewer's private subtree `data/users/<id>/`, split into small documents
 * (each is capped at 256 KiB): `meta` (theme, members, board order, activity), one `board-<id>` per
 * board and one `list-<id>` per list holding that list's cards. Any device signed in to the same
 * account sees the same documents, live. On Supabase, boards of shared projects are stored in the project
 * instead, as `p/<projectId>/board-<id>` and `p/<projectId>/list-<id>` (docids.ts), and every member sees them.
 *
 * Merging is per document: a remote change is applied unless this device changed the same document
 * since the last sync, in which case both edits are merged card by card (merge.ts) and written back.
 * On Supabase each save only lands if the stored document is still the revision this device last saw;
 * otherwise the stored one is merged in first, so one device's save never undoes another's.
 *
 * Each stored document carries a revision number `_rev`, one more than the newest revision of it the
 * writer had seen. A snapshot holding an older revision than the one this device last wrote or saw is
 * stale (read before our write landed, or a late echo of an earlier write) and is ignored; otherwise it
 * would undo the edit, e.g. a renamed list jumping back to its old name.
 */

export type SyncStatus = 'local' | 'connecting' | 'synced' | 'saving' | 'error'

type Body = Record<string, unknown>

export function toDocs(s: AppState): Record<string, Body> {
  const docs: Record<string, Body> = {
    meta: {
      version: 1,
      theme: s.theme,
      focusBoardId: s.focusBoardId,
      boardOrder: s.boardOrder,
      members: s.members,
      currentMemberId: s.currentMemberId,
      // A shared project's activity is stored with the project (below), for every member to see.
      activity: s.activity.filter((a) => !s.boards[a.boardId]?.projectId).slice(0, 100),
      pet: s.pet,
      automation: s.automation,
      extensions: s.extensions,
      assignedSeen: s.assignedSeen?.slice(-500),
      tabs: s.tabs,
      views: s.views,
      home: s.home,
      sharedStarted: s.sharedStarted && Object.fromEntries(Object.entries(s.sharedStarted).filter(([id]) => s.cards[id])),
      assignedNew: s.assignedNew?.filter((id) => s.cards[id]),
      notify: s.notify,
      sharedCalHash: s.sharedCalHash,
    },
  }
  // Its own document so a full trash never pushes `meta` past the size cap.
  docs.trash = { items: s.trash }
  // A shared project's board and lists go to the project (p/<projectId>/…), see docids.ts.
  const at = (projectId: string | undefined, doc: string) => (projectId ? sharedDocId(projectId, doc) : doc)
  const listProject = new Map<string, string>()
  for (const b of Object.values(s.boards)) {
    const { projectId, ...board } = b
    docs[at(projectId, 'board-' + b.id)] = { board }
    if (projectId) for (const l of b.listIds) listProject.set(l, projectId)
  }
  const sharedActivity = new Map<string, AppState['activity']>()
  for (const a of s.activity) {
    const projectId = s.boards[a.boardId]?.projectId
    if (projectId) sharedActivity.set(projectId, [...(sharedActivity.get(projectId) ?? []), a])
  }
  for (const [projectId, items] of sharedActivity) docs[sharedDocId(projectId, 'activity')] = { items: items.slice(0, 100) }
  for (const l of Object.values(s.lists)) {
    const { projectId, ...list } = l
    docs[at(listProject.get(l.id) ?? projectId, 'list-' + l.id)] = { list, cards: l.cardIds.map((id) => s.cards[id]).filter(Boolean) }
  }
  return docs
}

export function fromDocs(docs: Record<string, Body>): AppState | null {
  const meta = docs.meta as Partial<AppState> | undefined
  if (!meta) return null
  const state = { ...meta, boards: {}, lists: {}, cards: {}, trash: (docs.trash?.items as AppState['trash']) ?? [] } as AppState
  for (const [id, body] of Object.entries(docs)) {
    const { projectId, doc } = splitDocId(id)
    if (doc.startsWith('board-')) {
      const { projectId: _saved, ...b } = body.board as AppState['boards'][string]
      state.boards[b.id] = projectId ? { ...b, projectId } : b
    } else if (projectId && doc === 'activity') {
      state.activity = [...(state.activity ?? []), ...((body.items as AppState['activity']) ?? [])]
    } else if (doc.startsWith('list-')) {
      const { projectId: _saved, ...l } = body.list as AppState['lists'][string]
      state.lists[l.id] = projectId ? { ...l, projectId } : l
      for (const c of body.cards as AppState['cards'][string][]) state.cards[c.id] = c
    }
  }
  // Own and shared projects' activity together, newest first.
  state.activity = [...(state.activity ?? [])].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  // A card saved in two lists (a move whose second write hadn't landed, see cardsFirst) stays in its own list.
  const seen = new Map<string, number>()
  for (const l of Object.values(state.lists)) for (const c of l.cardIds) seen.set(c, (seen.get(c) ?? 0) + 1)
  for (const l of Object.values(state.lists))
    if (l.cardIds.some((c) => seen.get(c)! > 1 && state.cards[c]?.listId !== l.id))
      state.lists[l.id] = { ...l, cardIds: l.cardIds.filter((c) => seen.get(c)! < 2 || state.cards[c]?.listId === l.id) }
  return state.boards[state.focusBoardId] ? state : null
}

/**
 * First load: the cloud copy wins over whatever this device had. When the cloud has no whole copy of this
 * account (no `meta` yet, e.g. a new account whose first documents are those of a shared project it just
 * joined), this device's own documents fill in what's missing, so they get uploaded rather than everything
 * the cloud has (the shared project!) being taken for deleted. `null`: not even that makes a whole state.
 */
export function firstLoad(remote: Record<string, string>, local: Record<string, string>): AppState | null {
  const parse = (docs: Record<string, string>) => fromDocs(Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.parse(v)])))
  const whole = parse(remote)
  if (whole) return whole
  const own = Object.fromEntries(Object.entries(local).filter(([id]) => !splitDocId(id).projectId && !(id in remote)))
  return parse({ ...own, ...remote })
}

/**
 * Whether a document that's gone from this device may be deleted in the cloud. A shared project's documents
 * belong to everyone in it: only when this device still has that project's board (a list deleted from it)
 * or just turned that board back into an own board (unshareBoard). Otherwise this device simply doesn't have
 * the project (not loaded yet, left, or an outdated copy) and must not wipe it for everyone.
 */
export function mayDelete(id: string, state: AppState, synced: Record<string, string>): boolean {
  const { projectId } = splitDocId(id)
  if (!projectId) return true
  if (Object.values(state.boards).some((b) => b.projectId === projectId)) return true
  return Object.keys(synced).some((k) => {
    const d = splitDocId(k)
    const board = d.projectId === projectId && d.doc.startsWith('board-') ? state.boards[d.doc.slice('board-'.length)] : undefined
    return !!board && !board.projectId
  })
}

/**
 * A card only leaves every list by going into the trash. If a document from the cloud would make one
 * vanish anyway (another device saving an outdated copy of a list), it stays where it was; the next save
 * writes it back.
 */
export function keepCards(prev: AppState, next: AppState): AppState {
  const where = (s: AppState) => {
    const m = new Map<string, string>()
    for (const l of Object.values(s.lists)) for (const c of l.cardIds) m.set(c, l.id)
    return m
  }
  const after = where(next)
  const trashed = new Set(next.trash.map((t) => t.card.id))
  // Lists of shared projects: when one is gone (the project was left or deleted), so are its cards. They
  // must not land in this user's own lists.
  const shared = new Set<string>()
  for (const b of Object.values(prev.boards)) if (b.projectId) for (const l of b.listIds) shared.add(l)
  for (const l of Object.values(prev.lists)) if (l.projectId) shared.add(l.id)
  let out = next
  for (const [cardId, listId] of where(prev)) {
    if (after.has(cardId) || trashed.has(cardId) || !prev.cards[cardId]) continue
    if (!out.lists[listId] && shared.has(listId)) continue
    const target = out.lists[listId] ? listId : out.boards[out.focusBoardId]?.listIds[0]
    if (!target) continue
    if (out === next) out = { ...next, lists: { ...next.lists }, cards: { ...next.cards } }
    out.lists[target] = { ...out.lists[target], cardIds: [...out.lists[target].cardIds, cardId] }
    out.cards[cardId] = { ...prev.cards[cardId], listId: target }
    logSync(`保留「${prev.cards[cardId].title}」：雲端的資料會讓它不見，留在「${out.lists[target].title}」`)
  }
  return out
}

/**
 * Saving order: lists that gained a card go before the rest. A move writes two lists; if the page is
 * suspended between them (switching apps right after a drop), the card is briefly in both, never in neither.
 */
function cardsFirst(ids: string[], local: Record<string, string>, synced: Record<string, string>): string[] {
  const cardsOf = (json: string | undefined) => {
    if (!json) return new Set<string>()
    const body = JSON.parse(json) as { cards?: { id: string }[] }
    return new Set((body.cards ?? []).map((c) => c.id))
  }
  const gains = (id: string) => {
    if (!docName(id).startsWith('list-')) return false
    const before = cardsOf(synced[id])
    return [...cardsOf(local[id])].some((c) => !before.has(c))
  }
  return [...ids.filter(gains), ...ids.filter((id) => !gains(id))]
}

const stringify = (docs: Record<string, Body>) => Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.stringify(v)]))

/** Splits a stored document into its content (as compared with local docs) and its revision. */
function unwrap(data: Body): { json: string; rev: number } {
  const { _rev, ...body } = data
  return { json: JSON.stringify(body), rev: typeof _rev === 'number' ? _rev : 0 }
}

/** A doc missing from a snapshot this soon after this device created it is a read from before the write. */
const CREATE_GRACE_MS = 2 * 60 * 1000

/** The cloud the app syncs to: claude.ai's artifact database, or Supabase on the self-hosted site. */
/**
 * `?offline` in the address: don't connect to the cloud at all, so what this device still has stored can be
 * looked at and copied out (設定 › 備份) without the cloud copy replacing it first.
 */
export const offlineMode = () => new URLSearchParams(location.search).has('offline')

async function connectBackend(): Promise<ClaudeDbCollection | null> {
  if (offlineMode()) return null
  const claude = window.claude
  if (claude) {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')])
    const uid = user ? await user.id() : null
    return db && uid ? db.collection('data/users/' + uid) : null
  }
  if (supabase) {
    const { data } = await supabase.auth.getSession()
    return data.session ? supabaseCollection(data.session.user.id) : null
  }
  return null
}

export function useCloudSync(state: AppState, dispatch: (a: Action) => void) {
  const [status, setStatus] = useState<SyncStatus>(() => (window.claude || usesSupabase() ? 'connecting' : 'local'))
  const [error, setError] = useState('')
  const stateRef = useRef(state)
  const col = useRef<ClaudeDbCollection | null>(null)
  // JSON of each document as last confirmed in the cloud.
  const synced = useRef<Record<string, string>>({})
  const ready = useRef(false)
  const flushing = useRef(false)
  const again = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Revision of each document as last written or seen, and when this device created a document.
  const revs = useRef<Record<string, number>>({})
  const created = useRef<Record<string, number>>({})

  useEffect(() => {
    stateRef.current = state
  }, [state])

  /**
   * Applies another writer's version of a document over this device's edit of it (both changes kept).
   * `current` is the stored document with its `_rev`, or null when it was deleted.
   */
  const takeRemote = (id: string, current: Body | null) => {
    const local = stringify(toDocs(stateRef.current))
    if (!current) {
      logSync(`衝突：${id} 雲端已刪除，重新建立`)
      delete synced.current[id]
      delete revs.current[id]
      return
    }
    const { json, rev } = unwrap(current)
    logSync(`衝突，合併：雲端 ${describeDoc(id, json, rev)}；本機 ${describeDoc(id, local[id])}`)
    const docs = { ...local }
    if (local[id] !== undefined) docs[id] = mergeDoc(id, synced.current[id], local[id], json)
    synced.current[id] = json
    revs.current[id] = rev
    const merged = fromDocs(Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.parse(v)])))
    if (merged) {
      const next = keepCards(stateRef.current, merged)
      // Ahead of the re-render, so the next save round starts from the merged state.
      stateRef.current = next
      dispatch({ type: 'hydrate', state: next })
    }
  }

  const flush = async () => {
    if (!col.current || !ready.current) return
    if (flushing.current) {
      again.current = true
      return
    }
    flushing.current = true
    let conflicts = 0
    try {
      do {
        again.current = false
        const local = stringify(toDocs(stateRef.current))
        const changed = cardsFirst(
          Object.keys(local).filter((id) => local[id] !== synced.current[id]),
          local,
          synced.current,
        )
        const removed = Object.keys(synced.current).filter((id) => !(id in local))
        if (!changed.length && !removed.length) break
        setStatus('saving')
        // One write at a time per document, as the store asks.
        let conflict = false
        for (const id of changed) {
          const rev = (revs.current[id] ?? 0) + 1
          if (synced.current[id] === undefined) created.current[id] = Date.now()
          const doc = col.current.doc(id)
          const body = { ...JSON.parse(local[id]), _rev: rev }
          if (doc.setIf) {
            const res = await doc.setIf(body, revs.current[id])
            if (!res.ok) {
              // Saved elsewhere since this device last saw it: merge, then save the merged version.
              if (++conflicts > 20) throw { code: 'unavailable', message: 'conflicts' } satisfies ClaudeDbError
              takeRemote(id, res.current)
              conflict = again.current = true
              break
            }
          } else await doc.set(body)
          synced.current[id] = local[id]
          revs.current[id] = rev
          logSync(`存 ${describeDoc(id, local[id], rev)}`)
        }
        if (conflict) continue
        for (const id of removed) {
          if (!mayDelete(id, stateRef.current, synced.current)) {
            logSync(`不刪除 ${id}：這台裝置沒有那個共用專案的看板`)
            delete synced.current[id]
            continue
          }
          await col.current.doc(id).delete()
          delete synced.current[id]
          delete created.current[id]
        }
      } while (again.current)
      setStatus('synced')
      setError('')
    } catch (e) {
      const err = e as ClaudeDbError
      logSync(`存檔失敗：${err.code ?? ''} ${err.message ?? ''}`)
      setStatus('error')
      setError(
        err.code === 'invalid_argument'
          ? '有一份資料太大，無法同步（可能是背景圖片或清單內卡片過多）。'
          : err.code === 'quota_exceeded'
            ? '雲端空間已滿。'
            : '暫時無法連線到雲端，稍後會再試。',
      )
      if (err.code !== 'invalid_argument' && err.code !== 'quota_exceeded') setTimeout(() => void flush(), 5000)
    } finally {
      flushing.current = false
    }
  }

  // Connect once.
  useEffect(() => {
    let unsub: (() => void) | undefined
    let cancelled = false
    void (async () => {
      const c = await connectBackend()
      if (cancelled) return
      if (!c) {
        setStatus('local')
        return
      }
      col.current = c
      unsub = c.onSnapshot(
        (snap) => {
          const remote: Record<string, string> = {}
          const remoteRev: Record<string, number> = {}
          for (const d of snap.docs)
            if (d.exists) {
              const { json, rev } = unwrap(d.data() as Body)
              remote[d.id] = json
              remoteRev[d.id] = rev
            }

          if (!ready.current) {
            // A cached empty answer may not be the truth yet; wait for the server.
            if (snap.empty && snap.metadata.fromCache) return
            ready.current = true
            if (snap.empty) {
              // First use on any device: upload what this device has.
              synced.current = {}
              void flush()
              return
            }
            // The cloud copy wins over whatever this device had stored locally (see firstLoad).
            logSync(`載入雲端資料（${Object.keys(remote).length} 份）${remote.meta ? '' : '，還沒有自己的資料，用這台裝置的補上'}`)
            revs.current = { ...remoteRev }
            const next = firstLoad(remote, stringify(toDocs(stateRef.current)))
            if (next) {
              synced.current = remote
              const hydrated = migrate(next)
              stateRef.current = hydrated
              dispatch({ type: 'hydrate', state: hydrated })
              // Uploads this device's own documents if the cloud had none yet.
              if (!remote.meta) void flush()
            } else {
              // Can't make sense of the cloud copy: keep this device's data and only add to the cloud, never delete.
              logSync('雲端資料不完整，保留這台裝置的資料')
              synced.current = {}
              void flush()
            }
            setStatus('synced')
            return
          }

          const local = stringify(toDocs(stateRef.current))
          const merged: Record<string, string> = {}
          const confirmed: Record<string, string> = {}
          for (const id of new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(synced.current)])) {
            const localChanged = local[id] !== synced.current[id]
            const known = revs.current[id] ?? 0
            // Older than what this device last wrote or saw: keep ours (and still count it as confirmed).
            const stale =
              remote[id] === undefined
                ? synced.current[id] !== undefined && Date.now() - (created.current[id] ?? 0) < CREATE_GRACE_MS
                : remote[id] !== synced.current[id] && remoteRev[id] < known
            // Changed both here and elsewhere: keep both edits (see merge.ts). Saving then sends the result.
            const both = localChanged && !stale && remote[id] !== undefined && local[id] !== undefined && remote[id] !== synced.current[id]
            const value = both ? mergeDoc(id, synced.current[id], local[id], remote[id]) : localChanged || stale ? local[id] : remote[id]
            if (remote[id] !== undefined && remote[id] !== local[id]) {
              if (both) logSync(`兩邊都改，合併 ${describeDoc(id, remote[id], remoteRev[id])} + 本機 ${describeDoc(id, local[id])}`)
              else if (stale) logSync(`忽略較舊的 ${describeDoc(id, remote[id], remoteRev[id])}（已知 r${known}）`)
              else if (localChanged) logSync(`保留本機未存的 ${describeDoc(id, local[id])}`)
              else logSync(`收到 ${describeDoc(id, remote[id], remoteRev[id])}，取代本機 ${describeDoc(id, local[id])}`)
            }
            if (value !== undefined) merged[id] = value
            const base = stale ? synced.current[id] : remote[id]
            if (base !== undefined) confirmed[id] = base
            if (!stale && remote[id] !== undefined) revs.current[id] = Math.max(known, remoteRev[id])
          }
          synced.current = confirmed
          const changedFromLocal =
            Object.keys(merged).some((id) => merged[id] !== local[id]) || Object.keys(local).some((id) => !(id in merged))
          if (changedFromLocal) {
            const parsed = fromDocs(Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, JSON.parse(v)])))
            if (parsed) {
              // What loading tidies up in documents taken as they are from the cloud (a card briefly in two
              // lists while another device's move is half saved, fields filled in by migrate) isn't an edit
              // made here: count the tidied version as already saved, so an idle device doesn't write it
              // back over the other device's next save.
              const next = migrate(parsed)
              const tidied = stringify(toDocs(next))
              for (const id of Object.keys(merged))
                if (merged[id] === remote[id] && confirmed[id] === remote[id] && tidied[id] !== undefined) synced.current[id] = tidied[id]
              const kept = keepCards(stateRef.current, next)
              stateRef.current = kept
              dispatch({ type: 'hydrate', state: kept })
            }
          }
          void flush()
        },
        () => {
          setStatus('error')
          setError('雲端同步中斷了，重新整理頁面可以重新連線。')
        },
      )
    })()
    return () => {
      cancelled = true
      unsub?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Leaving the app (switching to Beamup, locking the phone) saves right away: the page may be suspended
  // before the usual short delay is up.
  useEffect(() => {
    const now = () => {
      clearTimeout(timer.current)
      void flush()
    }
    const onHide = () => document.visibilityState === 'hidden' && now()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', now)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', now)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Save shortly after each change.
  useEffect(() => {
    if (!ready.current) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 600)
    return () => clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  return { status, error }
}
