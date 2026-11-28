//! PitchLens 的 Tauri 后端入口。
//!
//! 命令入口；音频解码/缓存、分析、MIDI 与编辑逻辑分模块实现。

mod analysis;
mod audio;
mod commands;
mod error;
mod midi;
mod project_file;

pub use error::{AppError, AppResult};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(audio::AudioCache::default())
        .manage(analysis::SpectrumCache::default())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::audio::hash_audio_file,
            commands::audio::decode_audio,
            commands::audio::stream_audio,
            commands::analysis::analyze_spectrum,
            commands::analysis::stream_spectrum,
            commands::project::save_project_bundle,
            commands::project::open_project_bundle,
            commands::midi::inspect_midi_file,
            commands::midi::import_midi_file,
            commands::midi::export_midi_file
        ])
        .run(tauri::generate_context!())
        .expect("PitchLens 启动失败");
}
