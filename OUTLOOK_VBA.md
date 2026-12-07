# Outlook VBA（Windows 傳統 Outlook）

本功能與 Power Automate 共用 `supabase/mail.sql` 的 `mail_push` RPC，不需要新增 SQL。
公司禁止 Power Automate、巨集或資料外傳時，請先向 IT 確認是否允許指定的整合方式與 Supabase 目的地。不要調降巨集安全性或繞過網路限制。

1. 在 Mothership 設定 → Outlook 郵件，產生或更新連接碼，選擇目標清單，切換 Outlook VBA。
2. 保留預設的測試模式，複製 VBA 巨集。程式碼含私人寫入碼，不得分享或提交版本庫。
3. Windows 傳統 Outlook 按 Alt+F11，在 Microsoft Outlook Objects → ThisOutlookSession 貼入。若已有程式，不要覆蓋既有程式或建立重複的 Application_NewMailEx；請由 IT 合併。儲存、重啟 Outlook。
4. Alt+F8 執行 MothershipTestConnection；它只驗證 API，不讀取郵件。再執行 MothershipTestCard，將合成測試卡送入選定清單。亦可在 VBA 編輯器把游標放入對應 Public Sub 後按 F5 執行。
5. 正式使用必須獲得公司對 VBA 及資料傳輸目的地的許可。勾選核准、填入狹窄主旨篩選，重新複製及安裝巨集。MothershipSendSelected 僅在選取一封符合條件的信且確認後傳送。自動模式需另行核准並勾選，僅處理 Outlook 開啟期間預設收件匣的新郵件；不掃描歷史信件。
6. 預設僅傳主旨、時間、識別碼、清單名稱；寄件者和純文字本文另行選擇，不傳附件。請僅處理獲准的郵件。
7. HTTP 錯誤請在 VBA 編輯器 Ctrl+G 查看狀態碼；不記錄郵件本文或金鑰。若受政策阻擋，請停止並聯絡 IT。
8. 關閉自動模式或修改清單、主旨、連接碼，須替換先前安裝的 Mothership 程式碼並重新啟動 Outlook；也可在 Mothership 重新產生連接碼使舊巨集失效。不要同時執行兩種郵件匯入方式。

限制：新版 Outlook、Mac、網頁版不支援此 VBA；Windows Outlook 必須在執行。新信事件不是持久佇列，離線、規則移動或暫時性錯誤可能漏信，沒有自動重試。重複匯入取決於既有後端及 Outlook EntryID，跨 Power Automate 不保證去重。收到卡片後請自行確認日期；郵件匯入不是 Exchange 行事曆雙向同步。
