# 🔬 M0 技術覆審：Google Sheets 跨工作表非原子性與自癒復原設計

> **專案**：`LabStock-WMS`  
> **階段**：Pre-M0 / M0-M1 核心工程覆審  
> **狀態**：`READY_FOR_REVIEW`  
> **對應需求**：[docs/PRD.md](./PRD.md) §6.4、§10、§12.2、§15.1

---

## 1. 問題陳述：為什麼 `LockService + try/catch` 不夠？

在 Google Apps Script + Google Sheets 架構中：
- `LockService.getScriptLock().waitLock(30000)` 確保同一時間只有一個請求進入臨界區（解決併發超賣）。
- 但 Google Sheets **沒有跨工作表 ACID Transaction（無 Commit / Rollback）**：
  - Step A：`Transactions` 工作表 `appendRow(...)` 成功（帳已經寫入）。
  - Step B：`Stock` 工作表 `setValues(...)` 失敗（例如 GAS 6 分鐘超時、Google API 暫時 503、試算表被暫時鎖定或寫入中斷）。
- 若僅使用一般 `try/catch` 回報失敗：
  1. 前端以為失敗而重試（若換了新 `Request_ID` 就會重複扣庫存）。
  2. `Stock` 快取停留在舊數字，下一筆出庫讀到過期的 `Stock` 就會造成**帳實不符或負庫存**！

---

## 2. 核心復原架構（4 道防線）

### 防線 1：寫入前不信任「未驗證快取」（Write-Path Authoritative Read）
- 在 **出庫（`OUT`）**、**負向調整（`ADJUST MINUS`）** 與 **沖銷（`REVERSAL`）** 取得 `ScriptLock` 後：
  - **預設直接由 `Transactions` 計算該 `Item_ID` 的權威庫存**（在 5,000 筆交易規模下，GAS 一次 `getValues()` 讀取單批掃描僅 ~200–400ms，徹底杜絕「讀到過期 `Stock` 快取導致負庫存」的風險！）。
  - `Stock` 工作表主要服務高頻讀取的 **總覽查詢（`getStockList`）** 與低庫存看板。

### 防線 2：嚴格「單向提交點（Commit Point）」與冪等重試
- **`Transactions.appendRow()` 為唯一不可逆提交點**。
- 前端送出前產生 `requestId`（UUID），若遇網路逾時或寫入不確定狀態，前端重試**必須重用同一個 `requestId`**（直到明確成功或使用者手動取消重填）。
- 後端持鎖後第一件事即查 `Transactions.Request_ID`：
  - 若已存在：直接回傳既有 `Transaction_ID`（並順手檢查/同步該品項 `Stock` 快取），回傳 `duplicate: true` 或原結果，**絕不建立第二筆交易**。

### 防線 3：部分失敗自癒（Self-Healing Single-Item Sync）＋ 降級狀態旗標
當 Step A（`Transactions` 寫入）成功，但 Step B（`Stock` 更新）拋出例外時：
1. **禁止重寫 `Transactions`**（因為帳已入）。
2. **立即觸發一次單品項自癒同步**（重新從 `Transactions` 計算該 `Item_ID` 並回寫 `Stock`）。
3. 若自癒重試仍失敗：
   - 將 `Settings.STOCK_CACHE_STATE` 寫入 `STALE_RECOVERY_REQUIRED`（若連 `Settings` 也寫入失敗，則記錄結構化錯誤日誌）。
   - 回傳明確結構化回應：告知前端「**交易已成功寫入流水帳（附 `Transaction_ID`），但庫存快取同步異常，請勿重複提交，已標記待管理者重建庫存**」（`error.code = "DATA_INCONSISTENT"` 並附 `committedTransactionId`）。
4. **查詢降級保護**：當 `Settings.STOCK_CACHE_STATE === "STALE_RECOVERY_REQUIRED"` 時：
   - 一般交易可選擇暫停（Fail-Closed 回 `DATA_INCONSISTENT`）或維持以 `Transactions` 權威重算，同時在 Admin 頁面高亮提示管理者執行 `rebuildStock()`。

### 防線 4：可測試的「故障注入（Fault Injection）」測試矩陣（本機 Node.js 100% 驗證）
在 M0/M1 開發階段，透過 Repository Port 注入模擬故障（`MockSheetRepository`），自動化驗證以下 6 種異常情境：
1. **Fault-01**：`Transactions.appendRow` 失敗 ➔ 兩表皆無異動、回傳 `WRITE_FAILED`、不污染 `Stock`。
2. **Fault-02**：`Transactions.appendRow` 成功、`Stock.upsert` 第 1 次失敗、第 2 次自癒成功 ➔ 帳實一致、無重複交易。
3. **Fault-03**：`Transactions.appendRow` 成功、`Stock.upsert` 連續失敗 ➔ 標記 `STOCK_CACHE_STATE = STALE_RECOVERY_REQUIRED`、回傳已入帳之 `committedTransactionId`、防止重複扣帳。
4. **Fault-04**：Fault-03 後前端以相同 `Request_ID` 重試 ➔ 命中冪等檢查，不重複寫入 `Transactions` 且順手修復 `Stock`。
5. **Fault-05**：刪除全部 `Stock` 資料列後執行 `rebuildStock()` ➔ 100% 從 `Transactions` 重建出與帳務完全一致的 `Stock` 並恢復 `STOCK_CACHE_STATE = HEALTHY`。
6. **Fault-06**：高併發雙人同時搶最後 1 箱出庫（透過模擬 `LockService` 排隊＋權威庫存檢核）➔ 必為 1 成功 1 `INSUFFICIENT_STOCK`，絕無 `-1`。

---

## 3. 結論與 M0/M1 落地規範

- **寫入路徑**：以 `Transactions` 為唯一權威檢核與提交點（永不信任未驗證之 `Stock` 快取做扣庫決策）。
- **復原路徑**：內建「單品項自癒 ➔ `STALE_RECOVERY_REQUIRED` 標記 ➔ `rebuildStock()` 全表重建」三段防線。
- **驗證方式**：所有核心邏輯於本機 Node.js (`node --test`) 通過上述 6 項故障注入測試後，才推上 GAS 執行雲端整合測試。
