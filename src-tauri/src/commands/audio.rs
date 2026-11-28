//! 音频文件哈希、解码与 PCM 传输命令。

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::audio::{self, AudioCache, AudioFileMeta, AudioInfo};
use crate::{AppError, AppResult};

fn internal_join_error(error: impl std::fmt::Display) -> AppError {
    AppError::Internal(format!("音频任务执行失败：{error}"))
}

#[tauri::command]
pub async fn hash_audio_file(path: String) -> AppResult<AudioFileMeta> {
    let path_buf = PathBuf::from(&path);
    audio::validate_extension(&path_buf)?;
    let name = audio::file_name(&path_buf);
    let size_bytes = std::fs::metadata(&path_buf)
        .map_err(|error| AppError::Audio(format!("无法读取音频文件信息：{error}")))?
        .len();
    let hash = tauri::async_runtime::spawn_blocking(move || audio::hash_file(Path::new(&path)))
        .await
        .map_err(internal_join_error)??;

    Ok(AudioFileMeta {
        hash,
        name,
        size_bytes,
    })
}

#[tauri::command]
pub async fn decode_audio(
    app: AppHandle,
    cache: State<'_, AudioCache>,
    path: String,
    hash: String,
) -> AppResult<AudioInfo> {
    let path_buf = PathBuf::from(&path);
    audio::validate_extension(&path_buf)?;
    let name = audio::file_name(&path_buf);

    if let Some(audio) = cache.get(&hash) {
        return Ok(audio.info(&hash, &name));
    }

    let cache = cache.inner().clone();
    let app = app.clone();
    let hash_for_task = hash.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let decoded = audio::decode_file(&path_buf, &hash_for_task, &app)?;
        let info = decoded.info(&hash_for_task, &name);
        cache.insert(hash_for_task, Arc::new(decoded));
        Ok(info)
    })
    .await
    .map_err(internal_join_error)?
}

#[tauri::command]
pub async fn stream_audio(
    app: AppHandle,
    cache: State<'_, AudioCache>,
    hash: String,
    on_chunk: Channel<InvokeResponseBody>,
) -> AppResult<()> {
    let audio = cache
        .get(&hash)
        .ok_or_else(|| AppError::Audio("音频尚未解码，无法读取 PCM 数据".to_string()))?;
    let app = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        audio::stream_chunks(&audio, &hash, &app, on_chunk)
    })
    .await
    .map_err(internal_join_error)?
}
