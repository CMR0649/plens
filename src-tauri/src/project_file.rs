//! `.plpf` 工程文件与 MIDI 导出共享的项目快照结构。

use serde::{Deserialize, Serialize};

pub const PLPF_FORMAT: &str = "pitchlens-project";
pub const PLPF_VERSION: u32 = 1;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBundleFile {
    pub format: String,
    pub version: u32,
    pub project: ProjectFile,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFile {
    pub title: String,
    pub ppq: i64,
    pub tempo_map: Vec<TempoEventFile>,
    pub time_signature: TimeSignatureFile,
    pub tracks: Vec<TrackFile>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TempoEventFile {
    pub tick: i64,
    pub bpm: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeSignatureFile {
    pub numerator: u8,
    pub denominator: u8,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackFile {
    pub id: String,
    pub name: String,
    pub color: String,
    pub kind: String,
    pub notes: Vec<NoteFile>,
    pub audio: Option<AudioAssetFile>,
    pub offset_tick: Option<i64>,
    pub bound_track_id: Option<String>,
    pub gain: f64,
    pub pan: f64,
    pub mute: bool,
    pub solo: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteFile {
    pub id: String,
    pub midi: i64,
    pub start_tick: i64,
    pub duration_tick: i64,
    pub velocity: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioAssetFile {
    pub hash: String,
    pub name: String,
    pub format: String,
    pub sample_rate: u32,
    pub channels: u32,
    pub frames: u64,
    pub duration_seconds: f64,
    pub peaks: Vec<WaveformPeakFile>,
    pub source_path: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveformPeakFile {
    pub min: f32,
    pub max: f32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportIssue {
    pub track_id: String,
    pub track_name: String,
    pub note_id: String,
    pub field: String,
    pub message: String,
}

pub fn validate_ppq(ppq: i64) -> Result<u16, String> {
    if !(1..=32_767).contains(&ppq) {
        return Err(format!("工程 PPQ 超出范围：{ppq}"));
    }
    Ok(ppq as u16)
}

pub fn validate_time_signature(signature: &TimeSignatureFile) -> Result<(), String> {
    if signature.numerator == 0 || signature.denominator == 0 {
        return Err("拍号不能为 0".to_string());
    }
    Ok(())
}
