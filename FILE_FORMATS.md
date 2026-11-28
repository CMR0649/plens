# 工程与 MIDI 文件

## .plpf（默认工程格式）

`.plpf` 是 zip 容器：

- `project.json`：`format = "pitchlens-project"`、`version = 1`、完整工程 JSON（标题、PPQ、tempoMap、拍号、轨道、音符、音频元数据、音频源路径）。
- `audio/<hash>.<ext>`：可选。保存时勾选“嵌入音频文件”才会写入原始音频文件。

保存：

- 文件菜单 → 保存工程…，默认扩展名 `.plpf`，默认文件名取工程标题。
- 对话框内可选择是否嵌入音频。嵌入时按音频 SHA-256 去重。
- 不嵌入时只保存外部路径；换机或移动文件后可能找不到音频，打开时会提示。

打开：

- 文件菜单 → 打开工程…。
- 嵌入音频会解包到应用缓存目录并替换 `sourcePath`，随后重新解码为 Web Audio `AudioBuffer`。
- 非嵌入音频按保存时的路径加载。

## MIDI 导入

文件菜单提供两个入口：

- **打开 MIDI…**：替换当前工程。
- **导入 MIDI…**：追加到当前工程，保留当前 tempoMap，忽略源 tempo map。

两个入口都会先显示映射预览：track 名、音符数、通道分布、丢弃事件统计、未配对 note-on/off 统计；可逐轨勾选。

### 配对策略

- 严格按 **SMF track + MIDI channel** 配对 note-on/off。
- note-on velocity = 0 视为 note-off。
- 跨 track 的未配对 note-off 不关闭其他轨音符，计入该 track 的 `unmatchedOff`；未配对 note-on 计入 `unmatchedOn` 并丢弃。
- 同一 pitch 的多个 note-on 使用后进先出配对。

### PPQ

- **打开 MIDI**：项目 PPQ 采用源文件 division，音符 tick 不换算、零误差。
- **导入 MIDI（追加）**：保留当前工程 PPQ；源 tick 按比例四舍五入到当前 PPQ，单 tick 最大误差 0.5，预览显示 `源 PPQ → 目标 PPQ` 并给出提示。
- 仅支持 Metrical PPQ；SMPTE timecode 和 division 0 给出中文错误。
- 仅支持 SMF format 0 / 1；format 2 拒绝。

### Tempo map

- 从所有 track 的 Tempo meta 事件收集，按 tick 排序；同一 tick 以后出现的 track/事件为准。
- 第一个 tempo 事件之前按 SMF 默认 120 BPM；无 tempo 事件时 120 BPM。
- 项目 tick ↔ 秒、播放、播放头、时间显示、节拍器、频谱 X 坐标均使用项目级 `tempoMap`。
- BPM 输入框只编辑 tick 0；在时间标尺上右键可在点击位置添加/更新 tempo 事件。

### 丢弃事件

v1 不使用以下事件，但会统计类型与数量并显示在预览/导入结果：

- 控制变化、程序变化、复音/通道触后、弯音、SysEx、Escape。
- 文本、版权、乐器名、歌词、Marker、Cue Point、程序名、设备名、MIDI 通道/端口、拍号、调号、SMPTE offset、Sequencer Specific、未知 Meta、Track Number。
- `TrackName` 用于轨道名；`Tempo` 用于 tempoMap；`EndOfTrack` 忽略。

## MIDI 导出

- SMF format 1：第一条 track 为 tempo map/拍号；每个 PitchLens MIDI 轨一个 track chunk。
- 使用项目 PPQ；音符 pitch/startTick/duration/velocity 原样写入；每个 track 写入 TrackName。
- 音频轨不写入，返回警告。
- 导出前校验：pitch 0–127、startTick ≥ 0、duration > 0、velocity 1–127；发现异常时 **拒绝导出** 并列出轨道/音符/字段。

## 自动化测试

- 导入→导出→重新导入，音符 pitch / startTick / durationTick / velocity 零差异（Rust 测试）。
- 跨 track note-off 不配对统计。
- 畸形 MIDI 拒绝。
- 零时值音符导出被拒绝。
- `.plpf` 嵌入音频与外部引用 zip 往返。
