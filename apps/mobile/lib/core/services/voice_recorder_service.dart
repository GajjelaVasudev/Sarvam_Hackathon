import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';

import '../network/api_exception.dart';
import 'capture_api.dart';

/// Shared, reusable voice-recording + Saaras v4 transcription service.
///
/// Guarantees:
/// - Explicit user-initiated recording only (never listens in the background).
/// - Requests Android microphone permission properly and fails clearly when denied.
/// - Deletes every temporary audio file immediately after upload inside `finally`.
/// - Never stores raw audio or exposes API credentials in Flutter.
class VoiceRecorderService {
  VoiceRecorderService(this._captureApi);

  final CaptureApi _captureApi;
  final AudioRecorder _recorder = AudioRecorder();
  String? _currentPath;
  bool _isRecording = false;

  bool get isRecording => _isRecording;

  Future<void> startRecording() async {
    final permission = await Permission.microphone.request();
    if (!permission.isGranted) {
      throw const ApiException(
        code: 'MIC_PERMISSION_DENIED',
        message: 'Microphone permission is needed for voice input.',
      );
    }

    final dir = await getTemporaryDirectory();
    final path =
        '${dir.path}/unstuck_clip_${DateTime.now().microsecondsSinceEpoch}.wav';

    await _recorder.start(
      const RecordConfig(
        encoder: AudioEncoder.wav,
        sampleRate: 16000,
        numChannels: 1,
      ),
      path: path,
    );
    _currentPath = path;
    _isRecording = true;
  }

  /// Stops recording, uploads base64 audio to `POST /api/speech/transcribe`,
  /// deletes the temporary WAV file immediately, and returns the trimmed transcript.
  Future<({String transcript, String? languageCode})> stopAndTranscribe({
    String? languageCode,
  }) async {
    final recordedPath = await _recorder.stop() ?? _currentPath;
    _isRecording = false;
    _currentPath = null;

    if (recordedPath == null) {
      throw const ApiException(
        code: 'EMPTY_RECORDING',
        message: 'No audio was recorded. Please try again.',
      );
    }

    final file = File(recordedPath);
    try {
      if (!await file.exists()) {
        throw const ApiException(
          code: 'EMPTY_RECORDING',
          message: 'Recording could not be saved. Please try again.',
        );
      }

      final bytes = await file.readAsBytes();
      if (bytes.length < 1600) {
        throw const ApiException(
          code: 'EMPTY_RECORDING',
          message: 'Recording was too short. Speak for a moment and try again.',
        );
      }

      final base64Audio = base64Encode(bytes);
      final result = await _captureApi.transcribeAudio(
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        filename: 'voice_input.wav',
        languageCode: languageCode,
      );

      if (result.transcript.trim().isEmpty) {
        throw const ApiException(
          code: 'EMPTY_TRANSCRIPT',
          message: 'Could not catch any speech. Please try again or type instead.',
        );
      }
      return result;
    } finally {
      try {
        if (await file.exists()) await file.delete();
      } catch (_) {
        // Best-effort temp cleanup.
      }
    }
  }

  Future<void> cancel() async {
    final path = _currentPath;
    _isRecording = false;
    _currentPath = null;
    try {
      await _recorder.cancel();
    } catch (_) {}
    if (path != null) {
      try {
        final file = File(path);
        if (await file.exists()) await file.delete();
      } catch (_) {}
    }
  }

  void dispose() {
    cancel();
    _recorder.dispose();
  }
}
