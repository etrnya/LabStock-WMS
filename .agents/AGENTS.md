# 🛡️ LabStock-WMS 專案專規與防坑指南 (Project-Level AGENTS.md)

> **專案名稱**：`LabStock-WMS`（Google Apps Script + Google Sheets 輕量倉儲管理系統）  
> **版本基線**：`PRD v1.0.0`  
> **作者代號**：`etrnya`（嚴禁填入真實本名）  
> **術語對齊**：所有程式碼變數、工作表欄位與錯誤碼必須嚴格對齊 [GLOSSARY.md](../GLOSSARY.md)。

---

## 一、核心工程不變量 (Core Invariants)

1. **帳務權威單一來源（Ledger-First SSOT）**：
   - `Transactions`（Append-Only）為唯一權威帳務來源；`Stock` 僅為可重建快取。
   - **禁止任何前端或後端直接修改 `Stock` 而不寫入 `Transactions`**。
   - `Quantity` 永遠為正整數，方向完全由 `Type`（`OPENING`/`IN`/`OUT`/`ADJUST`/`REVERSAL`）與 `Adjustment_Direction`（`PLUS`/`MINUS`）決定。
2. **跨表非原子性與自癒復原原則（Non-Atomic Sheet Write Defense）**：
   - Google Sheets 不具備跨表 ACID 交易；`LockService` 只解決併發互斥，不保證跨表原子性。
   - 嚴格寫入順序：**先持鎖 ➔ 檢核 `Request_ID` 冪等 ➔ 由 `Transactions` 或已驗證快取檢核庫存 ➔ Append `Transactions` ➔ 更新 `Stock` 快取**。
   - 若 `Transactions` 已寫入成功但 `Stock` 更新失敗：**嚴禁重寫交易**，須先嘗試單品項自癒重算（Self-Healing Single-Item Sync）；若自癒仍失敗，將 `Settings.STOCK_CACHE_STATE` 標記為 `STALE_RECOVERY_REQUIRED`，並回傳明確狀態通知管理者執行 `rebuildStock()`（詳見 [docs/RECOVERY_AND_CONSISTENCY_REVIEW.md](../docs/RECOVERY_AND_CONSISTENCY_REVIEW.md)）。
3. **伺服器端身分與權限防線（Zero Trust Frontend）**：
   - 絕不信任前端傳入之 `email` 或 `role`；所有權限檢查必須在後端依伺服器端可信任身分比對 `Users` 工作表。
   - **GAS 經典大坑**：`Session.getActiveUser().getEmail()` 在特定部署設定（如個人 Gmail 或跨網域「以我身分執行」）可能回傳空字串 `""`；遇空字串必須 Fail-Closed 回 `AUTH_REQUIRED`，絕不可退回預設帳號或前端欄位。
4. **憑證與機敏衛生（Zero-Leak Invariant）**：
   - 嚴禁將 Google Sheets ID、部署 Token、`.clasp.json` 實體腳本 ID、或機敏設定寫死在前端程式碼或提交進 Git。
   - `SPREADSHEET_ID` 一律存放於 GAS `PropertiesService.getScriptProperties()`。
5. **本機優先自動化測試（Offline-First Test Gate）**：
   - 所有核心商業邏輯（庫存計算、冪等防重、鎖定併發、沖銷規則、部分寫入故障注入與自癒重建）必須抽離對 `SpreadsheetApp` 的直接耦合（透過 Repository Port 注入），讓本機 **Node.js (`node --test`)** 在不連網情況下即可執行 100% 單元、併發與故障注入回歸測試！
6. **前端安全規範**：
   - 禁止在前端使用不安全的 `innerHTML` 拼接使用者輸入（防 HTML Injection / XSS），一律使用 `textContent` / DOM API。
   - 送出表單時鎖定按鈕並攜帶前端產生之 UUID `requestId`，未收到後端確認前絕不顯示交易成功。
7. **GAS `google.script.run` `Date` 序列化防坑**：
   - Google Sheets 會自動將 `YYYY-MM-DD` 轉為 JS `Date` 物件，而 `google.script.run` 回傳任何含 `Date` 實例之物件皆會靜默變成 `null`。
   - 必須在 `SheetStore.getAllRecords()` 與 `Response.okResponse()` 雙層將所有 `Date` 實例轉為 `Asia/Taipei` 字串，絕不裸傳 `Date`。
