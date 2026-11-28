//! PitchLens 的 Tauri 后端入口。
//!
//! 本阶段只提供统一的命令注册骨架，音频、分析与 MIDI 逻辑从阶段 2 开始落地。

mod analysis;
mod commands;
mod error;
mod midi;

pub use error::{AppError, AppResult};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::app_info])
        .run(tauri::generate_context!())
        .expect("PitchLens 启动失败");
}
