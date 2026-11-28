//! 音频文件哈希、解码与 PCM 缓存。

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use sha2::{Digest, Sha256};
use symphonia::core::audio::GenericAudioBufferRef;
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use tauri::{AppHandle, Emitter};

use crate::{AppError, AppResult};

const PEAK_BUCKETS: usize = 2048;
const PROGRESS_INTERVAL: Duration = Duration::from_millis(120);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveformPeak {
    pub min: f32,
    pub max: f32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioInfo {
    pub hash: String,
    pub name: String,
    pub format: String,
    pub sample_rate: u32,
    pub channels: usize,
    pub frames: usize,
    pub duration_seconds: f64,
    pub peaks: Vec<WaveformPeak>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioFileMeta {
    pub hash: String,
    pub name: String,
    pub size_bytes: u64,
}

#[derive(Clone, Debug)]
pub struct DecodedAudio {
    pub format: String,
    pub sample_rate: u32,
    pub channels: usize,
    pub frames: usize,
    pub samples: Vec<Vec<f32>>,
    pub peaks: Vec<WaveformPeak>,
}

impl DecodedAudio {
    pub fn info(&self, hash: &str, name: &str) -> AudioInfo {
        AudioInfo {
            hash: hash.to_string(),
            name: name.to_string(),
            format: self.format.clone(),
            sample_rate: self.sample_rate,
            channels: self.channels,
            frames: self.frames,
            duration_seconds: self.frames as f64 / self.sample_rate as f64,
            peaks: self.peaks.clone(),
        }
    }
}

#[derive(Clone, Default)]
pub struct AudioCache {
    entries: Arc<Mutex<HashMap<String, Arc<DecodedAudio>>>>,
}

impl AudioCache {
    pub fn get(&self, hash: &str) -> Option<Arc<DecodedAudio>> {
        self.entries
            .lock()
            .ok()
            .and_then(|entries| entries.get(hash).cloned())
    }

    pub fn insert(&self, hash: String, audio: Arc<DecodedAudio>) {
        if let Ok(mut entries) = self.entries.lock() {
            entries.insert(hash, audio);
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DecodeProgress {
    hash: String,
    stage: &'static str,
    percent: Option<f32>,
}

fn supported_extension(path: &Path) -> Option<&'static str> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();

    match extension.as_str() {
        "wav" | "wave" => Some("WAV"),
        "mp3" => Some("MP3"),
        "flac" => Some("FLAC"),
        "ogg" | "oga" => Some("OGG"),
        _ => None,
    }
}

pub fn validate_extension(path: &Path) -> AppResult<()> {
    if path.extension().is_none() {
        return Ok(());
    }

    supported_extension(path).map(|_| ()).ok_or_else(|| {
        AppError::Audio("不支持的音频格式。当前支持 WAV、MP3、FLAC、OGG(Vorbis)。".to_string())
    })
}

pub fn file_name(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("未命名音频")
        .to_string()
}

pub fn hash_file(path: &Path) -> AppResult<String> {
    let file =
        File::open(path).map_err(|error| AppError::Audio(format!("无法读取音频文件：{error}")))?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 1024 * 1024];

    loop {
        let read = reader
            .read(&mut buffer)
            .map_err(|error| AppError::Audio(format!("读取音频文件失败：{error}")))?;

        if read == 0 {
            break;
        }

        hasher.update(&buffer[..read]);
    }

    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn emit_progress(app: &AppHandle, hash: &str, stage: &'static str, percent: Option<f32>) {
    let _ = app.emit(
        "audio://decode-progress",
        DecodeProgress {
            hash: hash.to_string(),
            stage,
            percent,
        },
    );
}

fn append_audio(
    decoded: GenericAudioBufferRef<'_>,
    channels: &mut Vec<Vec<f32>>,
    sample_rate: &mut u32,
) -> AppResult<usize> {
    let spec = decoded.spec();
    let decoded_channels = spec.channels().count();
    let decoded_rate = spec.rate();

    if decoded_channels == 0 {
        return Err(AppError::Audio("音频声道数为 0".to_string()));
    }

    if *sample_rate == 0 {
        *sample_rate = decoded_rate;
        *channels = (0..decoded_channels).map(|_| Vec::new()).collect();
    }

    if decoded_channels != channels.len() || decoded_rate != *sample_rate {
        return Err(AppError::Audio(format!(
            "音频流参数发生变化（{} Hz / {} 声道），暂不支持在同一文件中重新采样",
            decoded_rate, decoded_channels
        )));
    }

    let frames = decoded.frames();
    let mut interleaved = vec![0f32; decoded.samples_interleaved()];
    decoded.copy_to_slice_interleaved(&mut interleaved);

    for frame in 0..frames {
        let base = frame * decoded_channels;
        for channel in 0..decoded_channels {
            channels[channel].push(interleaved[base + channel]);
        }
    }

    Ok(frames)
}

fn compute_peaks(samples: &[Vec<f32>], frames: usize) -> Vec<WaveformPeak> {
    if frames == 0 || samples.is_empty() {
        return Vec::new();
    }

    let buckets = PEAK_BUCKETS.min(frames);
    let mut peaks = Vec::with_capacity(buckets);

    for bucket in 0..buckets {
        let start = bucket * frames / buckets;
        let end = ((bucket + 1) * frames / buckets).max(start + 1);
        let mut min = 1.0f32;
        let mut max = -1.0f32;

        for channel in samples {
            for &sample in &channel[start..end] {
                min = min.min(sample);
                max = max.max(sample);
            }
        }

        peaks.push(WaveformPeak { min, max });
    }

    peaks
}

pub fn decode_file(path: &Path, hash: &str, app: &AppHandle) -> AppResult<DecodedAudio> {
    decode_file_with_progress(path, |stage, percent| {
        emit_progress(app, hash, stage, percent);
    })
}

fn decode_file_with_progress<F>(path: &Path, mut progress: F) -> AppResult<DecodedAudio>
where
    F: FnMut(&'static str, Option<f32>),
{
    validate_extension(path)?;

    let file =
        File::open(path).map_err(|error| AppError::Audio(format!("无法打开音频文件：{error}")))?;
    let stream = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();

    if let Some(extension) = path.extension().and_then(|ext| ext.to_str()) {
        hint.with_extension(extension);
    }

    let mut format = symphonia::default::get_probe()
        .probe(
            &hint,
            stream,
            FormatOptions::default(),
            MetadataOptions::default(),
        )
        .map_err(|_| {
            AppError::Audio(
                "无法识别该音频格式；当前支持 WAV / MP3 / FLAC / OGG(Vorbis)。".to_string(),
            )
        })?;

    let format_name = format.format_info().short_name.to_string();
    let track = format
        .default_track(TrackType::Audio)
        .ok_or_else(|| AppError::Audio("音频文件中没有可解码的音轨".to_string()))?;
    let track_id = track.id;
    let total_frames = track.num_frames;
    let audio_params = track
        .codec_params
        .as_ref()
        .and_then(|params| params.audio())
        .ok_or_else(|| AppError::Audio("无法读取音频编码参数".to_string()))?
        .clone();

    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(&audio_params, &AudioDecoderOptions::default())
        .map_err(|_| {
            AppError::Audio(
                "该音频编码不受支持；当前支持 WAV / MP3 / FLAC / OGG(Vorbis)。".to_string(),
            )
        })?;

    let mut channels: Vec<Vec<f32>> = Vec::new();
    let mut sample_rate = 0u32;
    let mut decoded_frames = 0usize;
    let mut last_progress = Instant::now();

    loop {
        let packet = match format.next_packet() {
            Ok(Some(packet)) => packet,
            Ok(None) => break,
            Err(SymphoniaError::ResetRequired) => {
                return Err(AppError::Audio("该音频包含不支持的链式 OGG 流".to_string()));
            }
            Err(_) => {
                return Err(AppError::Audio("读取音频数据失败。".to_string()));
            }
        };

        if packet.track_id != track_id {
            continue;
        }

        match decoder.decode(&packet) {
            Ok(decoded) => {
                decoded_frames += append_audio(decoded, &mut channels, &mut sample_rate)?;

                if last_progress.elapsed() >= PROGRESS_INTERVAL {
                    let percent = total_frames
                        .filter(|total| *total > 0)
                        .map(|total| (decoded_frames as f32 / total as f32).min(0.99));
                    progress("decode", percent);
                    last_progress = Instant::now();
                }
            }
            Err(SymphoniaError::DecodeError(_)) | Err(SymphoniaError::IoError(_)) => {
                continue;
            }
            Err(_) => {
                return Err(AppError::Audio("音频数据损坏或无法解码。".to_string()));
            }
        }
    }

    if decoded_frames == 0 || channels.is_empty() {
        return Err(AppError::Audio("音频文件没有可播放的采样数据".to_string()));
    }

    if sample_rate == 0 {
        return Err(AppError::Audio("无法确定音频采样率".to_string()));
    }

    let peaks = compute_peaks(&channels, decoded_frames);
    progress("decode", Some(1.0));

    Ok(DecodedAudio {
        format: format_name,
        sample_rate,
        channels: channels.len(),
        frames: decoded_frames,
        samples: channels,
        peaks,
    })
}

pub fn stream_chunks(
    audio: &DecodedAudio,
    hash: &str,
    app: &AppHandle,
    on_chunk: tauri::ipc::Channel<tauri::ipc::InvokeResponseBody>,
) -> AppResult<()> {
    const CHUNK_FRAMES: usize = 262_144;

    for start in (0..audio.frames).step_by(CHUNK_FRAMES) {
        let end = (start + CHUNK_FRAMES).min(audio.frames);
        let mut bytes = Vec::with_capacity((end - start) * audio.channels * 4);

        for channel in &audio.samples {
            bytes.extend_from_slice(bytemuck::cast_slice(&channel[start..end]));
        }

        on_chunk
            .send(tauri::ipc::InvokeResponseBody::Raw(bytes))
            .map_err(|error| AppError::Internal(format!("传输音频数据失败：{error}")))?;

        let percent = end as f32 / audio.frames as f32;
        emit_progress(app, hash, "transfer", Some(percent));
    }

    on_chunk
        .send(tauri::ipc::InvokeResponseBody::Raw(Vec::new()))
        .map_err(|error| AppError::Internal(format!("发送传输完成标记失败：{error}")))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn fixture(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures")
            .join(name)
    }

    #[test]
    fn decodes_supported_formats() {
        for name in ["tone.wav", "tone.mp3", "tone.flac", "tone.ogg"] {
            let audio = decode_file_with_progress(&fixture(name), |_, _| {})
                .unwrap_or_else(|error| panic!("{name}: {error}"));

            assert_eq!(audio.sample_rate, 44_100, "{name}");
            assert_eq!(audio.channels, 2, "{name}");
            assert_eq!(audio.samples.len(), 2, "{name}");
            assert!(audio.frames > 40_000, "{name}");
            assert!(!audio.peaks.is_empty(), "{name}");
        }
    }

    #[test]
    #[ignore]
    fn bench_ten_minutes() {
        let path = std::env::var("PITCHLENS_LARGE_AUDIO")
            .expect("PITCHLENS_LARGE_AUDIO is required for this benchmark");
        let started = Instant::now();
        let audio = decode_file_with_progress(Path::new(&path), |_, _| {}).unwrap();
        let elapsed = started.elapsed();
        let pcm_bytes = audio.frames * audio.channels * std::mem::size_of::<f32>();

        let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
        let peak_rss = status
            .lines()
            .find(|line| line.starts_with("VmHWM:"))
            .unwrap_or("VmHWM: unknown");
        eprintln!(
            "decoded {} frames / {} Hz / {} ch in {:?}; PCM {} bytes; {}",
            audio.frames, audio.sample_rate, audio.channels, elapsed, pcm_bytes, peak_rss
        );

        assert!(audio.frames > 26_000_000);
        assert_eq!(audio.sample_rate, 44_100);
        assert_eq!(audio.channels, 2);
    }

    #[test]
    fn rejects_unsupported_codec() {
        let error = decode_file_with_progress(&fixture("tone-opus.ogg"), |_, _| {})
            .expect_err("OGG Opus should not be decodable with the enabled Symphonia features");
        eprintln!("unsupported codec error: {error}");
        assert!(
            error.to_string().contains("不支持")
                || error.to_string().contains("不受支持")
                || error.to_string().contains("无法识别")
        );
    }

    #[test]
    fn rejects_unknown_extension() {
        let error =
            decode_file_with_progress(&fixture("tone.wav").with_extension("txt"), |_, _| {})
                .unwrap_err();
        assert!(error.to_string().contains("不支持的音频格式"));
    }
}
