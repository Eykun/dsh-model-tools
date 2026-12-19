# 模型配置工具 · Model Configuration Tools

> 一个侧栏入口、四个按钮：**查、删、备、恢**。给 DSH 的多渠道模型配置做体检、清理与保险。

[![dsh](https://img.shields.io/badge/DSH-%5E0.3.0--rc.4-blue)](https://github.com/deepseek-ai)
[![license](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

---

## 这是什么

在 DSH 里配了很多渠道、几十上百个模型之后，迟早会遇到三个头疼事：

- 有些模型**已经下架**，配置里还挂着，选到就是一报错；
- 渠道和模型**越堆越多**，不知道哪些还能用；
- 改坏了配置，想退回昨天的样子却**没有快照**。

这个插件把这三件事做成一句话能说清的操作。打开侧栏的「模型配置工具」，四张卡片对应四个动作，没有隐藏菜单，没有弹窗套弹窗。

## 四个按钮

| # | 按钮 | 做什么 |
|---|---|---|
| 01 | **查询可用模型** | 逐个探测模型，标出可用、失效、未知，附原因与实时进度 |
| 02 | **删除失效配置** | 只删已确认失效的模型，删前弹确认；其余一律保留 |
| 03 | **备份模型配置** | 生成快照并弹出系统保存框，由你选路径和文件名 |
| 04 | **恢复模型配置** | 弹出系统打开文件框，选一份快照写回配置 |

只有 02 和 04 会改动配置，且都经配置编辑器校验；01 和 03 只读。

## 判定口径

| 结论 | 依据 | 会被删吗 |
|---|---|---|
| **失效** | 返回 `UNKNOWN_MODEL` / `INVALID_MODEL_INFO` / `NO_ADAPTER`，或渠道明确答复「模型不存在」，或 4xx（429 除外） | 会 |
| **未知** | 认证失败、缺凭据、限流、超时、网络中断 | **永不删** |
| **可用** | 一次最小真实请求正常结束 | — |

**一句话：删只删证据确凿的，删不动的一律留给你看了再说。**

## 功能细节

### 01 查询可用模型

- 每个模型**独立探测**（一次最小请求，`maxTokens: 8`）；同一渠道一个模型通了，不代表其它模型还在，所以不会一刀切换算。
- 分批并发（16 路），90 多个模型约一分钟内跑完；**面板实时显示进度条、已探测数、可用/失效/未知计数和当前模型**。
- 每个结论都附原因文字，比如 `UNKNOWN_MODEL model not found` 或 `AUTH: invalid api key`。

### 02 删除失效配置

- 未先查询就点删除：它会先完整探测一遍，**先验证、再删除**，不会跳过验证盲删。
- 已经查询过：直接复用那份判定，**秒完成**，不再重跑探测。
- 删除前弹确认框，列出每个将被删除的 `渠道 / 模型`。
- 写配置走 DSH 的**配置编辑器**：先校验、与其它配置改动串行、再重新应用该行。

### 03 备份模型配置

- 生成快照文件：`model-config-<时间戳>-<sha256前16位>.json`。
- 同时**弹出保存框**，你想存哪存哪；不点保存也会在备份目录留一份。
- 内容包含完整渠道块（含 baseURL、模型列表等）与摘要，可用于跨机器迁移。

### 04 恢复模型配置

- 弹出**系统打开文件框**，只挑 `.json`。
- 按渠道合并：快照里有的渠道被覆盖，快照里没的渠道保留不动。
- 不是本插件生成的快照会被拒绝并提示。
- 恢复前建议先点一次 03，留一份当前状态的快照在手。

## 备份目录

默认 `~/.dsh/model-tools-backups/`（Windows：`C:\Users\<你>\.dsh\model-tools-backups\`）。
可在配置项 `backupDir` 改成任意路径。

## 配置项

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 关闭后本插件不注册任何东西 |
| `backupDir` | `""` | 空 = 用默认备份目录 |
| `probeTimeoutMs` | `12000` | 单个模型的探测超时（毫秒） |

## 工作原理

```
侧栏入口  sidebar.panellist  ──▶  主面板  main (key: model-tools-v2)
                                      │
                                      │  POST /dsh-model-tools/rpc/<method>
                                      ▼
                         Host 路由（6 条 exact 路由）
     status / list / progress / clean / backup / restore
                                      │
                        ctx.llm（真实探测） + ctx.configEditor（校验写回）
```

- 请求带专属头 `x-dsh-model-tools: 1`，仅接受本机来源。
- 进度接口 `progress` 每 400ms 被面板轮询一次，配合 `list` 的耗时完成进度条。
- 除面板外，还向 Agent 暴露了一个同名工具 `model_tools_v2`，参数与按钮一致，供脚本/对话调用。

## 安装

本插件是 DSH 的 **bundle**（`dsh.bundle.patch` 加 `dsh.client`），装完刷新页面即可，不用重启。

### 方式一：插件商店（收录后）

插件市场里搜「模型配置工具」，点安装即可。上架 PR 已提交，等维护者审核合并。

### 方式二：仓库直装（现在就能用）

需要本机有 DSH 命令行（`dsh` 在 PATH 里）。

```bash
dsh plugin --profile web add github:Eykun/dsh-model-tools
```

`--profile` 后面换成你实际用的 profile 名（`web`、`desktop` 等）。`add` 后面是 pnpm 接受的包规格，`github:Eykun/dsh-model-tools` 会从 GitHub 仓库取源码。

装完刷新页面，侧栏就会出现「模型配置工具」入口。

### 方式三：本地目录（开发用）

1. 克隆仓库：`git clone https://github.com/Eykun/dsh-model-tools`
2. 安装本地链接：

```bash
dsh plugin --profile web add link:./dsh-model-tools
```

（把 `./dsh-model-tools` 换成克隆后的实际路径。）

3. 刷新页面，侧栏会多出入口。

### 方式四：没有 DSH 命令行

在 DSH 里打开 **插件** 页面，用「添加插件」指向本地目录；或把 `dsh-model-tools` 目录加入 profile 的 `dsh.profile.bundles`，然后重启 DSH。

## 已知限制

- 探测发送的是**真实模型请求**，会消耗极少量配额（每次约 8 个输出 token）。
- 如果渠道把「模型不存在」伪装成 HTTP 500，结果只能落入「未知」，不会被删除。
- 界面语言目前中文为主（英文版文案随包提供，欢迎 PR 补全）。

## License

MIT
