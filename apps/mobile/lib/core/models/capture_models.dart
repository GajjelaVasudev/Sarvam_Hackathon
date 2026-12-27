import 'unstuck_models.dart';

/// Models matching backend Phase 4B/2 Sarvam contracts:
/// - `POST /api/tasks/understand`
/// - `POST /api/tasks/understand/voice`
/// - `POST /api/tasks/confirm`
/// - `POST /api/speech/synthesize`

class TaskDraftData {
  const TaskDraftData({
    required this.title,
    this.description,
    this.dueAt,
    this.estimatedMinutes,
    required this.priority,
    required this.blocker,
    this.firstAction,
    this.confidence,
    this.uncertainties = const <String>[],
  });

  final String title;
  final String? description;
  final String? dueAt;
  final int? estimatedMinutes;
  final TaskPriority priority;
  final String blocker;
  final String? firstAction;
  final double? confidence;
  final List<String> uncertainties;

  factory TaskDraftData.fromJson(Map<String, dynamic> json) {
    final rawUncertainties = json['uncertainties'];
    return TaskDraftData(
      title: (json['title'] as String?) ?? '',
      description: json['description'] as String?,
      dueAt: json['dueAt'] as String?,
      estimatedMinutes: (json['estimatedMinutes'] as num?)?.toInt(),
      priority: TaskPriorityX.fromApi(json['priority']),
      blocker: (json['blocker'] as String?) ?? 'OTHER',
      firstAction: json['firstAction'] as String?,
      confidence: (json['confidence'] as num?)?.toDouble(),
      uncertainties: rawUncertainties is List
          ? rawUncertainties.whereType<String>().toList(growable: false)
          : const <String>[],
    );
  }
}

class TaskUnderstandingResponse {
  const TaskUnderstandingResponse({
    required this.source,
    required this.draft,
    this.transcript,
    this.detectedLanguageCode,
  });

  final String source; // 'text' | 'voice'
  final TaskDraftData draft;
  final String? transcript;
  final String? detectedLanguageCode;

  factory TaskUnderstandingResponse.fromJson(Map<String, dynamic> json) {
    final transcription = json['transcription'];
    final draftMap = json['draft'];
    // Backend returns top-level `transcript` and `languageCode` (with nested
    // `transcription` kept as a backwards-compatible fallback).
    final topTranscript = json['transcript'] as String?;
    final topLanguage = json['languageCode'] as String?;
    return TaskUnderstandingResponse(
      source: (json['source'] as String?) ?? 'text',
      draft: TaskDraftData.fromJson(
        draftMap is Map<String, dynamic> ? draftMap : <String, dynamic>{},
      ),
      transcript: topTranscript ??
          (transcription is Map<String, dynamic>
              ? transcription['transcript'] as String?
              : null),
      detectedLanguageCode: topLanguage ??
          (transcription is Map<String, dynamic>
              ? transcription['languageCode'] as String?
              : null),
    );
  }
}

class SynthesizedAudioResponse {
  const SynthesizedAudioResponse({
    required this.audioBase64,
    required this.mimeType,
  });

  final String audioBase64;
  final String mimeType;

  factory SynthesizedAudioResponse.fromJson(Map<String, dynamic> json) {
    return SynthesizedAudioResponse(
      audioBase64: (json['audioBase64'] as String?) ??
          (json['audio'] as String?) ??
          '',
      mimeType: (json['mimeType'] as String?) ?? 'audio/wav',
    );
  }
}
