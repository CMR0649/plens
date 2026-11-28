# 音频支持与限制

## 入口

- 音轨区右上角导入按钮：打开系统文件对话框，可多选。
- 将音频文件拖入窗口：直接导入。
- 每个文件生成一条音频轨；重复导入同一文件复用已解码缓存。

文件对话框使用 `@tauri-apps/plugin-dialog 2.8.4` + `tauri-plugin-dialog 2.8.4`。拖拽使用 Tauri Webview 的 `onDragDropEvent`。文件路径直接由 Rust 读取，因此没有引入 `fs` 插件。

## 实测支持的格式

以下格式在 Rust 侧通过 `symphonia 0.6.1` 实际解码通过，并纳入自动测试：

| 格式 | 实测结果 |
| --- | --- |
| WAV / PCM | 通过 |
| MP3 | 通过 |
| FLAC | 通过 |
| OGG / Vorbis | 通过 |

当前文件选择器仅列出：`wav`、`mp3`、`flac`、`ogg`、`oga`。

## 不支持或未验证

| 格式 | 行为 |
| --- | --- |
| M4A / MP4 / AAC | 扩展名校验拒绝，提示当前支持 WAV / MP3 / FLAC / OGG(Vorbis) |
| OGG Opus | 容器可识别，但编码不受支持，提示“该音频编码不受支持” |
| AIFF / WMA 等 | 扩展名校验拒绝或无法识别格式，提示中文错误 |
| 损坏文件 / 非法音频数据 | 提示“音频数据损坏或无法解码” |

不支持格式不会创建轨道，错误显示在状态栏左侧错误信息区。

## 解码与缓存

- Rust 侧使用 `symphonia` 解码为 f32 PCM，保留原始采样率与声道数。
- 文件以 SHA-256 作为缓存键；同一内容重复导入不会重复解码。
- PCM 通过 Tauri `Channel<InvokeResponseBody>` 以二进制分块传输到前端，再构造 Web Audio `AudioBuffer`。
- 解码与传输进度通过 `audio://decode-progress` 事件反馈到状态栏。

## 播放限制

- 音频轨固定原速（1.00×），不支持变速变调；检查器中速度控件置灰并说明。
- 修改 tempoMap / BPM 时 MIDI 轨立即按新 tempo 调度；音频轨继续按原速播放，因此与新的时间轴刻度可能产生偏移。
- 使用 Web Audio 播放，不启用 cpal 侧混音。
- 频谱叠加与音频轨时间偏移见 [SPECTRUM.md](SPECTRUM.md)。


## 同步误差实测

测试方式：用 Web Audio 回环录制主输出。音频轨放左声道 click，MIDI 轨放右声道同刻音符；播放中执行 seek 后，分别检测左右声道首个瞬态，比较 onset 时间。

- seek 到 tick 768 后第一次瞬态差：约 **4.6 ms**
- 连续三次音符/click 差：约 **4.6–5.0 ms**
- 结论：低于验收要求的 30 ms。

## 10 分钟文件实测

- 文件：10:00、44.1 kHz、立体声、16-bit WAV，约 101 MiB
- PCM：26,460,000 帧 × 2 声道 × 4 B = **211,680,000 B（约 202 MiB）**
- Rust 解码：**4.75 s**（debug 构建），解码进程峰值 RSS：**217,164 KiB（约 212 MiB）**
- 完整导入（hash + 解码 + 二进制传输 + AudioBuffer 构造）：约 **7.6 s**
- 前端 AudioBuffer 额外占用量级：约 **212 MB**；Rust + Web Audio 瞬时合计约 **0.4 GB 量级**
