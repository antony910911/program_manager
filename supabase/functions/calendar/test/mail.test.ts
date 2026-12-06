// Run: npm run test:calendar
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { htmlToText, mailCard, mailText, MAIL_MAX_TEXT } from '../mail.ts'

const when = (iso: string) => iso.slice(0, 16).replace('T', ' ')

test('Outlook HTML becomes readable text', () => {
  const html = `<html><head><style>p{color:red}</style><meta charset="utf-8"></head><body>
    <!--[if mso]><xml>junk</xml><![endif]-->
    <div class="WordSection1"><p class="MsoNormal">各位好，</p>
    <p>會議時間：12/8&nbsp;(一) 14:00&ndash;15:30<br>地點：3F 會議室 &amp; Teams</p>
    <ul><li>議程一</li><li>議程二</li></ul>
    <table><tr><td>日期</td><td>12/8</td></tr></table>
    <p><a href="https://teams.microsoft.com/l/meetup">加入 Teams 會議</a> <a href="https://x.com">https://x.com</a></p>
    <script>alert(1)</script></div></body></html>`
  assert.equal(
    htmlToText(html),
    '各位好，\n\n會議時間：12/8 (一) 14:00–15:30\n地點：3F 會議室 & Teams\n\n• 議程一\n\n• 議程二\n\n日期 12/8\n\n加入 Teams 會議 (https://teams.microsoft.com/l/meetup) https://x.com',
  )
})

test('plain text is kept as sent, and long mail is cut', () => {
  assert.equal(mailText('第一行\r\n\r\n\r\n\r\n第二行  有空白 &amp;'), '第一行\n\n第二行 有空白 &')
  const long = mailText('a'.repeat(MAIL_MAX_TEXT + 50))
  assert.ok(long.startsWith('a'.repeat(MAIL_MAX_TEXT)))
  assert.match(long, /信件太長/)
  assert.equal(mailText(undefined), '')
})

test('an e-mail becomes a card: subject, sender, time and text', () => {
  const c = mailCard(
    { type: 'mail', id: 'AAMk1', subject: ' 行程通知： 週一\n會議 ', from: 'boss@corp.com', received: '2026-12-06T06:03:00Z', body: '<p>Hi</p>', list: '行事曆', due: '2026-12-08' },
    when,
  )
  assert.deepEqual(c, {
    mailId: 'AAMk1',
    title: '行程通知： 週一 會議',
    description: '寄件人：boss@corp.com\n收到：2026-12-06 06:03\n\nHi',
    dueDate: '2026-12-08',
    list: '行事曆',
  })
})

test('missing parts fall back: no subject, bad time, no list, bad due date', () => {
  const c = mailCard({ type: 'mail', id: 'x', subject: '', received: 'yesterday', due: '12/8', list: ' ' }, when)
  assert.deepEqual(c, { mailId: 'x', title: '（沒有主旨的信）', description: '', dueDate: null, list: '待辦' })
  assert.equal(mailCard({ type: 'todo.created', id: 'x' }, when), null)
  assert.equal(mailCard({ type: 'mail' }, when), null)
  assert.equal(mailCard(null, when), null)
})
