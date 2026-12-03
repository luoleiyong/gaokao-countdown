# 题库工坊

题库工坊是「高考倒计时 · 知识百宝箱」的配套题库编辑工具。它把 Word（`.docx`）、PDF、纯文本里的题目整理成外部题库 `bank.json`，支持判断题 / 选择题、题内或卷尾答案、配图、解析、知识点提示、AI 辅助解析、校对与导出。

- 独立 Electron 应用，不依赖主程序运行
- 规则解析全部在本机完成；AI 辅助解析是可选项，不勾选不联网
- 不内置任何 API Key；Key 只经 Electron `safeStorage` 加密保存在本机
- 不自动上传题库、不自动提交、不自动发布

更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## 功能

| 功能 | 说明 |
|---|---|
| 文档导入 | `.docx` / `.pdf` / `.txt` / `.md`，自动识别学科与题号 |
| 答案解析 | 题内「答案：」「【答案】」、卷尾「1.A 2.B」「1-5 ABCDA」、解析版「【答案】1.D 2.B」 |
| 配图 | docx 内嵌 png/jpg 直接提取，EMF/WMF 自动转 PNG；一题最多 30 张 |
| 公式 | 公式图片按原文顺序保留为配图；预览把 `x_{2}`、`C₂H₄`、`10²³` 转成上下标 |
| AI 辅助 | Kilo 免费池 / Pollinations / OVH / LLM7 / 智谱 / 商汤 / 自定义，补全题干、选项、答案与解析 |
| 校对 | 单题勾选、全选、批量删除、仅保留所选、撤销（Ctrl + Z） |
| 预览与导出 | 题库预览、校验、导出 `bank.json`、Word / PDF 核对稿 |
| 自动更新 | 检查 GitHub Release（tag `bank-studio-vX.Y.Z`），提示新版本并打开发布页 |

## 开发与运行

```powershell
# 在仓库根目录
$env:ELECTRON_RUN_AS_NODE=$null
node_modules\.bin\electron.cmd 题库工具
```

语法检查：

```powershell
node --check 题库工具\main.js
node --check 题库工具\preload.js
node --check 题库工具\renderer\app.js
node --check 题库工具\lib\parse-questions.js
```

解析器自测（只写 `%TEMP%`，测完自动删除）：

```powershell
node 题库工具\test\parse-test.js
```

## 打包

```powershell
node scripts\build-bank-tool.js dist-bank-tool
```

产物：`dist-bank-tool\BankStudio-<版本>-portable.exe`。

版本号维护在 `题库工具/package.json` 与 `题库工具/builder.json` 的 `extraMetadata.version`，与主程序版本互不影响。

## AI 辅助解析

- 入口：右上角「AI 设置」；解析前可勾选「使用 AI 辅助解析」。
- 免密钥供应商：Kilo 免费池、Pollinations、OVH、LLM7；需要 Key 的供应商在设置里填写。
- 请求走 OpenAI 兼容 `/chat/completions`，8 题一批；Kilo 遇到 429 / 5xx / 空内容会自动换模型。
- AI 只做辅助：结果会打上「AI」标签并提示「AI 生成或补全，请核对」，导出前必须人工检查。
- AI 失败时保留规则解析结果，不会覆盖已识别题目。

## bank.json 摘要

```json
{
  "schema": 1,
  "subject": "physics",
  "version": "2026-12-03",
  "updatedAt": "2026-12-03",
  "judge": [
    { "id": "physics-j0001", "q": "题干", "a": true, "why": "解析", "h": "知识点", "lv": 1 }
  ],
  "choice": [
    {
      "id": "physics-c0001", "q": "题干", "o": ["A", "B", "C", "D"], "a": 2,
      "why": "解析", "h": "知识点", "lv": 2,
      "img": "images/q1-01.png",
      "imgs": ["images/q1-01.png", "images/q1-02.png"]
    }
  ]
}
```

- `imgs` 为一题多图（1–30 张），`img` 保留第一张，旧版本程序按单图显示。
- 图片路径为相对学科目录的路径，单张 ≤ 3 MB，格式 png / jpg / jpeg / webp / gif / bmp。
- 详细规范见仓库 `题库/README.md`。

## 自动更新与分支

- 开发分支：`bank-studio`，附属在 `luoleiyong/gaokao-countdown` 仓库下。
- 发布 tag：`bank-studio-vX.Y.Z`，Release 上传 `BankStudio-X.Y.Z-portable.exe`。
- 客户端「检查更新」优先请求 GitHub Releases API；网络不通时读取 jsDelivr 上的 `update/bank-version.json`。
- 当前只提示新版本并打开发布页，下载与替换由用户完成。

发布步骤：

1. 同步修改 `题库工具/package.json` 与 `builder.json` 的版本号；
2. 运行 `node scripts/build-bank-tool.js dist-bank-tool`；
3. 提交并推送 `bank-studio` 分支；
4. 在 GitHub 创建 tag `bank-studio-vX.Y.Z` 的 Release，上传 portable exe；
5. 需要 CDN 兜底时，更新 `update/bank-version.json` 的 `version` / `notes` / `url`。

## 目录

```text
题库工具/
├── main.js        主进程：窗口、IPC、导入解析、导出、检查更新
├── preload.js     contextBridge（window.bankStudio）
├── lib/           解析、题库读写、校验、AI、供应商清单
├── renderer/      界面（index.html / style.css / app.js）
├── test/          解析器自测
└── builder.json   electron-builder 配置
```

## 已知限制

- 扫描版 PDF 没有文本层，需要先 OCR。
- 旧版 `.doc` 请另存为 `.docx`。
- 复杂 OMML 公式可能以图片形式保留，导出后需人工核对公式位置。
- AI 还原的题干与解析可能与原卷有差异，必须逐题核对。
