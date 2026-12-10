// Files uploaded to a card (Supabase Storage, bucket `attachments`; set up by supabase/attachments.sql).
//
// Where a file is stored decides who may open it (row level security on storage.objects):
//   u/<userId>/<cardId>/<fileId>.<ext>     a card on the user's own board: only that user
//   p/<projectId>/<cardId>/<fileId>.<ext>  a card on a shared project: every member of the project
// The card keeps only a reference (CardFile); the file name people see is kept there, not in the path,
// so any name works. Files are opened with a short-lived signed link.

import { supabase, usesSupabase } from './supabase'
import type { CardFile, ID } from './types'

export const BUCKET = 'attachments'
/** Must match file_size_limit in supabase/attachments.sql. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

/** Uploading needs the self-hosted (Supabase) site; on claude.ai or this browser only there is nowhere to put files. */
export const canUpload = () => usesSupabase()

const ext = (name: string) => {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name)
  return m ? '.' + m[1].toLowerCase() : ''
}

export function storagePath(owner: { projectId?: string; userId: string }, cardId: ID, fileId: ID, name: string): string {
  const root = owner.projectId ? `p/${owner.projectId}` : `u/${owner.userId}`
  return `${root}/${cardId}/${fileId}${ext(name)}`
}

export class UploadError extends Error {}

export async function uploadCardFile(file: File, cardId: ID, projectId: string | undefined, fileId: ID): Promise<CardFile> {
  const sb = supabase
  if (!sb || !canUpload()) throw new UploadError('上傳檔案需要自架（Supabase）版本。')
  if (file.size > MAX_FILE_BYTES) throw new UploadError(`「${file.name}」超過 ${formatBytes(MAX_FILE_BYTES)}，放不上去。`)
  const { data } = await sb.auth.getUser()
  const userId = data.user?.id
  if (!userId) throw new UploadError('要先登入才能上傳。')
  const path = storagePath({ projectId, userId }, cardId, fileId, file.name)
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false })
  if (error) {
    if (/bucket not found/i.test(error.message)) throw new UploadError('還沒設定檔案空間：請在 Supabase 執行 supabase/attachments.sql（見 DEPLOY.md）。')
    throw new UploadError(`上傳失敗：${error.message}`)
  }
  return { id: fileId, name: file.name, size: file.size, type: file.type, path, uploadedAt: new Date().toISOString(), uploadedBy: userId }
}

/** A link that opens the file for five minutes. */
export async function fileLink(f: CardFile, download = false): Promise<string> {
  const sb = supabase
  if (!sb) throw new UploadError('這個版本打不開上傳的檔案。')
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 300, download ? { download: f.name } : undefined)
  if (error || !data) throw new UploadError(error?.message.includes('not found') ? '檔案已經不在了。' : `開不了：${error?.message ?? ''}`)
  return data.signedUrl
}

export async function deleteCardFile(f: CardFile): Promise<void> {
  await supabase?.storage.from(BUCKET).remove([f.path])
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

export const isImage = (f: CardFile) => /^image\/(png|jpe?g|gif|webp|avif)$/i.test(f.type)
