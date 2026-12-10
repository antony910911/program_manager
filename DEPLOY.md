# 部署到自己的網站（GitHub Pages ＋ Supabase）

完成後你會有一個自己的網址，例如 `https://antony910911.github.io/program_manager/`。在手機、電腦、公司電腦、iPad 用同一組 Email／密碼登入，資料就會即時同步。

> 給不熟 GitHub 的朋友：[`public/setup.html`](public/setup.html) 是一步一步的圖文教學，教他 Fork 一份自己架（部署後在 `https://<使用者名稱>.github.io/program_manager/setup.html`，或 App 裡 設定 › 資料 › 教朋友架一份）。

整個流程大約 20 分鐘，全部使用免費方案：

- **Supabase**：負責資料庫和登入。
- **GitHub Pages**：負責放網站。

> 程式碼放在公開的 GitHub repo，但你的看板資料存在 Supabase。資料庫有「每個人只能讀寫自己資料」的規則（`supabase/schema.sql`），別人看不到你的資料。

---

## 第 1 步：建立 Supabase 專案

1. 到 <https://supabase.com>，按 **Start your project**，用 GitHub 帳號登入。
2. 按 **New project**：
   - **Name**：隨意，例如 `mothership`
   - **Database Password**：按 Generate 產生一組，記在密碼管理器（之後幾乎用不到）
   - **Region**：選 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)**，離台灣近比較快
3. 等 1～2 分鐘，專案建立完成。

## 第 2 步：建立資料表

1. 左側選單 **SQL Editor** → **New query**。
2. 打開這個 repo 的 [`supabase/schema.sql`](supabase/schema.sql)，把內容全部複製貼上。
3. 按 **Run**，看到 `Success. No rows returned` 就完成了。

> 2026/10/11 之前就設定好的：再跑一次 `schema.sql`（可以重複執行，不會影響資料）。新版會讓資料庫拒絕「舊版 App 用過期的資料蓋掉新資料」，例如另一台裝置上一直開著、還沒重新整理的 Mothership。被拒絕的那台會顯示暫時無法連線，重新整理就好。

## 第 3 步：設定登入

1. 左側 **Authentication** → **URL Configuration**：
   - **Site URL** 填你的網址：`https://antony910911.github.io/program_manager/`
   - **Redirect URLs** 按 Add URL，再加一次同一個網址
   - 確認信和「Email 連結登入」點下去之後，會回到這個網址。
2. （可選，**只有自己一個人用、不和同事共用專案時**才做）**Authentication** → **Sign In / Providers** → **Email**：把 **Confirm email** 關掉。這樣註冊後不用收確認信，可以直接登入。
   > ⚠️ 會和同事共用專案、用 Email 邀請人的話，**請保持 Confirm email 開著**。關掉之後，任何人都能用同事的 Email 註冊（不用證明信箱是他的），然後拿到邀請那個 Email 的共用專案。
3. （建議，大家都註冊好之後）同一頁把 **Allow new users to sign up** 關掉。網址是公開的，開著的話陌生人也能註冊帳號、用你的 Supabase 空間（包括上傳檔案）。之後要加新同事時再暫時打開。

## 第 4 步：複製兩個連線資訊

左側 **Project Settings**（齒輪）→ **API**（新版介面叫 **Data API** 和 **API Keys**）：

- **Project URL**：像 `https://abcdefgh.supabase.co`
- **anon public key**：一長串以 `eyJ` 開頭的字。新版介面也可能顯示 **Publishable key**（`sb_publishable_` 開頭），用這個也可以。

> 這兩個是「公開」資訊，本來就會放進網站裡。**不要**複製 `service_role` 或 `secret` key。

## 第 5 步：把連線資訊交給程式

把第 4 步的兩個值填進 repo 裡的 [`.env.production`](.env.production)：

```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

也可以直接把這兩個值貼給 Claude，請它幫你填好並推上去。

## 第 6 步：打開 GitHub Pages（只要做一次）

1. 打開 <https://github.com/antony910911/program_manager/settings/pages>（就是 repo 的 **Settings** → 左側 **Pages**）。
   - 手機上 Settings 分頁可能藏在 repo 頁面上方分頁列的最右邊，或「⋯」選單裡。直接打開上面的連結最快。
2. 找到 **Build and deployment** → **Source**，下拉選單選 **GitHub Actions**。選了就會自動儲存，不用按其他按鈕。
3. 之後只要有新程式推上去，網站就會自動部署。第一次可以到 **Actions** 分頁 → 左邊 **Deploy to GitHub Pages** → 右邊 **Run workflow** → 綠色 **Run workflow** 手動跑一次，或請 Claude 幫你觸發。
4. 1～2 分鐘後出現綠色勾勾，網站就上線了。

> 這個 repo 目前的預設分支就是 `claude/trello-premium-project-tool-4qoyji`，推到這個分支或 `main` 都會自動部署。

## 第 7 步：開始使用

1. 打開 `https://antony910911.github.io/program_manager/`，在「註冊」分頁用你的 Email 和密碼（至少 6 個字元）建立帳號。
2. 其他裝置打開同一個網址，用「登入」分頁輸入同一組 Email／密碼。
3. 加到主畫面，就會像 App 一樣有圖示、全螢幕開啟：
   - **iPhone／iPad**：Safari → 分享 → 加入主畫面
   - **Android**：Chrome → ⋮ → 加到主畫面（或「安裝應用程式」）
   - **電腦**：Chrome／Edge 網址列右邊的「安裝」圖示，或加入書籤

忘記密碼時，在登入畫面選「Email 連結」，收信點連結就能登入。

## 要跑哪些 SQL、照什麼順序

都在 Supabase → **SQL Editor** → **New query** 貼上 → **Run**。用到哪個功能才跑哪一段：

| 順序 | 檔案 | 什麼時候要 |
|---|---|---|
| 1 | [`supabase/schema.sql`](supabase/schema.sql) | 一定要，而且要第一個跑 |
| 2 | [`supabase/shared.sql`](supabase/shared.sql) | 和同事共用看板 |
| 3 | [`supabase/company-calendar.sql`](supabase/company-calendar.sql) | 上方的「公司行事曆」分頁 |
| 4 | [`supabase/inbox.sql`](supabase/inbox.sql) | 連接 Beamup |
| 5 | [`supabase/grabit.sql`](supabase/grabit.sql) | 卡片附件從 Grabit 選檔案 |
| 6 | [`supabase/mail.sql`](supabase/mail.sql)（要在 `inbox.sql` 之後） | Outlook 郵件變成卡片（Power Automate） |
| 7 | [`supabase/calendar.sql`](supabase/calendar.sql)，再 [`supabase/calendar-cron.sql`](supabase/calendar-cron.sql) | 行事曆同步（見下面「連接行事曆」） |
| 8 | [`supabase/attachments.sql`](supabase/attachments.sql)（要在 `shared.sql` 之後） | 卡片直接上傳檔案（每個最多 25 MB；共用專案的成員都能開） |

`schema.sql` 一定要最先跑；其他都在它之後，彼此沒有先後（只有 `calendar-cron.sql` 要在 `calendar.sql` 之後、`mail.sql` 要在 `inbox.sql` 之後、`attachments.sql` 要在 `shared.sql` 之後）。每一段都可以重複執行，不會動到資料，所以每次更新到新版後，把跑過的都再跑一次最保險。

## 共用專案（和同事一起用同一個看板）

同一個網站上註冊的人，可以把看板轉成「共用專案」，邀請別人加入、一起編輯、互相指派卡片。每個人其他的看板還是只有自己看得到。

只要做一次：Supabase → **SQL Editor** → **New query**，把 [`supabase/shared.sql`](supabase/shared.sql) 全部貼上 → **Run**（要先跑過 `schema.sql`；可以重複執行，不會影響資料）。2026/12/2 以前跑過的，要再跑一次才能「用 Email 加入成員」。

使用方式：

1. 打開要共用的看板 → 上方的 **共用** → **轉成共用專案**。停在雙層模式上方、屬於這個看板的卡片會先送回看板裡。
2. 同一個視窗的「用 Email 加入成員」輸入同事登入用的 Email、選角色（成員可以編輯，檢視者只能看）→ **加入**。已經有帳號的人馬上加入；還沒註冊的，等他用這個 Email 註冊、登入後就會自動加入。
3. 不知道對方 Email 時，也可以用「或用邀請連結」產生連結傳給他，打開連結登入後就會加入。之後直接登入就看得到，不用再點連結。
4. 卡片的「成員」會列出專案裡的人，可以指派；篩選列的 **指派給我** 只顯示指派給你的卡片。

角色：擁有者可以邀請、改角色、移除成員、刪除專案；成員可以編輯看板、清單、卡片；檢視者只能看。每個專案至少要有一位擁有者。

注意：

- 共用專案的卡片可以拖到自己雙層模式上方的清單（待辦／進行中／急件），也可以拉回下方的專案；同事那邊照樣在專案裡。
- 指派給你的卡片會自己出現在上方「待辦」，開始日一到移到「進行中」；新指派的有紅點，雙層模式按鈕上顯示數字。
- 指派給你的卡片會寫進**你自己**連接的行事曆（只從 App 寫過去）；沒指派給你的共用卡片不會寫進你的行事曆。
- 只剩你一個人的共用專案，可以在「共用與成員」轉回個人看板。
- 邀請連結只會顯示一次，拿到的人都能加入，所以只傳給要邀請的人；用不到了可以在同一個視窗「撤銷」。
- 只有登入同一個網站（同一個 Supabase）的人才能共用。各自架一套的人彼此看不到。
- 備份匯入、重設成範例資料都不會動到共用專案。

## 連接 Beamup（在 Beamup 打待辦，直接進上方「待辦」清單）

只要做一次：

1. Supabase → **SQL Editor** → **New query**，把 [`supabase/inbox.sql`](supabase/inbox.sql) 全部貼上 → **Run**。
2. 打開 Mothership 並登入 → 右上角「設定」→ **Beamup** → **產生連接碼** → **複製連接碼**。
3. 打開 Beamup → 右上角齒輪 **設定** → 「待辦事項 → 專案管理工具」，把連接碼貼進第一格 → 按 **測試連線**，看到「連線成功」就好了。

之後在 Beamup 新增待辦，幾秒內就會出現在 Mothership 雙層模式上方的「待辦」清單，卡片上有綠色的 Beamup 標記：

- 用 `!!` 標成高優先的會放進「急件」。
- 截止日會變成卡片的到期日，`#標籤` 和備註會寫進卡片描述。
- 在 Beamup 修改或勾選完成，卡片也會跟著改。
- 在 Beamup 刪除，卡片會被封存，不會直接刪掉。
- Mothership 沒開著也沒關係，待辦會先放在 Supabase，下次打開時再收進來。

反過來也會跟：在 Mothership 刪除（進垃圾桶）、勾選完成、改標題或到期日，Beamup 打開或切回來時也會照著改（開著的時候每 30 秒檢查一次）；從 Beamup 送來的行程在行事曆或 Mothership 改名、改時間、刪除也一樣。Beamup 那邊剛改、還沒送到的，以 Beamup 為準。2026/10 以前就設定好的，要再跑一次 `supabase/inbox.sql`（可以重複執行，不會影響資料）。

連接碼等同一把鑰匙，只能用來「送待辦和行程進來」，以及讀回從 Beamup 送來的那些卡片的標題、日期和完成狀態；其他卡片和資料都看不到。不小心外流的話，按「換一組」，舊的就會失效，再把新的貼到 Beamup。

## 連接行事曆（Google／Outlook／iCloud 雙向同步）

完成後，有日期的卡片會變成行事曆上的行程。行事曆上今天起 90 天內的行程，也會變成雙層模式上方「行事曆」清單的卡片。兩邊的新增、修改、完成、刪除都會同步：

- 卡片完成時，行程標題前會加上「✓ 」；在行事曆把「✓ 」拿掉，卡片會變回未完成。
- 在 Mothership 刪除卡片，行程也會刪掉；在行事曆刪除行程，卡片會進垃圾桶，30 天內可救回。
- 定時的行程（例如 14:00–15:00）在卡片上會顯示時間；在 Mothership 改卡片日期時，行程會保留原本的時段，只換日期。

需要一個在 Supabase 上執行的小程式（Edge Function）。它負責保管行事曆的登入資訊，網頁本身看不到，資料表也只有這個程式能讀。第 1～3 步只要做一次。

### 第 1 步：建立資料表

Supabase → **SQL Editor** → **New query**，貼上 [`supabase/calendar.sql`](supabase/calendar.sql) 全部內容 → **Run**。

### 第 2 步：讓 GitHub 可以幫你部署到 Supabase

1. 打開 <https://supabase.com/dashboard/account/tokens> → **Generate new token** → 名稱填 `github` → 產生後**複製**（只會顯示一次）。
2. 打開 <https://github.com/antony910911/program_manager/settings/secrets/actions> → **New repository secret**：
   - **Name**：`SUPABASE_ACCESS_TOKEN`
   - **Secret**：貼上剛剛複製的 token
   - 按 **Add secret**。

> 這個 token 等於你 Supabase 帳號的鑰匙，只放在 GitHub Secrets，不要貼給任何人（包括 Claude）。

### 第 3 步：部署

打開 <https://github.com/antony910911/program_manager/actions/workflows/supabase-functions.yml> → 右邊 **Run workflow** → 綠色 **Run workflow**。1～2 分鐘後出現綠色勾勾就完成了。

到這裡，**iCloud 行事曆**已經可以用了（見第 6 步）。Google 和 Outlook 還要再各做一次設定。之後每次在第 4、5 步新增或修改 Secret，都要再跑一次這個 workflow。

### 第 4 步：Google 日曆

1. 打開 <https://console.cloud.google.com/projectcreate>，專案名稱填 `Mothership` → **建立**，然後確認上方選到這個專案。
2. 打開 <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com> → **啟用**。
3. 打開 <https://console.cloud.google.com/auth/overview> → **開始**：
   - 應用程式名稱：`Mothership`；使用者支援電子郵件：選你自己
   - 目標對象：**外部**
   - 聯絡資訊：你的 Email → 同意政策 → **建立**
4. 左邊 **目標對象** → **發布應用程式** → 確認。這一步很重要：沒有發布的話，Google 每 7 天會讓連線失效。
5. 左邊 **用戶端** → **建立用戶端**：
   - 應用程式類型：**網頁應用程式**；名稱：`Mothership`
   - **已授權的重新導向 URI** → 新增：`https://antony910911.github.io/program_manager/`
   - **建立** → 複製 **用戶端 ID** 和 **用戶端密鑰**
6. 回到 GitHub Secrets（同第 2 步的網址），新增兩個：`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`。
7. 照第 3 步再跑一次 workflow。

第一次連接時，Google 會顯示「Google 尚未驗證這個應用程式」。這是因為這個 App 是你自己建的，按 **進階** → **前往 Mothership（不安全）** → 允許即可。

### 第 5 步：Outlook（公司帳號）

1. 用公司帳號登入 <https://entra.microsoft.com> → **應用程式註冊** → **新增註冊**：
   - 名稱：`Mothership`
   - 支援的帳戶類型：**僅此組織目錄中的帳戶**
   - 重新導向 URI：平台選 **Web**（不是 SPA），填 `https://antony910911.github.io/program_manager/`
   - **註冊**
2. 在 **概觀** 複製 **應用程式 (用戶端) 識別碼** 和 **目錄 (租用戶) 識別碼**。
3. **憑證及祕密** → **新增用戶端密碼** → 期限選最長 → 複製 **值**（不是「祕密識別碼」）。到期前要換一組新的，換完記得更新 GitHub Secret。
4. **API 權限** → **新增權限** → **Microsoft Graph** → **委派的權限**，勾 `Calendars.ReadWrite`、`offline_access`、`User.Read` → **新增權限**。
5. GitHub Secrets 新增三個：
   - `MS_CLIENT_ID`：應用程式 (用戶端) 識別碼
   - `MS_CLIENT_SECRET`：密碼的值
   - `MS_TENANT`：目錄 (租用戶) 識別碼
6. 照第 3 步再跑一次 workflow。

> 公司沒有開放自己註冊 App，或連接時出現「需要系統管理員核准」，就把這一步交給 IT。只需要上面三個最小的行事曆權限。Beamup 已經註冊過的 App 也可以沿用：加一個 **Web** 平台的重新導向 URI 和一組用戶端密碼就好。

### 第 6 步：在 Mothership 連接

打開 Mothership → 右上角 **設定** → **行事曆同步**：

- **Google／Outlook**：按「連接 Google 日曆」或「連接 Outlook」→ 登入並允許 → 自動回到 Mothership，下方會顯示「已連接」。
- **iCloud**：先到 <https://account.apple.com/account/manage> → **登入與安全性** → **App 專用密碼** → 產生一組（名稱填 Mothership）。回到 Mothership 按「連接 iCloud 行事曆」，輸入 Apple ID 和這組密碼。不要輸入你的 Apple ID 密碼。

連接後可以設定：

- **同步的行事曆**：每個帳號要同步哪一本行事曆。
- **Mothership 新增的卡片寫到這個行事曆**：有日期的新卡片要放到哪一個帳號。一張卡片只會對應一個行程，所以 iPhone 同時顯示三個帳號時，也不會看到重複。

### 在 Beamup 新增行程，直接進行事曆

先完成「連接 Beamup」和上面的行事曆連接，然後到 Beamup → **設定** → 「行程 → 行事曆」選 **Mothership**。

之後在 Beamup 新增的行程（例如「明天 14:00-15:30 @會議室 [跟廠商開會]」）會這樣走：

1. 送到 Mothership，變成上方「行事曆」清單的卡片，卡片上顯示時間。
2. Mothership 再把它寫進你勾選「新增的卡片寫到這個行事曆」的那一本，例如 iCloud，所以 iPhone 內建行事曆也看得到，而且保留時段。
3. 在 Beamup 修改時間，行事曆上的那一筆會直接改，不會多出一筆；在 Beamup 刪除，行事曆和卡片也會一起刪，卡片會先進垃圾桶。

Mothership 不用開著：做完下面「不開 App 也同步」後，最多 5 分鐘就會寫進行事曆；沒做的話，會等下次打開 Mothership 才寫進去。

### 什麼時候同步

- Mothership 開著的時候：打開時、切回來時、每 2 分鐘一次，以及改完卡片後約 3 秒。
- Mothership 沒開時：做完下面「不開 App 也同步」，雲端每 5 分鐘同步一次；沒做的話，變動會在下次打開時一起收進來，不會漏掉。
- 中斷連接後，卡片和行程都會留著，只是不再同步。

### 不開 App 也同步（每 5 分鐘）

讓 Supabase 每 5 分鐘替你同步一次：行事曆 ↔ 卡片、Beamup 送來的待辦和行程，都不用打開 Mothership。只要做一次：

1. Supabase → **SQL Editor** → **New query**，再貼一次 [`supabase/calendar.sql`](supabase/calendar.sql) → **Run**（多了一個時區欄位，重跑不會影響已有資料）。
2. 再開一個 **New query**，貼上 [`supabase/calendar-cron.sql`](supabase/calendar-cron.sql) 全部內容 → **Run**。如果你的 Supabase 網址不是 `bunbpnmcpcqtfshgvzup`，先把檔案裡的網址換成你的。
3. 打開一次 Mothership 並同步一次（設定 → 行事曆同步 → 立即同步），讓雲端記住你的時區。

確認有在跑：SQL Editor 執行 `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`，看到 `succeeded` 就是好了。想停掉就執行 `select cron.unschedule('mothership-calendar');`。

- Mothership 開著的裝置會自己同步，雲端這時會跳過你（3 分鐘內同步過就不重複做）。
- 雲端收進來的 Beamup 待辦不會給外星人獎勵。

### 限制

- 行事曆的行程只會收進今天起 90 天內的。重複的行程（例如每週例會）會一次一張卡片。
- iCloud 的重複行程只能從行事曆那邊修改；在 Mothership 改這類卡片，不會改到 iCloud。
- 從 Mothership 新增的行程是全天行程；只有帶時間的卡片（例如 Beamup 送來的行程）會是有時段的行程。

## Outlook 郵件變成卡片（Power Automate，電腦關機也會跑）

公司 Microsoft 365 信箱收到的行程信，由 **Power Automate 雲端流程**在微軟雲端收下，用 HTTP 送到你的 Supabase，Mothership 再把它變成雙層模式上方清單的卡片：

- **標題**＝信的主旨；**描述**＝寄件人、收到時間、內文（HTML 會轉成好讀的純文字，表格、清單、連結都保留；太長的信只留前 20,000 字）。
- 卡片上有藍色的 **Outlook** 標記。同一封信只會建一張卡（流程重跑、或你刪掉卡片後再送一次都不會重複）。
- 不用開公司電腦、不用開 Outlook。Mothership 下次打開時卡片就會出現；有連接行事曆、也做了「[不開 App 也同步](#不開-app-也同步每-5-分鐘)」的話，雲端 5 分鐘內就會先把卡片建好。信在那之前會安全地放在 Supabase 等著，不會漏。

### 第 1 步：建立資料表（只做一次）

Supabase → **SQL Editor** → **New query**：先貼 [`supabase/inbox.sql`](supabase/inbox.sql) → **Run**（連接 Beamup 時跑過就不用再跑，不過再跑一次也沒關係），再貼 [`supabase/mail.sql`](supabase/mail.sql) → **Run**。

### 第 2 步：在 Mothership 拿到要貼的內容

Mothership → 右上角 **設定** → 「和其他 App 連動」→ **Outlook 郵件** → **產生連接碼**。

選好「信要放進哪個清單」（預設「待辦」，也可以選「行事曆」等上方清單；清單不存在會自動建立），下面會出現三段：**網址**、**標頭**、**本文**，每段都有複製按鈕。

### 第 3 步：建立 Power Automate 流程

1. 用公司帳號登入 <https://make.powerautomate.com> → 左邊 **建立（Create）** → **自動化雲端流程（Automated cloud flow）**。
2. 流程名稱填「行程信 → Mothership」，觸發程序搜尋 **outlook**，選 **Office 365 Outlook › 當新的電子郵件送達時 (V3)（When a new email arrives (V3)）** → **建立**。
3. 點觸發程序設定篩選（**顯示所有**／Show all 進階選項）：
   - **資料夾**：收件匣（Inbox）。
   - **寄件者（From）**：行程信固定由誰寄（例如 `calendar@公司.com`、秘書或系統信箱），多個用分號 `;` 隔開。
   - **主旨篩選（Subject Filter）**：主旨裡一定會出現的字，例如 `行程`、`會議通知`。這欄只能填一組字。
   - **包含附件**：任何（Any）；**僅限重要性**：任何。
   - 兩個都填，要同時符合才會跑。條件更複雜（例如主旨含「行程」或「會議」）時，觸發程序只填寄件者，在下面加一個 **條件（Condition）** 動作：`主旨` **包含** `行程` **或** `主旨` **包含** `會議`，把下一步的 HTTP 放在「若為 True」裡。
4. **＋ 新增步驟** → 搜尋 **HTTP** → 選內建的 **HTTP**（圖示是綠色地球，標示 **進階／Premium**）。
   - **方法（Method）**：`POST`
   - **URI**：貼上第 2 步的「網址」，長得像 `https://xxxx.supabase.co/rest/v1/rpc/mail_push`
   - **標頭（Headers）**：右上切到「文字模式」後貼上第 2 步的「標頭」；或一列一列填：`apikey` = 你的 anon key，`Content-Type` = `application/json`
   - **本文（Body）**：貼上第 2 步的「本文」。範例（連接碼和網址請用 Mothership 給的）：

```json
{
  "p_key": "你的連接碼",
  "p_mail": {
    "id": "@{triggerOutputs()?['body/id']}",
    "subject": "@{triggerOutputs()?['body/subject']}",
    "from": "@{triggerOutputs()?['body/from']}",
    "received": "@{triggerOutputs()?['body/receivedDateTime']}",
    "body": "@{triggerOutputs()?['body/body']}",
    "list": "待辦"
  }
}
```

   `@{…}` 會在貼上後變成動態內容的小方塊（訊息識別碼、主旨、寄件者、接收時間、內文）。如果沒變、或顯示錯誤，就把引號裡的 `@{…}` 刪掉，從「動態內容」面板點同名欄位放回去（**訊息識別碼／Message Id、主旨／Subject、寄件者／From、接收時間／Received Time、內文／Body**），引號要留著。
   - 可選欄位：`"due": "2026-12-08"`（固定格式 `YYYY-MM-DD`）會變成到期日；`list` 換成別的上方清單名稱，例如 `"行事曆"`。
5. 右上 **儲存**，再按 **測試（Test）** → **手動** → 寄一封符合條件的信給自己（或請同事寄）。看到 HTTP 步驟綠勾、回應是 `{"ok": true}` 就成功了，打開 Mothership 看卡片。

### 常見狀況

| 看到 | 原因與處理 |
|---|---|
| HTTP 回 `invalid connection code` | 連接碼不對或已經「換一組」。回 Mothership 複製新的本文貼回流程。 |
| HTTP 回 401 / `No API key found` | 標頭少了 `apikey`，或 anon key 貼錯。 |
| HTTP 回 404 / `Could not find the function public.mail_push` | 第 1 步的 `supabase/mail.sql` 還沒跑。 |
| 流程跑了但沒有卡片 | Mothership 要登入同一個帳號並打開一次；看「設定 › 同步紀錄」有沒有「收到：Outlook 信 …」。 |
| 儲存時說 HTTP 需要 Premium 授權，或被「資料外洩防護（DLP）原則」擋下 | 見下面「HTTP 被擋怎麼辦」。 |
| 流程沒有觸發 | 確認信真的進「收件匣」（被規則移到別的資料夾就不會觸發，或把觸發程序的資料夾改成那個資料夾）；寄件者／主旨篩選太嚴格。 |

### 關於授權和公司 IT

- **HTTP 動作是 Premium（進階）連接器**。Microsoft 365 內含的 Power Automate 只能用標準連接器（Outlook、Teams、SharePoint…），要用 HTTP 需要 **Power Automate Premium（每位使用者）** 或 **Process（每個流程）** 授權。可以先在流程裡點「開始免費試用」試 90 天。
- 公司 IT 可能用 **DLP 原則**把 HTTP 歸到「封鎖」或「非商務」群組；這時就算有授權也存不了，要請 IT 允許 HTTP 連接器（或只允許送到你的 `*.supabase.co` 網址）。可以這樣跟 IT 說：「流程只會把符合條件的行程信主旨、寄件人、時間和內文 POST 到我個人的專案管理工具（Supabase），不會讀其他資料。」
- 信件內容會離開公司的 Microsoft 365，存到你的 Supabase。公司如果規定信件不能外傳，先問過 IT 再開。
- 連接碼放在流程裡，公司的 Power Platform 管理員看得到。它只能「送信進來」，讀不到你的任何資料；擔心的話隨時在 Mothership 按「換一組」。

### HTTP 被擋怎麼辦（替代做法）

1. **iPhone 捷徑自動化**（不需要 Premium）：公司信箱如果加在 iPhone 內建的「郵件」App，可以在「捷徑」App → **自動化** → **電子郵件**，設定「寄件者是…／主旨包含…」時執行 → 動作用「取得 URL 的內容」，方法 POST、標頭和本文同上（本文裡的欄位改用捷徑的「捷徑輸入」的主旨、寄件者、內文）。缺點：要手機收到信才會跑，且只有內建「郵件」App 有用，Outlook App 不行。
2. **只用標準連接器先存起來**：流程改成「當新的電子郵件送達時 (V3)」→「Outlook › 標記為已讀／移到資料夾」，把行程信集中到一個資料夾，等 IT 開放 HTTP 後再接上第 3 步。至少篩選規則可以先調好。
3. **請 IT 或主管開一個 Process（每個流程）授權**給這一個流程，費用由部門負擔，其他人不用買。

## 公司行事曆分頁（唯讀，由 iPhone 送過來）

適合公司行事曆在公司網路裡面（例如要 VPN 的 Exchange），Mothership 的雲端連不進去、但 iPhone 看得到的情況。iPhone 用「捷徑」每天定時把接下來的行程（最多 300 筆）送到 Mothership，上方「公司行事曆」分頁用月曆顯示，可以切換上下個月。已經過去的行程會保留 62 天，所以月初的行程也看得到（從執行新版 SQL 之後開始累積）。只顯示，不會寫回公司行事曆，也不會變成卡片。

1. Supabase → **SQL Editor** → **New query**，貼上 [`supabase/company-calendar.sql`](supabase/company-calendar.sql) 全部內容 → **Run**（只要做一次；之後這個檔案有更新時再跑一次）。
2. Mothership → **設定 → 上方的分頁 → 公司行事曆**：打開開關 →「開始設定」。在電腦上看這一頁時，用 iPhone 相機掃頁面上的 QR code，會在手機上打開同一頁；接著複製連接碼 → 按「安裝捷徑」→「加入捷徑」並貼上連接碼 → 試跑一次 → 勾選哪幾個是公司的行事曆 → 設定每天自動執行。

「安裝捷徑」下載的是已簽名的 `public/company-calendar-signed.shortcut`。它由未簽名的 `public/company-calendar.shortcut` 簽名而來；未簽名檔用 `python3 scripts/make_shortcut.py` 依 `.env.production` 的 Supabase 網址產生。檔案裡只有 Supabase 網址和公開的 anon key，沒有任何人的連接碼，可以公開放在網站上。

換了 Supabase 專案、改了捷徑，或簽名過期（簽名大約一年有效）時，要重新產生並在 Mac 上簽名，再取代 `public/company-calendar-signed.shortcut`：

```bash
python3 scripts/make_shortcut.py
shortcuts sign --mode anyone --input public/company-calendar.shortcut --output public/company-calendar-signed.shortcut
```

捷徑會送出手機上所有行事曆的名稱，但只有勾選的行事曆內容會存下來（只有標題、時間、地點），請先確認符合公司的資料規定。每個人用自己的連接碼，只看得到自己手機送來的行程。

## 卡片附件：從 Grabit 選取檔案

讓卡片可以關聯 Grabit 收到的 LINE 檔案。每個人用自己的 Grabit 金鑰，看得到的檔案和 Grabit 裡的權限一樣。

1. 在 Supabase 的 SQL Editor 執行 `supabase/grabit.sql`（只要做一次）。
2. 每個人到 Grabit「個人設定 → 外部連線金鑰（Mothership）」按「產生新金鑰」並複製。
3. 在 Mothership「設定 → 和其他 App 連動 → Grabit」貼上 Grabit 網址和金鑰，按連接。
4. 打開卡片，在「附件」按「從 Grabit 選取」。點附件會在新分頁開啟檔案（連結 5 分鐘內有效）。

**誰看得到哪些檔案：**
- 「從 Grabit 選取」的清單：每個人只看得到自己在 Grabit 有權限的群組的檔案。
- 已經掛在卡片上的附件：看得到這張卡片的人都能開（不需要 Grabit 帳號），但只限那一個檔案。掛附件時 Grabit 會用掛的人的權限替這個檔案開一張分享憑證，存在卡片上。
- 分享憑證在以下情況立刻失效：附件從卡片移除、掛的人被移出 Grabit 成員或自己已經看不到這個檔案、在 Grabit「個人設定 → 分享出去的附件」撤銷（管理員看得到所有人的分享）。

金鑰只存在你自己的帳號（其他人讀不到）。在 Grabit 撤銷金鑰或把人移出成員後，這個人就不能再從 Grabit 選檔案。

## 把 claude.ai 版的資料搬過來

1. 打開舊的 claude.ai 版 → 右上角「設定」→ **備份與搬家** → 按 **複製全部資料**。
2. 打開新網站並登入 → 「設定」→ **備份與搬家** → 把剛剛複製的內容貼進文字框 → 按 **匯入**，再按一次確認。
3. 幾秒後右上角顯示「已同步」，其他裝置也會看到。

---

## 用 Vercel 取代 GitHub Pages（可選）

如果想要更短的網址（`xxx.vercel.app`），或之後 repo 改成私人：

1. 到 <https://vercel.com> 用 GitHub 登入 → **Add New → Project** → 選 `program_manager`。
2. 不用另外設定變數，Vercel 也會讀 `.env.production`。
3. 按 **Deploy**。完成後，把 Vercel 給的網址填回 Supabase 的 Site URL 和 Redirect URLs（第 3 步）。

## 在自己電腦上開發（可選）

```bash
cp .env.example .env.local   # 填入第 4 步的兩個值
npm install
npm run dev
```

## 常見問題

| 狀況 | 解法 |
|---|---|
| 打開網站是空白頁 | 到 Actions 看部署有沒有成功；確認 Pages 的 Source 是 GitHub Actions |
| 網站沒有登入畫面，右上角顯示「只存在這台裝置」 | `.env.production` 的兩個值沒填好。填好推上去後會自動重新部署 |
| 註冊後一直說帳號還沒確認 | 去信箱點確認信，或照第 3 步把 Confirm email 關掉 |
| 確認信的連結打開是錯的網址 | 第 3 步的 Site URL／Redirect URLs 要填你的網站網址 |
| 右上角出現同步警告 | 確認第 2 步的 SQL 有跑成功（Table Editor 裡要看得到 `user_docs`） |
| 外觀裡寫「行事曆同步還沒部署到雲端」 | 照「連接行事曆」第 1～3 步，並確認 Actions 裡 **Deploy calendar function** 是綠色勾勾 |
| 行事曆帳號下方出現紅字 | Google：確認第 4 步有「發布應用程式」；Outlook：密碼可能過期了，換一組並更新 `MS_CLIENT_SECRET`；iCloud：App 專用密碼被撤銷了，中斷連接後重新連接 |
| 共用看板不見、同事加入後看到全新畫面 | 2026/12/2 之前的版本有這個問題，請更新。還留著舊資料的裝置可以用網址加上 `?offline` 打開，不連雲端，到「設定 › 備份」複製出來 |
| 按「共用」出現「資料庫還沒啟用共用專案」 | 照「共用專案」執行 `supabase/shared.sql` |
| Beamup 說「Mothership 還沒設定好」 | 照「連接 Beamup」第 1 步執行 `supabase/inbox.sql` |
| Beamup 說「連接碼已失效」 | 到 Mothership 重新複製連接碼，貼回 Beamup |
| Supabase 專案顯示 Paused | 免費專案超過一週沒人使用會暫停，進 Supabase 按 **Restore** 即可，資料不會消失 |
