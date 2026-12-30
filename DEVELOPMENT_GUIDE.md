# 🛠️ LabStock-WMS 開發與部署指南 (DEVELOPMENT_GUIDE)

## 1. 本地開發與離線測試環境
- **Node.js**：v20+（本機已驗證 `v24.15.0`，使用內建 `node --test` 零依賴測試框架）
- **Google Apps Script CLI**：`@google/clasp`

```bash
# 執行本機單元、併發與跨表部分寫入故障注入測試
npm test
```

## 2. DDD 分層與檔案對照
- **Domain / Services (`src/services/`, `src/utils/`)**：純商業邏輯（相容 GAS V8 與本機 Node.js CommonJS/ESM 測試匯入），不直接寫死 `SpreadsheetApp` 呼叫。
- **Infrastructure (`src/repositories/`, `src/auth/`)**：封裝 Google Sheets 讀寫、`LockService`、`PropertiesService` 與伺服器端身分驗證。
- **Presentation (`src/Code.gs`, `src/frontend/`)**：GAS Web App `doGet` 路由、後端 API 入口與 Mobile-First HTML5/CSS3/Vanilla JS 前端。

## 3. 憑證與環境分離規範
- **嚴禁提交 `.clasp.json`、`SPREADSHEET_ID` 或任何憑證檔至 Git**。
- DEV / TEST / PROD 使用各自獨立的 Google Sheets，並透過 GAS `PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', '...')` 設定。
