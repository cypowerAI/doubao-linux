# 豆包 Linux 发行版（CLI + 桌面客户端）· 需求文档

| 项目 | 内容 |
| --- | --- |
| 文档版本 | **v1.0（已确认）** |
| 日期 | 2026-12-06 |
| 上游版本 | CLI：`@bytedance/doubao-cli` 2.39.2 / 原生运行时 `doubao-cli-2.39.2-linux-x64`；桌面端基线：Windows 豆包工作 2.39.21（lark 8.10.0） |
| 目标产物 | Linux x86_64 `.deb`：CLI 包 `doubao-cli`（离线内置运行时）+ 桌面客户端 `doubao-work`（Electron，自建界面） |
| 状态 | 决策已锁定（D1–D9 见第 10 节），未开始编码 |
| 关键决策 | 系统级安装、离线内置、公开发布、自建 GUI、P0 首发、跟包管理器更新 |

---

## 1. 背景与目标

豆包的能力目前分成两条入口：一条是终端里的豆包 CLI（`@bytedance/doubao-cli`），只通过 npm 分发；另一条是 Windows/macOS 的豆包工作桌面端，把工作台、同事、技能、插件、资料库这些能力做成了完整的图形界面。

Linux 用户两条都缺：CLI 要先装 Node.js 20+、能访问 npm 源、安装时还要联网下载 240 MB 级原生运行时；桌面端则根本没有 Linux 版本。

本项目做两件事，交付同一个 Linux 发行版：

1. **CLI 包**：把官方原生运行时原样封装，一条 `apt install` 装完即用，不依赖 Node.js，安装阶段完全离线。
2. **桌面客户端**：用 Electron 自建 Linux GUI，界面与功能对齐 Windows 版豆包工作，覆盖工作台、同事（工作伙伴）、自动任务、插件与技能、资料库、对话历史等全部主要能力。

核心目标（按优先级）：

1. Linux 上能用 `doubao` 命令完成登录、对话、单次任务、会话管理，行为与 npm 版一致。
2. Linux 上有可日常使用的图形客户端，主要功能路径与 Windows 版一致，而不是「精简版」。
3. 两条入口共用同一账号体系、同一份登录态与会话数据。
4. 安装、卸载、升级可重复、可审计、可回滚。

## 2. 产品边界

**做：**
- 重新打包分发官方 Linux 原生运行时（二进制不改、不重签）。
- 提供 CLI 的启动包装、系统集成（PATH、man、补全、文档、诊断、update 接管）。
- 用 Electron 自建 Linux 桌面客户端，复刻 Windows 版的界面结构与功能清单；**不加载 doubao.com 页面**，不内嵌 Web 版界面（D7:B）。
- 提供构建脚本，可从指定版本一键产出 `.deb` 并校验 SHA-256。
- 公开发布（D4:B）：GitHub Release + 可选的私有 apt 源，发布物附来源声明与第三方许可清单。

**不做（本期）：**
- 不修改、不逆向、不替换官方二进制与业务 JS 包。
- 不复制字节私有的原生模块（`liblark.dll`、`DoubaoWork.dll`、RTC SDK、`sbox` 等），Linux 侧用等价方案替代，见 5.5。
- 不自建模型网关，不改网络请求与鉴权逻辑。
- 本期只出 `.deb`（D1:A）；`.rpm`、AppImage、tarball 不在本期，接口预留在构建脚本里。
- 不承诺 arm64（官方 CLI 制品当前仅 Windows x64 / macOS arm64 / Linux x64）。
- 不承诺完全离线运行：沙箱环境包首次使用仍可能联网下载，这是上游行为。
- 不做移动端、Web 端；不做「操作 Windows 专属应用」的桌面自动化（Linux 上仅支持 Linux 应用与浏览器）。
- 不把 Windows 版的前端资源（`biz.pak`、`local_webcontents`）打包进发行版，避免再分发争议。

## 3. 目标用户与场景

| 用户 | 场景 | 关键诉求 |
| --- | --- | --- |
| 终端开发者 | 在 Ubuntu/Debian 工作站用 CLI 做代码分析与自动化 | 一条命令安装，版本可查，能登录 |
| 办公用户 | 用图形界面写文档、做表格、出 PPT、跑多步任务 | 界面与 Windows 版一致，能登录飞书/豆包账号 |
| 内网/离线机器运维 | 无外网、无 npm 源的服务器 | 安装包自带全部运行时 |
| 批量部署 | 多台机器统一版本 | 可脚本化安装、可校验、可回滚 |
| CI/容器 | 流水线里以非交互方式调用 | `-p` 非交互、退出码可判、无 TTY 也能跑 |

## 4. CLI 功能需求

| 编号 | 需求 | 优先级 |
| --- | --- | --- |
| FR-01 | **一键安装**：`sudo apt install ./doubao-cli_<ver>_amd64.deb` 成功后，`doubao` 在 PATH 中可用；无 Node.js 依赖；安装过程不需要联网 | P0 |
| FR-02 | **运行时完整安装**：`doubao`、`doubao_mcp_helper`、`file_utils_host`、`sbox/`、`resources/js_app/`、`task-mode-resource/` 全部按原目录结构落盘，不拆分、不瘦身 | P0 |
| FR-03 | **命令行为一致**：交互 TUI、`-p`、`-p -`（管道）、`-C`、`--list/--resume/-c`、`delete/rename/--export`、`model list`、`acp serve`、`login/logout/auth status`、`--service-*`、`exit` 全部可用；`-C` 的相对路径仍按**调用者当前目录**解析（包装层不得 `cd`） | P0 |
| FR-04 | **版本可辨识**：`doubao --version` 输出上游原生版本；`doubao-cli --version`（或 `dpkg -s doubao-cli`）输出包版本（如 `2.39.2-1`） | P0 |
| FR-05 | **升级保留状态**：`2.39.2-1 → 新版` 升级后登录态、会话、配置不丢；升级期间检测到 CLI 实例在跑则提示先退出，不静默杀进程 | P0 |
| FR-06 | **卸载干净**：`apt remove` 移除程序与系统集成文件；用户数据（`~/.doubao-cli`、`~/.local/share/doubao_cli`）默认保留；`apt purge` 同样不碰用户家目录，清理方式写进文档 | P0 |
| FR-07 | **接管自带更新**（D5:B）：包装脚本拦截 `doubao update`，转交 `doubao-cli update`。行为：查询发行源最新版本 → 有新版本则下载 `.deb` 到 `~/.cache/doubao-cli/updates/`、校验 SHA-256 → 打印 `sudo apt install <路径>` 提示。**永不写入 `/opt/doubao-cli`、不静默提权、不替换正在使用的二进制**。原生 `update` 子命令不直接暴露给业务路径 | P0 |
| FR-08 | **自检工具** `doubao-cli doctor`：检查 glibc 版本、内核能力（openat2 / pidfd / inotify）、动态库缺失、文件权限与校验和、登录状态、是否与 npm 全局版冲突；人类可读输出 + 非零退出码 | P1 |
| FR-09 | **冲突提示**：安装时若 PATH 中已存在 npm 版 `doubao`，在 postinst 输出醒目警告，并说明优先级与清理方式 | P1 |
| FR-10 | **文档与手册**：`man doubao`；`/usr/share/doc/doubao-cli/` 放上游 README、第三方许可清单、本包变更说明 | P1 |
| FR-11 | **Shell 补全**：bash / zsh / fish 静态补全（子命令、常用选项） | P2 |
| FR-12 | **多格式交付**（本期不做，D1:A）：`.rpm` / AppImage / `tar.gz + install.sh` 留到下一阶段，构建脚本需预留产物类型开关 | P2 |
| FR-13 | **root 使用提示**：检测到以 root 运行且无 `--allow-root` 时提示凭据将写入 `/root`，避免误用 | P2 |

## 5. 桌面客户端（Electron）需求

### 5.1 总体原则

- **基线是 Windows 版豆包工作 2.39.21**：左侧导航项、页面结构、交互路径、文案层级逐项对齐，不做「简化版」「只留对话」的裁剪。
- **界面完全自建（D7:B）**：渲染层是自研前端工程，不内嵌 `doubao.com` 页面、不使用 `webview` 加载 Web 版，也不打包 Windows 端 `biz.pak` / `local_webcontents` 资源。理由见《前端可复用性验证报告》：Web 版只提供「新工作任务 / 新对话 / 项目 / 更多」，缺少「自动任务 / 插件·技能·工作台 / 云盘」等桌面入口，复用得越多、与基线偏离越大。
- **能力走 CLI，不走重写**：对话、会话、工具调用经 `doubao acp serve` 与 CLI JSON 子命令驱动；Electron 只负责窗口、托盘、通知、深链、文件、更新、密钥环与进程管理。
- **功能对齐要有证据**：每个页面以 Windows 版实际界面截图与操作路径为验收依据，交付时附「界面对照表」。
- **不可对齐项必须显式降级**：凡是依赖字节私有组件的功能（RTC 云电脑、Lark 内核、Office 渲染内核），在文档里写清替代方案与降级行为，不做「看起来有、实际不可用」的占位。

### 5.2 功能需求

| 编号 | 模块 | 需求 | 优先级 |
| --- | --- | --- | --- |
| GUI-01 | 账号 | 支持豆包账号与飞书账号扫码登录、登录态持久化、多账号切换、退出登录并停止该账号运行中任务；凭据写入系统密钥环（libsecret / KWallet），无密钥环时降级为权限 0600 的加密文件并提示风险 | P0 |
| GUI-02 | 工作台 | 首页工作台：任务输入框、对话/工作模式切换、模型与推理强度选择、附件（本地文件/文件夹/图片）、`@` 伙伴、`/` 技能、项目与工作目录选择、常用场景卡片 | P0 |
| GUI-03 | 对话 | 普通对话与工作任务的会话界面：流式输出、思考过程折叠、工具调用过程展示、中断/继续、重新生成、引用来源、消息复制与导出 | P0 |
| GUI-04 | 对话历史 | 左侧会话列表：按时间分组、置顶、重命名、删除、归档、搜索、跨目录会话（`--list` 语义）、从历史恢复继续；与 CLI 共享同一份会话数据 | P0 |
| GUI-05 | 同事（工作伙伴） | 内置伙伴列表（分类、搜索、召唤）、伙伴详情、自定义伙伴（形象、人设、指令、记忆、技能、插件、工作上下文/知识）、小队编排、群组触发策略（被 @ / 新话题 / 自主判断）、可用范围设置 | P1 |
| GUI-06 | 技能 | 技能中心：官方技能、企业技能、自定义技能；安装/停用/删除、搜索分类、参数记忆、对话内 `/` 调用、与 Windows 版技能页结构一致 | P1 |
| GUI-07 | 插件 | 插件中心：内置官方插件、企业插件、自定义连接器（MCP server 的 URL/命令/参数配置）、连接/停用/卸载、授权范围与风险提示 | P1 |
| GUI-08 | 资料库 | 云盘/资料库：上传、目录管理、引用到任务、企业知识（飞书消息/云文档/知识库，按登录者权限过滤）、检索与预览 | P1 |
| GUI-09 | 自动任务 | 定时/周期任务：创建（自然语言时间或 cron）、编辑、暂停、删除、执行历史、失败重试、错过执行的补跑策略、后台常驻执行 | P1 |
| GUI-10 | 任务中心 | 运行中与历史任务列表：实时进度、阶段状态、暂停/接管/停止、异常重试、关联产物、跨端同步 | P1 |
| GUI-11 | 产物 | 产物区与预览：Word/Excel/PPT/PDF/网页/图片/视频的预览、另存为、用系统默认应用打开、HTML 应用本地预览；AI 编辑「指哪改哪」（选中局部 → 定向修改） | P1 |
| GUI-12 | 本地电脑 | 目录授权选择器、文件读写、文件搜索、剪贴板、打开本地文件、执行命令前的确认与审计；权限模式（始终确认/风险确认/全部允许）与 CLI 语义一致 | P1 |
| GUI-13 | 浏览器操作 | 内置受控浏览器：打开网页、点击、输入、滚动、截图；操作过程可视化，可随时暂停与人工接管 | P2 |
| GUI-14 | 云电脑 | 虚拟桌面会话的建立、画面查看、接管；无可用 RTC SDK 时降级为「仅本地执行」并明确提示 | P2 |
| GUI-15 | 遥控 | 手机遥控桌面端：配对码/扫码、任务下发、状态回传；依赖上游服务能力，做不通则明确标注不支持 | P2 |
| GUI-16 | 系统集成 | 托盘图标与菜单、最小化到托盘、关闭到托盘、系统通知、全局快捷键、开机自启、单实例、`doubaowork://` 深链、文件拖拽入窗、任务栏进度 | P0 |
| GUI-17 | 设置 | 通用、外观（浅色/深色/跟随系统）、模型与推理强度默认值、代理、存储路径、快捷键、语言（中/英）、日志与诊断导出、关于与版本 | P0 |
| GUI-18 | 窗口 | 主窗口、独立会话窗口、产物独立窗口、窗口尺寸/位置记忆、多显示器与高 DPI | P0 |
| GUI-19 | 更新 | 应用内检查更新（走自建 deb/rpm 源或 AppImage 更新源）、下载校验、失败回滚；与 CLI 版本解耦，可分别升级 | P1 |
| GUI-20 | 诊断 | 客户端内「问题诊断」：登录态、网络连通性（doubao.com / 飞书域名）、代理、密钥环、GPU/渲染、日志打包 | P1 |

### 5.3 页面与导航对齐清单

左侧导航与 Windows 版保持同样的层级与命名：

| 导航项 | 页面内容 | 对齐要求 |
| --- | --- | --- |
| 新工作任务 | 工作台输入、模式切换、场景入口 | 布局、按钮位置、快捷键一致 |
| 新对话 | 普通对话列表入口 | 一致 |
| 自动任务 | 定时任务列表与编辑 | 一致 |
| 插件 · 技能 · 工作台（伙伴） | 三个 Tab：插件 / 技能 / 伙伴 | Tab 顺序、卡片样式、筛选分类一致 |
| 云盘 / 资料库 | 文件与知识库 | 一致 |
| 会话分组 | 按时间分组的历史会话 | 一致，含右键菜单 |
| 底部账号区 | 头像、账号切换、设置、帮助 | 一致 |

### 5.4 Linux 桌面适配

- **桌面环境**：GNOME 需 AppIndicator 扩展才能显示托盘，KDE/XFCE 原生支持；托盘不可用时降级为「关闭窗口即退出」并提示。
- **显示协议**：优先 Wayland，回退 X11；Wayland 下全局快捷键、窗口置顶、屏幕截图受合成器限制，需按协议分别实现并在设置里标注。
- **输入法**：fcitx5 / ibus 中文输入；候选框定位在 Wayland 下需 `text-input-v3` 支持。
- **字体**：默认 Noto Sans CJK / 思源黑体，缺字时回退；保证 Windows 版相同的字号与行高观感。
- **文件选择**：走 XDG Desktop Portal，兼容 Flatpak 场景；`xdg-open` 打开产物。
- **密钥环**：libsecret（GNOME Keyring）与 KWallet，二者都不可用时降级加密文件。
- **沙箱**：Electron `chrome-sandbox` 需 root:root 4755 或启用 user namespace；deb 安装时设置正确权限，并在启动失败时给出可操作提示。
- **音频**：PulseAudio / PipeWire，麦克风权限走 Portal；语音输入依赖上游能力，不可用则隐藏入口。
- **打包集成**：`.desktop` 桌面项、hicolor 图标、MIME、`doubaowork://` URL handler、autostart 文件。

### 5.5 技术架构约束

| 约束 | 说明 |
| --- | --- |
| 进程模型 | 主进程（窗口/托盘/更新/密钥环/CLI 子进程管理）+ 渲染进程（`contextIsolation: true`、`nodeIntegration: false`、preload 白名单，仅暴露白名单 IPC） |
| 前端形态 | **完全自建（D7:B）**：Electron 38 + React 18 + TypeScript + Vite；状态管理用轻量方案（Zustand），样式用 CSS Variables + 自建 design token，不引入完整 UI 框架以免视觉偏离基线 |
| 视觉基线 | 以 Windows 2.39.21 截图为唯一依据，先产出 design token（色板、字号阶梯、间距、圆角、阴影、动效时长）与组件清单（按钮、输入、气泡、卡片、侧栏、弹窗、Toast、表格），再逐页实现 |
| 会话通道 | `doubao acp serve`（ACP v1 / JSON-RPC over stdio）：`initialize → session/new → session/prompt`，流式走 `session/update`，权限走 `session/request_permission`，中断走 `session/cancel`，历史走 `session/list` / `session/load`，模型与权限模式走 `configOptions`。**已实测跑通**，见《ACP 协议验证报告》 |
| 管理通道 | 登录态、二维码、诊断、`-p` 单次任务：走 CLI 子命令 + `--output-format json`，不直接读内部存储格式 |
| 缺口通道 | 伙伴、技能市场、插件、资料库、自动任务、任务中心在 CLI 无公开子命令，按优先级处理：① 找 ACP 扩展方法 → ② 调用官方 Web 接口（需抓包、有稳定性风险）→ ③ 本地实现（如自动任务用 Electron 内调度 + `-p` 兜底）→ ④ 标注不支持 |
| 不可复用组件 | `liblark.dll`、`DoubaoWork.dll`、`VolcEngineRTC.dll`、`sbox`、Office 渲染内核不随包分发。替代：RTC 用 libwebrtc（仅浏览器内可用，云电脑降级）、Office 预览用 LibreOffice headless 转 PDF 或纯前端渲染、沙箱用 Electron sandbox + CLI 自带沙箱 |
| 版本耦合 | Electron 38 需支持 WebRTC、WASM、SharedArrayBuffer、`text-input-v3`；CLI 版本升级可能改变 ACP 事件字段，需在客户端做协议版本探测与降级 |
| 安全 | 渲染进程无 Node 能力；所有文件系统访问经主进程校验路径；下载与更新校验 SHA-256；不在渲染进程存 token |
| 数据位置 | 与 CLI 共用 `~/.doubao-cli`（凭据、会话）；Electron 自身缓存、窗口状态、本地设置放 `~/.config/doubao-work` 与 `~/.cache/doubao-work`，不写安装目录 |

### 5.6 客户端非功能指标

| 类别 | 要求 |
| --- | --- |
| 冷启动 | SSD 上主窗口可交互 < 3 s（不含登录） |
| 内存 | 空闲主窗口 < 500 MB；长会话不无限增长 |
| 安装包 | Electron 客户端 < 180 MB（不含 CLI 运行时） |
| 稳定性 | 连续运行 8 h 不崩溃、不泄漏；崩溃后有恢复入口 |
| 无障碍 | 键盘可完成主要路径；焦点可见；支持系统缩放 125%/150%/200% |
| 多语言 | 中文、英文界面 |
| 兼容 | 见第 8 节矩阵；Wayland 与 X11 均需实测 |

### 5.7 分期建议

| 阶段 | 范围 |
| --- | --- |
| P0（可用） | 登录、工作台、对话、历史、产物预览、设置、托盘通知、深链、deb 打包 |
| P1（对齐） | 同事、技能、插件、资料库、自动任务、任务中心、应用内更新、诊断 |
| P2（进阶） | 浏览器操作可视化、云电脑、遥控、AI 编辑、语音输入、AppImage/rpm |

### 5.8 自建界面的能力来源与缺口

D7:B 把「界面怎么来」定死了，剩下的风险全在「数据从哪来」。下表把 20 个模块逐个对到通道上，编码前需要逐行确认。

| 模块 | 主要能力来源 | 可用性 | 处理方式 |
| --- | --- | --- | --- |
| GUI-01 账号 | `doubao login --qr=png`、`auth status` | 可用 | 二维码由 CLI 出图，客户端渲染；登录态读写走 CLI |
| GUI-02 工作台 | ACP `session/new` 的 `configOptions`（模型 17 项、effort、权限） | 可用（已验证） | 下拉直接按 `configOptions` 渲染，上游加模型自动跟随 |
| GUI-03 对话 | ACP `session/update`：正文 / 思考 / tool_call / tool_call_update / available_commands_update | 可用（已验证） | 事件模型已定，见《ACP 协议验证报告》第 6 节 |
| GUI-04 历史 | `session/list`（标题、cwd、updatedAt、cursor）+ `session/load`（回放 68 事件 1.6 s） | 可用（已验证） | 不再需要本地索引库；分组/置顶/归档在客户端叠加 |
| GUI-05 同事 | 无 CLI 通道 | 缺口 | P1；先做列表与召唤（若能拿到 Web 接口），自定义伙伴延后 |
| GUI-06 技能 | `available_commands_update` 下发 `/` 命令；管理接口无 | 部分 | `/` 菜单直接读事件；技能的安装/编辑仍是缺口 |
| GUI-07 插件 | MCP 配置以文件形式存在（需确认路径与格式） | 部分 | 先做本地配置文件的可视化编辑与连通性测试 |
| GUI-08 资料库 | 无 CLI 通道；企业知识依赖 Web 接口与飞书权限 | 缺口 | P1 后半段；先做「本地文件引用」，云盘延后 |
| GUI-09 自动任务 | 无 CLI 通道 | 缺口 | 客户端内置调度器（`node-cron`）+ `doubao -p` 执行，任务与执行历史存本地库；不依赖服务端 |
| GUI-10 任务中心 | `-p` 子进程 + 本地任务表 | 部分 | 自建，与 GUI-09 共用一张任务表 |
| GUI-11 产物 | ACP 产物事件 + 本地文件 + 转换器 | 部分 | Office 预览走 LibreOffice headless 转 PDF，失败则提示用系统应用打开 |
| GUI-12 本地电脑 | CLI 权限模式 + 主进程文件 API | 可用 | 目录授权、审计日志在客户端侧实现 |
| GUI-13 浏览器操作 | 上游自带 `browser-use` 脚本 | 部分 | P2；先做可视化窗口，再谈接管 |
| GUI-14 云电脑 | 无 RTC SDK | 不可用 | 明确降级为「仅本地执行」，界面给不可用说明 |
| GUI-15 遥控 | 依赖上游服务 | 不可用 | 明确标注不支持 |
| GUI-16 系统集成 | Electron 原生能力 | 可用 | 托盘、通知、深链、单实例、拖拽 |
| GUI-17 设置 | 本地配置 + 会话 `configOptions` 默认值 | 可用 | 模型/强度/权限三项跟随 ACP 下发；其余写 `~/.config/doubao-work` |
| GUI-18 窗口 | Electron 原生能力 | 可用 | 多窗口、尺寸记忆、高 DPI |
| GUI-19 更新 | 自建 deb 源（D9:A） | 可用 | 检查版本 + 打开包管理器，不做应用内静默更新 |
| GUI-20 诊断 | `doubao-cli doctor` + 自检 | 可用 | 汇总 CLI 输出、网络探测、密钥环、GPU 信息 |

**结论**：P0 的六个模块（账号、工作台、对话、历史、产物、设置）全部有可落地的通道，**其中对话、历史、模型/权限配置已用真实账号跑通 ACP，不再依赖抓取 Web 接口**；P1 的伙伴、资料库、技能市场仍是真实缺口，需要单独立项验证接口，不能按「照 Windows 抄一遍」估工期。

## 6. 非功能需求（CLI）

| 类别 | 要求 |
| --- | --- |
| 体积 | 上游原生包 244 MB（tar.gz），解压后 337 MB；deb 预计 230–250 MB，安装占用 ≈ 340 MB，文档需提前说明 |
| 安装耗时 | 常规机器 < 60 s（含解压） |
| 依赖 | 仅系统库：glibc（二进制符号最高 `GLIBC_2.25`）、NSS/NSPR、libstdc++；不依赖 Node.js、Python（`browser-use/*.py` 仅上游自带脚本） |
| 内核 | 建议 ≥ 5.6（`openat2`）；`pidfd`（5.3+）、`inotify` 可用；容器内需允许用户命名空间，否则沙箱相关能力降级 |
| 安全 | 安装文件 `root:root`，目录 0755、可执行 0755，**无 setuid**；构建时按 `artifacts.json` 的 SHA-256 校验上游包；安装后 `doctor` 可按 `manifest.json` 复核文件 |
| 可重复构建 | 构建脚本固定「版本 + 下载 URL + SHA-256」，同一输入产出同一文件清单；输出 `SHA256SUMS` |
| 可审计 | 提供文件清单（`dpkg -L` 即完整）、版本映射表（上游版本 ↔ 包版本）、构建日志 |
| 可回滚 | 保留上一版本目录或至少保留上一版 deb；文档给出回滚命令 |
| 兼容性 | 见第 8 节矩阵 |
| 无 systemd 依赖 | 上游按需自起共享服务，不需要 unit 文件 |

## 7. 交付物与安装布局

### 7.1 CLI 包

```
/opt/doubao-cli/
├── current -> 2.39.2          # 版本切换符号链接
└── 2.39.2/                    # 官方运行时，原样保留
    ├── doubao
    ├── doubao_mcp_helper
    ├── file_utils_host
    ├── lib*.so
    ├── sbox/
    ├── resources/js_app/
    ├── task-mode-resource/
    ├── update/
    └── manifest.json

/usr/bin/doubao                # 启动包装脚本（exec 原生二进制，不 cd、不改参数）
/usr/bin/doubao-cli            # 管理入口：doctor / version / where
/usr/share/man/man1/doubao.1.gz
/usr/share/bash-completion/completions/doubao
/usr/share/zsh/vendor-completions/_doubao
/usr/share/fish/vendor_completions.d/doubao.fish
/usr/share/doc/doubao-cli/{README.md,copyright,CHANGELOG.md}
/var/lib/doubao-cli/installed.json   # 包版本、上游版本、文件校验清单
```

命名约定：包名 `doubao-cli`，命令名 `doubao`（与官方一致），版本号 `2.39.2-1`（上游版本-打包修订号）。

### 7.2 桌面客户端包

```
/opt/doubao-work/
├── doubao-work                  # Electron 主程序
├── resources/
│   ├── app.asar                 # 自建前端（React）与主进程代码
│   └── app.asar.unpacked/       # 原生模块
├── chrome-sandbox               # root:root 4755
└── version.json

/usr/bin/doubao-work             # 启动包装（处理 --no-sandbox 降级提示、日志路径）
/usr/share/applications/doubao-work.desktop
/usr/share/icons/hicolor/{16,32,48,64,128,256,512}x*/apps/doubao-work.png
/usr/share/mime/packages/doubao-work.xml      # doubaowork:// 深链
/etc/xdg/autostart/doubao-work.desktop        # 可选，默认关闭
/usr/lib/systemd/user/doubao-work.service     # 可选，自动任务常驻
/usr/share/doc/doubao-work/{README.md,copyright,CHANGELOG.md}
```

包名 `doubao-work`，命令名 `doubao-work`，版本号与客户端构建版本一致；与 CLI 包可独立安装、独立升级（但客户端依赖 CLI 提供 `acp` 与 `-p`，需声明 `Depends: doubao-cli (>= 2.39.2)`）。

## 8. 兼容性矩阵（待实测确认）

| 发行版 | 版本 | 预期 |
| --- | --- | --- |
| Ubuntu | 22.04 / 24.04 | 支持（主测） |
| Debian | 12 | 支持 |
| RHEL / Rocky / AlmaLinux | 9 | 暂不支持（本期只出 deb，D1:A）；下一阶段补 rpm |
| Fedora | 40+ | 暂不支持（同上） |
| Ubuntu | 20.04 | 受限：内核 5.4 缺 `openat2`，沙箱能力可能降级；Electron 需较新 glibc，需实测 |
| CentOS 7 | — | 不支持（glibc 2.17 + 内核 3.10） |
| Alpine / musl | — | 不支持（glibc 二进制） |
| arm64 | — | 不提供（上游无制品） |

桌面环境：GNOME 42+（Wayland/X11）、KDE Plasma 5.24+、XFCE 4.16+ 需实测；无合成器的极简环境不保证托盘与截图能力。

## 9. 验收标准

**CLI（干净 Ubuntu 22.04 x86_64，含容器）**

1. `apt install ./doubao-cli_2.39.2-1_amd64.deb` 退出码 0，无未满足依赖；断网状态同样成功。
2. `doubao --version` 退出码 0，输出与上游 `manifest.json` 的 `2.39.2` 一致。
3. `doubao --help` 正常输出完整帮助，不触发联网。
4. `doubao login --qr=png` 能出二维码；扫码后 `doubao auth status --verify` 返回已登录。
5. `doubao -p "输出当前目录"` 返回结果；`echo hi | doubao -p -` 正常；`--output-format json` 输出合法 JSON。
6. `doubao -C /tmp/x -p "..."` 中相对路径按调用目录解析，`pwd` 结果符合预期。
7. `doubao update` 输出可下载的新版本信息并把 `.deb` 落到 `~/.cache/doubao-cli/updates/`，`/opt/doubao-cli` 下文件 mtime 不变、无新文件写入。
8. 升级到下一版后 `auth status` 仍为已登录，会话列表不丢。
9. `apt remove doubao-cli` 后 `doubao` 命令消失，`~/.doubao-cli` 仍在。
10. `doubao-cli doctor` 在缺库/缺内核能力时给出具体原因和非零退出码。
11. 包内无 setuid 文件；`dpkg -L` 文件清单与文档一致。
12. 构建产物可重复：同版本二次构建，`SHA256SUMS` 中文件哈希一致。

**桌面客户端（Ubuntu 22.04 / 24.04，Wayland 与 X11 各一轮）**

13. 安装后应用菜单出现「豆包工作」，图标、分类、启动参数正确；`doubao-work` 命令可启动。
14. 扫码登录成功，关闭再启动仍为登录态；`~/.doubao-cli` 中存在会话数据。
15. 工作台发送任务，流式输出、工具调用过程、产物预览均正常；同一任务在 CLI `--list` 中可见。
16. 左侧导航 7 个入口全部可进入，页面结构与 Windows 版对照表一致（附截图对比）。
17. 新建/重命名/删除/归档会话，重启后状态保留；搜索能命中历史消息。
18. 创建一条自动任务，到点执行并出现在任务中心；休眠唤醒后补跑策略符合设置。
19. 安装一个技能、连接一个自定义 MCP 插件，能在对话中调用并记录参数。
20. 托盘图标、通知、最小化到托盘、`doubaowork://` 深链、文件拖拽均可用；GNOME 无扩展时降级提示正确。
21. 125%/150%/200% 缩放下界面不重叠、不缺字；中文输入法候选框位置正确。
22. 断网、代理错误、密钥环不可用三种异常下，诊断页给出可执行的修复建议。
23. **界面自建校验**：客户端运行期间不加载 `www.doubao.com` 页面（网络面板中除 API 请求外无文档请求，`webContents` 中无 `webview`），断网时主界面仍可渲染并给出离线提示。
24. 任务执行期间的流式输出、工具调用、中断后重试，均由 ACP 通道驱动，事件与会话内容在客户端重启后能恢复。
25. 卸载 `doubao-work` 后应用菜单项与图标消失，`~/.config/doubao-work` 与 `~/.doubao-cli` 保留。

## 10. 已确认决策（2026-12-06）

| 编号 | 决策点 | 确认结果 | 落实到需求 |
| --- | --- | --- | --- |
| D1 | 首发包格式 | **A. 仅 `.deb`** | 构建脚本只出 deb；rpm/AppImage/tarball 预留开关，FR-12 降为下一阶段 |
| D2 | 安装层级 | **A. 系统级** `/opt` + `/usr/bin` | 安装需 root；卸载/升级走 dpkg 所有权；用户数据留在家目录 |
| D3 | 运行时来源 | **A. 离线内置** | deb 体积约 250 MB；安装全程不联网；构建期校验上游 SHA-256 |
| D4 | 分发范围 | **B. 公开发布** | GitHub Release + 可选私有 apt 源；**发布前必须完成授权与许可核对**（见风险 1） |
| D5 | 自动更新 | **B. 保留 update，写用户目录** | FR-07 改为「接管 `doubao update`：下载 deb 到 `~/.cache/doubao-cli/updates/`，不写 `/opt`、不静默提权」 |
| D6 | 命令名冲突 | **A. 包名 `doubao-cli`，命令 `doubao`** | 与官方文档一致；postinst 检测 npm 版冲突并警告 |
| D7 | 前端复用方式 | **B. 完全自建 Electron 界面** | 不内嵌 Web 版、不打包 `biz.pak`；前端 React + TS + Vite 自研；能力走 ACP + CLI JSON；5.8 缺口清单为编码前必确认项 |
| D8 | Electron 首发范围 | **A. P0 可用版** | 首发含账号、工作台、对话、历史、产物、设置、系统集成；P1 模块按 5.8 结论排期 |
| D9 | 客户端更新通道 | **A. 跟系统包管理器** | 应用内只做「检查新版本 + 拉起包管理器」，不做自更新 |

### 由决策带出的两处冲突与处理

**D5:B 与 dpkg 文件所有权**：原生 `update` 会尝试替换安装目录内的二进制，一旦执行就会让 dpkg 校验失败。处理方式是把 `update` 从「自更新」改成「自取件」——只下载、只校验、只提示，安装动作交回 apt。这样既保留用户自助更新的入口，又不破坏包管理器的所有权。

**D7:B 与「功能对齐 Windows」**：自建界面能保证视觉与交互结构一致，但伙伴、资料库、技能市场这些模块在 CLI 侧没有接口，能力层需要单独打通。文档口径是「界面按基线做，能力按 5.8 逐项交付」，不承诺一次性全量对齐。



## 11. 风险与依赖

1. **公开发布与再分发授权（最高优先级）**：已定 D4:B 公开发布，但上游包 README 明确写明「Internal integration package, not a signed/notarized release」，并要求分发方自行确认签名、支持的系统版本与第三方许可声明。**发布前必须先确认字节的再分发许可**，并在仓库与 Release 页面附来源、未修改声明、第三方许可清单；授权不明时先转私有仓库分发，不对外公开发布。
2. **上游形态变化**：原生包目录结构、`manifest.json` 字段、`artifacts.json` 下载地址都可能随版本变化，构建脚本需按版本做适配与校验，不能假设长期稳定。
3. **自更新与包管理器冲突**：上游含 `update` 二进制，若被业务代码或用户触发写入安装目录，会造成 dpkg 文件校验失败。D5:B 选择保留更新入口，因此 FR-07 的接管逻辑是硬性前置，缺失即视为 P0 缺陷。
4. **首次运行仍需联网**：沙箱环境包按需下载，完全离线机器上部分任务能力受限，需在文档中明示。
5. **体积与镜像成本**：单包 240 MB 级，私有 apt 源与 CI 缓存需要预留空间。
6. **内核能力差异**：老内核或受限容器中 `openat2`/`pidfd` 不可用，可能出现工作区访问失败，需由 `doctor` 提前暴露。
7. **前端可复用性已验证，结论指向自建**：裸 Electron（Linux、无 Lark 容器）可加载 `www.doubao.com/chat/`、渲染完整 Web 界面并弹出登录二维码，无控制台报错；但 Web 版没有「自动任务 / 插件·技能·工作台 / 云盘」入口，与 Windows 基线不一致，故 D7 定为 B（完全自建）。详见《前端可复用性验证报告.md》。
8. **自建界面的工程量**：20 个模块的 UI 需从 design token、组件库开始搭，且 P1 有四个模块（伙伴、技能管理、资料库、自动任务）在 CLI 侧无通道，工作量集中在能力打通而非画界面。按「照 Windows 抄一遍」估工期会严重低估。
9. **私有原生能力缺失**：RTC（云电脑）、Office 渲染、系统级沙箱、消息推送在 Linux 上没有等价二进制，需要替代实现，功能可能降级，必须提前与验收口径对齐。
10. **桌面环境碎片化**：GNOME 托盘、Wayland 全局快捷键与截图、输入法候选框在不同发行版差异大，测试矩阵成本高。
11. **账号与合规**：桌面端登录态、企业知识检索受飞书权限体系约束，Linux 客户端不得绕过权限校验；日志与诊断包需脱敏。

## 12. 参考

- 豆包 CLI 快速上手：https://www.doubao.com/work/docs/zh-cn/articles/218099810377-cli-quick-start
- 豆包 CLI 安装指南（面向 Agent，含平台支持与校验要求）：https://www.doubao.com/work/docs/zh-cn/articles/247733152152-install-cli-agent
- npm 包元数据：https://registry.npmjs.org/@bytedance/doubao-cli/latest
- 上游 Linux 运行时：`https://lf-flow-web-cdn.doubao.com/obj/flow-doubao/doubao_cli/2.39.2/doubao-cli-2.39.2-linux-x64-signed.tar.gz`（SHA-256 `b0fba4b0…2225be`）
- 豆包工作伙伴与小队：https://www.doubao.com/work/docs/zh-cn/articles/559204524686-workmates
- 豆包工作技能：https://www.doubao.com/work/docs/zh-cn/articles/081010973544-skills
- 在飞书中使用豆包工作（插件/技能入口）：https://www.feishu.cn/hc/zh-CN/articles/282796994123

## 13. 开发计划（按 D8:A 首发范围）

| 阶段 | 内容 | 出口条件 |
| --- | --- | --- |
| M0 基础 | 构建脚本产出可安装 deb；包装层与 `doctor`；Electron 骨架（窗口、单实例、托盘、深链、密钥环、日志） | 干净 Ubuntu 上 `apt install` 成功，`doubao --version` 与 `doubao-work` 均可启动 |
| M1 P0 界面 | design token 与组件库；登录、工作台、对话（ACP 流式）、历史、产物预览、设置 | 验收第 13–18、23–24 条通过 |
| M2 P1 能力 | 技能列表与调用、插件配置、自动任务（本地调度）、任务中心、诊断、应用内更新检查 | 验收第 19–22 条通过 |
| M3 P2 与发布 | 伙伴、资料库、云电脑降级说明、浏览器可视化；授权核对、Release 流程、许可清单 | 发布门禁通过（风险 1） |

工期不在本文档承诺，需在实际排期时按 M0–M3 拆分后确认。

