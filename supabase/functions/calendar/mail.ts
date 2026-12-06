// E-mails sent in by a Power Automate flow (supabase/mail.sql) and turned into cards. Shared by the app
// (src/store.ts ingestInbox) and the background sync (docs.ts ingestInbox), so both make the same card.
// Plain TypeScript with no imports: it runs in the browser, the Edge runtime and Node tests.

/** An e-mail as mail_push() stores it in the inbox (every field already cut to size there). */
export interface InboxMail {
  type: 'mail'
  /** Outlook's message id, so a flow that runs twice for one e-mail makes one card. */
  id: string
  subject?: string
  from?: string
  /** When it arrived, as Outlook gives it (ISO time, usually UTC). */
  received?: string
  /** The message body: HTML (as Outlook sends it) or plain text. */
  body?: string
  /** Title of the top (雙層模式) list to put it in; 待辦 when missing. */
  list?: string
  /** Due date for the card (YYYY-MM-DD), when the flow sets one. */
  due?: string
}

export const MAIL_DEFAULT_LIST = '待辦'
/** Longest card description made from an e-mail; the rest is cut with a note. */
export const MAIL_MAX_TEXT = 20000

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '', shy: '', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™' }

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })
}

/** Whether the text looks like HTML rather than plain text. */
export function isHtml(s: string): boolean {
  return /<(html|body|div|p|br|table|span|font|a|b|i|ul|ol|li|h[1-6])\b[^>]*>/i.test(s)
}

/**
 * Readable plain text from an e-mail's HTML: blocks and line breaks become new lines, list items get a bullet,
 * table cells are spaced apart, links keep their address, and styles, scripts and Outlook's hidden parts go.
 */
export function htmlToText(html: string): string {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script|title|xml|o:[a-z]+)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<a\b[^>]*?href\s*=\s*(["'])(https?:[^"']*)\1[^>]*>([\s\S]*?)<\/a\s*>/gi, (_, _q, href: string, inner: string) => {
      const text = inner.replace(/<[^>]*>/g, '').trim()
      const plain = decodeEntities(text)
      const url = decodeEntities(href)
      return !plain ? url : plain === url || plain.replace(/^https?:\/\//, '') === url.replace(/^https?:\/\//, '') ? plain : `${plain} (${url})`
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(td|th)\s*>/gi, '  ')
    .replace(/<\/?(p|div|tr|table|ul|ol|li|h[1-6]|blockquote|section|article|header|footer|pre|hr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  s = decodeEntities(s)
  return tidy(s)
}

/** Spaces collapsed within lines, at most one empty line in a row, trimmed. */
function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t ​]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** The e-mail's text as it goes on the card: from HTML when it is HTML, else as sent, cut to MAIL_MAX_TEXT. */
export function mailText(body: string | undefined): string {
  if (typeof body !== 'string' || !body) return ''
  const text = isHtml(body) ? htmlToText(body) : tidy(decodeEntities(body))
  return text.length > MAIL_MAX_TEXT ? text.slice(0, MAIL_MAX_TEXT).trimEnd() + '\n\n…（信件太長，後面省略了，請到 Outlook 看全文）' : text
}

/**
 * The card an e-mail becomes, or null when it isn't one. `when` formats the arrival time in the person's
 * time zone ("2026-12-06 14:03"); it gets a valid ISO time.
 */
export function mailCard(t: unknown, when: (iso: string) => string): { mailId: string; title: string; description: string; dueDate: string | null; list: string } | null {
  const m = t as Partial<InboxMail> | null
  if (!m || m.type !== 'mail' || typeof m.id !== 'string' || !m.id) return null
  const title = (typeof m.subject === 'string' ? m.subject.replace(/\s+/g, ' ').trim() : '') || '（沒有主旨的信）'
  const received = typeof m.received === 'string' && !isNaN(Date.parse(m.received)) ? when(new Date(m.received).toISOString()) : ''
  const from = typeof m.from === 'string' ? m.from.trim() : ''
  const head = [from && `寄件人：${from}`, received && `收到：${received}`].filter(Boolean).join('\n')
  const text = mailText(m.body)
  const description = [head, text].filter(Boolean).join('\n\n')
  const dueDate = typeof m.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.due) ? m.due : null
  const list = (typeof m.list === 'string' && m.list.trim()) || MAIL_DEFAULT_LIST
  return { mailId: m.id, title, description, dueDate, list }
}
