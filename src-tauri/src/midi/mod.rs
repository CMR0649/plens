//! SMF 导入 / 导出。
//!
//! 导入策略：每个 SMF track 严格按 track + channel 配对 note-on/off；
//! 跨 track 的 note-off 不配对，计入统计。打开 MIDI 时项目 PPQ 采用源 PPQ；
//! 追加导入时按当前工程 PPQ 比例四舍五入并报告最大 0.5 tick 误差。

use std::collections::{BTreeMap, HashMap};
use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

use midly::num::{u4, u7, u15, u24, u28};
use midly::{Format, Header, MetaMessage, MidiMessage, Smf, Timing, TrackEvent, TrackEventKind};
use serde::Serialize;

use crate::project_file::{
    ExportIssue, ProjectFile, TempoEventFile, validate_ppq, validate_time_signature,
};
use crate::{AppError, AppResult};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DroppedStat {
    pub kind: String,
    pub count: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelStat {
    pub channel: u8,
    pub notes: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MidiTrackPreview {
    pub source_index: usize,
    pub name: String,
    pub note_count: usize,
    pub channels: Vec<ChannelStat>,
    pub dropped: Vec<DroppedStat>,
    pub unmatched_off: usize,
    pub unmatched_on: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MidiPreview {
    pub name: String,
    pub format: u8,
    pub division: u16,
    pub tracks: Vec<MidiTrackPreview>,
    pub tempo_events: Vec<TempoEventFile>,
    pub dropped: Vec<DroppedStat>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedNote {
    pub midi: u8,
    pub start_tick: i64,
    pub duration_tick: i64,
    pub velocity: u8,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedTrack {
    pub name: String,
    pub notes: Vec<ImportedNote>,
    pub channels: Vec<ChannelStat>,
    pub dropped: Vec<DroppedStat>,
    pub unmatched_off: usize,
    pub unmatched_on: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MidiImportResult {
    pub name: String,
    pub source_ppq: u16,
    pub project_ppq: u16,
    pub tracks: Vec<ImportedTrack>,
    pub tempo_map: Vec<TempoEventFile>,
    pub dropped: Vec<DroppedStat>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MidiExportOutcome {
    pub saved: bool,
    pub path: Option<String>,
    pub issues: Vec<ExportIssue>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug)]
struct ParsedNote {
    midi: u8,
    start_tick: u64,
    end_tick: u64,
    velocity: u8,
}

#[derive(Clone, Debug, Default)]
struct ParsedTrack {
    name: Option<String>,
    notes: Vec<ParsedNote>,
    channels: BTreeMap<u8, usize>,
    dropped: BTreeMap<String, usize>,
    unmatched_off: usize,
    unmatched_on: usize,
}

#[derive(Clone, Debug)]
struct ParsedMidi {
    name: String,
    format: u8,
    division: u16,
    tracks: Vec<ParsedTrack>,
    tempo: Vec<(u64, u32)>,
    dropped: BTreeMap<String, usize>,
    warnings: Vec<String>,
}

fn add_dropped(map: &mut BTreeMap<String, usize>, label: &str) {
    *map.entry(label.to_string()).or_insert(0) += 1;
}

fn dropped_list(map: BTreeMap<String, usize>) -> Vec<DroppedStat> {
    map.into_iter()
        .map(|(kind, count)| DroppedStat { kind, count })
        .collect()
}

fn channel_stats(map: BTreeMap<u8, usize>) -> Vec<ChannelStat> {
    map.into_iter()
        .map(|(channel, notes)| ChannelStat { channel, notes })
        .collect()
}

fn midi_message_label(message: &MidiMessage) -> &'static str {
    match message {
        MidiMessage::NoteOff { .. } => "Note Off",
        MidiMessage::NoteOn { .. } => "Note On",
        MidiMessage::Aftertouch { .. } => "复音触后",
        MidiMessage::Controller { .. } => "控制变化",
        MidiMessage::ProgramChange { .. } => "程序变化",
        MidiMessage::ChannelAftertouch { .. } => "通道触后",
        MidiMessage::PitchBend { .. } => "弯音",
    }
}

fn meta_label(message: &MetaMessage<'_>) -> Option<&'static str> {
    match message {
        MetaMessage::TrackName(_) | MetaMessage::Tempo(_) | MetaMessage::EndOfTrack => None,
        MetaMessage::Text(_) => Some("文本"),
        MetaMessage::Copyright(_) => Some("版权"),
        MetaMessage::InstrumentName(_) => Some("乐器名"),
        MetaMessage::Lyric(_) => Some("歌词"),
        MetaMessage::Marker(_) => Some("Marker"),
        MetaMessage::CuePoint(_) => Some("Cue Point"),
        MetaMessage::ProgramName(_) => Some("程序名"),
        MetaMessage::DeviceName(_) => Some("设备名"),
        MetaMessage::MidiChannel(_) => Some("MIDI 通道"),
        MetaMessage::MidiPort(_) => Some("MIDI 端口"),
        MetaMessage::SmpteOffset(_) => Some("SMPTE Offset"),
        MetaMessage::TimeSignature(..) => Some("拍号"),
        MetaMessage::KeySignature(..) => Some("调号"),
        MetaMessage::SequencerSpecific(_) => Some("Sequencer Specific"),
        MetaMessage::Unknown(..) => Some("未知 Meta"),
        MetaMessage::TrackNumber(_) => Some("Track Number"),
    }
}

fn parse_midi(path: &Path) -> AppResult<ParsedMidi> {
    let bytes = std::fs::read(path)
        .map_err(|error| AppError::Midi(format!("无法读取 MIDI 文件：{error}")))?;
    let smf = Smf::parse(&bytes).map_err(|_| {
        AppError::Midi(
            "MIDI 文件无法解析；文件可能被截断、不是有效的 SMF，或包含异常事件".to_string(),
        )
    })?;

    let format = match smf.header.format {
        Format::SingleTrack => 0,
        Format::Parallel => 1,
        Format::Sequential => {
            return Err(AppError::Midi(
                "暂不支持 SMF format 2；请先转换为 format 0 或 1".to_string(),
            ));
        }
    };
    let division = match smf.header.timing {
        Timing::Metrical(ppq) => ppq.as_int(),
        Timing::Timecode(..) => {
            return Err(AppError::Midi(
                "暂不支持 SMPTE 时间制 MIDI；请转换为 PPQ 时间制".to_string(),
            ));
        }
    };
    if division == 0 {
        return Err(AppError::Midi("MIDI 文件 PPQ 为 0，无法导入".to_string()));
    }

    let mut tracks = Vec::with_capacity(smf.tracks.len());
    let mut all_dropped = BTreeMap::new();
    let mut tempo = Vec::new();
    let mut warnings = Vec::new();

    for (track_index, raw_track) in smf.tracks.iter().enumerate() {
        let mut track = ParsedTrack::default();
        let mut pending: HashMap<(u8, u8), Vec<(u64, u8)>> = HashMap::new();
        let mut absolute = 0u64;

        for event in raw_track {
            absolute = absolute.saturating_add(event.delta.as_int() as u64);

            match event.kind {
                TrackEventKind::Midi { channel, message } => {
                    let channel = channel.as_int();
                    match message {
                        MidiMessage::NoteOn { key, vel } if vel.as_int() > 0 => {
                            *track.channels.entry(channel).or_insert(0) += 1;
                            pending
                                .entry((channel, key.as_int()))
                                .or_default()
                                .push((absolute, vel.as_int()));
                        }
                        MidiMessage::NoteOn { key, vel: _ } | MidiMessage::NoteOff { key, .. } => {
                            let key = key.as_int();
                            let started = pending
                                .get_mut(&(channel, key))
                                .and_then(|stack| stack.pop());
                            if let Some((start, velocity)) = started {
                                track.notes.push(ParsedNote {
                                    midi: key,
                                    start_tick: start,
                                    end_tick: absolute,
                                    velocity,
                                });
                            } else {
                                track.unmatched_off += 1;
                            }
                        }
                        other => {
                            add_dropped(&mut track.dropped, midi_message_label(&other));
                        }
                    }
                }
                TrackEventKind::Meta(message) => match message {
                    MetaMessage::TrackName(name) if track.name.is_none() => {
                        track.name = Some(String::from_utf8_lossy(name).trim().to_string());
                    }
                    MetaMessage::Tempo(micros) => {
                        if micros.as_int() == 0 {
                            warnings.push(format!(
                                "轨道 {} 含 0 微秒/拍的非法 tempo，已忽略",
                                track_index + 1
                            ));
                        } else {
                            tempo.push((absolute, track_index as u32, micros.as_int()));
                        }
                    }
                    MetaMessage::EndOfTrack => {}
                    other => {
                        if let Some(label) = meta_label(&other) {
                            add_dropped(&mut track.dropped, label);
                        }
                    }
                },
                TrackEventKind::SysEx(_) => add_dropped(&mut track.dropped, "SysEx"),
                TrackEventKind::Escape(_) => add_dropped(&mut track.dropped, "Escape"),
            }
        }

        for ((_, _), stack) in pending {
            track.unmatched_on += stack.len();
        }

        let name = track
            .name
            .clone()
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| format!("Track {}", track_index + 1));
        track.name = Some(name);

        for (label, count) in &track.dropped {
            *all_dropped.entry(label.clone()).or_insert(0) += count;
        }
        tracks.push(track);
    }

    if tracks.is_empty() {
        return Err(AppError::Midi("MIDI 文件不包含任何 track".to_string()));
    }

    let name = path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("MIDI")
        .to_string();

    let mut tempo_sorted = tempo;
    tempo_sorted.sort_by_key(|(tick, order, _)| (*tick, *order));
    let mut tempo_map = BTreeMap::new();
    for (tick, _, micros) in tempo_sorted {
        tempo_map.insert(tick, micros);
    }
    if tempo_map.is_empty() {
        tempo_map.insert(0, 500_000);
    } else {
        // 第一个 tempo 之前按 SMF 默认 120 BPM。
        tempo_map.entry(0).or_insert(500_000);
    }

    Ok(ParsedMidi {
        name,
        format,
        division,
        tracks,
        tempo: tempo_map.into_iter().collect(),
        dropped: all_dropped,
        warnings,
    })
}

fn bpm_from_micros(micros: u32) -> f64 {
    60_000_000.0 / micros as f64
}

fn tempo_events(parsed: &ParsedMidi) -> Vec<TempoEventFile> {
    parsed
        .tempo
        .iter()
        .map(|(tick, micros)| TempoEventFile {
            tick: *tick as i64,
            bpm: bpm_from_micros(*micros),
        })
        .collect()
}

fn preview_from(parsed: ParsedMidi) -> MidiPreview {
    let tempo_events = tempo_events(&parsed);
    MidiPreview {
        name: parsed.name,
        format: parsed.format,
        division: parsed.division,
        tracks: parsed
            .tracks
            .iter()
            .enumerate()
            .map(|(index, track)| MidiTrackPreview {
                source_index: index,
                name: track.name.clone().unwrap_or_default(),
                note_count: track.notes.len(),
                channels: channel_stats(track.channels.clone()),
                dropped: dropped_list(track.dropped.clone()),
                unmatched_off: track.unmatched_off,
                unmatched_on: track.unmatched_on,
            })
            .collect(),
        tempo_events,
        dropped: dropped_list(parsed.dropped),
        warnings: parsed.warnings,
    }
}

fn scale_tick(tick: u64, source_ppq: u16, target_ppq: u16) -> i64 {
    ((tick as f64 * target_ppq as f64 / source_ppq as f64).round()) as i64
}

fn import_from(
    parsed: ParsedMidi,
    selected: &[usize],
    target_ppq: Option<u16>,
    include_tempo: bool,
) -> MidiImportResult {
    let source_ppq = parsed.division;
    let project_ppq = target_ppq.unwrap_or(source_ppq);
    let mut warnings = parsed.warnings.clone();
    let mut corrected_durations = 0usize;

    if project_ppq != source_ppq {
        warnings.push(format!(
            "源 PPQ {} 与目标 PPQ {} 不同；已按比例四舍五入换算，单 tick 最大误差 0.5",
            source_ppq, project_ppq
        ));
    }
    if !include_tempo && !parsed.tempo.is_empty() {
        warnings.push("追加导入保留当前工程 tempo map，已忽略源文件 tempo 事件".to_string());
    }

    let selected_set: std::collections::HashSet<usize> = selected.iter().copied().collect();
    let tempo_map = if include_tempo {
        tempo_events(&parsed)
    } else {
        Vec::new()
    };
    let tracks = parsed
        .tracks
        .into_iter()
        .enumerate()
        .filter(|(index, _)| selected_set.contains(index))
        .map(|(_, track)| {
            let mut notes = Vec::new();
            for note in track.notes {
                let start = scale_tick(note.start_tick, source_ppq, project_ppq);
                let end = scale_tick(note.end_tick, source_ppq, project_ppq);
                let duration = (end - start).max(1);
                if end <= start {
                    corrected_durations += 1;
                }
                notes.push(ImportedNote {
                    midi: note.midi,
                    start_tick: start.max(0),
                    duration_tick: duration,
                    velocity: note.velocity,
                });
            }
            notes.sort_by_key(|note| (note.start_tick, note.midi));
            ImportedTrack {
                name: track.name.unwrap_or_else(|| "Track".to_string()),
                notes,
                channels: channel_stats(track.channels),
                dropped: dropped_list(track.dropped),
                unmatched_off: track.unmatched_off,
                unmatched_on: track.unmatched_on,
            }
        })
        .collect();

    if corrected_durations > 0 {
        warnings.push(format!(
            "有 {corrected_durations} 个音符换算后时值为 0，已修正为 1 tick"
        ));
    }

    MidiImportResult {
        name: parsed.name,
        source_ppq,
        project_ppq,
        tracks,
        tempo_map,
        dropped: dropped_list(parsed.dropped),
        warnings,
    }
}

pub fn inspect(path: &Path) -> AppResult<MidiPreview> {
    Ok(preview_from(parse_midi(path)?))
}

pub fn import(
    path: &Path,
    selected: &[usize],
    target_ppq: Option<u16>,
    include_tempo: bool,
) -> AppResult<MidiImportResult> {
    let parsed = parse_midi(path)?;
    Ok(import_from(parsed, selected, target_ppq, include_tempo))
}

fn validate_project(project: &ProjectFile) -> Vec<ExportIssue> {
    let mut issues = Vec::new();

    if validate_ppq(project.ppq).is_err() {
        issues.push(ExportIssue {
            track_id: String::new(),
            track_name: String::new(),
            note_id: String::new(),
            field: "ppq".to_string(),
            message: format!("PPQ 超出范围：{}", project.ppq),
        });
    }
    if validate_time_signature(&project.time_signature).is_err() {
        issues.push(ExportIssue {
            track_id: String::new(),
            track_name: String::new(),
            note_id: String::new(),
            field: "timeSignature".to_string(),
            message: "拍号无效".to_string(),
        });
    }
    for event in &project.tempo_map {
        if event.tick < 0 || !event.bpm.is_finite() || !(20.0..=300.0).contains(&event.bpm) {
            issues.push(ExportIssue {
                track_id: String::new(),
                track_name: String::new(),
                note_id: String::new(),
                field: "tempoMap".to_string(),
                message: format!("tempo 事件无效：tick={}, bpm={}", event.tick, event.bpm),
            });
        }
    }

    for track in project.tracks.iter().filter(|track| track.kind == "midi") {
        for note in &track.notes {
            let mut push = |field: &str, message: String| {
                issues.push(ExportIssue {
                    track_id: track.id.clone(),
                    track_name: track.name.clone(),
                    note_id: note.id.clone(),
                    field: field.to_string(),
                    message,
                });
            };

            if !(0..=127).contains(&note.midi) {
                push("midi", format!("pitch 超出 0–127：{}", note.midi));
            }
            if note.start_tick < 0 {
                push("startTick", format!("起点为负数：{}", note.start_tick));
            }
            if note.duration_tick <= 0 {
                push("durationTick", "时值必须大于 0".to_string());
            }
            if !(1..=127).contains(&note.velocity) {
                push("velocity", format!("力度超出 1–127：{}", note.velocity));
            }
        }
    }

    issues
}

fn write_midi(path: &Path, project: &ProjectFile) -> AppResult<MidiExportOutcome> {
    let issues = validate_project(project);
    if !issues.is_empty() {
        return Ok(MidiExportOutcome {
            saved: false,
            path: None,
            issues,
            warnings: Vec::new(),
        });
    }

    let ppq = validate_ppq(project.ppq).map_err(AppError::Midi)?;
    let ppq = u15::try_from(ppq).ok_or_else(|| AppError::Midi("PPQ 超出 MIDI 范围".to_string()))?;
    let mut tracks: Vec<Vec<TrackEvent<'_>>> = Vec::new();
    let mut warnings = Vec::new();

    if project.tracks.iter().any(|track| track.kind == "audio") {
        warnings.push("音频轨未写入 MIDI 文件".to_string());
    }

    // Tempo track.
    let mut tempo_track = Vec::new();
    tempo_track.push(TrackEvent {
        delta: u28::from(0),
        kind: TrackEventKind::Meta(MetaMessage::TrackName(b"Tempo Map")),
    });
    let denominator_log2 = (project.time_signature.denominator as f64).log2();
    if denominator_log2.fract() == 0.0 {
        tempo_track.push(TrackEvent {
            delta: u28::from(0),
            kind: TrackEventKind::Meta(MetaMessage::TimeSignature(
                project.time_signature.numerator,
                denominator_log2 as u8,
                24,
                8,
            )),
        });
    }
    let mut last_tick = 0u64;
    for event in &project.tempo_map {
        let tick = event.tick.max(0) as u64;
        let delta = tick.saturating_sub(last_tick);
        last_tick = tick;
        let micros = (60_000_000.0 / event.bpm)
            .round()
            .clamp(1.0, 0xFFFFFF as f64) as u32;
        let value = u24::try_from(micros)
            .ok_or_else(|| AppError::Midi("tempo 超出 24 位范围".to_string()))?;
        tempo_track.push(TrackEvent {
            delta: u28::try_from(delta as u32)
                .ok_or_else(|| AppError::Midi("tempo tick 间距超出 MIDI 范围".to_string()))?,
            kind: TrackEventKind::Meta(MetaMessage::Tempo(value)),
        });
    }
    tempo_track.push(TrackEvent {
        delta: u28::from(0),
        kind: TrackEventKind::Meta(MetaMessage::EndOfTrack),
    });
    tracks.push(tempo_track);

    for track in project.tracks.iter().filter(|track| track.kind == "midi") {
        let mut events: Vec<(u64, u8, MidiMessage)> = Vec::new();
        for note in &track.notes {
            let start = note.start_tick.max(0) as u64;
            let end = start.saturating_add(note.duration_tick.max(1) as u64);
            let key = u7::try_from(note.midi as u8)
                .ok_or_else(|| AppError::Midi("音符 pitch 超出 MIDI 范围".to_string()))?;
            let velocity = u7::try_from(note.velocity as u8)
                .ok_or_else(|| AppError::Midi("力度超出 MIDI 范围".to_string()))?;
            events.push((start, 1, MidiMessage::NoteOn { key, vel: velocity }));
            events.push((
                end,
                0,
                MidiMessage::NoteOff {
                    key,
                    vel: u7::from(0),
                },
            ));
        }
        events.sort_by_key(|(tick, priority, _)| (*tick, *priority));

        let mut raw_track = vec![TrackEvent {
            delta: u28::from(0),
            kind: TrackEventKind::Meta(MetaMessage::TrackName(track.name.as_bytes())),
        }];
        let mut previous = 0u64;
        for (tick, _, message) in events {
            let delta = tick.saturating_sub(previous);
            previous = tick;
            raw_track.push(TrackEvent {
                delta: u28::try_from(delta as u32)
                    .ok_or_else(|| AppError::Midi("音符时间超出 MIDI 范围".to_string()))?,
                kind: TrackEventKind::Midi {
                    channel: u4::from(0u8),
                    message,
                },
            });
        }
        raw_track.push(TrackEvent {
            delta: u28::from(0),
            kind: TrackEventKind::Meta(MetaMessage::EndOfTrack),
        });
        tracks.push(raw_track);
    }

    let smf = Smf {
        header: Header::new(Format::Parallel, Timing::Metrical(ppq)),
        tracks,
    };
    let output = File::create(path)
        .map_err(|error| AppError::Midi(format!("无法创建 MIDI 文件：{error}")))?;
    smf.write_std(BufWriter::new(output))
        .map_err(|error| AppError::Midi(format!("写入 MIDI 文件失败：{error}")))?;

    Ok(MidiExportOutcome {
        saved: true,
        path: Some(path.to_string_lossy().to_string()),
        issues: Vec::new(),
        warnings,
    })
}

pub fn inspect_file(path: &Path) -> AppResult<MidiPreview> {
    inspect(path)
}

pub fn import_file(
    path: &Path,
    selected: &[usize],
    target_ppq: Option<u16>,
    include_tempo: bool,
) -> AppResult<MidiImportResult> {
    import(path, selected, target_ppq, include_tempo)
}

pub fn export_file(path: &Path, project: &ProjectFile) -> AppResult<MidiExportOutcome> {
    write_midi(path, project)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project_file::{NoteFile, TimeSignatureFile, TrackFile};
    use std::fs;
    use std::path::PathBuf;

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("pitchlens-midi-{}-{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_source(path: &Path) {
        let tempo_track = vec![
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::TrackName(b"Tempo")),
            },
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::Tempo(u24::from(500_000u32))),
            },
            TrackEvent {
                delta: u28::from(96u32),
                kind: TrackEventKind::Meta(MetaMessage::Tempo(u24::from(250_000u32))),
            },
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::EndOfTrack),
            },
        ];
        let note_track = vec![
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::TrackName(b"Lead")),
            },
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Midi {
                    channel: u4::from(0u8),
                    message: MidiMessage::NoteOn {
                        key: u7::from(60u8),
                        vel: u7::from(100u8),
                    },
                },
            },
            TrackEvent {
                delta: u28::from(96u32),
                kind: TrackEventKind::Midi {
                    channel: u4::from(0u8),
                    message: MidiMessage::NoteOff {
                        key: u7::from(60u8),
                        vel: u7::from(0u8),
                    },
                },
            },
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::EndOfTrack),
            },
        ];
        let smf = Smf {
            header: Header::new(Format::Parallel, Timing::Metrical(u15::from(96u16))),
            tracks: vec![tempo_track, note_track],
        };
        smf.save(path).unwrap();
    }

    fn project_from(result: &MidiImportResult) -> ProjectFile {
        ProjectFile {
            title: "Roundtrip".to_string(),
            ppq: result.project_ppq as i64,
            tempo_map: result.tempo_map.clone(),
            time_signature: TimeSignatureFile {
                numerator: 4,
                denominator: 4,
            },
            tracks: result
                .tracks
                .iter()
                .map(|track| TrackFile {
                    id: track.name.clone(),
                    name: track.name.clone(),
                    color: "var(--color-track-1)".to_string(),
                    kind: "midi".to_string(),
                    notes: track
                        .notes
                        .iter()
                        .enumerate()
                        .map(|(index, note)| NoteFile {
                            id: format!("n-{index}"),
                            midi: note.midi as i64,
                            start_tick: note.start_tick,
                            duration_tick: note.duration_tick,
                            velocity: note.velocity as i64,
                        })
                        .collect(),
                    audio: None,
                    offset_tick: None,
                    bound_track_id: None,
                    gain: 1.0,
                    pan: 0.0,
                    mute: false,
                    solo: false,
                })
                .collect(),
        }
    }

    #[test]
    fn imports_and_roundtrips_notes() {
        let dir = temp_dir("roundtrip");
        let source = dir.join("source.mid");
        write_source(&source);

        let first = import_file(&source, &[1], None, true).unwrap();
        assert_eq!(first.source_ppq, 96);
        assert_eq!(first.project_ppq, 96);
        assert_eq!(first.tracks.len(), 1);
        assert_eq!(first.tracks[0].notes.len(), 1);
        assert_eq!(first.tracks[0].notes[0].start_tick, 0);
        assert_eq!(first.tracks[0].notes[0].duration_tick, 96);
        assert_eq!(first.tempo_map.len(), 2);

        let project = project_from(&first);
        let exported = dir.join("exported.mid");
        let outcome = export_file(&exported, &project).unwrap();
        assert!(outcome.saved);

        let second = import_file(&exported, &[1], None, true).unwrap();
        let original = &first.tracks[0].notes[0];
        let roundtrip = &second.tracks[0].notes[0];
        assert_eq!(roundtrip, original);
        assert!((second.tempo_map[1].bpm - 240.0).abs() < 0.001);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn cross_track_note_off_is_not_paired() {
        let dir = temp_dir("cross-track");
        let path = dir.join("cross.mid");
        let track_a = vec![
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Midi {
                    channel: u4::from(0u8),
                    message: MidiMessage::NoteOn {
                        key: u7::from(60u8),
                        vel: u7::from(90u8),
                    },
                },
            },
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::EndOfTrack),
            },
        ];
        let track_b = vec![
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Midi {
                    channel: u4::from(0u8),
                    message: MidiMessage::NoteOff {
                        key: u7::from(60u8),
                        vel: u7::from(0u8),
                    },
                },
            },
            TrackEvent {
                delta: u28::from(0u32),
                kind: TrackEventKind::Meta(MetaMessage::EndOfTrack),
            },
        ];
        let smf = Smf {
            header: Header::new(Format::Parallel, Timing::Metrical(u15::from(480u16))),
            tracks: vec![track_a, track_b],
        };
        smf.save(&path).unwrap();
        let preview = inspect_file(&path).unwrap();
        assert_eq!(preview.tracks[0].unmatched_on, 1);
        assert_eq!(preview.tracks[1].unmatched_off, 1);
        assert_eq!(preview.tracks[0].note_count, 0);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    #[ignore]
    fn export_demo_for_external_tools() {
        let path = std::env::var("PITCHLENS_DEMO_MIDI").expect("PITCHLENS_DEMO_MIDI is required");
        let project = ProjectFile {
            title: "PitchLens Stage 5 Demo".to_string(),
            ppq: 480,
            tempo_map: vec![
                TempoEventFile {
                    tick: 0,
                    bpm: 120.0,
                },
                TempoEventFile {
                    tick: 1920,
                    bpm: 90.0,
                },
            ],
            time_signature: TimeSignatureFile {
                numerator: 4,
                denominator: 4,
            },
            tracks: vec![
                TrackFile {
                    id: "lead".to_string(),
                    name: "Lead".to_string(),
                    color: "var(--color-track-1)".to_string(),
                    kind: "midi".to_string(),
                    notes: vec![
                        NoteFile {
                            id: "n1".to_string(),
                            midi: 60,
                            start_tick: 0,
                            duration_tick: 480,
                            velocity: 100,
                        },
                        NoteFile {
                            id: "n2".to_string(),
                            midi: 64,
                            start_tick: 480,
                            duration_tick: 480,
                            velocity: 90,
                        },
                        NoteFile {
                            id: "n3".to_string(),
                            midi: 67,
                            start_tick: 960,
                            duration_tick: 960,
                            velocity: 110,
                        },
                        NoteFile {
                            id: "n4".to_string(),
                            midi: 72,
                            start_tick: 1920,
                            duration_tick: 960,
                            velocity: 100,
                        },
                    ],
                    audio: None,
                    offset_tick: None,
                    bound_track_id: None,
                    gain: 1.0,
                    pan: 0.0,
                    mute: false,
                    solo: false,
                },
                TrackFile {
                    id: "bass".to_string(),
                    name: "Bass".to_string(),
                    color: "var(--color-track-2)".to_string(),
                    kind: "midi".to_string(),
                    notes: vec![NoteFile {
                        id: "b1".to_string(),
                        midi: 36,
                        start_tick: 0,
                        duration_tick: 2880,
                        velocity: 80,
                    }],
                    audio: None,
                    offset_tick: None,
                    bound_track_id: None,
                    gain: 1.0,
                    pan: 0.0,
                    mute: false,
                    solo: false,
                },
            ],
        };
        let outcome = export_file(Path::new(&path), &project).unwrap();
        assert!(outcome.saved);
        eprintln!("wrote {path}");
    }

    #[test]
    fn rejects_malformed_and_invalid_export() {
        let dir = temp_dir("invalid");
        let bad = dir.join("bad.mid");
        fs::write(&bad, b"not a midi").unwrap();
        assert!(inspect_file(&bad).is_err());

        let project = ProjectFile {
            title: "Invalid".to_string(),
            ppq: 480,
            tempo_map: vec![TempoEventFile {
                tick: 0,
                bpm: 120.0,
            }],
            time_signature: TimeSignatureFile {
                numerator: 4,
                denominator: 4,
            },
            tracks: vec![TrackFile {
                id: "t".to_string(),
                name: "T".to_string(),
                color: "c".to_string(),
                kind: "midi".to_string(),
                notes: vec![NoteFile {
                    id: "n".to_string(),
                    midi: 60,
                    start_tick: 0,
                    duration_tick: 0,
                    velocity: 100,
                }],
                audio: None,
                offset_tick: None,
                bound_track_id: None,
                gain: 1.0,
                pan: 0.0,
                mute: false,
                solo: false,
            }],
        };
        let outcome = export_file(&dir.join("invalid.mid"), &project).unwrap();
        assert!(!outcome.saved);
        assert!(!outcome.issues.is_empty());
        let _ = fs::remove_dir_all(dir);
    }
}
