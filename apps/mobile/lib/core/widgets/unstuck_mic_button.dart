import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../network/api_exception.dart';
import '../services/voice_recorder_service.dart';

/// Compact, calm inline microphone button shared across progress recording,
/// "I'm stuck" explanations, and next-step clarification prompts.
class UnstuckMicButton extends StatefulWidget {
  const UnstuckMicButton({
    super.key,
    required this.voiceService,
    required this.onTranscribed,
    required this.onError,
    this.languageCode,
    this.tooltip = 'Speak instead of typing',
  });

  final VoiceRecorderService? voiceService;
  final void Function(String transcript, String? languageCode) onTranscribed;
  final ValueChanged<String> onError;
  final String? languageCode;
  final String tooltip;

  @override
  State<UnstuckMicButton> createState() => _UnstuckMicButtonState();
}

class _UnstuckMicButtonState extends State<UnstuckMicButton> {
  bool _recording = false;
  bool _transcribing = false;

  Future<void> _toggle() async {
    final service = widget.voiceService;
    if (service == null || _transcribing) return;

    if (!_recording) {
      try {
        await service.startRecording();
        if (mounted) setState(() => _recording = true);
      } on ApiException catch (e) {
        if (mounted) widget.onError(e.message);
      } catch (_) {
        if (mounted) {
          widget.onError('Could not start recording. Check mic permission.');
        }
      }
      return;
    }

    setState(() {
      _recording = false;
      _transcribing = true;
    });

    try {
      final result = await service.stopAndTranscribe(
        languageCode: widget.languageCode,
      );
      if (!mounted) return;
      setState(() => _transcribing = false);
      widget.onTranscribed(result.transcript, result.languageCode);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _transcribing = false);
      widget.onError(e.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _transcribing = false);
      widget.onError('Could not transcribe audio. Please retry or type.');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.voiceService == null) {
      return const SizedBox.shrink();
    }

    final palette = UnstuckPalette.of(context);
    return Tooltip(
      message: _recording ? 'Tap to stop and transcribe' : widget.tooltip,
      child: InkWell(
        onTap: _transcribing ? null : _toggle,
        borderRadius: BorderRadius.circular(20),
        child: Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            color: _recording
                ? UnstuckColors.electricCyan.withValues(alpha: 0.22)
                : palette.surfaceInset,
            shape: BoxShape.circle,
            border: Border.all(
              color: _recording
                  ? UnstuckColors.electricCyan
                  : palette.borderSubtle,
            ),
          ),
          child: _transcribing
              ? const Padding(
                  padding: EdgeInsets.all(10),
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: UnstuckColors.electricCyan,
                  ),
                )
              : Icon(
                  _recording ? Icons.stop_rounded : Icons.mic_none_rounded,
                  size: 20,
                  color: _recording
                      ? UnstuckColors.electricCyan
                      : palette.textPrimary,
                ),
        ),
      ),
    );
  }
}
