# PitchLens

[![CI](https://github.com/CMR0649/plens/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/CMR0649/plens/actions/workflows/ci.yml)
[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/CMR0649/plens?include_prereleases)](https://github.com/CMR0649/plens/releases)

PitchLens 是开源扒谱辅助工具：在同一个桌面工作台里完成多轨 MIDI 编辑、音频对齐、可对齐钢琴卷帘的频谱叠加，以及工程与 MIDI 导入导出。

![PitchLens：钢琴卷帘与频谱叠加](docs/assets/pitchlens-spectrum.png)

*真实运行截图：本地 10 秒音频的 CQT 频谱叠加在钢琴卷帘下方；音高、时间与小节线共用同一 tempoMap。*

## 特性

- **多轨 MIDI 编辑**：piano roll 选择/铅笔/剪刀工具、独立卷帘 GRID、拖动/复制/裁剪、撤销重做、Ghost notes、音名标注。
- **多轨音频**：WAV / MP3 / FLAC / OGG 导入，播放、混音、音量/声像、循环、节拍器、每轨与 MAIN 电平表。
- **频谱叠加**：Rust cqt-rs 计算 CQT，固定青色热力图，与卷帘的时间/音高共用 `tempoMap`；支持透明度设置。
- **工程文件**：`.plpf` 默认工程格式（zip + `project.json`），可选嵌入音频；支持外部音频引用。
- **MIDI**：SMF format 0/1 导入、轨道映射预览、严格 track+channel 配对、导入/导出与异常校验；导出 format 1 + tempo map。
- **编辑体验**：可拖拽高度的钢琴卷帘；轨道区与卷帘共享缩放和横向滚动条；循环/自动滚动开关；新建音轨/伴奏轨；独立设置弹窗；tempoMap、拍号、轨道颜色、轨道属性抽屉、底部状态/进度、1280×800 起的最小窗口。
- **启动状态**：启动即加载空工程（无示例音符），不写入无用的临时文件。
- **深色界面**：VOCALOID6 风格双灰系、纯黑读数、亮底深钮、无阴影/无渐变。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面 | Tauri 2.12.7 |
| 前端 | React 19.3.1、TypeScript 7.0.2、Vite 8.4.0、Zustand 5.1.0、zundo 2.3.0 |
| 绘制 | Canvas 2D 自绘 piano roll / CQT 热力图 |
| Rust | symphonia 0.6.1、cqt-rs 0.2.1、rustfft（经 cqt-rs）、midly 0.5.3、zip 9.9.0 |

## 开发环境

本仓库在 Linux 上实测使用：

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

该脚本先执行 `pnpm typecheck`，再执行 `pnpm tauri build --no-bundle`，只生成当前平台的可执行文件，不生成安装包：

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

CI 使用相同方式，为 Linux x86_64、Windows x86_64、macOS arm64 生成可执行文件。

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

## CI 与发布

- `.github/workflows/ci.yml`：手动触发的 Linux / Windows / macOS 三平台类型检查、前端构建、Rust 测试与 Tauri 编译（`--no-bundle`）。
- `.github/workflows/release.yml`：仅手动触发，构建 Linux / Windows / macOS 可执行文件并作为 Actions artifacts 上传；不监听 push / tag。
- 版本号：`0.1.0`；发布 tag：`v0.1.0`。
- Release notes：[RELEASE_NOTES.md](RELEASE_NOTES.md)。

## 文档

- [快捷键与鼠标行为](SHORTCUTS.md)
- [音频支持与限制](AUDIO.md)
- [频谱图实现与精度](SPECTRUM.md)
- [工程与 MIDI 文件格式](FILE_FORMATS.md)
- [架构与 IPC 表](ARCHITECTURE.md)
- [界面规格](docs/UI-SPEC.md)

## 已知限制

- AI 辅助扒谱候选音符不在 0.1.0 中；当前频谱层用于人工扒谱对齐与读谱。
- 系统文件选择/保存对话框和部分平台安装包尚未由自动化测试覆盖。
- macOS / Windows 构建由 CI 工作流定义，本机未实测对应平台安装包。

## License

GNU General Public License v3.0 only（`GPL-3.0-only`）。完整文本见 [LICENSE](LICENSE)。
