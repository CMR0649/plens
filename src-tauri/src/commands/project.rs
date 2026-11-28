//! `.plpf` 工程包（zip）保存与打开。

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::project_file::{PLPF_FORMAT, PLPF_VERSION, ProjectBundleFile, ProjectFile};
use crate::{AppError, AppResult};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSaveResult {
    pub path: String,
    pub embedded_assets: usize,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedProjectBundle {
    pub project: ProjectFile,
    pub warnings: Vec<String>,
}

fn internal_join_error(error: impl std::fmt::Display) -> AppError {
    AppError::Internal(format!("工程文件任务执行失败：{error}"))
}

fn zip_error(error: impl std::fmt::Display) -> AppError {
    AppError::Project(format!("工程包处理失败：{error}"))
}

fn audio_extension(asset: &crate::project_file::AudioAssetFile) -> String {
    if let Some(path) = &asset.source_path
        && let Some(extension) = Path::new(path).extension().and_then(|ext| ext.to_str())
    {
        let lower = extension.to_ascii_lowercase();
        if !lower.is_empty() {
            return lower;
        }
    }

    match asset.format.to_ascii_lowercase().as_str() {
        "wave" => "wav".to_string(),
        other if !other.is_empty() => other.to_string(),
        _ => "bin".to_string(),
    }
}

fn asset_entry_name(asset: &crate::project_file::AudioAssetFile) -> String {
    format!("audio/{}.{}", asset.hash, audio_extension(asset))
}

fn write_bundle(
    path: &Path,
    project: &ProjectFile,
    embed_audio: bool,
) -> AppResult<ProjectSaveResult> {
    let bundle = ProjectBundleFile {
        format: PLPF_FORMAT.to_string(),
        version: PLPF_VERSION,
        project: project.clone(),
    };
    let json = serde_json::to_vec_pretty(&bundle)
        .map_err(|error| AppError::Project(format!("序列化工程失败：{error}")))?;
    let temp = path.with_extension("plpf.tmp");
    let file = File::create(&temp)
        .map_err(|error| AppError::Project(format!("无法创建工程文件：{error}")))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    let mut warnings = Vec::new();
    let mut embedded_assets = 0usize;
    let mut seen = std::collections::HashSet::new();

    zip.start_file("project.json", options).map_err(zip_error)?;
    zip.write_all(&json).map_err(zip_error)?;

    if embed_audio {
        for track in &project.tracks {
            let Some(asset) = &track.audio else {
                continue;
            };
            if !seen.insert(asset.hash.clone()) {
                continue;
            }
            let Some(source) = &asset.source_path else {
                return Err(AppError::Project(format!(
                    "音频轨“{}”没有源文件路径，无法嵌入",
                    track.name
                )));
            };
            let source_path = PathBuf::from(source);
            if !source_path.is_file() {
                return Err(AppError::Project(format!(
                    "音频轨“{}”的源文件不存在：{}",
                    track.name, source
                )));
            }
            let entry_name = asset_entry_name(asset);
            zip.start_file(&entry_name, options).map_err(zip_error)?;
            let mut input = File::open(&source_path)
                .map_err(|error| AppError::Project(format!("无法读取音频文件：{error}")))?;
            std::io::copy(&mut input, &mut zip)
                .map_err(|error| AppError::Project(format!("写入嵌入音频失败：{error}")))?;
            embedded_assets += 1;
        }
    } else {
        for track in &project.tracks {
            if let Some(asset) = &track.audio
                && asset.source_path.is_none()
            {
                warnings.push(format!("音频轨“{}”没有源文件路径", track.name));
            }
        }
    }

    zip.finish().map_err(zip_error)?;
    fs::rename(&temp, path)
        .map_err(|error| AppError::Project(format!("提交工程文件失败：{error}")))?;

    Ok(ProjectSaveResult {
        path: path.to_string_lossy().to_string(),
        embedded_assets,
        warnings,
    })
}

fn find_asset_entry(
    archive: &mut ZipArchive<File>,
    hash: &str,
) -> AppResult<Option<(String, Vec<u8>)>> {
    let prefix = format!("audio/{hash}.");
    let names: Vec<String> = archive
        .file_names()
        .filter_map(Result::ok)
        .filter(|name| name.starts_with(&prefix))
        .map(|name| name.to_string())
        .collect();
    let Some(name) = names.first() else {
        return Ok(None);
    };
    let mut entry = archive
        .by_name(name)
        .map_err(|error| AppError::Project(format!("读取嵌入音频失败：{error}")))?;
    let mut bytes = Vec::new();
    entry
        .read_to_end(&mut bytes)
        .map_err(|error| AppError::Project(format!("解包音频失败：{error}")))?;
    Ok(Some((name.to_string(), bytes)))
}

fn read_bundle_from(path: &Path, asset_dir: &Path) -> AppResult<OpenedProjectBundle> {
    let file = File::open(path)
        .map_err(|error| AppError::Project(format!("无法打开工程文件：{error}")))?;
    let mut archive = ZipArchive::new(file)
        .map_err(|error| AppError::Project(format!("工程包不是有效 zip：{error}")))?;
    let mut project_json = String::new();
    archive
        .by_name("project.json")
        .map_err(|_| AppError::Project("工程包缺少 project.json".to_string()))?
        .read_to_string(&mut project_json)
        .map_err(|error| AppError::Project(format!("读取工程数据失败：{error}")))?;
    let bundle: ProjectBundleFile = serde_json::from_str(&project_json)
        .map_err(|error| AppError::Project(format!("工程数据格式无效：{error}")))?;

    if bundle.format != PLPF_FORMAT {
        return Err(AppError::Project("不是 PitchLens 工程文件".to_string()));
    }
    if bundle.version > PLPF_VERSION {
        return Err(AppError::Project(format!(
            "工程版本 {} 高于当前支持的版本 {}",
            bundle.version, PLPF_VERSION
        )));
    }

    let mut project = bundle.project;
    let mut warnings = Vec::new();
    fs::create_dir_all(asset_dir)
        .map_err(|error| AppError::Project(format!("创建工程缓存目录失败：{error}")))?;

    for track in &mut project.tracks {
        let Some(asset) = &mut track.audio else {
            continue;
        };
        let found = find_asset_entry(&mut archive, &asset.hash)?;
        if let Some((entry_name, bytes)) = found {
            let extension = Path::new(&entry_name)
                .extension()
                .and_then(|ext| ext.to_str())
                .unwrap_or("bin");
            let extracted = asset_dir.join(format!("{}.{}", asset.hash, extension));
            fs::write(&extracted, bytes)
                .map_err(|error| AppError::Project(format!("写入工程缓存音频失败：{error}")))?;
            asset.source_path = Some(extracted.to_string_lossy().to_string());
        } else if asset.source_path.is_none() {
            warnings.push(format!("音频轨“{}”没有嵌入音频或外部路径", track.name));
        }
    }

    Ok(OpenedProjectBundle { project, warnings })
}

fn read_bundle(app: &AppHandle, path: &Path) -> AppResult<OpenedProjectBundle> {
    let asset_dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| AppError::Project(format!("无法定位工程缓存目录：{error}")))?
        .join("project-assets");
    read_bundle_from(path, &asset_dir)
}

#[tauri::command]
pub async fn save_project_bundle(
    path: String,
    project: ProjectFile,
    embed_audio: bool,
) -> AppResult<ProjectSaveResult> {
    tauri::async_runtime::spawn_blocking(move || {
        write_bundle(Path::new(&path), &project, embed_audio)
    })
    .await
    .map_err(internal_join_error)?
}

#[tauri::command]
pub async fn open_project_bundle(app: AppHandle, path: String) -> AppResult<OpenedProjectBundle> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || read_bundle(&app, Path::new(&path)))
        .await
        .map_err(internal_join_error)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project_file::{
        AudioAssetFile, NoteFile, TempoEventFile, TimeSignatureFile, TrackFile, WaveformPeakFile,
    };

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("pitchlens-plpf-{}-{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn project_with_audio(source: String) -> ProjectFile {
        ProjectFile {
            title: "Bundle".to_string(),
            ppq: 480,
            tempo_map: vec![TempoEventFile {
                tick: 0,
                bpm: 120.0,
            }],
            time_signature: TimeSignatureFile {
                numerator: 4,
                denominator: 4,
            },
            tracks: vec![
                TrackFile {
                    id: "midi".to_string(),
                    name: "Lead".to_string(),
                    color: "var(--color-track-1)".to_string(),
                    kind: "midi".to_string(),
                    notes: vec![NoteFile {
                        id: "n".to_string(),
                        midi: 60,
                        start_tick: 0,
                        duration_tick: 480,
                        velocity: 100,
                    }],
                    audio: None,
                    offset_tick: None,
                    bound_track_id: None,
                    gain: 1.0,
                    pan: 0.0,
                    mute: false,
                    solo: false,
                },
                TrackFile {
                    id: "audio".to_string(),
                    name: "Audio".to_string(),
                    color: "var(--color-track-2)".to_string(),
                    kind: "audio".to_string(),
                    notes: Vec::new(),
                    audio: Some(AudioAssetFile {
                        hash: "abc123".to_string(),
                        name: "audio.wav".to_string(),
                        format: "wav".to_string(),
                        sample_rate: 44_100,
                        channels: 2,
                        frames: 100,
                        duration_seconds: 0.01,
                        peaks: vec![WaveformPeakFile {
                            min: -0.5,
                            max: 0.5,
                        }],
                        source_path: Some(source),
                    }),
                    offset_tick: Some(0),
                    bound_track_id: None,
                    gain: 1.0,
                    pan: 0.0,
                    mute: false,
                    solo: false,
                },
            ],
        }
    }

    #[test]
    fn saves_and_opens_bundle_with_embedded_audio() {
        let dir = temp_dir("embedded");
        let audio_path = dir.join("audio.wav");
        fs::write(&audio_path, b"fake audio bytes").unwrap();
        let project = project_with_audio(audio_path.to_string_lossy().to_string());
        let bundle_path = dir.join("project.plpf");
        let saved = write_bundle(&bundle_path, &project, true).unwrap();
        assert_eq!(saved.embedded_assets, 1);

        let asset_dir = dir.join("assets");
        let opened = read_bundle_from(&bundle_path, &asset_dir).unwrap();
        assert_eq!(opened.project.title, "Bundle");
        let audio = opened.project.tracks[1].audio.as_ref().unwrap();
        let extracted = audio.source_path.as_ref().unwrap();
        assert_eq!(fs::read(extracted).unwrap(), b"fake audio bytes");
        assert!(opened.warnings.is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn saves_external_reference_without_embedding() {
        let dir = temp_dir("external");
        let project = project_with_audio("/missing/audio.wav".to_string());
        let bundle_path = dir.join("external.plpf");
        let saved = write_bundle(&bundle_path, &project, false).unwrap();
        assert_eq!(saved.embedded_assets, 0);

        let file = File::open(&bundle_path).unwrap();
        let mut archive = ZipArchive::new(file).unwrap();
        assert!(archive.by_name("audio/abc123.wav").is_err());
        let mut json = String::new();
        archive
            .by_name("project.json")
            .unwrap()
            .read_to_string(&mut json)
            .unwrap();
        assert!(json.contains("/missing/audio.wav"));
        let _ = fs::remove_dir_all(dir);
    }
}
