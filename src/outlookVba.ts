/** Generate a pasteable classic Outlook VBA module. No credentials are committed:
 * the caller supplies the current, signed-in user's key at runtime. */
export interface OutlookVbaOptions {
  url: string
  apiKey: string
  key: string
  list: string
  subjectFilter: string
  approved: boolean
  automatic: boolean
  includeBody: boolean
}

/** Emit ASCII-only VBA source even for Chinese list names / subject filters. */
function vb(value: string): string {
  const parts: string[] = []
  let buf = ''
  const flush = () => {
    if (buf) parts.push('"' + buf.replace(/"/g, '""') + '"')
    buf = ''
  }
  for (let i = 0; i < value.length; i++) {
    const n = value.charCodeAt(i)
    if (n >= 32 && n <= 126) {
      buf += value[i]
      if (buf.length >= 120) flush()
    } else {
      flush()
      parts.push('ChrW(' + (n > 32767 ? n - 65536 : n) + ')')
    }
  }
  flush()
  if (!parts.length) return '""'
  const lines: string[] = []
  for (let i = 0; i < parts.length; i += 10) lines.push(parts.slice(i, i + 10).join(' & '))
  return lines.join(' & _\n        ')
}

export function outlookVba(options: OutlookVbaOptions): string {
  const { url, apiKey, key, list } = options
  const filter = options.subjectFilter.trim().slice(0, 80)
  const approved = options.approved && !!filter
  const includeBody = approved && options.includeBody
  const auto = approved && options.automatic
  const config = [
    ['MothershipUrl', url], ['MothershipApiKey', apiKey], ['MothershipKey', key],
    ['MothershipList', list.slice(0, 100)], ['MothershipFilter', filter],
  ].map(([name, value]) => 'Private Function ' + name + '() As String\n    ' + name + ' = ' + vb(value) + '\nEnd Function').join('\n\n')
  const header = "' Mothership / Classic Outlook for Windows only.\n" +
    "' Private: contains a write-only connection code. Do not share or commit.\n" +
    "' Use only with organization approval; never change security policy.\n"
  const core = `
Private Function MothershipQ(ByVal s As String) As String
    Dim i As Long, n As Long, result As String
    result = Chr$(34)
    For i = 1 To Len(s)
        n = AscW(Mid$(s, i, 1)) And &HFFFF&
        Select Case n
            Case 34, 92
                result = result & Chr$(92) & ChrW(n)
            Case 0 To 31, 127 To 65535
                result = result & Chr$(92) & "u" & Right$("0000" & Hex$(n), 4)
            Case Else
                result = result & ChrW(n)
        End Select
    Next i
    MothershipQ = result & Chr$(34)
End Function

Private Function MothershipPost(ByVal payload As String) As Boolean
    On Error GoTo Failed
    Dim http As Object, data As String
    If Left$(MothershipUrl(), 8) <> "https://" Then Exit Function
    data = "{""p_key"":" & MothershipQ(MothershipKey()) & ",""p_mail"":" & payload & "}"
    Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
    http.SetTimeouts 5000, 5000, 5000, 10000
    http.Open "POST", MothershipUrl(), False
    http.Option(6) = False
    http.SetRequestHeader "apikey", MothershipApiKey()
    http.SetRequestHeader "Content-Type", "application/json"
    http.Send data
    MothershipPost = (http.Status >= 200 And http.Status < 300)
    Debug.Print "Mothership HTTP status: " & http.Status
    Exit Function
Failed:
    Debug.Print "Mothership request failed: " & Err.Number
End Function

Public Sub MothershipTestConnection()
    If MothershipPost("{""type"":""ping""}") Then
        MsgBox "Mothership connection OK (no email sent).", vbInformation
    Else
        MsgBox "Mothership connection failed. See Immediate Window (Ctrl+G).", vbExclamation
    End If
End Sub

Public Sub MothershipTestCard()
    Dim payload As String
    payload = "{""id"":" & MothershipQ("vba-test-" & Format$(Now, "yyyymmddhhnnss")) _
        & ",""subject"":""MOTHERSHIP-TEST (VBA)""" _
        & ",""body"":""Synthetic test only. No mailbox data.""" _
        & ",""list"":" & MothershipQ(MothershipList()) & "}"
    If MothershipPost(payload) Then
        MsgBox "Test card queued. Open Mothership to sync.", vbInformation
    Else
        MsgBox "Test card failed. See Immediate Window (Ctrl+G).", vbExclamation
    End If
End Sub
`
  const real = `
Private Function MothershipMatches(ByVal mail As Outlook.MailItem) As Boolean
    Dim filter As String
    filter = MothershipFilter()
    If Len(filter) = 0 Then Exit Function
    MothershipMatches = (InStr(1, mail.Subject, filter, vbTextCompare) > 0)
End Function

Private Function MothershipSendMail(ByVal mail As Outlook.MailItem) As Boolean
    On Error GoTo Failed
    Dim payload As String, receivedUtc As Date, sender As String, body As String
    If Not MothershipMatches(mail) Then Exit Function
    receivedUtc = mail.PropertyAccessor.LocalTimeToUTC(mail.ReceivedTime)
${includeBody ? '    sender = Left$(mail.SenderName, 300)\n    body = Left$(mail.Body, 20000)' : '    sender = ""\n    body = ""'}
    payload = "{""id"":" & MothershipQ(mail.EntryID) _
        & ",""subject"":" & MothershipQ(Left$(mail.Subject, 500)) _
        & ",""from"":" & MothershipQ(sender) _
        & ",""received"":" & MothershipQ(Format$(receivedUtc, "yyyy-mm-dd") & "T" & Format$(receivedUtc, "hh:nn:ss") & "Z") _
        & ",""body"":" & MothershipQ(body) _
        & ",""list"":" & MothershipQ(MothershipList()) & "}"
    MothershipSendMail = MothershipPost(payload)
    Exit Function
Failed:
    Debug.Print "Mothership mail failed: " & Err.Number
End Function

Public Sub MothershipSendSelected()
    On Error GoTo Failed
    Dim explorer As Outlook.Explorer, item As Object
    Set explorer = Application.ActiveExplorer
    If explorer Is Nothing Then Exit Sub
    If explorer.Selection.Count <> 1 Then
        MsgBox "Select exactly one approved email.", vbExclamation
        Exit Sub
    End If
    Set item = explorer.Selection.Item(1)
    If Not TypeOf item Is Outlook.MailItem Then Exit Sub
    If Not MothershipMatches(item) Then
        MsgBox "Subject does not match configured filter.", vbExclamation
        Exit Sub
    End If
    If MsgBox("Send this approved email to the configured Mothership server?", vbYesNo + vbQuestion + vbDefaultButton2) <> vbYes Then Exit Sub
    If MothershipSendMail(item) Then
        MsgBox "Email queued.", vbInformation
    Else
        MsgBox "Send failed. See Immediate Window (Ctrl+G).", vbExclamation
    End If
    Exit Sub
Failed:
    MsgBox "Mothership selection failed.", vbExclamation
End Sub
`
  const event = `
' Optional automatic mode: only future matching arrivals in the default Inbox.
Private Sub Application_NewMailEx(ByVal EntryIDCollection As String)
    On Error GoTo Failed
    Dim item As Object, inbox As Outlook.Folder, parent As Outlook.Folder
    Dim sent As Boolean
    Set item = Application.Session.GetItemFromID(EntryIDCollection)
    If Not TypeOf item Is Outlook.MailItem Then Exit Sub
    If Not MothershipMatches(item) Then Exit Sub
    Set inbox = Application.Session.GetDefaultFolder(olFolderInbox)
    Set parent = item.Parent
    If parent.EntryID <> inbox.EntryID Or parent.StoreID <> inbox.StoreID Then Exit Sub
    sent = MothershipSendMail(item)
    Exit Sub
Failed:
    Debug.Print "Mothership event failed: " & Err.Number
End Sub
`
  return [header, config, core, approved ? real : '', auto ? event : ''].join('\n').trim() + '\n'
}
