# 豆包 CLI Linux 发行版 · 需求文档

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.1（待确认） |
| 日期 | 2026-12-06 |
| 上游版本 | `@bytedance/doubao-cli` 2.39.2（原生运行时 `doubao-cli-2.39.2-linux-x64`） |
| 目标产物 | Linux x86_64 可安装软件包（首发 `.deb`，可选 `.rpm` / 通用 tarball） |
| 状态 | 需求确认中，未开始编码 |

---

## 1. 背景与目标

豆包 CLI 目前只通过 npm 分发，用户在 Linux 上必须先装 Node.js 18+、能访问 npm 源，再执行全局安装，安装脚本还会联网下载并校验原生运行时。对不写 Node 的终端用户、内网机器和批量部署场景门槛偏高。

本项目要把**官方原生运行时原样封装**成 Linux 发行版软件包，做到：一条 `apt install` 装完即可用，不依赖 Node.js/npm，不依赖安装时联网，卸载和升级走系统包管理器。

核心目标（按优先级）：

1. 装完即可 `doubao --version` / `doubao login` / `doubao -p "..."`，行为与 npm 版一致。
2. 不引入 Node.js 运行时依赖。
3. 升级不丢登录态、不丢会话数据。
4. 安装、卸载、升级可重复、可审计、可回滚。

## 2. 产品边界

**做：**
- 重新打包分发官方 Linux 原生运行时（二进制不改、不重签）。
- 提供启动包装、系统集成（PATH、man、补全、文档、诊断）。
- 提供构建脚本，可从指定版本一键产出安装包并校验 SHA-256。

**不做（本期）：**
- 不修改、不逆向、不替换官方二进制与业务 JS 包。
- 不做 GUI/桌面图标，不接管浏览器登录流程（仍为终端二维码）。
- 不自建模型网关，不改网络请求与鉴权逻辑。
- 不承诺 arm64（官方 npm 制品当前仅 Windows x64 / macOS arm64 / Linux x64）。
- 不承诺完全离线运行：沙箱环境包首次使用仍可能联网下载，这是上游行为。

## 3. 目标用户与场景

| 用户 | 场景 | 关键诉求 |
| --- | --- | --- |
| 终端开发者 | 在 Ubuntu/Debian 工作站用 CLI 做代码分析与自动化 | 一条命令安装，版本可查，能登录 |
| 内网/离线机器运维 | 无外网、无 npm 源的服务器 | 安装包自带全部运行时 |
| 批量部署 | 多台机器统一版本 | 可脚本化安装、可校验、可回滚 |
| CI/容器 | 流水线里以非交互方式调用 | `-p` 非交互、退出码可判、无 TTY 也能跑 |

## 4. 功能需求

| 编号 | 需求 | 优先级 |
| --- | --- | --- |
| FR-01 | **一键安装**：`sudo apt install ./doubao-cli_<ver>_amd64.deb` 成功后，`doubao` 在 PATH 中可用；无 Node.js 依赖；安装过程不需要联网 | P0 |
| FR-02 | **运行时完整安装**：`doubao`、`doubao_mcp_helper`、`file_utils_host`、`sbox/`、`resources/js_app/`、`task-mode-resource/` 全部按原目录结构落盘，不拆分、不瘦身 | P0 |
| FR-03 | **命令行为一致**：交互 TUI、`-p`、`-p -`（管道）、`-C`、`--list/--resume/-c`、`delete/rename/--export`、`model list`、`acp serve`、`login/logout/auth status`、`--service-*`、`exit` 全部可用；`-C` 的相对路径仍按**调用者当前目录**解析（包装层不得 `cd`） | P0 |
| FR-04 | **版本可辨识**：`doubao --version` 输出上游原生版本；`doubao-cli --version`（或 `dpkg -s doubao-cli`）输出包版本（如 `2.39.2-1`） | P0 |
| FR-05 | **升级保留状态**：`2.39.2-1 → 新版` 升级后登录态、会话、配置不丢；升级期间检测到 CLI 实例在跑则提示先退出，不静默杀进程 | P0 |
| FR-06 | **卸载干净**：`apt remove` 移除程序与系统集成文件；用户数据（`~/.doubao-cli`、`~/.local/share/doubao_cli`）默认保留；`apt purge` 同样不碰用户家目录，清理方式写进文档 | P0 |
| FR-07 | **禁用自带更新**：`doubao update` 拦截并提示「请使用 apt/dnf 升级」，不写入 `/opt`、不下载替换文件，避免与包管理器抢文件所有权 | P0 |
| FR-08 | **自检工具** `doubao-cli doctor`：检查 glibc 版本、内核能力（openat2 / pidfd / inotify）、动态库缺失、文件权限与校验和、登录状态、是否与 npm 全局版冲突；人类可读输出 + 非零退出码 | P1 |
| FR-09 | **冲突提示**：安装时若 PATH 中已存在 npm 版 `doubao`，在 postinst 输出醒目警告，并说明优先级与清理方式 | P1 |
| FR-10 | **文档与手册**：`man doubao`；`/usr/share/doc/doubao-cli/` 放上游 README、第三方许可清单、本包变更说明 | P1 |
| FR-11 | **Shell 补全**：bash / zsh / fish 静态补全（子命令、常用选项） | P2 |
| FR-12 | **多格式交付**（可选）：`.rpm`（RHEL/Rocky/Fedora/openEuler）、通用 `tar.gz + install.sh`（任意发行版/容器） | P2 |
| FR-13 | **root 使用提示**：检测到以 root 运行且无 `--allow-root` 时提示凭据将写入 `/root`，避免误用 | P2 |

## 5. 非功能需求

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
| 兼容性 | 见第 7 节矩阵 |
| 无 systemd 依赖 | 上游按需自起共享服务，不需要 unit 文件 |

## 6. 交付物与安装布局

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

## 7. 兼容性矩阵（待实测确认）

| 发行版 | 版本 | 预期 |
| --- | --- | --- |
| Ubuntu | 22.04 / 24.04 | 支持（主测） |
| Debian | 12 | 支持 |
| RHEL / Rocky / AlmaLinux | 9 | 支持（走 rpm） |
| Fedora | 40+ | 支持（走 rpm） |
| Ubuntu | 20.04 | 受限：内核 5.4 缺 `openat2`，沙箱能力可能降级 |
| CentOS 7 | — | 不支持（glibc 2.17 + 内核 3.10） |
| Alpine / musl | — | 不支持（glibc 二进制） |
| arm64 | — | 不提供（上游无制品） |

## 8. 验收标准

在干净 Ubuntu 22.04 x86_64（含容器）上逐条验证：

1. `apt install ./doubao-cli_2.39.2-1_amd64.deb` 退出码 0，无未满足依赖；断网状态同样成功。
2. `doubao --version` 退出码 0，输出与上游 `manifest.json` 的 `2.39.2` 一致。
3. `doubao --help` 正常输出完整帮助，不触发联网。
4. `doubao login --qr=png` 能出二维码；扫码后 `doubao auth status --verify` 返回已登录。
5. `doubao -p "输出当前目录"` 返回结果；`echo hi | doubao -p -` 正常；`--output-format json` 输出合法 JSON。
6. `doubao -C /tmp/x -p "..."` 中相对路径按调用目录解析，`pwd` 结果符合预期。
7. `doubao update` 输出「请使用包管理器升级」，`/opt/doubao-cli` 下文件 mtime 不变。
8. 升级到下一版后 `auth status` 仍为已登录，会话列表不丢。
9. `apt remove doubao-cli` 后 `doubao` 命令消失，`~/.doubao-cli` 仍在。
10. `doubao-cli doctor` 在缺库/缺内核能力时给出具体原因和非零退出码。
11. 包内无 setuid 文件；`dpkg -L` 文件清单与文档一致。
12. 构建产物可重复：同版本二次构建，`SHA256SUMS` 中文件哈希一致。

## 9. 待确认决策

| 编号 | 决策点 | 选项 | 建议 |
| --- | --- | --- | --- |
| D1 | 首发包格式 | A. 仅 .deb；B. .deb + .rpm；C. .deb + .rpm + tar.gz + 容器镜像 | 先 A 打通，B 紧随；C 按需 |
| D2 | 安装层级 | A. 系统级 `/opt` + `/usr/bin`（需 root）；B. 用户级 `~/.local` | A 为标准做法，B 可作为补充 |
| D3 | 运行时来源 | A. 离线内置（包大，装完即用）；B. 安装时下载（包小，需联网） | A，符合内网/批量部署诉求 |
| D4 | 分发范围 | A. 仅自用/内部；B. 公开发布（GitHub Release / 私有 apt 源） | 影响许可声明与再分发合规，需先定 |
| D5 | 自动更新 | A. 禁用，交给包管理器；B. 保留 `doubao update` 写用户目录 | A，避免与 dpkg 冲突 |
| D6 | 命令名冲突 | A. 包名 `doubao-cli`、命令 `doubao`；B. 命令改名 `doubao-cli` | A，保持与官方文档一致 |

## 10. 风险与依赖

1. **再分发授权**：上游包 README 明确写明「Internal integration package, not a signed/notarized release」，并要求分发方自行确认签名、支持的系统版本与第三方许可声明。公开发布前必须先确认授权范围，否则只在自用/内部范围分发。
2. **上游形态变化**：原生包目录结构、`manifest.json` 字段、`artifacts.json` 下载地址都可能随版本变化，构建脚本需按版本做适配与校验，不能假设长期稳定。
3. **自更新与包管理器冲突**：上游含 `update` 二进制，若被业务代码或用户触发写入安装目录，会造成 dpkg 文件校验失败，因此 FR-07 必须落实。
4. **首次运行仍需联网**：沙箱环境包按需下载，完全离线机器上部分任务能力受限，需在文档中明示。
5. **体积与镜像成本**：单包 240 MB 级，私有 apt 源与 CI 缓存需要预留空间。
6. **内核能力差异**：老内核或受限容器中 `openat2`/`pidfd` 不可用，可能出现工作区访问失败，需由 `doctor` 提前暴露。

## 11. 参考

- 豆包 CLI 快速上手：https://www.doubao.com/work/docs/zh-cn/articles/218099810377-cli-quick-start
- 豆包 CLI 安装指南（面向 Agent，含平台支持与校验要求）：https://www.doubao.com/work/docs/zh-cn/articles/247733152152-install-cli-agent
- npm 包元数据：https://registry.npmjs.org/@bytedance/doubao-cli/latest
- 上游 Linux 运行时：`https://lf-flow-web-cdn.doubao.com/obj/flow-doubao/doubao_cli/2.39.2/doubao-cli-2.39.2-linux-x64-signed.tar.gz`（SHA-256 `b0fba4b0…2225be`）
