import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/capture_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/capture_api.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_input.dart';
import '../../core/widgets/unstuck_overlays.dart';
import '../../core/widgets/unstuck_wordmark.dart';
import 'unstuck_orb.dart';

enum _CaptureMode { voice, text }

enum _VoiceStage { idle, listening, thinking, transcribed, speaking, error }

/// Screen 02 — Voice & Text Capture.
/// Source of truth: design/stitch/screens/02_voice_text_capture/
///
/// Integrates:
/// - GPU-native GLSL `UnstuckOrb`
/// - Saaras v4 STT (`POST /api/tasks/understand/voice`)
/// - Sarvam 105B task understanding (`POST /api/tasks/understand`)
/// - On-demand Bulbul v3 TTS (`POST /api/speech/synthesize`)
class CaptureScreen extends StatefulWidget {
  const CaptureScreen({
    super.key,
    required this.captureApi,
    required this.onClose,
    required this.onDraftReady,
    this.initialTextMode = false,
  });

  final CaptureApi captureApi;
  final VoidCallback onClose;
  final void Function(TaskDraftData draft, String? transcript) onDraftReady;
  final bool initialTextMode;

  @override
  State<CaptureScreen> createState() => _CaptureScreenState();
}

class _CaptureScreenState extends State<CaptureScreen> {
  final TextEditingController _textController = TextEditingController();
  final TextEditingController _transcriptController = TextEditingController();
  final AudioRecorder _recorder = AudioRecorder();
  final AudioPlayer _player = AudioPlayer();

  late _CaptureMode _mode =
      widget.initialTextMode ? _CaptureMode.text : _CaptureMode.voice;
  _VoiceStage _stage = _VoiceStage.idle;

  Timer? _recordTimer;
  Timer? _ampTimer;
  int _recordSeconds = 0;
  double _audioLevel = 0.0;
  String? _recordingPath;
  String? _errorMessage;
  TaskDraftData? _pendingDraft;
  String? _pendingLanguage;
  bool _synthesizing = false;

  static const int _maxRecordSeconds = 30;

  @override
  void initState() {
    super.initState();
    _player.onPlayerComplete.listen((_) {
      if (mounted && _stage == _VoiceStage.speaking) {
        setState(() {
          _stage = _VoiceStage.transcribed;
          _audioLevel = 0.0;
        });
      }
    });
  }

  @override
  void dispose() {
    _stopTimers();
    _textController.dispose();
    _transcriptController.dispose();
    _recorder.dispose();
    _player.dispose();
    super.dispose();
  }

  void _stopTimers() {
    _recordTimer?.cancel();
    _ampTimer?.cancel();
  }

  OrbState get _orbState => switch (_stage) {
        _VoiceStage.idle => OrbState.idle,
        _VoiceStage.listening => OrbState.listening,
        _VoiceStage.thinking => OrbState.thinking,
        _VoiceStage.transcribed => OrbState.idle,
        _VoiceStage.speaking => OrbState.speaking,
        _VoiceStage.error => OrbState.error,
      };

  String get _statusLabel => switch (_stage) {
        _VoiceStage.idle => 'Idle',
        _VoiceStage.listening => 'Listening',
        _VoiceStage.thinking => 'Thinking',
        _VoiceStage.transcribed => 'Ready',
        _VoiceStage.speaking => 'Speaking',
        _VoiceStage.error => 'Error',
      };

  Future<bool> _ensureMicPermission() async {
    var status = await Permission.microphone.status;
    if (status.isGranted) return true;

    if (!mounted) return false;
    final allow = await UnstuckOverlays.showBottomSheet<bool>(
      context,
      title: 'Allow mic',
      badge: 'Permission',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            'Unstuck uses your microphone only when you tap to record a task. Audio is transcribed by Saaras on the backend and never saved permanently.',
            style: UnstuckTypography.bodyMd(
              color: UnstuckPalette.of(context).textSecondary,
            ),
          ),
          const SizedBox(height: UnstuckSpacing.gutterLg),
          Row(
            children: <Widget>[
              Expanded(
                child: UnstuckButton(
                  label: 'Use text',
                  variant: UnstuckButtonVariant.subtle,
                  compact: true,
                  onPressed: () => Navigator.of(context).pop(false),
                ),
              ),
              const SizedBox(width: UnstuckSpacing.gutterSm),
              Expanded(
                child: UnstuckButton(
                  label: 'Enable mic',
                  compact: true,
                  onPressed: () => Navigator.of(context).pop(true),
                ),
              ),
            ],
          ),
        ],
      ),
    );

    if (allow != true) {
      if (mounted) setState(() => _mode = _CaptureMode.text);
      return false;
    }

    status = await Permission.microphone.request();
    if (status.isGranted) return true;

    if (status.isPermanentlyDenied && mounted) {
      UnstuckOverlays.showToast(
        context,
        message: 'Microphone blocked in Settings.',
        variant: UnstuckToastVariant.error,
        actionLabel: 'Open',
        onAction: openAppSettings,
      );
    } else if (mounted) {
      setState(() {
        _stage = _VoiceStage.error;
        _errorMessage = 'Microphone permission was denied. You can type instead.';
      });
    }
    return false;
  }

  Future<void> _startRecording() async {
    final granted = await _ensureMicPermission();
    if (!granted || !mounted) return;

    try {
      final dir = await getTemporaryDirectory();
      final path =
          '${dir.path}/unstuck_capture_${DateTime.now().millisecondsSinceEpoch}.m4a';

      await _recorder.start(
        const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 64000),
        path: path,
      );

      setState(() {
        _recordingPath = path;
        _recordSeconds = 0;
        _audioLevel = 0.15;
        _errorMessage = null;
        _pendingDraft = null;
        _stage = _VoiceStage.listening;
      });

      _recordTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted) return;
        setState(() => _recordSeconds += 1);
        if (_recordSeconds >= _maxRecordSeconds) {
          _stopAndProcessVoice();
        }
      });

      _ampTimer = Timer.periodic(const Duration(milliseconds: 120), (_) async {
        if (!mounted || _stage != _VoiceStage.listening) return;
        try {
          final amp = await _recorder.getAmplitude();
          // Normalize dBFS (-60..0) into [0.0..1.0]
          final normalized = ((amp.current + 50) / 45).clamp(0.05, 1.0);
          if (mounted) setState(() => _audioLevel = normalized);
        } catch (_) {
          // Ignore transient amplitude read failures
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _stage = _VoiceStage.error;
        _errorMessage = 'Could not start recording. Try typing your task instead.';
      });
    }
  }

  Future<void> _cancelRecording() async {
    _stopTimers();
    try {
      await _recorder.cancel();
    } catch (_) {}
    if (_recordingPath != null) {
      File(_recordingPath!).delete().ignore();
      _recordingPath = null;
    }
    if (!mounted) return;
    setState(() {
      _stage = _VoiceStage.idle;
      _audioLevel = 0.0;
      _recordSeconds = 0;
      _errorMessage = null;
    });
  }

  Future<void> _stopAndProcessVoice() async {
    _stopTimers();
    final elapsed = _recordSeconds;
    setState(() {
      _stage = _VoiceStage.thinking;
      _audioLevel = 0.0;
    });

    try {
      final path = await _recorder.stop() ?? _recordingPath;
      if (path == null) {
        throw const ApiException(
          code: 'EMPTY_AUDIO',
          message: 'No audio was captured. Please try again.',
        );
      }

      final file = File(path);
      final bytes = await file.readAsBytes();
      file.delete().ignore();
      _recordingPath = null;

      if (bytes.isEmpty) {
        throw const ApiException(
          code: 'EMPTY_AUDIO',
          message: 'Recording was empty. Please speak a little longer.',
        );
      }

      final base64Audio = base64Encode(bytes);
      final response = await widget.captureApi.understandVoice(
        audioBase64: base64Audio,
        mimeType: 'audio/mp4',
        filename: 'capture.m4a',
        durationSeconds: elapsed > 0 ? elapsed.toDouble() : null,
      );

      if (!mounted) return;
      _transcriptController.text = response.transcript ?? response.draft.title;
      setState(() {
        _pendingDraft = response.draft;
        _pendingLanguage = response.detectedLanguageCode;
        _stage = _VoiceStage.transcribed;
        _errorMessage = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _stage = _VoiceStage.error;
        _errorMessage = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _stage = _VoiceStage.error;
        _errorMessage = 'Transcription failed. Check your connection or type instead.';
      });
    }
  }

  Future<void> _submitText(String rawText) async {
    final text = rawText.trim();
    if (text.length < 3) {
      setState(() {
        _errorMessage = 'Write at least a few words about your task.';
      });
      return;
    }

    setState(() {
      _mode = _CaptureMode.voice;
      _stage = _VoiceStage.thinking;
      _errorMessage = null;
      _pendingDraft = null;
    });

    try {
      final response = await widget.captureApi.understandText(text: text);
      if (!mounted) return;
      _transcriptController.text = text;
      setState(() {
        _pendingDraft = response.draft;
        _stage = _VoiceStage.transcribed;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _stage = _VoiceStage.error;
        _errorMessage = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _stage = _VoiceStage.error;
        _errorMessage = 'Could not reach the backend to understand your task.';
      });
    }
  }

  /// On-demand Bulbul v3 playback for the suggested first step.
  Future<void> _speakFirstStep() async {
    final draft = _pendingDraft;
    final text = draft?.firstAction?.trim().isNotEmpty == true
        ? draft!.firstAction!.trim()
        : draft?.title.trim();
    if (text == null || text.isEmpty || _synthesizing) return;

    setState(() => _synthesizing = true);
    try {
      final audio = await widget.captureApi.synthesizeSpeech(
        text: text,
        languageCode: _pendingLanguage,
      );
      if (audio.audioBase64.isEmpty) {
        throw const ApiException(
          code: 'EMPTY_TTS',
          message: 'Voice response was empty.',
        );
      }

      final bytes = base64Decode(audio.audioBase64);
      final dir = await getTemporaryDirectory();
      final ext = audio.mimeType.contains('mp3') ? 'mp3' : 'wav';
      final file = File('${dir.path}/unstuck_tts.$ext');
      await file.writeAsBytes(bytes, flush: true);

      if (!mounted) return;
      setState(() {
        _stage = _VoiceStage.speaking;
        _audioLevel = 0.55;
        _synthesizing = false;
      });
      await _player.play(DeviceFileSource(file.path));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _synthesizing = false);
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _synthesizing = false);
      UnstuckOverlays.showToast(
        context,
        message: 'Could not play voice response.',
        variant: UnstuckToastVariant.error,
      );
    }
  }

  Future<void> _proceedToReview() async {
    final editedTranscript = _transcriptController.text.trim();
    final draft = _pendingDraft;
    if (draft == null) return;

    // If user edited the transcript substantially, re-run understanding cleanly
    if (_mode == _CaptureMode.voice &&
        editedTranscript.isNotEmpty &&
        editedTranscript != (draft.description ?? draft.title)) {
      widget.onDraftReady(draft, editedTranscript);
      return;
    }

    widget.onDraftReady(draft, editedTranscript.isEmpty ? null : editedTranscript);
  }

  String _formatSeconds(int sec) {
    final m = (sec ~/ 60).toString().padLeft(2, '0');
    final s = (sec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);

    final showAurora =
        _stage == _VoiceStage.listening || _stage == _VoiceStage.speaking;

    return Scaffold(
      body: UnstuckCanvas(
        safeAreaBottom: true,
        child: Stack(
          children: <Widget>[
            // Canonical Stitch 02 wavy bottom aurora (active ONLY in Listening & Speaking)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 360,
              child: IgnorePointer(
                child: AnimatedOpacity(
                  opacity: showAurora ? 1.0 : 0.0,
                  duration: const Duration(milliseconds: 480),
                  curve: Curves.easeOutCubic,
                  child: _VoiceAuroraBackdrop(active: showAurora),
                ),
              ),
            ),
            Column(
          children: <Widget>[
            // Top bar: Back | unstuck. | Mic permission sheet
            Padding(
              padding: const EdgeInsets.fromLTRB(
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterMd,
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterSm,
              ),
              child: Row(
                children: <Widget>[
                  GlassSurface(
                    variant: GlassVariant.pill,
                    onTap: widget.onClose,
                    padding: const EdgeInsets.all(11),
                    child: Icon(
                      Icons.arrow_back_rounded,
                      size: 20,
                      color: palette.textPrimary,
                    ),
                  ),
                  const Spacer(),
                  const UnstuckWordmark(),
                  const Spacer(),
                  GlassSurface(
                    variant: GlassVariant.pill,
                    onTap: _ensureMicPermission,
                    padding: const EdgeInsets.all(11),
                    child: Icon(
                      Icons.more_vert_rounded,
                      size: 20,
                      color: palette.textPrimary,
                    ),
                  ),
                ],
              ),
            ),

            // Main stage
            Expanded(
              child: ListView(
                padding: const EdgeInsets.symmetric(
                  horizontal: UnstuckSpacing.pageMargin,
                  vertical: UnstuckSpacing.gutterSm,
                ),
                children: <Widget>[
                  if (_mode == _CaptureMode.voice) ...<Widget>[
                    // Status pill
                    Center(
                      child: GlassSurface(
                        variant: GlassVariant.pill,
                        padding: const EdgeInsets.symmetric(
                          horizontal: UnstuckSpacing.gutterMd,
                          vertical: 6,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: <Widget>[
                            Container(
                              width: 8,
                              height: 8,
                              decoration: BoxDecoration(
                                color: _stage == _VoiceStage.error
                                    ? UnstuckColors.mutedBlueGrey
                                    : UnstuckColors.electricCyan,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              _statusLabel,
                              style: UnstuckTypography.labelSm(
                                color: palette.textPrimary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: UnstuckSpacing.gutterMd),

                    // GLSL Orb
                    Center(
                      child: GestureDetector(
                        onTap: () {
                          if (_stage == _VoiceStage.idle ||
                              _stage == _VoiceStage.error) {
                            _startRecording();
                          } else if (_stage == _VoiceStage.listening) {
                            _stopAndProcessVoice();
                          }
                        },
                        child: UnstuckOrb(
                          state: _orbState,
                          size: 224,
                          audioLevel: _audioLevel,
                        ),
                      ),
                    ),
                    const SizedBox(height: UnstuckSpacing.gutterMd),

                    // Contextual heading & copy
                    Text(
                      switch (_stage) {
                        _VoiceStage.idle => "What's on your mind?",
                        _VoiceStage.listening => 'Listening...',
                        _VoiceStage.thinking => 'Finding your first step...',
                        _VoiceStage.transcribed => 'Review what I heard',
                        _VoiceStage.speaking => 'Playing your first step',
                        _VoiceStage.error => 'Could not capture that',
                      },
                      textAlign: TextAlign.center,
                      style: UnstuckTypography.displayLgMobile(
                        color: palette.textPrimary,
                      ),
                    ),
                    const SizedBox(height: UnstuckSpacing.gutterXs),
                    Text(
                      switch (_stage) {
                        _VoiceStage.idle =>
                          "Tap the mic to speak what's been holding you back.",
                        _VoiceStage.listening =>
                          '${_formatSeconds(_recordSeconds)} · Tap stop when ready',
                        _VoiceStage.thinking =>
                          'Transcribing and understanding with Sarvam AI.',
                        _VoiceStage.transcribed =>
                          'Edit the text below if needed, then review your plan.',
                        _VoiceStage.speaking =>
                          _pendingDraft?.firstAction ?? '',
                        _VoiceStage.error =>
                          _errorMessage ?? 'Please try again or switch to typing.',
                      },
                      textAlign: TextAlign.center,
                      style: UnstuckTypography.bodyMd(
                        color: palette.textSecondary,
                        tabular: true,
                      ),
                    ),

                    // Reviewable transcript + Bulbul TTS + Review CTA
                    if (_stage == _VoiceStage.transcribed ||
                        _stage == _VoiceStage.speaking) ...<Widget>[
                      const SizedBox(height: UnstuckSpacing.gutterLg),
                      UnstuckInput(
                        controller: _transcriptController,
                        hintText: 'Edit transcribed task...',
                        maxLines: 3,
                      ),
                      const SizedBox(height: UnstuckSpacing.gutterMd),
                      if (_pendingDraft?.firstAction?.isNotEmpty == true)
                        Align(
                          alignment: Alignment.center,
                          child: GlassSurface(
                            variant: GlassVariant.pill,
                            onTap: _speakFirstStep,
                            padding: const EdgeInsets.symmetric(
                              horizontal: UnstuckSpacing.gutterMd,
                              vertical: 8,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                Icon(
                                  _synthesizing
                                      ? Icons.hourglass_top_rounded
                                      : Icons.volume_up_outlined,
                                  size: 16,
                                  color: palette.accentText,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  _synthesizing
                                      ? 'Preparing voice...'
                                      : 'Hear first step',
                                  style: UnstuckTypography.labelSm(
                                    color: palette.textPrimary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      const SizedBox(height: UnstuckSpacing.gutterMd),
                      UnstuckButton(
                        label: 'Review my starting plan',
                        fullWidth: true,
                        leadingIcon: Icons.arrow_forward_rounded,
                        onPressed: _proceedToReview,
                      ),
                    ],

                    if (_stage == _VoiceStage.error) ...<Widget>[
                      const SizedBox(height: UnstuckSpacing.gutterLg),
                      UnstuckButton(
                        label: 'Try again',
                        fullWidth: true,
                        onPressed: () =>
                            setState(() => _stage = _VoiceStage.idle),
                      ),
                      const SizedBox(height: UnstuckSpacing.gutterSm),
                      UnstuckButton(
                        label: 'Type instead',
                        variant: UnstuckButtonVariant.secondary,
                        fullWidth: true,
                        minHeight: 46,
                        onPressed: () => setState(() {
                          _mode = _CaptureMode.text;
                          _stage = _VoiceStage.idle;
                        }),
                      ),
                    ],
                  ] else ...<Widget>[
                    // Text input fallback mode
                    const SizedBox(height: UnstuckSpacing.gutterXl),
                    Text(
                      "What's on your mind?",
                      style: UnstuckTypography.displayLgMobile(
                        color: palette.textPrimary,
                      ),
                    ),
                    const SizedBox(height: UnstuckSpacing.gutterXs),
                    Text(
                      'Write a sentence or two about what feels hard to start.',
                      style: UnstuckTypography.bodyMd(
                        color: palette.textSecondary,
                      ),
                    ),
                    const SizedBox(height: UnstuckSpacing.gutterLg),
                    UnstuckInput(
                      controller: _textController,
                      hintText:
                          'e.g. I need to finish my DBMS assignment by tomorrow...',
                      maxLines: 4,
                      errorText: _errorMessage,
                      onChanged: (_) {
                        if (_errorMessage != null) {
                          setState(() => _errorMessage = null);
                        }
                      },
                    ),
                    const SizedBox(height: UnstuckSpacing.gutterLg),
                    UnstuckButton(
                      label: 'Find my first step',
                      fullWidth: true,
                      leadingIcon: Icons.arrow_forward_rounded,
                      onPressed: () => _submitText(_textController.text),
                    ),
                  ],
                ],
              ),
            ),

            // Bottom voice control bar
            Padding(
              padding: const EdgeInsets.fromLTRB(
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterSm,
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterLg,
              ),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 360),
                  child: GlassSurface(
                    variant: GlassVariant.pill,
                    blurBackground: true,
                    padding: const EdgeInsets.all(6),
                    child: Row(
                      children: <Widget>[
                        // Type / Voice toggle
                        GestureDetector(
                          onTap: () {
                            if (_stage == _VoiceStage.listening) {
                              _cancelRecording();
                            }
                            setState(() {
                              _mode = _mode == _CaptureMode.voice
                                  ? _CaptureMode.text
                                  : _CaptureMode.voice;
                              _errorMessage = null;
                            });
                          },
                          child: AnimatedContainer(
                            duration: UnstuckMotion.stateChange,
                            curve: UnstuckMotion.stateChangeCurve,
                            height: 44,
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            decoration: BoxDecoration(
                              color: palette.surfaceInset,
                              borderRadius: UnstuckRadii.fullRadius,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                Icon(
                                  _mode == _CaptureMode.voice
                                      ? Icons.keyboard_outlined
                                      : Icons.mic_none_rounded,
                                  size: 18,
                                  color: palette.accentText,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  _mode == _CaptureMode.voice
                                      ? 'Type'
                                      : 'Voice',
                                  style: UnstuckTypography.labelMd(
                                    color: palette.textPrimary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const Spacer(),

                        // Center mic / stop button
                        GestureDetector(
                          onTap: () {
                            if (_mode == _CaptureMode.text) {
                              setState(() => _mode = _CaptureMode.voice);
                              return;
                            }
                            if (_stage == _VoiceStage.listening) {
                              _stopAndProcessVoice();
                            } else if (_stage != _VoiceStage.thinking) {
                              _startRecording();
                            }
                          },
                          child: Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              color: _stage == _VoiceStage.listening
                                  ? UnstuckColors.electricCyan
                                  : palette.surfaceInset,
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: UnstuckColors.electricCyan.withValues(
                                  alpha: 0.65,
                                ),
                              ),
                            ),
                            child: Icon(
                              _stage == _VoiceStage.listening
                                  ? Icons.stop_rounded
                                  : Icons.mic_none_rounded,
                              size: 22,
                              color: _stage == _VoiceStage.listening
                                  ? UnstuckColors.pureBlack
                                  : palette.accentText,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),

                        // Cancel / close button
                        GestureDetector(
                          onTap: () {
                            if (_stage == _VoiceStage.listening) {
                              _cancelRecording();
                            } else {
                              widget.onClose();
                            }
                          },
                          child: Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              color: palette.isDark
                                  ? const Color(0x33FFFFFF)
                                  : UnstuckColors.pureWhite,
                              shape: BoxShape.circle,
                            ),
                            child: Icon(
                              Icons.close_rounded,
                              size: 20,
                              color: palette.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
        ],
        ),
      ),
    );
  }
}

/// Canonical Stitch 02 bottom-to-half-screen wavy aurora lighting.
/// Uses subtle Electric Cyan (#00B4F0), Turquoise (#00E5C8), Ice Blue (#7ADBFD),
/// and a soft Violet counter-wave (#7C5CFF at low alpha) — strictly active
/// during Listening and Speaking states on Screen 02 only.
class _VoiceAuroraBackdrop extends StatefulWidget {
  const _VoiceAuroraBackdrop({required this.active});

  final bool active;

  @override
  State<_VoiceAuroraBackdrop> createState() => _VoiceAuroraBackdropState();
}

class _VoiceAuroraBackdropState extends State<_VoiceAuroraBackdrop>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 3400),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncAnimation();
  }

  @override
  void didUpdateWidget(covariant _VoiceAuroraBackdrop oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncAnimation();
  }

  void _syncAnimation() {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (widget.active && !reduceMotion) {
      if (!_controller.isAnimating) _controller.repeat(reverse: true);
    } else {
      _controller.stop();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, _) {
          final t = _controller.value;
          return CustomPaint(
            painter: _AuroraWavePainter(phase: t),
          );
        },
      ),
    );
  }
}

class _AuroraWavePainter extends CustomPainter {
  const _AuroraWavePainter({required this.phase});

  final double phase;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    // Base luminous bottom gradient
    final basePaint = Paint()
      ..shader = RadialGradient(
        center: const Alignment(0, 1.05),
        radius: 1.05,
        colors: <Color>[
          UnstuckColors.electricCyan.withValues(alpha: 0.48),
          const Color(0xFF00E5C8).withValues(alpha: 0.24),
          UnstuckColors.ribbonCyanSoft.withValues(alpha: 0.08),
          Colors.transparent,
        ],
      ).createShader(Offset.zero & size);
    canvas.drawRect(Offset.zero & size, basePaint);

    final shift1 = (phase - 0.5) * 32;
    final wave1 = Path()
      ..moveTo(-20, h * (0.62 + phase * 0.05))
      ..cubicTo(
        w * 0.25 + shift1,
        h * 0.36,
        w * 0.65 - shift1,
        h * 0.72,
        w + 20,
        h * 0.42,
      )
      ..lineTo(w + 20, h)
      ..lineTo(-20, h)
      ..close();

    canvas.drawPath(
      wave1,
      Paint()
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 24)
        ..shader = LinearGradient(
          begin: Alignment.bottomLeft,
          end: Alignment.topRight,
          colors: <Color>[
            UnstuckColors.electricCyan.withValues(alpha: 0.46),
            const Color(0xFF00E5C8).withValues(alpha: 0.32),
            UnstuckColors.ribbonCyanSoft.withValues(alpha: 0.12),
          ],
        ).createShader(Offset.zero & size),
    );

    final wave2 = Path()
      ..moveTo(-20, h * 0.48)
      ..cubicTo(
        w * 0.32 - shift1,
        h * 0.70,
        w * 0.68 + shift1,
        h * 0.34,
        w + 20,
        h * (0.56 - phase * 0.06),
      )
      ..lineTo(w + 20, h)
      ..lineTo(-20, h)
      ..close();

    canvas.drawPath(
      wave2,
      Paint()
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 28)
        ..shader = LinearGradient(
          begin: Alignment.bottomRight,
          end: Alignment.topLeft,
          colors: <Color>[
            const Color(0xFF7C5CFF).withValues(alpha: 0.26),
            UnstuckColors.electricCyan.withValues(alpha: 0.34),
            const Color(0xFF00E5C8).withValues(alpha: 0.14),
          ],
        ).createShader(Offset.zero & size),
    );
  }

  @override
  bool shouldRepaint(covariant _AuroraWavePainter oldDelegate) =>
      oldDelegate.phase != phase;
}
