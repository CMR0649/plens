//! 频谱分析：Analyzer trait、CQT 实现、磁盘缓存与二进制导出。
//!
//! 阶段 4 使用 `cqt-rs 0.2.1` 的真 CQT。Analyzer trait 保留给后续阶段的
//! 扒谱、变 Q / 多分辨率分析替换。

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use cqt_rs::{Cqt, CqtParams};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::ipc::InvokeResponseBody;
use tauri::{AppHandle, Emitter, Manager};

use crate::audio::DecodedAudio;
use crate::{AppError, AppResult};

pub const ANALYZER_ID: &str = "cqt-rs-0.2.1";
pub const DEFAULT_BINS_PER_SEMITONE: u8 = 3;
pub const DEFAULT_MIDI_MIN: u8 = 21;
pub const DEFAULT_MIDI_MAX: u8 = 108;
pub const DEFAULT_HOP: usize = 512;
pub const DEFAULT_DYNAMIC_RANGE_DB: f32 = 80.0;
const CACHE_VERSION: u32 = 1;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpectrumParams {
    pub bins_per_semitone: u8,
    pub midi_min: u8,
    pub midi_max: u8,
    pub hop: usize,
    pub dynamic_range_db: f32,
    pub filter_scale: f32,
    pub gamma: f32,
}

impl Default for SpectrumParams {
    fn default() -> Self {
        Self {
            bins_per_semitone: DEFAULT_BINS_PER_SEMITONE,
            midi_min: DEFAULT_MIDI_MIN,
            midi_max: DEFAULT_MIDI_MAX,
            hop: DEFAULT_HOP,
            dynamic_range_db: DEFAULT_DYNAMIC_RANGE_DB,
            filter_scale: 1.0,
            gamma: 0.0,
        }
    }
}

impl SpectrumParams {
    pub fn validate(&self) -> AppResult<()> {
        if self.bins_per_semitone == 0 || self.bins_per_semitone > 12 {
            return Err(AppError::Analysis(
                "每半音 bin 数必须在 1 到 12 之间".to_string(),
            ));
        }
        if self.midi_min >= self.midi_max || self.midi_max > 127 {
            return Err(AppError::Analysis("MIDI 音高范围无效".to_string()));
        }
        if self.hop == 0 || self.hop > 32_768 {
            return Err(AppError::Analysis(
                "频谱 hop 必须在 1 到 32768 之间".to_string(),
            ));
        }
        if !(self.dynamic_range_db.is_finite() && (20.0..=120.0).contains(&self.dynamic_range_db)) {
            return Err(AppError::Analysis(
                "频谱动态范围必须在 20 到 120 dB 之间".to_string(),
            ));
        }
        if !(self.filter_scale.is_finite() && self.filter_scale > 0.0) {
            return Err(AppError::Analysis(
                "CQT filter_scale 必须大于 0".to_string(),
            ));
        }
        if !(self.gamma.is_finite() && self.gamma >= 0.0) {
            return Err(AppError::Analysis("CQT gamma 不能为负数".to_string()));
        }
        Ok(())
    }

    pub fn bins(&self) -> usize {
        (self.midi_max as usize - self.midi_min as usize + 1) * self.bins_per_semitone as usize
    }

    pub fn bins_per_octave(&self) -> usize {
        self.bins_per_semitone as usize * 12
    }

    pub fn min_freq(&self) -> f32 {
        midi_to_freq(self.midi_min as f32 - 1.0 / self.bins_per_semitone as f32)
    }

    pub fn max_freq(&self) -> f32 {
        midi_to_freq(self.midi_max as f32 + 1.0 / self.bins_per_semitone as f32)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectrumMeta {
    pub hash: String,
    pub analyzer: String,
    pub params_fingerprint: String,
    pub bins: usize,
    pub frames: usize,
    pub hop: usize,
    pub sample_rate: u32,
    pub midi_min: u8,
    pub midi_max: u8,
    pub bins_per_semitone: u8,
    pub peak_db: f32,
    pub dynamic_range_db: f32,
    pub duration_seconds: f64,
}

#[derive(Clone)]
pub struct SpectrumData {
    pub meta: SpectrumMeta,
    /// frame-major: frames × bins，每个元素 0..=255。
    pub matrix: Vec<u8>,
}

pub struct AnalysisResult {
    pub data: SpectrumData,
}

pub trait Analyzer: Send + Sync {
    fn analyze(
        &self,
        audio: &DecodedAudio,
        hash: &str,
        fingerprint: &str,
        params: &SpectrumParams,
        progress: &mut dyn FnMut(f32),
    ) -> AppResult<AnalysisResult>;
}

const MAX_MEMORY_CACHE_ENTRIES: usize = 3;

#[derive(Default)]
struct SpectrumCacheInner {
    entries: HashMap<String, Arc<SpectrumData>>,
    order: Vec<String>,
}

#[derive(Clone, Default)]
pub struct SpectrumCache {
    inner: Arc<Mutex<SpectrumCacheInner>>,
}

impl SpectrumCache {
    pub fn get(&self, key: &str) -> Option<Arc<SpectrumData>> {
        self.inner
            .lock()
            .ok()
            .and_then(|inner| inner.entries.get(key).cloned())
    }

    pub fn insert(&self, key: String, data: Arc<SpectrumData>) {
        if let Ok(mut inner) = self.inner.lock() {
            if !inner.entries.contains_key(&key) {
                inner.order.push(key.clone());
            }
            inner.entries.insert(key, data);

            while inner.order.len() > MAX_MEMORY_CACHE_ENTRIES {
                let evicted = inner.order.remove(0);
                inner.entries.remove(&evicted);
            }
        }
    }
}

fn midi_to_freq(midi: f32) -> f32 {
    440.0 * 2.0f32.powf((midi - 69.0) / 12.0)
}

fn hex_digest(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn params_fingerprint(params: &SpectrumParams) -> AppResult<String> {
    let payload = serde_json::json!({
        "analyzer": ANALYZER_ID,
        "cacheVersion": CACHE_VERSION,
        "params": params,
    });
    let encoded = serde_json::to_vec(&payload)
        .map_err(|error| AppError::Analysis(format!("生成频谱参数指纹失败：{error}")))?;
    let mut hasher = Sha256::new();
    hasher.update(&encoded);
    Ok(hex_digest(&hasher.finalize()))
}

pub fn cache_key(hash: &str, fingerprint: &str) -> String {
    format!("{hash}:{fingerprint}")
}

fn downmix(audio: &DecodedAudio) -> Vec<f32> {
    let mut mono = vec![0.0f32; audio.frames];

    for channel in &audio.samples {
        for (sample, value) in mono.iter_mut().zip(channel) {
            *sample += *value;
        }
    }

    let divisor = audio.channels.max(1) as f32;
    for sample in &mut mono {
        *sample /= divisor;
    }

    mono
}

#[derive(Clone, Copy, Default)]
pub struct CqtAnalyzer;

impl Analyzer for CqtAnalyzer {
    fn analyze(
        &self,
        audio: &DecodedAudio,
        hash: &str,
        fingerprint: &str,
        params: &SpectrumParams,
        progress: &mut dyn FnMut(f32),
    ) -> AppResult<AnalysisResult> {
        params.validate()?;

        if audio.frames == 0 || audio.samples.is_empty() {
            return Err(AppError::Analysis("音频没有可用于分析的采样".to_string()));
        }

        progress(0.02);

        let mono = downmix(audio);
        let bins = params.bins();
        let cqt_params =
            CqtParams::builder(audio.sample_rate, params.min_freq(), params.max_freq())
                .bins_per_octave(params.bins_per_octave())
                .filter_scale(params.filter_scale)
                .gamma(params.gamma)
                .build()
                .map_err(|error| AppError::Analysis(format!("CQT 参数无效：{error}")))?;

        if cqt_params.num_bins() != bins {
            return Err(AppError::Analysis(format!(
                "CQT bin 数不匹配：预期 {bins}，实际 {}",
                cqt_params.num_bins()
            )));
        }

        let cqt = Cqt::new(cqt_params);
        progress(0.08);

        let magnitudes = cqt
            .process(&mono, params.hop)
            .map_err(|error| AppError::Analysis(format!("CQT 分析失败：{error}")))?;
        progress(0.82);

        let (frames, actual_bins) = magnitudes.dim();
        if actual_bins != bins {
            return Err(AppError::Analysis(format!(
                "CQT 输出 bin 数不匹配：{actual_bins}"
            )));
        }

        let values = magnitudes
            .as_slice()
            .ok_or_else(|| AppError::Analysis("CQT 输出不是连续矩阵".to_string()))?;
        let peak = values
            .iter()
            .copied()
            .filter(|value| value.is_finite())
            .fold(0.0f32, f32::max);
        let peak_db = if peak > 1e-7 {
            20.0 * peak.log10()
        } else {
            -120.0
        };
        let floor_db = peak_db - params.dynamic_range_db;
        let range = params.dynamic_range_db.max(1.0);
        let silent = peak <= 1e-7;
        let mut matrix = Vec::with_capacity(frames * bins);

        for &value in values {
            if silent {
                matrix.push(0);
                continue;
            }

            let magnitude = value.max(1e-7);
            let db = 20.0 * magnitude.log10();
            let normalized = ((db - floor_db) / range).clamp(0.0, 1.0);
            matrix.push((normalized * 255.0).round() as u8);
        }

        progress(1.0);

        Ok(AnalysisResult {
            data: SpectrumData {
                meta: SpectrumMeta {
                    hash: hash.to_string(),
                    analyzer: ANALYZER_ID.to_string(),
                    params_fingerprint: fingerprint.to_string(),
                    bins,
                    frames,
                    hop: params.hop,
                    sample_rate: audio.sample_rate,
                    midi_min: params.midi_min,
                    midi_max: params.midi_max,
                    bins_per_semitone: params.bins_per_semitone,
                    peak_db,
                    dynamic_range_db: params.dynamic_range_db,
                    duration_seconds: audio.frames as f64 / audio.sample_rate as f64,
                },
                matrix,
            },
        })
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SpectrumProgress {
    hash: String,
    stage: &'static str,
    percent: f32,
}

fn emit_progress(app: &AppHandle, hash: &str, stage: &'static str, percent: f32) {
    let _ = app.emit(
        "spectrum://progress",
        SpectrumProgress {
            hash: hash.to_string(),
            stage,
            percent,
        },
    );
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectrumAnalysisResponse {
    pub meta: SpectrumMeta,
    pub cache_hit: bool,
    pub elapsed_ms: u64,
}

fn cache_dir(app: &AppHandle) -> AppResult<PathBuf> {
    app.path()
        .app_cache_dir()
        .map(|path| path.join("spectrum"))
        .map_err(|error| AppError::Analysis(format!("无法定位频谱缓存目录：{error}")))
}

fn cache_paths(app: &AppHandle, hash: &str, fingerprint: &str) -> AppResult<(PathBuf, PathBuf)> {
    let base = cache_dir(app)?.join(format!("{hash}-{fingerprint}"));
    Ok((base.with_extension("json"), base.with_extension("bin")))
}

fn save_to_disk(app: &AppHandle, data: &SpectrumData) -> AppResult<()> {
    let (meta_path, matrix_path) =
        cache_paths(app, &data.meta.hash, &data.meta.params_fingerprint)?;
    let dir = meta_path
        .parent()
        .ok_or_else(|| AppError::Analysis("频谱缓存路径无效".to_string()))?;
    fs::create_dir_all(dir)
        .map_err(|error| AppError::Analysis(format!("创建频谱缓存目录失败：{error}")))?;

    let meta_bytes = serde_json::to_vec(&data.meta)
        .map_err(|error| AppError::Analysis(format!("序列化频谱元数据失败：{error}")))?;

    let matrix_tmp = matrix_path.with_extension("bin.tmp");
    let meta_tmp = meta_path.with_extension("json.tmp");
    fs::write(&matrix_tmp, &data.matrix)
        .map_err(|error| AppError::Analysis(format!("写入频谱缓存失败：{error}")))?;
    fs::rename(&matrix_tmp, &matrix_path)
        .map_err(|error| AppError::Analysis(format!("提交频谱缓存失败：{error}")))?;
    fs::write(&meta_tmp, meta_bytes)
        .map_err(|error| AppError::Analysis(format!("写入频谱元数据失败：{error}")))?;
    fs::rename(&meta_tmp, &meta_path)
        .map_err(|error| AppError::Analysis(format!("提交频谱元数据失败：{error}")))?;
    Ok(())
}

fn load_from_disk(
    app: &AppHandle,
    hash: &str,
    fingerprint: &str,
) -> AppResult<Option<SpectrumData>> {
    let (meta_path, matrix_path) = cache_paths(app, hash, fingerprint)?;

    if !meta_path.is_file() || !matrix_path.is_file() {
        return Ok(None);
    }

    let meta_bytes = match fs::read(&meta_path) {
        Ok(bytes) => bytes,
        Err(_) => return Ok(None),
    };
    let meta: SpectrumMeta = match serde_json::from_slice(&meta_bytes) {
        Ok(meta) => meta,
        Err(_) => return Ok(None),
    };

    if meta.hash != hash
        || meta.params_fingerprint != fingerprint
        || meta.bins.checked_mul(meta.frames).is_none()
    {
        return Ok(None);
    }

    let matrix = match fs::read(&matrix_path) {
        Ok(matrix) => matrix,
        Err(_) => return Ok(None),
    };

    if matrix.len() != meta.bins * meta.frames {
        return Ok(None);
    }

    Ok(Some(SpectrumData { meta, matrix }))
}

pub fn analyze_with_cache(
    app: &AppHandle,
    cache: &SpectrumCache,
    hash: &str,
    audio: &DecodedAudio,
    params: &SpectrumParams,
) -> AppResult<SpectrumAnalysisResponse> {
    let started = Instant::now();
    let fingerprint = params_fingerprint(params)?;
    let key = cache_key(hash, &fingerprint);

    if let Some(data) = cache.get(&key) {
        emit_progress(app, hash, "cache", 1.0);
        return Ok(SpectrumAnalysisResponse {
            meta: data.meta.clone(),
            cache_hit: true,
            elapsed_ms: started.elapsed().as_millis() as u64,
        });
    }

    if let Some(data) = load_from_disk(app, hash, &fingerprint)? {
        let data = Arc::new(data);
        cache.insert(key, data.clone());
        emit_progress(app, hash, "cache", 1.0);
        return Ok(SpectrumAnalysisResponse {
            meta: data.meta.clone(),
            cache_hit: true,
            elapsed_ms: started.elapsed().as_millis() as u64,
        });
    }

    emit_progress(app, hash, "analyze", 0.0);
    let analyzer = CqtAnalyzer;
    let mut last_percent = -1.0f32;
    let result = analyzer.analyze(audio, hash, &fingerprint, params, &mut |percent| {
        let rounded = (percent * 100.0).round() / 100.0;
        if (rounded - last_percent).abs() >= 0.01 || rounded >= 1.0 {
            last_percent = rounded;
            emit_progress(app, hash, "analyze", rounded);
        }
    })?;
    save_to_disk(app, &result.data)?;
    let data = Arc::new(result.data);
    cache.insert(key, data.clone());

    Ok(SpectrumAnalysisResponse {
        meta: data.meta.clone(),
        cache_hit: false,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

pub fn stream_matrix(
    data: &SpectrumData,
    hash: &str,
    app: &AppHandle,
    on_chunk: tauri::ipc::Channel<InvokeResponseBody>,
) -> AppResult<()> {
    const CHUNK_BYTES: usize = 1_048_576;
    let total = data.matrix.len();

    for start in (0..total).step_by(CHUNK_BYTES) {
        let end = (start + CHUNK_BYTES).min(total);
        on_chunk
            .send(InvokeResponseBody::Raw(data.matrix[start..end].to_vec()))
            .map_err(|error| AppError::Internal(format!("传输频谱数据失败：{error}")))?;
        emit_progress(app, hash, "transfer", end as f32 / total as f32);
    }

    on_chunk
        .send(InvokeResponseBody::Raw(Vec::new()))
        .map_err(|error| AppError::Internal(format!("发送频谱传输完成标记失败：{error}")))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(freq: f32, seconds: f32) -> DecodedAudio {
        let sample_rate = 44_100u32;
        let frames = (sample_rate as f32 * seconds) as usize;
        let mut samples = vec![0.0f32; frames];

        for (index, sample) in samples.iter_mut().enumerate() {
            let time = index as f32 / sample_rate as f32;
            *sample = 0.5 * (2.0 * std::f32::consts::PI * freq * time).sin();
        }

        DecodedAudio {
            format: "wav".to_string(),
            sample_rate,
            channels: 1,
            frames,
            samples: vec![samples],
            peaks: Vec::new(),
        }
    }

    fn params() -> SpectrumParams {
        SpectrumParams::default()
    }

    #[test]
    fn cqt_grid_matches_midi_rows() {
        let params = params();
        assert_eq!(params.bins(), 264);
        assert_eq!(params.bins_per_octave(), 36);
        assert_eq!(params.midi_min, 21);
        assert_eq!(params.midi_max, 108);

        let cqt = CqtParams::builder(44_100, params.min_freq(), params.max_freq())
            .bins_per_octave(params.bins_per_octave())
            .filter_scale(params.filter_scale)
            .gamma(params.gamma)
            .build()
            .unwrap();
        assert_eq!(cqt.num_bins(), 264);
        assert!((cqt.center_freq(145) - 440.0).abs() < 0.2);
    }

    #[test]
    fn a4_lights_middle_bin_of_a4_row() {
        let params = params();
        let fingerprint = params_fingerprint(&params).unwrap();
        let audio = tone(440.0, 2.0);
        let result = CqtAnalyzer
            .analyze(&audio, "test-a4", &fingerprint, &params, &mut |_| {})
            .unwrap();
        let meta = &result.data.meta;
        assert_eq!(meta.bins, 264);
        assert_eq!(meta.frames, 1 + audio.frames / params.hop);

        let mut peak_bin = 0usize;
        let mut peak_value = 0u8;
        for frame in 40..130 {
            for bin in 140..151 {
                let value = result.data.matrix[frame * meta.bins + bin];
                if value > peak_value {
                    peak_value = value;
                    peak_bin = bin;
                }
            }
        }

        assert_eq!(peak_bin, 145, "A4 应落在 MIDI 69 组的中 bin");
        assert!(peak_value > 220);
    }

    fn stereo_tone(seconds: f32) -> DecodedAudio {
        let sample_rate = 44_100u32;
        let frames = (sample_rate as f32 * seconds) as usize;
        let mut left = vec![0.0f32; frames];
        let mut right = vec![0.0f32; frames];

        for (index, (l, r)) in left.iter_mut().zip(right.iter_mut()).enumerate() {
            let time = index as f32 / sample_rate as f32;
            *l = 0.25 * (2.0 * std::f32::consts::PI * 440.0 * time).sin();
            *r = 0.2 * (2.0 * std::f32::consts::PI * 261.63 * time).sin();
        }

        DecodedAudio {
            format: "wav".to_string(),
            sample_rate,
            channels: 2,
            frames,
            samples: vec![left, right],
            peaks: Vec::new(),
        }
    }

    #[test]
    #[ignore]
    fn bench_three_minutes() {
        let params = params();
        let fingerprint = params_fingerprint(&params).unwrap();
        let audio = stereo_tone(180.0);
        let started = Instant::now();
        let result = CqtAnalyzer
            .analyze(&audio, "bench-3m", &fingerprint, &params, &mut |_| {})
            .unwrap();
        let elapsed = started.elapsed();
        let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
        let peak_rss = status
            .lines()
            .find(|line| line.starts_with("VmHWM:"))
            .unwrap_or("VmHWM: unknown");
        eprintln!(
            "CQT 3min: {:?}, frames={}, bins={}, matrix={} bytes, {}",
            elapsed,
            result.data.meta.frames,
            result.data.meta.bins,
            result.data.matrix.len(),
            peak_rss
        );
        assert_eq!(result.data.meta.bins, 264);
    }

    #[test]
    #[ignore]
    fn bench_ten_minutes_memory() {
        let params = params();
        let fingerprint = params_fingerprint(&params).unwrap();
        let audio = stereo_tone(600.0);
        let started = Instant::now();
        let result = CqtAnalyzer
            .analyze(&audio, "bench-10m", &fingerprint, &params, &mut |_| {})
            .unwrap();
        let elapsed = started.elapsed();
        let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
        let peak_rss = status
            .lines()
            .find(|line| line.starts_with("VmHWM:"))
            .unwrap_or("VmHWM: unknown");
        eprintln!(
            "CQT 10min: {:?}, frames={}, bins={}, matrix={} bytes, {}",
            elapsed,
            result.data.meta.frames,
            result.data.meta.bins,
            result.data.matrix.len(),
            peak_rss
        );
        assert_eq!(result.data.meta.bins, 264);
    }

    #[test]
    fn matrix_is_frame_major_and_bounded() {
        let params = params();
        let fingerprint = params_fingerprint(&params).unwrap();
        let audio = tone(261.63, 0.5);
        let result = CqtAnalyzer
            .analyze(&audio, "test-c4", &fingerprint, &params, &mut |_| {})
            .unwrap();
        assert_eq!(
            result.data.matrix.len(),
            result.data.meta.frames * result.data.meta.bins
        );
        assert!(result.data.matrix.iter().any(|value| *value > 0));
    }
}
