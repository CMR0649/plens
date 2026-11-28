//! MIDI 检查、导入与导出命令。

use std::path::{Path, PathBuf};

use tauri::AppHandle;

use crate::midi::{self, MidiExportOutcome, MidiImportResult, MidiPreview};
use crate::project_file::ProjectFile;
use crate::{AppError, AppResult};

fn internal_join_error(error: impl std::fmt::Display) -> AppError {
    AppError::Internal(format!("MIDI 任务执行失败：{error}"))
}

#[tauri::command]
pub async fn inspect_midi_file(path: String) -> AppResult<MidiPreview> {
    tauri::async_runtime::spawn_blocking(move || midi::inspect_file(Path::new(&path)))
        .await
        .map_err(internal_join_error)?
}

#[tauri::command]
pub async fn import_midi_file(
    app: AppHandle,
    path: String,
    selected_tracks: Vec<usize>,
    target_ppq: Option<u16>,
    include_tempo: bool,
) -> AppResult<MidiImportResult> {
    let _ = app;
    let path_buf = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || {
        midi::import_file(&path_buf, &selected_tracks, target_ppq, include_tempo)
    })
    .await
    .map_err(internal_join_error)?
}

#[tauri::command]
pub async fn export_midi_file(
    app: AppHandle,
    path: String,
    project: ProjectFile,
) -> AppResult<MidiExportOutcome> {
    let _ = app;
    let path_buf = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || midi::export_file(&path_buf, &project))
        .await
        .map_err(internal_join_error)?
}
