# PitchLens

[![CI](https://github.com/CMR0649/plens/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/CMR0649/plens/actions/workflows/ci.yml)
[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/CMR0649/plens?include_prereleases)](https://github.com/CMR0649/plens/releases)

PitchLens 是开源扒谱辅助工具：在同一个桌面工作台里完成多轨 MIDI 编辑、音频对齐、可对齐钢琴卷帘的频谱叠加，以及工程与 MIDI 导入导出。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面 | Tauri 2.12.7 |
| 前端 | React 19.3.1、TypeScript 7.0.2、Vite 8.4.0、Zustand 5.1.0、zundo 2.3.0 |
| 绘制 | Canvas 2D 自绘 piano roll / CQT 热力图 |
| Rust | symphonia 0.6.1、cqt-rs 0.2.1、rustfft（经 cqt-rs）、midly 0.5.3、zip 9.9.0 |

## 开发环境

本仓库在 Linux 上使用：

- Node.js **26.13.1**（`package.json` 支持 `^20.19.0 || >=22.12.0`）
- pnpm **12.23.0**
- Rust **1.95.0**（edition 2024；Tauri 2 需要较新的稳定版 Rust）
  - 若 `cargo` 不在 PATH，`pnpm build:desktop` 会自动查找 `~/.cargo/bin` 与 `~/.rustup/toolchains/<version>/bin`。
- Linux（Arch）实测系统依赖：`webkit2gtk-4.1`、`gtk3`、`libsoup3`、`librsvg`、`base-devel`

Linux 安装示例（Arch）：

```bash
sudo pacman -S --needed base-devel webkit2gtk-4.1 gtk3 libsoup3 librsvg
```

其他平台请先安装 Tauri 2 的系统依赖：<https://tauri.app/start/prerequisites/>。

## 构建与运行

### 开发模式

```bash
git clone --branch v0.1.0 https://github.com/CMR0649/plens.git
cd plens
pnpm install --frozen-lockfile
pnpm tauri dev
```

窗口出现即表示开发模式启动成功。

### 发行版构建

```bash
pnpm build:desktop
```

该脚本先执行 `pnpm typecheck`，再执行 `pnpm tauri build --no-bundle`，生成当前平台的可执行文件

- Linux：`src-tauri/target/release/plens`
- Windows：`src-tauri/target/release/plens.exe`
- macOS：`src-tauri/target/release/plens`

需要安装包时可显式传 Tauri 打包参数，例如 Linux：

```bash
pnpm tauri build --bundles deb
```

### 运行已构建程序

直接运行 release 可执行文件：

```bash
./src-tauri/target/release/plens
```

也可以使用 GitHub Actions 构建

### 检查与测试

```bash
pnpm typecheck
pnpm build
node tests/ipc-contract.mjs
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

界面自检需要先启动 `pnpm dev`，再用带 `--remote-debugging-port=9223` 的 Chromium 打开 `http://localhost:1420`，然后运行：

```bash
pnpm test:ui
```

## 文档

- [快捷键与鼠标行为](SHORTCUTS.md)
- [工程与 MIDI 文件格式](FILE_FORMATS.md)
- [架构与 IPC 表](ARCHITECTURE.md)

## License

GNU General Public License v3.0 only（`GPL-3.0-only`）。完整文本见 [LICENSE](LICENSE)。
