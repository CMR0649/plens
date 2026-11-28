# Architecture

PitchLens 是一个 Tauri 2 桌面应用：React/TypeScript 负责编辑器与界面，Rust 负责音频解码、CQT 分析、工程包和 MIDI 读写。大体积 PCM 与频谱矩阵通过 Tauri raw Channel 传输，不经过 JSON。

## 代码结构

```text
src/
  app/            应用外壳、主工具栏、底部栏、菜单
  components/     轨道区、piano roll、电平表、对话框、Inspector
  state/          Zustand 工程/UI 状态（zundo 撤销）
  audio/          Web Audio 播放、混音、导入与电平
  spectrum/       CQT 数据缓存、金字塔、Canvas 热力图
  editor/         piano roll 绘制、几何、手势、快捷键
  ipc/            Tauri command 与 Channel 封装
  project/        .plpf 与文件菜单动作
  midi/           MIDI 预览/导入类型
src-tauri/src/
  commands/       Tauri command 入口
  audio/          symphonia 解码、PCM 缓存、waveform peaks
  analysis/       cqt-rs CQT、磁盘缓存、矩阵传输
  midi/           midly 解析/导出、配对、统计
  project_file.rs .plpf 工程 JSON schema 与校验
  error.rs        AppError/IPC 错误码
tests/
  ui-selfcheck.mjs   界面尺寸、颜色、像素、电平表与双分辨率布局
  ipc-contract.mjs   后端命令/前端 invoke/ARCHITECTURE 一致性
```

## 启动与状态流

1. Tauri 创建主窗口，注册 `audio::AudioCache` 与 `analysis::SpectrumCache`。
2. React 渲染 `MenuBar → MainToolbar → TrackPanel / PianoRoll → BottomBar`。
3. Web Audio 图：每轨 `GainNode → StereoPannerNode → MasterGain`；每轨经 `ChannelSplitter` 接 L/R `AnalyserNode` 供电平表。
4. 工程、选择、视口、播放头由 Zustand 管理；编辑使用 zundo 历史栈。
5. 频谱 X 轴与卷帘共用 `tickToSeconds` / `secondsToTick` 和项目级 `tempoMap`。

## Tauri IPC 表

命令参数按 Tauri 默认 IPC 命名转换为 camelCase；下表与 `src-tauri/src/lib.rs` 的 `generate_handler!` 及 `src/ipc/*.ts` 包装逐项对应。

| 命令 | 请求参数 | 返回 | 前端封装 |
| --- | --- | --- | --- |
| `app_info` | — | `AppInfo { name, version, stage }` | `src/ipc/commands.ts` → `appIpc.appInfo` |
| `hash_audio_file` | `path: string` | `AudioFileMeta { hash, name, sizeBytes }` | `src/ipc/audio.ts` → `hashAudioFile` |
| `decode_audio` | `path: string`, `hash: string` | `AudioInfo { hash, name, format, sampleRate, channels, frames, durationSeconds, peaks }` | `src/ipc/audio.ts` → `decodeAudio` |
| `stream_audio` | `hash: string`, `onChunk: Channel<ArrayBuffer>` | `void` | `src/ipc/audio.ts` → `streamAudio` |
| `analyze_spectrum` | `hash: string`, `params: SpectrumParams` | `SpectrumAnalysisResponse { meta, cacheHit, elapsedMs }` | `src/ipc/spectrum.ts` → `analyzeSpectrum` |
| `stream_spectrum` | `hash: string`, `params: SpectrumParams`, `onChunk: Channel<ArrayBuffer>` | `void` | `src/ipc/spectrum.ts` → `streamSpectrum` |
| `save_project_bundle` | `path: string`, `project: ProjectFile`, `embedAudio: boolean` | `ProjectSaveResult { path, embeddedAssets, warnings }` | `src/ipc/project.ts` → `saveProjectBundle` |
| `open_project_bundle` | `path: string` | `OpenedProjectBundle { project: ProjectFile, warnings }` | `src/ipc/project.ts` → `openProjectBundle` |
| `inspect_midi_file` | `path: string` | `MidiPreview` | `src/ipc/midi.ts` → `inspectMidiFile` |
| `import_midi_file` | `path: string`, `selectedTracks: number[]`, `targetPpq: number | null`, `includeTempo: boolean` | `MidiImportResult` | `src/ipc/midi.ts` → `importMidiFile` |
| `export_midi_file` | `path: string`, `project: ProjectFile` | `MidiExportOutcome` | `src/ipc/midi.ts` → `exportMidiFile` |

`SpectrumParams` 字段：`binsPerSemitone`、`midiMin`、`midiMax`、`hop`、`dynamicRangeDb`、`filterScale`、`gamma`。

`onChunk` 是 Tauri `Channel` 传输的 raw bytes：`stream_audio` 每块为 little-endian `f32` 交错 PCM，`stream_spectrum` 每块为 frame-major `u8` 频谱矩阵片段；空数组表示结束。两者都不使用 JSON 序列化大数组。

## 事件

| 事件名 | 载荷 | 发送位置 | 监听位置 |
| --- | --- | --- | --- |
| `audio://decode-progress` | `{ hash, stage: "decode" \| "transfer", percent?: number }`（camelCase） | `src-tauri/src/audio/mod.rs::emit_progress` | `src/audio/importAudio.ts` |
| `spectrum://progress` | `{ hash, stage: "analyze" \| "cache" \| "transfer", percent: number }`（camelCase） | `src-tauri/src/analysis/mod.rs::emit_progress` | `src/spectrum/dataStore.ts` |

## 错误契约

Rust `AppError` 序列化为 `{ code, message }`，前端 `invokeCommand` 将其转换为 `IpcCommandError`。稳定错误码：

- `NOT_IMPLEMENTED`
- `PROJECT_ERROR`
- `AUDIO_ERROR`
- `ANALYSIS_ERROR`
- `MIDI_ERROR`
- `INTERNAL_ERROR`

未知 IPC 错误由 `normalizeIpcError` 收敛为 `IPC_ERROR`。

## 权限

`src-tauri/capabilities/default.json` 只授予 `core:default`、`dialog:default` 与 `core:window:allow-set-title`；文件选择/保存走 `tauri-plugin-dialog`，工程内容由应用命令处理。

## 缓存

- 音频：Rust 内存 `AudioCache` 保存解码 PCM 与 peaks；前端另缓存 `AudioBuffer` 供播放。
- 频谱：Rust `SpectrumCache` 内存缓存 + `app_cache_dir/spectrum/<hash>-<fingerprint>.json|.bin` 磁盘缓存；前端生成时间维 max-pooling 金字塔。
- 工程：`.plpf` 为 zip，含 `project.json`，可选 `audio/<hash>.<ext>`；打开嵌入音频时解包到 `app_cache_dir/project-assets/`。
