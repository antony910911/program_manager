import { useEffect, useState } from 'react'
import { Copy, Mail, RefreshCw } from 'lucide-react'
import type { AppState } from '../types'
import { loadMailKey, mailRequest, rotateMailKey } from '../mail'
import { ConfirmButton } from './controls'
import { outlookVba } from '../outlookVba'

/** 設定 › Outlook 郵件: the code and the ready-to-paste request for the Power Automate flow (self-hosted site only). */
export function MailConnect({ state, userId }: { state: AppState; userId: string }) {
  const [secret, setSecret] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing-sql' | 'error'>('loading')
  const [note, setNote] = useState('')
  const [mode, setMode] = useState<'power' | 'vba'>('power')
  const [approved, setApproved] = useState(false)
  const [automatic, setAutomatic] = useState(false)
  const [includeBody, setIncludeBody] = useState(false)
  const [filter, setFilter] = useState('MOTHERSHIP-TEST')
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
  const macro = req && secret ? outlookVba({
    url: req.url, apiKey: (JSON.parse(req.headers) as { apikey: string }).apikey,
    key: secret, list, subjectFilter: filter, approved, automatic, includeBody,
  }) : ''
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNote(`已複製${what}。`)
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
        可使用 Power Automate 雲端流程，或在公司允許的情況下使用 Windows 傳統 Outlook VBA。兩者共用郵件接收 API；VBA 需要 Outlook 開啟。請勿將未獲核准的公司資料傳送到外部服務。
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
          <div className="field-label">連接方式</div>
          <div className="row">
            <button className={mode === 'power' ? 'btn primary' : 'btn'} onClick={() => setMode('power')}>Power Automate</button>
            <button className={mode === 'vba' ? 'btn primary' : 'btn'} onClick={() => setMode('vba')}>Outlook VBA</button>
          </div>
          {mode === 'power' && <>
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
          </>}
          {mode === 'vba' && <>
            <p className="muted small">限 Windows 傳統 Outlook（非新版 Outlook）。先使用合成測試卡，不讀取真實郵件；不修改巨集、安全性或網路限制。</p>
            <div className="field-label">主旨包含（必填；預設測試字串）</div>
            <input value={filter} maxLength={80} onChange={(e) => setFilter(e.target.value)} />
            <label><input type="checkbox" checked={approved} onChange={(e) => {
              setApproved(e.target.checked)
              if (!e.target.checked) { setAutomatic(false); setIncludeBody(false) }
            }} /> 已確認公司允許 Outlook VBA 及指定郵件資料傳送至此 Supabase 網址</label>
            {approved && <>
              <label><input type="checkbox" checked={automatic} onChange={(e) => setAutomatic(e.target.checked)} /> 已獲核准自動傳送符合主旨條件的新郵件（預設關閉）</label>
              <label><input type="checkbox" checked={includeBody} onChange={(e) => setIncludeBody(e.target.checked)} /> 已獲核准一併傳送寄件人與郵件純文字本文（預設只傳主旨、時間、識別碼；不傳附件）</label>
              {!filter.trim() && <p className="error-text">主旨篩選不可留空；目前僅產生測試巨集。</p>}
            </>}
            <p className="muted small">Alt+F11 → ThisOutlookSession，貼入巨集（若已有事件程式請合併，不要覆蓋）。存檔、重新啟動 Outlook；Alt+F8 執行 MothershipTestConnection 或 MothershipTestCard。正式手動匯入請選一封信並執行 MothershipSendSelected；自動模式需重新啟動後才測試新信。</p>
            <textarea className="mono" rows={12} readOnly value={macro} onFocus={(e) => e.target.select()} />
            <div className="row">
              <button className="btn primary" onClick={() => void copy(macro, 'Outlook VBA 巨集')}> <Copy size={14} /> 複製 VBA 巨集</button>
              <ConfirmButton className="btn" confirmText="再按一次：舊的連接碼會失效" onConfirm={() => void create()}><RefreshCw size={14} /> 換一組連接碼</ConfirmButton>
            </div>
            <p className="muted small">巨集含私人連接碼，請勿分享或上傳 GitHub；變更清單、篩選或連接碼後需重新複製安裝。不要同時啟用兩種匯入方式。若公司禁止巨集、資料外傳或 HTTP 連線，請停止並聯絡 IT。</p>
          </>}
        </>
      )}
      {status === 'ready' && note && <p className="ok-text">{note}</p>}
    </section>
  )
}
