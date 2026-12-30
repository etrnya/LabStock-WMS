# LabStock-WMS（Warehouse Management System）
## 產品需求規格書（Product Requirements Document）

| 文件項目 | 內容 |
|---|---|
| Project Name | LabStock-WMS (Warehouse Management System) |
| Project Code | WMS |
| Document Version | v1.0.0 |
| Status | Draft — Ready for Technical Review |
| Product Type | Internal Web Application |
| Primary Platform | Google Apps Script |
| Database | Google Sheets |
| Frontend | HTML5 / CSS3 / JavaScript |
| Target Device | Smartphone / Desktop |
| Primary Language | Traditional Chinese (zh-TW) |
| Timezone | Asia/Taipei |
| License | 待專案建立時確認 |

---

# 1. 專案概述（Project Overview）

## 1.1 專案背景

目前倉庫耗材缺乏完整且一致的進出庫管理機制。現有紀錄主要透過人工文字紀錄，部分物品存在實際庫存卻沒有歷史紀錄的情況。

隨著時間累積，容易產生以下問題：
1. 無法確認倉庫內實際有哪些物品。
2. 無法確認物品的實際剩餘數量。
3. 無法追蹤物品的入庫來源及領用人員。
4. 不同同仁各自記錄，造成資料分散。
5. 無法有效追查庫存差異。
6. 物品領用後未即時更新，導致庫存資訊失真。

因此，本專案希望建立一套以 QR Code 為入口的輕量化倉庫管理系統，讓所有同仁都能透過手機完成進出庫登記，並即時查詢倉庫庫存。

## 1.2 專案目標
- 所有物品具有唯一識別編號。
- 所有進出庫行為都有電子紀錄。
- 自動計算目前庫存。
- 所有同仁都能透過 QR Code 使用系統。
- 可以追蹤交易時間、操作人員及異動內容。
- 可以進行庫存盤點及差異調整。
- 保留完整交易歷史，避免人為覆蓋資料。
- 不需要額外購買資料庫或伺服器。

## 1.3 成功指標（Success Metrics）

| 指標 | 目標 |
|---|---|
| 入庫登記時間 | 一般情境 30 秒內 |
| 出庫登記時間 | 一般情境 30 秒內 |
| 庫存計算正確率 | 100% |
| 重複交易 | 0 筆非預期重複交易 |
| 負庫存 | 0 筆 |
| 交易可追溯率 | 100% |
| 一般使用者誤操作修改歷史資料 | 0 次 |
| 手機操作支援 | Android / iOS |
| 庫存重建能力 | 可由交易流水帳重新計算 |

以上為驗收目標，不代表系統尚未測試就已達成。

---

# 2. 系統範圍（Project Scope）

## 2.1 MVP 包含功能

| ID | 功能 | 說明 | 優先級 |
|---|---|---|---|
| F-001 | QR Code 入口 | 掃描進入系統 | P0 |
| F-002 | 庫存總覽 | 查看所有物品庫存 | P0 |
| F-003 | 物品搜尋 | 搜尋物品名稱及規格 | P0 |
| F-004 | 入庫登記 | 登記新增庫存 | P0 |
| F-005 | 出庫登記 | 登記領用及扣除庫存 | P0 |
| F-006 | 交易流水帳 | 保存完整異動紀錄 | P0 |
| F-007 | 期初庫存 | 建立正式上線起始庫存 | P0 |
| F-008 | 使用者辨識 | 記錄操作人員 | P0 |
| F-009 | 管理者權限 | 管理物品及系統設定 | P0 |
| F-010 | 交易防重複 | 避免重複寫入 | P0 |
| F-011 | 多人交易保護 | 防止同時出庫錯帳 | P0 |
| F-012 | 盤點紀錄 | 保存實際盤點數量 | P1 |
| F-013 | 盤點調整 | 修正帳實差異 | P1 |
| F-014 | 低庫存警示 | 提醒庫存不足 | P1 |
| F-015 | Excel 匯出 | 匯出庫存與交易資料 | P1 |

P0 為正式 MVP 上線必要功能；P1 可安排在 MVP 核心交易流程穩定後完成，但資料庫應先保留相應欄位及擴充能力。

## 2.2 不包含功能（Out of Scope）
第一版不開發：多倉庫管理、倉庫間調撥、拆箱及單位換算、批號管理、保存期限管理、條碼掃描器整合、採購訂單管理、供應商管理系統、財務成本及會計管理、自動採購、ERP 整合。

---

# 3. 系統使用情境（User Scenarios）

## 3.1 入庫情境
廠商送來 20 箱 15mL 離心管 ➔ 掃描 QR Code ➔ 入庫登記 ➔ 選品項（系統自動帶入單位：箱）➔ 輸入數量 20、來源、備註 ➔ 送出 ➔ 新增 `IN` 交易並更新庫存（10 ➔ 30 箱）。

## 3.2 出庫情境
同仁領用 2 包尿瓶 ➔ 掃描 QR Code ➔ 出庫登記 ➔ 選品項（系統顯示目前庫存）➔ 輸入數量 2、領用人姓名、用途 ➔ 送出 ➔ 持鎖重新檢核庫存 ➔ 新增 `OUT` 交易並更新庫存（20 ➔ 18 包）。

## 3.3 庫存查詢情境
免先執行異動，直接查看所有物品、搜尋品項、查看目前庫存、安全庫存狀態、最近異動時間與歷史紀錄。

## 3.4 錯誤交易修正情境
一般同仁不得直接修改已完成交易。由管理者建立反向沖銷交易（`REVERSAL`），原交易永久保留不刪除；沖銷記錄操作者、時間、原交易 ID 及原因，必要時再新增正確交易。

---

# 4. 系統架構（System Architecture）

- **Presentation Layer**：HTML5 / CSS3 / Vanilla JavaScript（Mobile-First RWD）
- **Application Layer**：Google Apps Script（認證、授權、驗證、冪等防重、`LockService`、交易服務、盤點服務）
- **Data Layer**：Google Sheets (`Warehouse_DB`) 六張工作表：`Items`、`Transactions`、`Stock`、`Inventory`、`Users`、`Settings`。
- **核心原則**：前端不可直接操作 Sheets；`Transactions` 為唯一權威帳務來源；`Stock` 為可重建快取；所有權限皆於後端強制驗證。

---

# 5. 資料庫規格（Database Schema — `Warehouse_DB`）

完整欄位與程式碼識別碼對照請同步參閱 [GLOSSARY.md](../GLOSSARY.md)。

- **`Items`**：`Item_ID`、`Item_Name`、`Specification`、`Unit`、`Safety_Stock`、`Status` (`ACTIVE`/`INACTIVE`)、`Created_At`、`Updated_At`、`Created_By`。已有交易之物品不可實體刪除；已有庫存不得直接變更 `Unit`。
- **`Transactions`**（Append-Only SSOT）：`Transaction_ID` (`TXN-YYYYMMDD-UUID`)、`Timestamp`、`Type` (`OPENING`/`IN`/`OUT`/`ADJUST`/`REVERSAL`)、`Item_ID`、`Quantity`（永遠正整數）、`Unit`、`Operator_Email`、`Operator_Name`、`Counterparty`、`Purpose`、`Note`、`Adjustment_Direction` (`PLUS`/`MINUS`)、`Reversal_Of`、`Request_ID`（UUID 冪等鍵）。
- **`Stock`**（可重建快取）：`Item_ID`、`Current_Stock`、`Safety_Stock`、`Stock_Status` (`ZERO`/`LOW`/`NORMAL`)、`Last_Transaction_At`、`Updated_At`。
  - 公式：`Current_Stock = SUM(OPENING) + SUM(IN) - SUM(OUT) + SUM(ADJUST_PLUS) - SUM(ADJUST_MINUS) + SUM(REVERSAL_EFFECT)`
  - 狀態：`0 => ZERO`、`<= Safety_Stock => LOW`、`else => NORMAL`
- **`Inventory`**：`Inventory_ID`、`Inventory_Date`、`Item_ID`、`System_Quantity`、`Actual_Quantity`、`Difference` (`Actual - System`)、`Operator_Email`、`Note`、`Adjustment_ID`、`Status` (`PENDING`/`COMPLETED`)。盤點不得直接改 `Stock`，須由管理者確認後建立 `ADJUST` 交易。
- **`Users`**：`Email`、`Name`、`Role` (`USER`/`ADMIN`)、`Status` (`ACTIVE`/`DISABLED`)、`Created_At`、`Updated_At`。
- **`Settings`**：`SYSTEM_NAME`、`SYSTEM_VERSION`、`TIMEZONE`、`REQUIRE_LOGIN`、`ALLOW_NEGATIVE_STOCK`、`MAINTENANCE_MODE`、`STOCK_CACHE_VERSION`、`STOCK_CACHE_STATE`。

---

# 6. 庫存交易引擎與非原子性復原（Transaction Engine）

- 所有庫存異動經由單一 `TransactionService`，於取得 `LockService` 後執行 `Request_ID` 冪等檢查與權威庫存檢核。
- 沖銷僅限 `ADMIN`、原交易不可已沖銷、不可沖銷 `REVERSAL` 交易。
- 針對 Google Sheets 跨表寫入非原子性之詳細復原與故障注入設計，見 [RECOVERY_AND_CONSISTENCY_REVIEW.md](./RECOVERY_AND_CONSISTENCY_REVIEW.md)。

---

# 7. 後端 API 規格（`google.script.run`）

統一回應格式：
- 成功：`{ "success": true, "data": {}, "error": null }`
- 失敗：`{ "success": false, "data": null, "error": { "code": "ERROR_CODE", "message": "..." } }`

主要端點：`getAppConfig()`、`getCurrentUser()`、`getItems(filter)`、`getStockList(query)`、`getStockDetail(itemId)`、`submitInbound(payload)`、`submitOutbound(payload)`、`getTransactions(query)`，以及 `ADMIN` 專屬：`createItem`、`updateItem`、`deactivateItem`、`createOpening`、`submitAdjustment`、`reverseTransaction`、`rebuildStock`、`exportInventory`。

---

# 8. 前端 UI/UX 與 9. 安全性

- 6 大頁面：Home、Stock、Inbound、Outbound、Transaction History、Admin（Mobile-First、數字鍵盤、送出前摘要確認、送出中鎖定按鈕、失敗保留表單、XSS 防護）。
- 身分驗證預設採機關 Google Workspace，上線前必須實測確認 `Session.getActiveUser().getEmail()` 可靠性；禁止將 Sheets ID 或機敏資訊暴露於前端。

---

# 10. 標準錯誤碼

`AUTH_REQUIRED` | `ACCESS_DENIED` | `ITEM_NOT_FOUND` | `ITEM_INACTIVE` | `INVALID_QUANTITY` | `UNIT_MISMATCH` | `INSUFFICIENT_STOCK` | `DUPLICATE_REQUEST` | `LOCK_TIMEOUT` | `WRITE_FAILED` | `DATA_INCONSISTENT` | `SYSTEM_MAINTENANCE`

---

# 11–18. 驗收標準、遷移、風險與里程碑

- **測試計畫**：功能測試 `TC-001 ~ TC-015`、併發搶最後 1 箱測試、庫存重建一致性測試、跨表部分寫入故障注入測試、100 品項 / 5,000 交易效能測試。
- **期初遷移**：歷史紀錄（115/11/30 15mL 離心管 20 箱、50mL 離心管 27+6 箱；115/12/30 尿瓶出庫 2 包）僅作參考紀錄，正式上線以現場實盤建立 `OPENING` 交易為基準。
- **里程碑**：`M0`（資料庫與基礎架構＋復原設計）➔ `M1`（交易引擎＋故障注入測試）➔ `M2`（手機 Web App）➔ `M3`（管理／盤點／沖銷／重建／匯出）➔ `M4`（DEV/TEST/PROD 部署與驗收）。
- **核心 ADR**：`ADR-001 ~ ADR-012` 全數確立（`ADR-012 Workspace 身分驗證`待部署驗證）。
