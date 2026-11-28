//! 频谱分析与二进制矩阵传输命令。

use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

use crate::analysis::{self, SpectrumAnalysisResponse, SpectrumCache, SpectrumParams};
use crate::audio::AudioCache;
use crate::{AppError, AppResult};

fn internal_join_error(error: impl std::fmt::Display) -> AppError {
    AppError::Internal(format!("频谱任务执行失败：{error}"))
}

#[tauri::command]
pub async fn analyze_spectrum(
    app: AppHandle,
    audio_cache: State<'_, AudioCache>,
    spectrum_cache: State<'_, SpectrumCache>,
    hash: String,
    params: SpectrumParams,
) -> AppResult<SpectrumAnalysisResponse> {
    let audio = audio_cache
        .get(&hash)
        .ok_or_else(|| AppError::Analysis("音频尚未解码，无法分析频谱".to_string()))?;
    let cache = spectrum_cache.inner().clone();
    let app = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        analysis::analyze_with_cache(&app, &cache, &hash, &audio, &params)
    })
    .await
    .map_err(internal_join_error)?
}

#[tauri::command]
pub async fn stream_spectrum(
    app: AppHandle,
    spectrum_cache: State<'_, SpectrumCache>,
    hash: String,
    params: SpectrumParams,
    on_chunk: Channel<InvokeResponseBody>,
) -> AppResult<()> {
    let fingerprint = analysis::params_fingerprint(&params)?;
    let key = analysis::cache_key(&hash, &fingerprint);
    let data = spectrum_cache
        .get(&key)
        .ok_or_else(|| AppError::Analysis("频谱尚未分析，无法读取矩阵".to_string()))?;
    let app = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        analysis::stream_matrix(&data, &hash, &app, on_chunk)
    })
    .await
    .map_err(internal_join_error)?
}
