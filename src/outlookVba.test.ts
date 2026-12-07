import { test } from 'node:test'
import assert from 'node:assert/strict'
import { outlookVba } from './outlookVba.ts'

const config = {
  url: 'https://example.supabase.co/rest/v1/rpc/mail_push',
  apiKey: 'fake-anon-key',
  key: 'fake-write-only-code',
  list: '行事曆 "A"',
  subjectFilter: '會議',
  approved: false,
  automatic: false,
  includeBody: false,
}

test('unapproved mode only generates synthetic connection and card tests', () => {
  const code = outlookVba({ ...config, automatic: true, includeBody: true })
  assert.match(code, /Public Sub MothershipTestConnection/)
  assert.match(code, /Public Sub MothershipTestCard/)
  assert.doesNotMatch(code, /Application_NewMailEx|MothershipSendSelected|mail\.Body|mail\.Subject/)
})

test('approval alone permits manual filtered selection, not background or body', () => {
  const code = outlookVba({ ...config, approved: true })
  assert.match(code, /Public Sub MothershipSendSelected/)
  assert.match(code, /MothershipMatches/)
  assert.match(code, /vbDefaultButton2/)
  assert.doesNotMatch(code, /Application_NewMailEx|mail\.Body|mail\.SenderName/)
})

test('automatic arrival and body require explicit independent choices', () => {
  const code = outlookVba({ ...config, approved: true, automatic: true, includeBody: true })
  assert.match(code, /Application_NewMailEx/)
  assert.match(code, /parent\.StoreID <> inbox\.StoreID/)
  assert.match(code, /Left\$\(mail\.Body, 20000\)/)
  assert.doesNotMatch(code, /mail\.Attachments/)
})

test('empty filter prevents real mail exports even with every toggle on', () => {
  const code = outlookVba({ ...config, subjectFilter: '  ', approved: true, automatic: true, includeBody: true })
  assert.doesNotMatch(code, /Application_NewMailEx|MothershipSendSelected/)
})

test('Chinese config emits ASCII source, escapes quotes and uses private key at runtime', () => {
  const code = outlookVba(config)
  assert.match(code, /ChrW\(/)
  assert.match(code, /""A""/)
  assert.match(code, /fake-write-only-code/)
  assert.match(code, /http\.Option\(6\) = False/)
  assert.equal(/[^\x00-\x7f]/.test(code), false)
  assert.ok(code.split('\n').every(line => line.length < 1023))
})
