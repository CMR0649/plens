//! Tauri command 注册入口。
//!
//! project / audio / analysis / midi 四个业务模块从阶段 2 起逐步实现。

pub mod analysis;
pub mod audio;
pub mod midi;
pub mod project;

use serde::Serialize;

use crate::AppResult;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: &'static str,
    pub version: &'static str,
    pub stage: u8,
}

/// 返回应用基础信息，同时作为 IPC 链路的连通性检查。
#[tauri::command]
pub fn app_info() -> AppResult<AppInfo> {
    Ok(AppInfo {
        name: "PitchLens",
        version: env!("CARGO_PKG_VERSION"),
        stage: 7,
    })
}
