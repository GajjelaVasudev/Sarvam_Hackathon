import '../models/capture_models.dart';
import '../models/unstuck_models.dart';
import '../network/api_client.dart';

/// Thin typed wrapper over the verified Sarvam AI backend endpoints:
/// - `POST /api/tasks/understand` (Sarvam 105B)
/// - `POST /api/tasks/understand/voice` (Saaras v4 → Sarvam 105B)
/// - `POST /api/tasks/confirm` (idempotent SQLite save)
/// - `POST /api/speech/synthesize` (Bulbul v3 on-demand TTS)
class CaptureApi {
  CaptureApi(this._client);

  final ApiClient _client;

  Future<TaskUnderstandingResponse> understandText({
    required String text,
    String? timezone,
  }) {
    return _client.post<TaskUnderstandingResponse>(
      '/api/tasks/understand',
      body: <String, dynamic>{
        'text': text.trim(),
        if (timezone != null) 'timezone': timezone,
      },
      parser: (data) => TaskUnderstandingResponse.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<TaskUnderstandingResponse> understandVoice({
    required String audioBase64,
    required String mimeType,
    String filename = 'capture.m4a',
    double? durationSeconds,
    String? languageCode,
    String? timezone,
  }) {
    return _client.post<TaskUnderstandingResponse>(
      '/api/tasks/understand/voice',
      body: <String, dynamic>{
        'audioBase64': audioBase64,
        'mimeType': mimeType,
        'filename': filename,
        'mode': 'transcribe',
        if (durationSeconds != null) 'durationSeconds': durationSeconds,
        if (languageCode != null) 'languageCode': languageCode,
        if (timezone != null) 'timezone': timezone,
      },
      parser: (data) => TaskUnderstandingResponse.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<TaskItem> confirmTaskDraft({
    required String title,
    String? description,
    int? estimatedMinutes,
    required TaskPriority priority,
    String? dueAt,
    required String blocker,
    String? nextAction,
    required String idempotencyKey,
  }) {
    return _client.post<TaskItem>(
      '/api/tasks/confirm',
      body: <String, dynamic>{
        'title': title.trim(),
        if (description != null && description.trim().isNotEmpty)
          'description': description.trim(),
        if (estimatedMinutes != null) 'estimatedMinutes': estimatedMinutes,
        'priority': priority.apiValue,
        if (dueAt != null && dueAt.trim().isNotEmpty) 'dueAt': dueAt.trim(),
        'blocker': blocker,
        if (nextAction != null && nextAction.trim().isNotEmpty)
          'nextAction': nextAction.trim(),
        'idempotencyKey': idempotencyKey,
      },
      parser: (data) {
        if (data is Map<String, dynamic> &&
            data['task'] is Map<String, dynamic>) {
          return TaskItem.fromJson(data['task'] as Map<String, dynamic>);
        }
        return TaskItem.fromJson(
          data is Map<String, dynamic> ? data : <String, dynamic>{},
        );
      },
    );
  }

  /// Updates an existing task (`PATCH /api/tasks/:id`) instead of creating a duplicate.
  Future<TaskItem> updateTask({
    required String taskId,
    required String title,
    String? description,
    int? estimatedMinutes,
    required TaskPriority priority,
    String? dueAt,
    required String blocker,
    String? nextAction,
  }) {
    return _client.patch<TaskItem>(
      '/api/tasks/$taskId',
      body: <String, dynamic>{
        'title': title.trim(),
        'description':
            description != null && description.trim().isNotEmpty
                ? description.trim()
                : null,
        'estimatedMinutes': estimatedMinutes,
        'priority': priority.apiValue,
        'dueAt': dueAt != null && dueAt.trim().isNotEmpty ? dueAt.trim() : null,
        'blocker': blocker,
        'nextAction':
            nextAction != null && nextAction.trim().isNotEmpty
                ? nextAction.trim()
                : null,
      },
      parser: (data) => TaskItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  /// On-demand Saaras v4 transcription (`POST /api/speech/transcribe`).
  Future<({String transcript, String? languageCode})> transcribeAudio({
    required String audioBase64,
    required String mimeType,
    String filename = 'voice_input.wav',
    String? languageCode,
  }) {
    return _client.post<({String transcript, String? languageCode})>(
      '/api/speech/transcribe',
      body: <String, dynamic>{
        'audioBase64': audioBase64,
        'mimeType': mimeType,
        'filename': filename,
        'mode': 'transcribe',
        if (languageCode != null && languageCode.trim().isNotEmpty)
          'languageCode': languageCode.trim(),
      },
      parser: (data) {
        if (data is Map<String, dynamic>) {
          return (
            transcript: (data['transcript'] as String?) ?? '',
            languageCode: data['languageCode'] as String?,
          );
        }
        return (transcript: '', languageCode: null);
      },
    );
  }

  /// On-demand Bulbul v3 TTS synthesis (only called when user taps to hear).
  Future<SynthesizedAudioResponse> synthesizeSpeech({
    required String text,
    String? languageCode,
  }) {
    return _client.post<SynthesizedAudioResponse>(
      '/api/speech/synthesize',
      body: <String, dynamic>{
        'text': text.trim(),
        if (languageCode != null) 'languageCode': languageCode,
      },
      parser: (data) => SynthesizedAudioResponse.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }
}
