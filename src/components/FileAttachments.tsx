import { useEffect, useRef, useState } from 'react'
import { Download, FileText, Image as ImageIcon, Upload, X } from 'lucide-react'
import type { Card, CardFile } from '../types'
import { uid } from '../store'
import { MAX_FILE_BYTES, canUpload, deleteCardFile, fileLink, formatBytes, isImage, uploadCardFile } from '../files'

const NO_FILES: CardFile[] = []

/**
 * 卡片 › 檔案: files uploaded straight to the card (Supabase Storage). Shown next to the Grabit attachments.
 * Images get a small preview; anything else opens or downloads in a new tab.
 */
export function FileAttachments({
  card,
  projectId,
  readOnly,
  update,
}: {
  card: Card
  /** Shared project of the card's board: its members can open the files. */
  projectId?: string
  readOnly: boolean
  update: (patch: Partial<Card>) => void
}) {
  const files = card.files ?? NO_FILES
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string[]>([])
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  // Latest files, so uploads that finish one after another all land on the card.
  const latest = useRef(files)
  useEffect(() => {
    latest.current = files
  }, [files])
  const uploadable = canUpload() && !readOnly
  if (!uploadable && files.length === 0) return null

  const upload = async (list: FileList | File[]) => {
    setError('')
    for (const file of Array.from(list)) {
      setBusy((b) => [...b, file.name])
      try {
        const f = await uploadCardFile(file, card.id, projectId, uid())
        latest.current = [...latest.current, f]
        update({ files: latest.current })
      } catch (e) {
        setError((e as Error).message)
      }
      setBusy((b) => b.filter((n) => n !== file.name))
    }
  }
  const open = async (f: CardFile, download = false) => {
    // Open the tab inside the click so Safari doesn't block it, then point it at the signed link.
    const tab = window.open('about:blank', '_blank')
    try {
      const url = await fileLink(f, download)
      if (tab) tab.location.replace(url)
      else window.open(url, '_blank')
    } catch (e) {
      tab?.close()
      setError((e as Error).message)
    }
  }
  const remove = (f: CardFile) => {
    update({ files: files.filter((x) => x.id !== f.id) })
    deleteCardFile(f).catch(() => undefined)
  }

  return (
    <section
      className={'file-drop' + (over ? ' over' : '')}
      onDragOver={(e) => {
        if (!uploadable || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!uploadable || !e.dataTransfer.files.length) return
        e.preventDefault()
        setOver(false)
        void upload(e.dataTransfer.files)
      }}
    >
      <h4>
        <Upload size={15} /> 檔案 {files.length > 0 && <span className="muted">({files.length})</span>}
      </h4>
      {files.map((f) => (
        <div key={f.id} className="attachment">
          {isImage(f) ? <FileThumb file={f} /> : <FileText size={16} />}
          <button className="attachment-name" onClick={() => void open(f)} title="在新分頁開啟">
            {f.name}
          </button>
          <span className="muted small" title={projectId && !f.path.startsWith(`p/${projectId}/`) ? '這個檔案是卡片放進共用專案之前上傳的，只有上傳的人打得開；要讓大家都能開，請重新上傳一次。' : undefined}>
            {projectId && !f.path.startsWith(`p/${projectId}/`) ? '只有上傳者能開' : formatBytes(f.size)}
          </span>
          <button className="icon-btn" aria-label="下載" title="下載" onClick={() => void open(f, true)}>
            <Download size={14} />
          </button>
          {!readOnly && (
            <button className="icon-btn" aria-label="刪除檔案" title="刪除檔案" onClick={() => remove(f)}>
              <X size={14} />
            </button>
          )}
        </div>
      ))}
      {busy.map((n) => (
        <div key={n} className="attachment uploading">
          <Upload size={16} />
          <span className="attachment-name">{n}</span>
          <span className="muted small">上傳中…</span>
        </div>
      ))}
      {uploadable && (
        <>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) void upload(e.target.files)
              e.target.value = ''
            }}
          />
          <button className="btn" onClick={() => input.current?.click()}>
            <Upload size={14} /> 上傳檔案
          </button>
          <span className="muted small file-hint">或把檔案拖到這裡，每個最多 {formatBytes(MAX_FILE_BYTES)}</span>
        </>
      )}
      {error && <p className="error-text">{error}</p>}
    </section>
  )
}

/** Small preview of an uploaded image (signed link, fetched when shown). */
function FileThumb({ file }: { file: CardFile }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    fileLink(file).then(
      (u) => alive && setSrc(u),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [file])
  return src ? <img className="file-thumb" src={src} alt="" /> : <ImageIcon size={16} />
}
