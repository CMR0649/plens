# PitchLens

开源扒谱辅助工具：在同一桌面工作台完成多轨 MIDI 编辑、音频对齐与音高分析。

## 开发环境

- Node.js `^20.19.0 || >=22.12.0`
- pnpm `12.23.0`
- Rust `1.95.0`（Tauri 2 要求 `>=1.90`）
- Tauri 2 对应的系统依赖（Linux 需 WebKitGTK 4.1、GTK 3、libsoup 3、librsvg）
  - 安装说明：<https://tauri.app/start/prerequisites/>

## 启动

```bash
git clone -b dev https://github.com/CMR0649/plens.git
cd plens
pnpm install
pnpm tauri dev
```

首次启动需要编译 Rust 依赖，耗时数分钟。窗口正常出现即表示开发模式启动成功。

## 文档

- [快捷键与鼠标行为](SHORTCUTS.md)
- [音频支持与限制](AUDIO.md)
- [频谱图实现与精度](SPECTRUM.md)
- [工程与 MIDI 文件格式](FILE_FORMATS.md)
- [界面规格](docs/UI-SPEC.md)

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm tauri dev` | 启动桌面开发模式 |
| `pnpm build` | 前端类型检查与生产构建 |
| `pnpm typecheck` | TypeScript 类型检查 |
| `cargo check`（在 `src-tauri/` 内） | Rust 后端检查 |

## Roadmap

- [x] 阶段 1：项目骨架与界面外壳
- [ ] 阶段 2：多音轨 MIDI 编辑与 piano roll
- [ ] 阶段 3：多轨音频播放、混音与频谱叠加
- [ ] 阶段 4：MIDI 导入 / 导出
- [ ] 阶段 5：AI 辅助扒谱

## License

GPL-3.0-only
