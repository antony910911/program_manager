import { useEffect, useState } from 'react'
import { Copy, Mail, RefreshCw } from 'lucide-react'
import type { AppState } from '../types'
import { loadMailKey, mailRequest, rotateMailKey } from '../mail'
import { ConfirmButton } from './controls'

/** 設定 › Outlook 郵件: the code and the ready-to-paste request for the Power Automate flow (self-hosted site only). */
export function MailConnect({ state, userId }: { state: AppState; userId: string }) {
  const [secret, setSecret] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing-sql' | 'error'>('loading')
  const [note, setNote] = useState('')
  const topLists = state.boards[state.focusBoardId]?.listIds.map((id) => state.lists[id]?.title.trim()).filter((t): t is string => !!t) ?? []
  const [list, setList] = useState(topLists.includes('待辦') ? '待辦' : (topLists[0] ?? '待辦'))

  useEffect(() => {
    let alive = true
    loadMailKey(userId)
      .then((k) => alive && (setSecret(k), setStatus('ready')))
      .catch((e: { code?: string; message?: string }) => {
        if (!alive) return
        // 42P01 / PGRST205: table missing, i.e. supabase/mail.sql has not been run yet.
        setStatus(e?.code === '42P01' || e?.code === 'PGRST205' ? 'missing-sql' : 'error')
        setNote(e?.message ?? '')
      })
    return () => {
      alive = false
    }
  }, [userId])

  const create = async () => {
    try {
      setSecret(await rotateMailKey(userId))
      setNote('')
    } catch (e) {
      setNote((e as { message?: string }).message ?? '建立失敗')
    }
  }

  const req = secret ? mailRequest(secret, list) : null
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNote(`已複製${what}，貼到 Power Automate 的 HTTP 動作。`)
    } catch {
      setNote('無法自動複製，請全選文字後手動複製。')
    }
  }

  return (
    <section>
      <h4>
        <Mail size={15} /> Outlook 郵件變成卡片
      </h4>
      <p className="muted small">
        公司 Microsoft 365 信箱收到的行程信，由 Power Automate 雲端流程送過來，變成上方清單的卡片（主旨當標題，寄件人、時間和內文寫進描述）。流程在微軟雲端跑，電腦關機也會收；Mothership 下次打開時卡片就會出現（有連接行事曆並設定背景同步的話，雲端 5 分鐘內就先建好）。同一封信只會建一張卡。
      </p>
      {status === 'loading' && <p className="muted small">讀取中…</p>}
      {status === 'missing-sql' && (
        <p className="error-text">還差一步：到 Supabase 的 SQL Editor 先執行 supabase/inbox.sql，再執行 supabase/mail.sql，然後重新打開這個面板。</p>
      )}
      {status === 'error' && <p className="error-text">讀不到設定：{note}</p>}
      {status === 'ready' && !secret && (
        <button className="btn primary" onClick={() => void create()}>
          <Mail size={14} /> 產生連接碼
        </button>
      )}
      {status === 'ready' && req && (
        <>
          <div className="field-label">信要放進哪個清單（雙層模式上方）</div>
          <select value={list} onChange={(e) => setList(e.target.value)}>
            {[...new Set([...topLists, list])].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <div className="field-label">網址（URI），方法選 POST</div>
          <textarea className="mono" rows={2} readOnly value={req.url} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => void copy(req.url, '網址')}>
            <Copy size={14} /> 複製網址
          </button>
          <div className="field-label">標頭（Headers）</div>
          <textarea className="mono" rows={4} readOnly value={req.headers} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => void copy(req.headers, '標頭')}>
            <Copy size={14} /> 複製標頭
          </button>
          <div className="field-label">本文（Body）</div>
          <textarea className="mono" rows={12} readOnly value={req.body} onFocus={(e) => e.target.select()} />
          <div className="row">
            <button className="btn primary" onClick={() => void copy(req.body, '本文')}>
              <Copy size={14} /> 複製本文
            </button>
            <ConfirmButton className="btn" confirmText="再按一次：舊的連接碼會失效" onConfirm={() => void create()}>
              <RefreshCw size={14} /> 換一組連接碼
            </ConfirmButton>
          </div>
          <p className="muted small">
            本文裡的 @{'{…}'} 是 Power Automate 的動態內容，貼上後會自動換成每封信的主旨、寄件人、時間和內文。連接碼只能「送信進來」，讀不到任何資料；不小心外流就按「換一組」，再把新的本文貼回流程。
          </p>
        </>
      )}
      {status === 'ready' && note && <p className="ok-text">{note}</p>}
    </section>
  )
}
