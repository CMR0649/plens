# 频谱图

## 实现

阶段 4 使用 **真 CQT**：`cqt-rs 0.2.1`（MIT）。

- `Analyzer` trait 位于 `src-tauri/src/analysis/mod.rs`，负责“PCM + 参数 → 紧凑结果”，后续可替换为扒谱、变 Q 或多分辨率分析器。
- CQT 参数：每半音 3 bin，MIDI 21–108，共 264 bin；`bins_per_octave = 36`。
- bin 中心按 `MIDI p - 1/3, p, p + 1/3` 排列；前端每个半音行固定消费 3 个 bin，不做整体拉伸或偏移。
- 最低中心频率约 26.8 Hz，最高约 4.43 kHz；hop = 512；动态范围 80 dB。
- frame 时间严格为 `index * hop / sample_rate`，与卷帘的 tick/秒换算共用 `secondsToTick`；项目级 tempoMap 变化会同时改变卷帘与频谱的时间映射。
- 矩阵为 u8、frame-major，0 为动态范围底，255 为峰值；元数据包含 `peakDb`、hop、采样率、MIDI 范围、bins per semitone。
- 分析进度通过 `spectrum://progress` 事件上报；分析命令返回 `elapsedMs` 与 `cacheHit`。

## 对齐

- A4 440 Hz 的 CQT 峰值 bin 为 145，属于 MIDI 69 的 144–146 组，组内正中。
- C5 523.25 Hz 峰值为 154（MIDI 72 的 153–155 组正中）。
- C4 261.63 Hz 峰值为 118（MIDI 60 的 117–119 组正中）。
- 三次测试的组内偏差均为 **0 bin / 0 半音**；截图中的亮带与 C4/C5/A4 键盘行重合。
- 测试音频：A4 440 Hz、C5 523.25 Hz、C4 261.63 Hz 各 2 s。
- 真实歌曲：本地歌曲副歌 10 s 段落，亮带在 C4–C6 范围呈连续乐句走向；截图在仓库外 `.cache/screens/stage4/real-song-chorus.png`。

## 精度与时间分辨率

CQT 的窗长随频率变化，Q 固定：

- 约 26.8 Hz（A0 附近）的窗长约 1.9 s，因此低音起音/换音在时间轴上有明显拖尾。
- C3 约 0.39 s，C4 约 0.20 s，A4 约 0.12 s，C5 约 0.10 s。
- 高音窗长短、时间分辨率好；低音窗长长、频率分辨率好。这是 CQT 的固有折衷，v1 接受。
- 频谱只做可视化，不做 onset、音高判定或扒谱；亮带不等于确定音符。

## 缓存

- key = 音频 SHA-256 + 参数指纹；参数指纹包含 analyzer 版本、BPM 无关的 CQT 参数、hop 和动态范围。
- 磁盘缓存位于 Tauri `app_cache_dir/spectrum/`，由一个 `.json` 元数据文件和一个 `.bin` 矩阵文件组成；写入先落临时文件再 rename。
- 内存缓存最多 3 个矩阵；前端最多 2 个矩阵。
- 重复打开同一文件命中磁盘缓存后不再执行 CQT。

## 前端性能与内存

- 时间维 max-pooling 金字塔：level 0 为原矩阵，逐级 2× 最大池化，最多 16 级。
- 只绘制当前可视时间范围；使用可复用的离屏 ImageData，按 3 个 bin/半音行分段 drawImage，避免整体拉伸。
- 3 分钟矩阵：15,504 frames × 264 bins = 4,093,056 B；金字塔合计 8,187,168 B（含原矩阵，额外 tile 约 4.09 MB）。
- 10 分钟矩阵：51,680 frames × 264 bins = 13,643,520 B；金字塔合计 27,287,832 B（含原矩阵，额外 tile 约 13.64 MB），约 26.0 MiB/份；前端最多 2 份，约 52.0 MiB。
- Rust 频谱内存缓存最多 3 份，10 分钟约 40.9 MB；前端 2 份约 52.0 MiB；离屏 ImageData 约 2 MB 量级。频谱侧总内存上界约 95 MB。
- 3 分钟全曲视图平移/缩放：60.0 FPS，1% low 59.5 FPS，4 秒内无 >20 ms 帧（合成频谱矩阵，测试时未播放音频）。
- CQT 分析耗时（debug）：3 分钟 **1.53 s**；10 分钟 **4.71 s**，10 分钟分析进程峰值 RSS 约 **589 MB**（含 PCM/单声道/CQT 临时矩阵）。
- 缓存：首次 6 s 文件分析命令 **109 ms**；同一文件二次打开命中磁盘缓存 **0 ms**（分析命令计时，不含前端流式拷贝）。

## 展示设置

- 默认：inferno 色图、68% 透明度、音符层下方（网格层之上）。
- 设置面板可切换 inferno / cyan、透明度 0–100%、层级“音符下/音符上”。
- 设置写入 `localStorage` 的 `pitchlens.spectrum-settings.v1`。
- 每个音频轨通过右键菜单独立开关，但同一时刻只显示一个音频轨的频谱。

## 音频轨绑定与拖动

- 右键音频轨可“显示/隐藏频谱”和选择绑定的 MIDI 轨。
- 绑定后拖动音频 clip 会同时平移该 MIDI 轨的音符；不绑定时只移动音频轨。
- 音频轨 `offsetTick` 同时影响播放起点和频谱 X 起点；MIDI 音符平移后仍与频谱保持相同相对时间。
- 音频 clip 拖动按当前 snap 对齐；负向拖动会被 0 和绑定音符最小起点夹住。

## 依赖许可

- `cqt-rs 0.2.1`：MIT
- 其依赖 `halfband-rs`、`hann-rs`、`realfft`：MIT；`ndarray`、`rustfft`、`rayon`：MIT OR Apache-2.0。
