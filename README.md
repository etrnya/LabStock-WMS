# LabStock-WMS — 輕量化倉儲耗材管理系統

> **Google Apps Script + Google Sheets + Mobile-First QR Code Web App**  
> **核心架構原則**：`Transactions`（Append-Only 不可變交易流水帳）為唯一權威帳務來源，`Stock` 為可隨時重建之即時快取，搭配 `LockService`、`Request_ID` 冪等防重與跨表非原子性自癒復原機制。

## 📚 核心文件
- [產品需求規格書 (PRD.md)](./docs/PRD.md)
- [領域術語字典 (GLOSSARY.md)](./GLOSSARY.md)
- [M0 跨表非原子性與自癒復原技術覆審](./docs/RECOVERY_AND_CONSISTENCY_REVIEW.md)
- [專案防坑與工程規範 (.agents/AGENTS.md)](./.agents/AGENTS.md)
- [開發與測試指南 (DEVELOPMENT_GUIDE.md)](./DEVELOPMENT_GUIDE.md)

## 🏗️ 里程碑進度
- [x] **Pre-M0**：專案初始化、`GLOSSARY.md`、PRD 定案與跨表非原子性復原架構覆審
- [x] **M0**：六張工作表 Schema 初始化、核心計算與 Repository 抽象層
- [x] **M1**：交易引擎（入庫／出庫／鎖定／冪等／故障注入自癒復原測試）
- [x] **M2**：手機優先 Web App（首頁／庫存／入庫／出庫／歷史／QR Code 入口）
- [x] **M3**：管理者後台（權限／盤點調整／反向沖銷／重建庫存／匯出 CSV）
- [ ] **M4**：DEV / TEST / PROD 分離部署、Workspace 身分驗證與正式上線

## 📄 License
Licensed under the **Apache License 2.0** (`Copyright 2026 etrnya`). See [LICENSE](./LICENSE).
