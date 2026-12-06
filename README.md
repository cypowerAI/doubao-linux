# doubao-linux

把豆包带到 Linux：CLI 一条 `apt install` 装完就能用，不需要 Node.js、不需要 npm、不需要安装时联网；桌面客户端用 Electron 复刻 Windows 版豆包工作的界面与功能。

## 项目简介

豆包 CLI（`@bytedance/doubao-cli`）目前的官方分发方式是 npm 全局安装。安装过程要求本机有 Node.js 20+、能访问 npm 源，还要由安装脚本联网下载并校验一份 240 MB 级的原生运行时。对终端用户、内网机器和批量部署来说，这几道门槛都不低。

本项目做两件事：

**CLI 包**：把官方 Linux x86_64 原生运行时**原样封装**成系统软件包：

- 包管理器负责安装、升级、卸载，文件所有权清晰可查；
- 运行时随包内置，安装阶段完全离线；
- 不修改上游二进制与业务代码，只增加启动包装、系统集成和诊断；
- 升级保留登录态与会话数据。

**桌面客户端**：用 Electron 实现 Linux GUI，界面与功能对齐 Windows 版豆包工作：

- 工作台、对话、对话历史、同事（工作伙伴）、技能、插件、资料库、自动任务、任务中心；
- 产物预览（文档/表格/PPT/PDF/网页/图片/视频）与「指哪改哪」局部编辑；
- 托盘、通知、深链、文件拖拽、系统密钥环、高 DPI 与中文输入法适配；
- 与 CLI 共用同一账号、同一份登录态与会话数据。

一期目标产物是 Debian/Ubuntu 的 `.deb`（CLI 包 + 客户端包），后续按需扩展 `.rpm`、AppImage 与通用 tarball。

## 适用范围

| 项目 | 说明 |
| --- | --- |
| 上游版本 | CLI：`@bytedance/doubao-cli` 2.39.2 + `doubao-cli-2.39.2-linux-x64` 原生运行时；桌面端基线：Windows 豆包工作 2.39.21 |
| 架构 | 仅 x86_64（上游无 arm64 Linux 制品） |
| 发行版 | Ubuntu 22.04+/Debian 12+ 主测；RHEL 9 系、Fedora 走 rpm |
| 桌面环境 | GNOME 42+、KDE Plasma 5.24+；Wayland 与 X11 均需实测，XFCE 需额外装托盘插件 |
| 不支持 | CentOS 7（glibc/内核过旧）、Alpine（musl）、arm64 |
| 运行时依赖 | 系统 glibc、NSS/NSPR、libstdc++；不含 Node.js |

## 当前状态

需求确认阶段：已经完成上游制品拆解与可行性验证，尚未产出安装包和客户端。

- [x] 拆解 npm 包与 Linux 原生运行时，确认目录结构与校验方式
- [x] 确认无需 Node.js、确认 glibc 与内核能力要求
- [x] 拆解 Windows 豆包工作 2.39.21，梳理 GUI 模块与依赖
- [x] 需求文档 v0.2（CLI + Electron 客户端）
- [ ] 需求确认（包格式、分发范围、更新策略、安装层级、前端复用方式）
- [ ] 前端可复用性验证（登录页 + 会话页能否在裸 Electron 中加载）
- [ ] 构建脚本与 deb 打包
- [ ] 干净环境实测与验收

## 目录结构

```
.
├── docs/
│   └── 需求文档-豆包CLI-Linux发行版.md
├── LICENSE
└── README.md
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

# 升级走包管理器，不用 doubao update
sudo apt update && sudo apt install --only-upgrade doubao-cli doubao-work
```

## 设计取舍

- **封装原生运行时，而不是封装 npm 包**：省掉 Node.js 依赖，也省掉安装期下载与校验环节。
- **系统级安装**：运行时落在 `/opt/doubao-cli/<version>`，`/usr/bin/doubao` 只是启动包装，不改变工作目录语义，保证 `-C` 相对路径仍按调用者目录解析。
- **禁用自带更新**：上游 `update` 会写入安装目录，与包管理器的文件所有权冲突，因此拦截并引导到 apt/dnf。
- **Electron 只做外壳**：界面复用端内 Web 前端，本地能力复用 CLI 原生二进制，不在客户端重写业务逻辑。
- **不复制私有原生模块**：Lark 内核、RTC SDK、Office 渲染内核都不随包分发，Linux 侧用等价方案替代，做不到的能力明确降级而不是占位。

## 文档

- [需求文档 v0.2](docs/需求文档-豆包CLI-Linux发行版.md)：CLI 与 Electron 客户端的功能需求、非功能需求、安装布局、兼容性矩阵、验收标准、待确认决策。
- [前端可复用性验证报告](docs/前端可复用性验证报告.md)：裸 Electron 加载豆包 Web 端的实测结果、截图与结论。

## 许可证

本项目代码采用 Apache License 2.0，见 [LICENSE](LICENSE)。

豆包 CLI 本体及其原生运行时版权归字节跳动所有，本项目仅做打包分发，不修改其内容。桌面客户端不包含字节私有的 Lark 内核、RTC SDK 与 Office 渲染组件。上游分发包为内部集成包（非正式签名发布），公开发布前需确认再分发授权与第三方许可声明。
