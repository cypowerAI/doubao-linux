# doubao-linux

把豆包带到 Linux：CLI 一条 `apt install` 装完就能用，不需要 Node.js、不需要 npm、不需要安装时联网；桌面客户端用 Electron 自建界面，对齐 Windows 版豆包工作的结构与功能。

## 项目简介

豆包 CLI（`@bytedance/doubao-cli`）目前的官方分发方式是 npm 全局安装。安装过程要求本机有 Node.js 20+、能访问 npm 源，还要由安装脚本联网下载并校验一份 240 MB 级的原生运行时。对终端用户、内网机器和批量部署来说，这几道门槛都不低。

本项目做两件事：

**CLI 包**：把官方 Linux x86_64 原生运行时**原样封装**成系统软件包：

- 包管理器负责安装、升级、卸载，文件所有权清晰可查；
- 运行时随包内置，安装阶段完全离线；
- 不修改上游二进制与业务代码，只增加启动包装、系统集成和诊断；
- 升级保留登录态与会话数据。

**桌面客户端**：用 Electron 自建 Linux GUI，界面与功能对齐 Windows 版豆包工作：

- 工作台、对话、对话历史、同事（工作伙伴）、技能、插件、资料库、自动任务、任务中心；
- 产物预览（文档/表格/PPT/PDF/网页/图片/视频）与「指哪改哪」局部编辑；
- 托盘、通知、深链、文件拖拽、系统密钥环、高 DPI 与中文输入法适配；
- 与 CLI 共用同一账号、同一份登录态与会话数据；对话能力经 ACP（`doubao acp serve`）驱动，不内嵌 Web 页面。

本期目标产物是 Debian/Ubuntu 的 `.deb`（CLI 包 + 客户端包）；`.rpm`、AppImage 与通用 tarball 留到下一阶段。

## 适用范围

| 项目 | 说明 |
| --- | --- |
| 上游版本 | CLI：`@bytedance/doubao-cli` 2.39.2 + `doubao-cli-2.39.2-linux-x64` 原生运行时；桌面端基线：Windows 豆包工作 2.39.21 |
| 架构 | 仅 x86_64（上游无 arm64 Linux 制品） |
| 发行版 | Ubuntu 22.04+/Debian 12+ 主测；RHEL/Fedora 本期不出包（只出 deb） |
| 桌面环境 | GNOME 42+、KDE Plasma 5.24+；Wayland 与 X11 均需实测，XFCE 需额外装托盘插件 |
| 不支持 | CentOS 7（glibc/内核过旧）、Alpine（musl）、arm64 |
| 运行时依赖 | 系统 glibc、NSS/NSPR、libstdc++；不含 Node.js |

## 当前状态

需求已确认，客户端骨架已跑通真实 ACP 链路，尚未产出安装包。九个决策（D1–D9）已于 2026-12-06 锁定，详见需求文档第 10 节。

- [x] 拆解 npm 包与 Linux 原生运行时，确认目录结构与校验方式
- [x] 确认无需 Node.js、确认 glibc 与内核能力要求
- [x] 拆解 Windows 豆包工作 2.39.21，梳理 GUI 模块与依赖
- [x] 前端可复用性验证：Web 版可在裸 Electron 加载，但缺少桌面专属入口
- [x] ACP 协议验证：对话、工具调用、权限、中断、历史全部跑通
- [x] 需求文档 v1.0（决策锁定）
- [x] Electron 客户端骨架：登录态、历史列表、建会话、流式对话、工具卡片、权限弹窗、中断全部跑通
- [x] P0 画面结构：工作台、同事·自动任务、技能·插件、资料库，另有对话、会话历史、设置
- [x] 正文 Markdown 渲染（自研渲染器，离线、全量转义、外链走系统浏览器）
- [x] 产物预览抽屉：按工具回报的路径归集，Markdown 渲染 / 源码 / 图片预览，打开、另存、复制路径
- [x] 托盘与通知：关闭收进托盘、单实例、任务完成与授权提醒，无通知服务时退化为任务栏闪烁
- [ ] 渲染层换 React 18 + TS + Vite，抽组件库（design token 已就绪）
- [ ] 深链、文件拖拽、任务栏进度等系统集成项
- [x] 内测 deb（手工装配，含运行时，见 `release/`）
- [ ] 接 electron-builder，按 D1 拆成 doubao-cli / doubao-work 两个包
- [ ] P1 能力打通（技能、插件、自动任务、任务中心）
- [ ] 干净环境实测与验收
- [ ] 公开发布前的授权与许可核对

## 目录结构

```
.
├── app/                                # Electron 客户端（无构建步骤）
│   ├── main/main.js                    # 窗口、托盘、通知、IPC、权限中继、登录、冒烟/截图驱动
│   ├── assets/                         # 品牌图标：icon.ico 为源，icon.png / tray.png / tray@2x.png 由它导出
│   ├── main/acp.js                     # ACP 客户端（JSON-RPC over stdio）
│   ├── preload/preload.js              # contextBridge 白名单 API
│   └── renderer/
│       ├── index.html                  # 三栏外壳 + 弹层
│       ├── tokens.css                  # 色板/字阶/间距/圆角/阴影/布局尺寸
│       ├── style.css                   # 布局与组件
│       ├── icons.js                    # 内联 SVG 图标
│       ├── views.js                    # 四个模块的二级栏 + 主区
│       ├── markdown.js                 # Markdown 渲染（无依赖、白名单标签）
│       ├── conversation.js             # 对话视图（ACP 事件、产物抽屉）
│       ├── app.js                      # 路由、会话列表、登录态、弹层
│       └── data/mock.js                # 占位数据
├── docs/
│   ├── assets/frontend-probe/          # 前端可复用性验证截图
│   ├── assets/acp-probe/               # ACP 原始日志与探针脚本
│   ├── assets/skeleton/                # 骨架冒烟与逐屏截图（14 张）
│   ├── 需求文档-豆包CLI-Linux发行版.md
│   ├── 前端可复用性验证报告.md
│   ├── ACP协议验证报告.md
│   ├── 客户端骨架说明.md
│   └── 使用说明书.md
├── package.json
├── LICENSE
└── README.md
```

## 跑一次客户端骨架

骨架用 Electron 直接加载原生 JS，不需要构建，也不需要除 electron 之外的前端工具链。

```bash
npm install                    # 只装 electron
DOUBAO_BIN=/opt/doubao-cli/current/doubao npm start

npm run shots                  # 逐屏截图，只渲染界面、不起 ACP
npm run smoke                  # 跑一遍完整对话，写 out/smoke.json
npx electron . --tray-test     # 自检托盘：建托盘、关窗口、断言窗口隐藏而进程还在

# 无显示器环境统一加前缀
DOUBAO_BIN=/path/to/doubao DOUBAO_WORKDIR=/tmp/sandbox DOUBAO_SMOKE_OUT=/tmp/out \
  xvfb-run -a npx electron . --smoke --no-sandbox
```

## 计划中的用法

以下命令为设计目标，安装包发布后生效：

```bash
# 安装 CLI
sudo apt install ./doubao-cli_2.39.2-1_amd64.deb

# 登录与使用
doubao login
doubao -p "分析这个项目"

# 自检：库依赖、内核能力、文件校验、登录状态
doubao-cli doctor

# 安装桌面客户端后从应用菜单启动，或直接运行
doubao-work

# 升级走包管理器
sudo apt update && sudo apt install --only-upgrade doubao-cli doubao-work

# doubao update 仍然可用，但只下载 deb 到 ~/.cache/doubao-cli/updates/，安装仍需 apt
doubao update
```

## 设计取舍

- **封装原生运行时，而不是封装 npm 包**：省掉 Node.js 依赖，也省掉安装期下载与校验环节。
- **系统级安装**：运行时落在 `/opt/doubao-cli/<version>`，`/usr/bin/doubao` 只是启动包装，不改变工作目录语义，保证 `-C` 相对路径仍按调用者目录解析。
- **接管自带更新**：上游 `update` 会写入安装目录，与包管理器文件所有权冲突，因此包装层把 `update` 改成「只下载 deb 到用户目录 + 提示 apt 安装」，不静默提权、不写 `/opt`。
- **界面完全自建**：不内嵌 `doubao.com` 页面、不打包 Windows 端前端资源；对话与工具调用经 `doubao acp serve`（ACP）驱动，会话管理走 CLI 的 JSON 输出。理由见验证报告：Web 版缺「自动任务 / 插件·技能·工作台 / 云盘」，复用得越多离基线越远。
- **不复制私有原生模块**：Lark 内核、RTC SDK、Office 渲染内核都不随包分发，Linux 侧用等价方案替代，做不到的能力明确降级而不是占位。

## 文档

- [需求文档 v1.0](docs/需求文档-豆包CLI-Linux发行版.md)：CLI 与 Electron 客户端的功能需求、自建界面的能力来源矩阵、安装布局、兼容性矩阵、验收标准、已确认决策（D1–D9）、开发计划。
- [前端可复用性验证报告](docs/前端可复用性验证报告.md)：裸 Electron 加载豆包 Web 端的实测结果、截图与结论（D7 选 B 的依据）。
- [ACP 协议验证报告](docs/ACP协议验证报告.md)：`doubao acp serve` 的握手、事件模型、权限与中断实测，含原始日志与探针脚本。
- [客户端骨架说明](docs/客户端骨架说明.md)：进程模型、三栏布局与设计令牌、四个 P0 模块的画面结构与状态约定、Markdown 与产物抽屉、托盘通知、IPC 契约、冒烟结果、已知缺口。
- [使用说明书](docs/使用说明书.md)：面向使用者的安装、登录、发任务、产物预览、托盘、参数、排错与卸载。
- [release/README.md](release/README.md)：内测 deb 的内容清单、安装与自检命令、已知识限制。

## 许可证

本项目代码采用 Apache License 2.0，见 [LICENSE](LICENSE)。

豆包 CLI 本体及其原生运行时版权归字节跳动所有，本项目仅做打包分发，不修改其内容。桌面客户端不包含字节私有的 Lark 内核、RTC SDK、Office 渲染组件，也不包含 Windows 端的前端资源。上游分发包为内部集成包（非正式签名发布），**本项目按公开发布（D4:B）规划，正式对外发布前必须先完成再分发授权与第三方许可核对**。
