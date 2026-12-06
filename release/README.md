# release

手工装配的内测包，用来在真机上验证客户端能不能装、能不能跑。不是正式发布物。

## 文件

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `doubao-work_0.2.0_amd64.deb` | 334 MB | `c55542edd54a8970f1e7f37461c5cf6bcb8c3c8080742501876e91b3c4327e2b` |

## 里面装了什么

- `/opt/doubao-work/`：Electron 38.8.6 运行时 + `resources/app`（本项目 `app/` 目录）
- `/opt/doubao-cli/2.39.2/`：豆包 CLI 原生运行时，`/opt/doubao-cli/current` 软链到它
- `/usr/bin/doubao-work`：启动器
- `/usr/share/applications/doubao-work.desktop`：应用菜单项「豆包工作」
- `/usr/share/icons/hicolor/16…256/apps/doubao-work.png`：图标，从 `app/assets/icon.ico` 抽出

为了方便测试，运行时被打进了同一个包，装完不用再装 CLI。正式版会按需求文档 D1/D2 拆成 `doubao-cli` 和 `doubao-work` 两个包，运行时只留一份在 `/opt/doubao-cli`。

## 安装

```bash
sudo apt install ./doubao-work_0.2.0_amd64.deb
# 或者
sudo dpkg -i doubao-work_0.2.0_amd64.deb && sudo apt -f install
```

装完从应用菜单点「豆包工作」，或终端执行：

```bash
doubao-work
```

卸载：

```bash
sudo apt remove doubao-work
```

`/opt/doubao-cli/current` 这个软链会在卸载时一并删掉，`/opt/doubao-cli/2.39.2` 里的文件和你的工作目录不会动。

## 装完先跑这三条自检

```bash
/opt/doubao-cli/current/doubao --version          # 期望 doubao 2.39.2
/opt/doubao-work/doubao-work --tray-test          # 期望 TRAY_READY + hideOnClose true
DOUBAO_WORKDIR=/tmp/dwtest doubao-work --smoke    # 期望 smoke.json 里 ok: true
```

无显示器的机器，后两条前面加 `xvfb-run -a`，后面加 `--no-sandbox`。

## 已知限制

- 首次使用要扫码登录，二维码在窗口主区。
- 通知依赖桌面的通知服务；容器或没有 DBus 的环境里会退化成任务栏闪烁，日志打 `NOTIFY_UNSUPPORTED`。
- 托盘在 Wayland 精简桌面上需要 StatusNotifier 支持，GNOME 还要装 AppIndicator 扩展。
- 只有 amd64，上游没有 arm64 Linux 制品。
- 这是内测包，未经字节再分发授权确认，别往外传。
