# 📖 LabStock-WMS 領域術語字典 (GLOSSARY)

> **專案名稱**：`LabStock-WMS`（Warehouse Management System）  
> **版本基線**：`v1.0.0`（字典先行 SSOT，嚴格對齊 [docs/PRD.md](./docs/PRD.md)）  
> **作者代號**：`etrnya`  
> **時區**：`Asia/Taipei`

---

## 1. 核心資料表與欄位識別碼 (Google Sheets: `Warehouse_DB`)

所有工作表第一列為欄位名稱，資料從第二列開始；所有 ID 皆採字串格式，不依賴列號作為永久主鍵。

### 1.1 `Items`（物品主檔）
| 中文術語 | 英文標準術語 | 試算表欄位名 | 程式碼變數名 | 型態／規則 |
| :--- | :--- | :--- | :--- | :--- |
| 物品編號 | Item ID | `Item_ID` | `itemId` | STRING，唯一（如 `WH001`） |
| 物品名稱 | Item Name | `Item_Name` | `itemName` | STRING，必填非空 |
| 物品規格 | Specification | `Specification` | `specification` | STRING，必填非空 |
| 固定單位 | Fixed Unit | `Unit` | `unit` | STRING，固定不可拆箱 |
| 安全庫存 | Safety Stock | `Safety_Stock` | `safetyStock` | INTEGER $\ge 0$，預設 `0` |
| 物品狀態 | Item Status | `Status` | `status` | `ACTIVE` \| `INACTIVE` |
| 建立時間 | Created At | `Created_At` | `createdAt` | ISO-8601 DATETIME |
| 更新時間 | Updated At | `Updated_At` | `updatedAt` | ISO-8601 DATETIME |
| 建立人 | Created By | `Created_By` | `createdBy` | STRING（Email） |
| 物品組別 | Category | `Category` | `category` | STRING，必填（支援選既有組別或自由輸入） |
| 物品照片檔案 ID | Photo File ID | `Photo_File_ID` | `photoFileId` | STRING（Google Drive File ID，選填） |
| 物品照片連結 | Photo URL | `Photo_URL` | `photoUrl` | STRING（Google Drive `webViewLink`，選填） |

### 1.2 `Transactions`（交易流水帳 — 唯一權威帳務來源 SSOT，Append-Only）
| 中文術語 | 英文標準術語 | 試算表欄位名 | 程式碼變數名 | 型態／規則 |
| :--- | :--- | :--- | :--- | :--- |
| 交易編號 | Transaction ID | `Transaction_ID` | `transactionId` | `TXN-YYYYMMDD-<8Hex>` |
| 登記時間 | Timestamp | `Timestamp` | `timestamp` | 伺服器端時間（Asia/Taipei） |
| 交易類型 | Transaction Type | `Type` | `type` | `OPENING` \| `IN` \| `OUT` \| `ADJUST` \| `REVERSAL` |
| 物品編號 | Item ID | `Item_ID` | `itemId` | STRING，外鍵對齊 `Items` |
| 交易數量 | Quantity | `Quantity` | `quantity` | **永遠為正整數**（$> 0$） |
| 交易單位 | Unit | `Unit` | `unit` | 須與 `Items.Unit` 一致 |
| 操作人帳號 | Operator Email | `Operator_Email` | `operatorEmail` | 僅由伺服器端可信任身分取得 |
| 操作人姓名 | Operator Name | `Operator_Name` | `operatorName` | 對應 `Users.Name` |
| 來源／領用人 | Counterparty | `Counterparty` | `counterparty` | 入庫選填、出庫必填 |
| 領用用途 | Purpose | `Purpose` | `purpose` | 選填 |
| 備註 | Note | `Note` | `note` | 選填 |
| 調整方向 | Adjustment Direction | `Adjustment_Direction` | `adjustmentDirection` | 僅 `ADJUST` 使用：`PLUS` \| `MINUS` |
| 沖銷原交易 | Reversal Of | `Reversal_Of` | `reversalOf` | 僅 `REVERSAL` 使用，指向原 `Transaction_ID` |
| 冪等識別碼 | Request ID | `Request_ID` | `requestId` | UUID，防重複提交 |
| 交易／入庫日期 | Transaction Date | `Transaction_Date` | `transactionDate` | `YYYY-MM-DD`，入庫可自選日期，預設台北今日 |
| 經手人／入庫人 | Handler Name | `Handler_Name` | `handlerName` | 入庫人或現場經手人姓名，預設登入者姓名 |

### 1.3 `Stock`（即時庫存快取 — 可完全由 `Transactions` 重建）
| 中文術語 | 試算表欄位名 | 程式碼變數名 | 型態／規則 |
| :--- | :--- | :--- | :--- |
| 物品編號 | `Item_ID` | `itemId` | STRING |
| 目前庫存 | `Current_Stock` | `currentStock` | INTEGER（$\ge 0$） |
| 安全庫存 | `Safety_Stock` | `safetyStock` | INTEGER（$\ge 0$） |
| 庫存狀態 | `Stock_Status` | `stockStatus` | `NORMAL` \| `LOW` \| `ZERO` |
| 最近交易時間 | `Last_Transaction_At` | `lastTransactionAt` | DATETIME |
| 最近更新時間 | `Updated_At` | `updatedAt` | DATETIME |
| 物品組別 | `Category` | `category` | STRING（同步自 `Items.Category`） |

### 1.4 `Inventory`（盤點紀錄）
`Inventory_ID` (`inventoryId`)、`Inventory_Date` (`inventoryDate`)、`Item_ID` (`itemId`)、`System_Quantity` (`systemQuantity`)、`Actual_Quantity` (`actualQuantity`)、`Difference` (`difference`)、`Operator_Email` (`operatorEmail`)、`Note` (`note`)、`Adjustment_ID` (`adjustmentId`)、`Status` (`PENDING` \| `COMPLETED`)。

### 1.5 `Users`（使用者與權限）
`Email` (`email`)、`Name` (`name`)、`Role` (`USER` \| `ADMIN`)、`Status` (`ACTIVE` \| `DISABLED`)、`Created_At` (`createdAt`)、`Updated_At` (`updatedAt`)。

### 1.6 `Settings`（系統設定）
`SYSTEM_NAME`、`ORG_NAME`、`SITE_TITLE`、`SYSTEM_VERSION`、`TIMEZONE`、`REQUIRE_LOGIN`、`ALLOW_NEGATIVE_STOCK`、`MAINTENANCE_MODE`、`STOCK_CACHE_VERSION`、`STOCK_CACHE_STATE`（一致性標記：`HEALTHY` \| `STALE_RECOVERY_REQUIRED`）、`ADMIN_PIN`、`MEDIA_FOLDER_ID`（Google Drive 物品照片資料夾 ID）。

---

## 2. 標準錯誤碼 (`ErrorCode`)

| Error Code | 觸發情境 |
| :--- | :--- |
| `AUTH_REQUIRED` | 無法從伺服器端取得有效登入身分 |
| `ACCESS_DENIED` | 角色權限不足或帳號已停用 |
| `ITEM_NOT_FOUND` | 查無指定 `Item_ID` |
| `ITEM_INACTIVE` | 物品狀態為 `INACTIVE`，禁止一般進出庫 |
| `INVALID_QUANTITY` | 數量非正整數（`<= 0`、小數、NaN） |
| `UNIT_MISMATCH` | 傳入單位與 `Items.Unit` 不一致 |
| `INSUFFICIENT_STOCK` | 持鎖檢核後可用庫存不足，禁止負庫存 |
| `DUPLICATE_REQUEST` | 偵測到相同 `Request_ID`（回傳既有交易結果） |
| `LOCK_TIMEOUT` | `LockService` 取得交易鎖逾時 |
| `WRITE_FAILED` | 工作表寫入發生例外，須進入一致性復原 |
| `DATA_INCONSISTENT` | `Transactions` 與 `Stock` 快取不一致，需管理員檢查或重建 |
| `SYSTEM_MAINTENANCE` | `Settings.MAINTENANCE_MODE = TRUE` |
| `INVALID_MEDIA` | 上傳檔案非允許之圖片 MIME (`JPG/PNG/WEBP`) 或超過 3 MB 上限 |
| `MEDIA_NOT_FOUND` | 查無指定 Google Drive 物品照片或無存取權限 |
