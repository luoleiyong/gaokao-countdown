# 高考倒计时 · 外部题库规范

这个文件夹用来放「知识百宝箱」的扩展题库。以后新增题目先整理到这里，不直接改程序内置题库；整理完成并通过校验后，再按需上传到 GitHub，程序里通过「题库下载」获取。

> 上传策略：**只有用户明确说「上传 / 发布题库」时才上传**。没说就只保留在本机，不 commit、不 push、不建 Release。

## 1. 目录结构

```text
题库/
├── README.md                 本规范
├── manifest.example.json     清单示例（真正上传前由 build-manifest.js 生成 manifest.json）
├── build-manifest.js         扫描各科 bank.json，校验并生成 manifest.json
├── 语文/
│   └── bank.json             有内容时创建；没有内容时只保留 .gitkeep
├── 数学/
│   └── bank.json
├── 英语/
├── 日语/
├── 物理/
├── 化学/
├── 生物/
├── 政治/
├── 历史/
└── 地理/
```

学科目录与程序里的 `subject` 一一对应：

| 文件夹 | subject | 说明 |
|---|---|---|
| 语文 | `chinese` | |
| 数学 | `math` | |
| 英语 | `english` | |
| 日语 | `japanese` | |
| 物理 | `physics` | |
| 化学 | `chemistry` | 提示抽屉会由程序统一署名「知识点提供：作者罗」 |
| 生物 | `biology` | |
| 政治 | `politics` | |
| 历史 | `history` | |
| 地理 | `geography` | |

## 2. bank.json 格式

每科一个文件：`题库/<学科>/bank.json`。UTF-8、无 BOM、合法 JSON，不允许注释和尾逗号。

```json
{
  "schema": 1,
  "subject": "math",
  "version": "2026.11.30",
  "updatedAt": "2026-11-30",
  "judge": [
    {
      "id": "math-j0001",
      "q": "若函数 f(x) 在 x₀ 处可导，则它在该点一定连续。",
      "a": true,
      "why": "可导必连续，连续不一定可导，例如 y = |x| 在 x = 0 处连续但不可导。",
      "h": "考点是导数与连续的关系，注意反例。",
      "lv": 2,
      "f": "f′(x₀) 存在 ⇒ f(x) 在 x₀ 连续"
    }
  ],
  "choice": [
    {
      "id": "math-c0001",
      "q": "复数 (1 + i)/(1 − i) 的化简结果是",
      "o": ["i", "−i", "1", "−1"],
      "a": 0,
      "why": "分子分母同乘分母的共轭 1 + i，得 (1 + i)²/2 = 2i/2 = i。",
      "h": "考点是复数除法：分子分母同乘分母的共轭复数。",
      "lv": 1,
      "f": "(1 + i)/(1 − i) = i"
    }
  ]
}
```

- 一个文件可以只有 `judge`，也可以只有 `choice`；没有的类型写 `[]`。
- `schema` 固定为 `1`。
- `subject` 必须与所在文件夹的英文 id 一致。
- `version` 建议用日期或内容版本，例如 `2026.11.30`；程序用它判断是否已是最新。
- `updatedAt` 可选，写 `YYYY-MM-DD`。

## 3. 字段规则

### 3.1 判断题 `judge`

| 字段 | 必填 | 规则 |
|---|---|---|
| `id` | 是 | `<subject>-j0001`，数字 1–9999，同一文件内唯一且稳定；后续更新不要改老题 id |
| `q` | 是 | 可判真假的陈述句，4–300 字；不要写「下列说法正确的是」这种没有判断对象的题 |
| `a` | 是 | `true` 或 `false` |
| `why` | 是 | 解析，5–500 字；说明原因、反例或适用条件 |
| `h` | 是 | 答题前的知识点提示，3–300 字；指出考点，不必直接给答案 |
| `lv` | 是 | `1` 基础、`2` 中等、`3` 难题 |
| `f` | 否 | 公式/逻辑链，纯文本或 Unicode，例如 `v = v₀ + at`；不要写 `$` |

### 3.2 选择题 `choice`

| 字段 | 必填 | 规则 |
|---|---|---|
| `id` | 是 | `<subject>-c0001`，数字 1–9999，同一文件内唯一且稳定 |
| `q` | 是 | 题干，4–300 字 |
| `o` | 是 | 恰好 4 个选项，不能为空、不能重复；不要「以上都对 / 都不对」 |
| `a` | 是 | 正确选项下标 `0`–`3`，分别对应 A–D |
| `why` | 是 | 解析，5–500 字；说明正确项与主要干扰项 |
| `h` | 是 | 知识点提示，3–300 字 |
| `lv` | 是 | `1` 基础、`2` 中等、`3` 难题 |
| `f` | 否 | 公式/规律，纯文本或 Unicode |

### 3.3 内容要求

- 判断题真假比例尽量接近 1:1，不要连续 3 题同一答案。
- 选择题正确答案在 A/B/C/D 的分布尽量均衡。
- 题干、选项、解析、提示不得与程序内置题库或其他科重复。
- 公式直接写 Unicode 或常见数学写法：`x²`、`√(l/g)`、`⇌`、`mol/L`；程序会自动转成上下分式与 KaTeX。
- 化学提示不要在数据里写署名，程序展示时会自动加「知识点提供：作者罗」。
- 事实、时间、公式必须准确；不确定的宁可不写。

## 3.4 题目配图（图片题）

PDF / Word / PPT 里的示意图、函数图像、实验装置、地图等，可以随题目一起放进题库。

- 把图片放到该学科的 `images/` 目录，例如 `题库/数学/images/函数图像-01.png`。
- 判断题 / 选择题都可以加可选字段 `img`，值必须是**相对学科目录的相对路径**：

```json
{ "id": "math-j0001", "q": "如图所示，函数在 x = 0 处的极限是？", "img": "images/函数图像-01.png", "a": true, "why": "…", "h": "…", "lv": 2 }
```

- 允许格式：`png` / `jpg` / `jpeg` / `webp` / `gif` / `bmp`；单张不超过 3 MB。
- 路径只能由字母、数字、下划线、短横线与 `/` 组成，**不允许** `..`、绝对路径或反斜杠。
- 图片会随题库一起下载到 `%APPDATA%\GaokaoCountdown\question-banks\<subject>\images\…`，程序以 data URI 渲染，题干下方直接显示。
- 图片缺失时，题目会显示「题目配图缺失，请重新下载题库」，不会静默显示空白。
- `node build-manifest.js` 会检查 `img` 指向的文件是否真实存在，缺图会报错、不生成清单。
- 整理建议：图片命名用「学科-知识点-序号」，例如 `physics-电场线-01.png`；同一知识点多张图用 `-01`、`-02` 区分。

## 4. 校验与生成清单

在 `题库` 目录执行：

```powershell
node build-manifest.js
```

脚本会：

1. 扫描十科学科的 `bank.json`；
2. 校验 schema、subject、id 格式与重复、判断题/选择题必填字段、选项数量、答案下标；
3. 统计每科 `judge` / `choice` 条数与 sha256；
4. 生成 `manifest.json`。

生成后的 `manifest.json` 结构：

```json
{
  "schema": 1,
  "updatedAt": "2026-11-30",
  "banks": [
    {
      "subject": "math",
      "version": "2026.11.30",
      "updatedAt": "2026-11-30",
      "judge": 100,
      "choice": 50,
      "sha256": "…",
      "urls": [
        "https://cdn.jsdelivr.net/gh/luoleiyong/gaokao-countdown@master/题库/数学/bank.json",
        "https://raw.githubusercontent.com/luoleiyong/gaokao-countdown/master/题库/数学/bank.json"
      ]
    }
  ]
}
```

程序会优先请求 jsDelivr 清单，失败时用 GitHub raw 兜底。清单地址：

```text
https://cdn.jsdelivr.net/gh/luoleiyong/gaokao-countdown@master/题库/manifest.json
https://raw.githubusercontent.com/luoleiyong/gaokao-countdown/master/题库/manifest.json
```

#
## 5. 预览稿（本地核对用，不上传）

`题库/build-preview.py` 用 `python-docx` 把 `bank.json` 渲染成 Word 核对稿，输出到 `题库/预览/`（已加入 `.gitignore`）：

```powershell
python 题库\build-preview.py
```

输出四份文档：`<学科>题库预览.docx` 各一份 +`全部题库预览合集.docx`。文档只收录外部题库里的题目，程序原有内置题库的题目不在其中。

## 6. 程序如何合并

- 程序启动时读取 `%APPDATA%\GaokaoCountdown\question-banks\<subject>.json`（「题库下载」的本地缓存），把它合并进知识判断与选择题。
- 外部题目 id 的数字部分决定稳定下标：`math-j0001` → 下标 `1001`，不会和内置题 1–150 冲突。
- 下载后立即生效，不需要重启；删除后立即恢复为内置题库。
- 下载的题库只影响判断题和选择题，不改知识签；知识签内容仍由程序内置或另行整理。

## 7. 给 AI 的工作流

当用户把资料（文档、图片、网页、笔记）交给 AI 整理题库时：

1. 先读本文件，确认学科 id、字段、难度和 id 规则。
2. 按学科整理到 `题库/<学科>/bank.json`；没有该文件就新建，已有就合并。
3. 保留老题 id，新题从当前最大 id +1 开始递增；不要重排、不要改老题 id。
4. 判断题与选择题分开；用户只给知识点时，可以同时生成判断和选择，但要避免同题重复。
5. 数学/物理/化学公式按第 3.3 节写；化学不要在数据里写署名。
6. 资料里有图片时，按第 3.4 节存到 `images/` 并在题目里写 `img`；PDF / Word / PPT 先导出图片再引用。
7. 运行 `node build-manifest.js`，确认无报错。
8. **不要自动上传**。只有用户明确说「上传题库」时，才 commit / push / 更新 GitHub 上的 `题库` 目录和 `manifest.json`。

## 8. 用户资料整理模板

用户给出资料后，AI 按下面顺序处理：

```text
资料原文/截图 → 提取知识点 → 判断真假 → 写 why 与 h → 分配 lv
→ 选择题补 4 个选项并确认唯一答案 → 查重 → 写入 bank.json → 校验
```

每条题目必须能回答三个问题：

1. 这道题考哪个知识点？
2. 为什么答案是这个？
3. 学生最容易错在哪里？

## 9. 上传前检查清单

- [ ] `node build-manifest.js` 通过，无重复 id、无重复题干。
- [ ] 每科 `bank.json` 的 `subject` 与文件夹一致。
- [ ] 判断题 `a` 是布尔值，选择题 `o` 恰好 4 项、`a` 在 0–3。
- [ ] 有 `img` 的题目，图片已放进对应学科 `images/` 目录，路径为相对路径且文件存在。
- [ ] 单张图片不超过 3 MB，格式为 png / jpg / jpeg / webp / gif / bmp。
- [ ] 公式没有 `$`，上下标和分式能正常阅读。
- [ ] 化学提示没有手写署名（程序会加）。
- [ ] `manifest.json` 已重新生成。
- [ ] 用户明确要求上传后才 commit / push。
