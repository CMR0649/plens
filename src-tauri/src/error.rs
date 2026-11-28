//! 统一的错误类型。
//!
//! 选型为 `thiserror`：这里需要可枚举、可区分错误码且能通过 IPC 序列化的错误；
//! `anyhow` 更适合应用内部携带上下文的动态错误，不直接满足 Tauri command 的
//! `Serialize` 要求。

use serde::ser::{Serialize, SerializeStruct, Serializer};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("功能尚未实现：{0}")]
    NotImplemented(&'static str),
    #[error("项目操作失败：{0}")]
    Project(String),
    #[error("音频处理失败：{0}")]
    Audio(String),
    #[error("频谱分析失败：{0}")]
    Analysis(String),
    #[error("MIDI 处理失败：{0}")]
    Midi(String),
    #[error("内部错误：{0}")]
    Internal(String),
}

impl AppError {
    /// 供前端识别的稳定错误码，不随展示文案变化。
    pub const fn code(&self) -> &'static str {
        match self {
            Self::NotImplemented(_) => "NOT_IMPLEMENTED",
            Self::Project(_) => "PROJECT_ERROR",
            Self::Audio(_) => "AUDIO_ERROR",
            Self::Analysis(_) => "ANALYSIS_ERROR",
            Self::Midi(_) => "MIDI_ERROR",
            Self::Internal(_) => "INTERNAL_ERROR",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let mut state = serializer.serialize_struct("AppError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;
