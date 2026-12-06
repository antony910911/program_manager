// Outlook e-mails → cards: the private code the Power Automate flow sends with each e-mail (supabase/mail.sql),
// and the request the flow makes. The e-mails themselves arrive through the inbox (src/inbox.ts).
import { supabase } from './supabase'

export async function loadMailKey(userId: string): Promise<string | null> {
  const { data, error } = await supabase!.from('mail_keys').select('key').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return (data?.key as string | undefined) ?? null
}

/** Creates the code, or replaces it (a flow still using the old one stops working). */
export async function rotateMailKey(userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const { error } = await supabase!.from('mail_keys').upsert({ user_id: userId, key })
  if (error) throw error
  return key
}

/** What goes into Power Automate's HTTP action: address, headers and body (with Outlook's fields filled in). */
export function mailRequest(key: string, list: string): { url: string; headers: string; body: string } {
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
  const anon = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
  const field = (name: string) => `@{triggerOutputs()?['body/${name}']}`
  const body = {
    p_key: key,
    p_mail: {
      id: field('id'),
      subject: field('subject'),
      from: field('from'),
      received: field('receivedDateTime'),
      body: field('body'),
      list,
    },
  }
  return {
    url: `${base}/rest/v1/rpc/mail_push`,
    headers: JSON.stringify({ apikey: anon, 'Content-Type': 'application/json' }, null, 2),
    body: JSON.stringify(body, null, 2),
  }
}
