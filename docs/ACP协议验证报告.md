# ACP 协议验证报告

| 项目 | 内容 |
| --- | --- |
| 版本 | v1.0 |
| 日期 | 2026-12-06 |
| 结论 | **`doubao acp serve` 足以驱动自建 GUI 的 P0 全部对话能力，无需抓取 Web 接口** |
| 影响 | 需求文档 5.8 中 GUI-02/03/04/06/17 的通道全部升级为 ACP，历史模块不再需要本地索引库兜底 |

---

## 1. 要回答的问题

D7 定为「完全自建界面」后，最大的未知是：**自建 UI 的数据从哪来**。如果只能靠抓 `doubao.com` 的 Web 接口，稳定性、合规、账号态都是硬风险。

本次要验证 ACP 通道能不能提供：流式输出、思考过程、工具调用、权限确认、中断、历史会话、模型与权限配置。

## 2. 环境与方法

| 项 | 值 |
| --- | --- |
| 运行时 | `doubao-cli-2.39.2-linux-x64`（官方制品，SHA-256 校验通过） |
| 系统 | Ubuntu 22.04.5 x86_64 |
| 客户端 | Node.js 22.23.4 手写 ACP 客户端，JSON-RPC over stdio |
| 启动方式 | `doubao acp serve --permission-mode default` |
| 账号 | 扫码登录后的真实账号 |
| 工作目录 | `/home/user/work/doubao-cli/acp-probe/sandbox` |
| 原始日志 | `docs/assets/acp-probe/acp-raw.jsonl`、`acp2-raw.jsonl`、`acp3-raw.jsonl` |
| 客户端源码 | `docs/assets/acp-probe/client.js`、`probe2.js`、`probe3.js` |

## 3. 结论摘要

1. **对话内核完全可用**：文本增量、思考增量、工具调用（含入参、状态、输出）、权限确认、中断，全部有结构化事件，不需要解析终端输出。
2. **历史会话是协议能力，不是文件解析**：`session/list` 返回会话列表（含标题、目录、更新时间、游标分页），`session/load` 在 1.6 s 内回放 68 条事件，包括历史用户消息。
3. **模型、推理强度、权限模式由 `session/new` 下发**：返回 `configOptions`（`model` 17 个选项、`effort`、`_permissions`），UI 直接渲染，不用维护硬编码白名单。
4. **斜杠命令由 `available_commands_update` 下发**：`/init`、`/review` 等，可直接做输入框的 `/` 菜单。
5. **三个必须处理的坑**：`initialize` 必须带非空 `clientInfo.name`；同一进程内 `session/load` 已打开的会话会被拒（`session_already_open`）；中断后的半成品会留在历史里。

## 4. 能力协商

`initialize` 请求：

```json
{"protocolVersion":1,
 "clientInfo":{"name":"doubao-linux-probe","version":"0.1.0"},
 "clientCapabilities":{"fs":{"readTextFile":true,"writeTextFile":true},"terminal":false}}
```

返回：

```json
{"protocolVersion":1,
 "agentInfo":{"name":"doubao","version":"2.39.2"},
 "agentCapabilities":{"loadSession":true,
   "sessionCapabilities":{"list":{}},
   "promptCapabilities":{},"mcpCapabilities":{},
   "_meta":{"_ext/session/executing_session":{"v":1}}},
 "authMethods":[],
 "_meta":{"workspace":"…/sandbox"}}
```

要点：

- `clientInfo.name` **必填**，缺失直接返回 `-32602 Invalid params: Product name is required`。
- `loadSession: true` + `sessionCapabilities.list` 说明恢复与列表都是协议内建的。
- `promptCapabilities` 为空，说明图片/音频/内嵌上下文不作为 prompt 内容类型声明，UI 暂时只能发纯文本 + 附件走文件路径。
- `authMethods` 为空，登录由 CLI 侧完成（`doubao login`），客户端不参与鉴权流程，只读 CLI 的登录态。

## 5. 会话创建：一次拿到全部配置

`session/new {cwd, mcpServers: []}` 返回三块：

- `sessionId`
- `modes`：`default`（Always ask）、`auto`（Ask when risky）、`bypass_permissions`（Allow all）、`plan`（Plan）
- `configOptions`：
  - `_permissions`：`ask_always` / `ask_risky` / `always_allow`
  - `model`：`Auto` 加 16 个具体模型（豆包 2.1 Lite、DeepSeek V4.1 Flash、GLM 5.4、Qwen 4 Max、Kimi K3.1 Pro、MiniMax M4、Step 5、MiMo V2.6 等）
  - `effort`：推理强度

这意味着设置页的「默认模型 / 推理强度 / 权限模式」不需要自己维护枚举，跟随 `configOptions` 渲染即可，上游加模型时客户端自动跟上。

`session/set_mode` 与 `session/set_config_option` 都已验证可用，后者会返回刷新后的完整 `configOptions`；切到 `auto` 时 `_permissions` 会同步变成 `ask_risky`。

## 6. 事件模型（这才是 UI 组件树的依据）

所有流式内容都走 `session/update` 通知，`params.update.sessionUpdate` 区分类型：

| 类型 | 关键字段 | 实测数量 | UI 用法 |
| --- | --- | --- | --- |
| `agent_message_chunk` | `messageId`、`content.text` | 10 | 追加到助手气泡；同一 `messageId` 视为一条消息 |
| `agent_thought_chunk` | `messageId`、`content.text` | 3 | 追加到「思考过程」折叠区；与消息共用 `messageId`，必须按类型分流 |
| `tool_call` | `toolCallId`、`title`、`kind`、`locations`、`rawInput`、`status` | 2 | 新建工具卡片；`kind` 实测有 `edit`、`read` |
| `tool_call_update` | 同 `toolCallId`，`status`、`rawOutput`、`content` | 3 | 按 id 更新卡片状态：`pending → in_progress → completed` |
| `available_commands_update` | `availableCommands[]` | 1 | 刷新输入框 `/` 菜单（实测有 `init`、`review` 等） |

**分片粒度**：不是逐 token，而是 1–30 字的语义片段（如 `"已"`、`"创建 \`/path\`，读回来内容为"`）。UI 直接字符串拼接即可，不需要做 delta 合并，也不会出现半个汉字闪烁。

**顺序**：思考片段先于工具卡片，工具完成后再出正文。也就是说「思考 → 调用 → 结果 → 复述」的顺序在协议层就是保证的，UI 按到达顺序渲染即可。

## 7. 权限确认：agent 反向请求

写文件时 agent 主动发请求（不是通知）：

```json
{"method":"session/request_permission",
 "params":{"sessionId":"…",
   "toolCall":{"toolCallId":"…","title":"Write","kind":"edit","rawInput":{...}},
   "options":[{"optionId":"…","kind":"allow_once"},{"optionId":"…","kind":"reject_once"}]}}
```

客户端回 `{"outcome":{"outcome":"selected","optionId":"…"}}` 后，agent 继续执行。

实测细节：

- `default` 模式下，`Write` 触发确认，`Read` 不触发。
- 选项只有 `allow_once` / `reject_once`，没有「本会话内总是允许」；后者的语义由 `_permissions=always_allow` 承担。
- 请求会**阻塞** `session/prompt` 的返回，UI 必须把权限弹窗做成模态且不可忽略，否则对话卡死。

## 8. 中断

发 `session/cancel {sessionId}` 后：

- `session/prompt` 在 3.5 s 内返回，`stopReason: "cancelled"`。
- 已生成的内容**不会回滚**，会作为半条助手消息留在历史里。
- 后续 `session/load` 能读到这段半成品。

UI 处理：中断后消息末尾标记「已中断」，并允许「继续」，而不是丢弃。

## 9. 历史会话

`session/list` 返回：

```json
{"sessions":[{"sessionId":"…","cwd":"…/sandbox",
  "title":"创建并读取文件hello-acp.txt","updatedAt":"2026-12-06T07:40:24.000Z"}],
 "nextCursor":"{\"scope\":\"cwd\",\"server\":\"…\",\"pin\":1}"}
```

- `title` 由上游自动生成（新会话默认「新对话」），左侧列表可以直接用。
- `nextCursor` 是 JSON 字符串，分页时原样回传。
- `session/load` 会重放历史：实测 68 条事件、1.6 s，序列为 `user_message_chunk → tool_call → agent_thought_chunk → … → available_commands_update`。
- **限制**：同一进程内对已经打开的会话 `load` 会返回 `-32901 The session is busy（session_already_open）`；跨进程（新起一个 `acp serve`）正常。客户端因此不能「开着会话再 load 一遍」，要么复用内存态，要么先关会话。

## 10. 实测数据

| 场景 | 耗时 | 事件数 |
| --- | --- | --- |
| 建会话（写文件 + 读回 + 复述） | 10.6 s | 思考 2、tool_call 2、tool_update 3、正文 3 |
| 纯文本两句话 | 5.9 s（首字约 2.9 s） | 正文 7 |
| 800 字长文，2.5 s 后中断 | 3.5 s 返回 | —（半成品留档） |
| 历史回放 68 事件 | 1.6 s | 68 |

真正影响体感的是首字延迟（约 3 s）和工具调用往返（约 3 s/次），这两项都在服务端，客户端只能靠「思考态 + 工具卡片」让等待可见。

## 11. 对需求文档的修订

5.8 表中原先的判断需要更新：

| 模块 | 原判断 | 实测后 |
| --- | --- | --- |
| GUI-02 工作台 | ACP + `model list` | **只走 ACP**：模型、强度、权限都来自 `configOptions` |
| GUI-03 对话 | ACP，事件粒度待实测 | **已验证**：五种事件 + 权限请求 + 中断，可直接定组件树 |
| GUI-04 历史 | CLI `--list` + 本地索引库 | **改为 ACP**：`session/list` + `session/load`，不需要本地索引，也不解析存储格式 |
| GUI-06 技能 | 对话内 `/` 可用、管理接口无 | `/` 菜单改为读 `available_commands_update`；技能的安装/编辑仍是缺口 |
| GUI-17 设置 | 本地配置 | 模型/强度/权限三项从会话 `configOptions` 下发，设置页只存默认值 |

同时，5.5 的「会话通道」可以写实：`initialize → session/new → session/prompt`，事件走 `session/update`，权限走 `session/request_permission`，中断走 `session/cancel`，历史走 `session/list` / `session/load`。

## 12. 未覆盖

- 图片、音频作为 prompt 内容（`promptCapabilities` 为空，暂不支持）。
- `mcpServers` 注入：协议支持传，但本次传空数组，未验证第三方 MCP 在 ACP 下的行为。
- `plan` 模式的实际交互（是否产生 `plan` 类型事件）。
- 多会话并发：同一 `acp serve` 进程内同时跑两个 `session/prompt` 的行为未测。
- `terminal/*` 能力：客户端声明 `terminal: false`，agent 是否会在需要时降级到自带 shell 未测。
- 长时间会话的内存增长。

## 13. 复现方式

```bash
# 1. 准备运行时（244 MB，SHA-256 见需求文档）
tar xzf doubao-cli-2.39.2-linux-x64-signed.tar.gz
./doubao-cli-2.39.2-linux-x64/doubao login --qr=png   # 扫码

# 2. 跑探针
cd acp-probe
node client.js                                        # 对话 / 工具 / 权限 / 中断
node probe2.js                                        # 列表 / 模式 / 配置项
node probe3.js <sessionId>                            # 历史回放与续聊
```
