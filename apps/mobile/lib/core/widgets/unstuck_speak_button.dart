import 'dart:convert';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_typography.dart';
import '../network/api_exception.dart';
import '../services/capture_api.dart';

/// Reusable, on-demand Bulbul v3 spoken response button.
///
/// Guarantees:
/// - Never auto-plays on navigation or widget rebuilds.
/// - Respects the persisted `spokenResponsesEnabled` preference strictly.
/// - Provides clear Play, Loading, Stop, and Error states.
/// - Text remains visible at all times.
class UnstuckSpeakButton extends StatefulWidget {
  const UnstuckSpeakButton({
    super.key,
    required this.captureApi,
    required this.text,
    required this.enabled,
    this.languageCode,
    this.label = 'Listen',
  });

  final CaptureApi? captureApi;
  final String text;
  final bool enabled;
  final String? languageCode;
  final String label;

  @override
  State<UnstuckSpeakButton> createState() => _UnstuckSpeakButtonState();
}

class _UnstuckSpeakButtonState extends State<UnstuckSpeakButton> {
  final AudioPlayer _player = AudioPlayer();
  bool _loading = false;
  bool _playing = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _player.onPlayerComplete.listen((_) {
      if (mounted) setState(() => _playing = false);
    });
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    final api = widget.captureApi;
    if (!widget.enabled || api == null || _loading) return;

    if (_playing) {
      await _player.stop();
      if (mounted) setState(() => _playing = false);
      return;
    }

    final cleanText = widget.text.trim();
    if (cleanText.isEmpty) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final response = await api.synthesizeSpeech(
        text: cleanText,
        languageCode: widget.languageCode,
      );
      if (!mounted) return;

      final bytes = base64Decode(response.audioBase64);
      await _player.play(BytesSource(bytes, mimeType: response.mimeType));
      if (!mounted) return;
      setState(() {
        _loading = false;
        _playing = true;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _playing = false;
        _error = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _playing = false;
        _error = 'Audio playback unavailable right now.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled || widget.captureApi == null) {
      return const SizedBox.shrink();
    }

    final palette = UnstuckPalette.of(context);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        InkWell(
          onTap: _loading ? null : _toggle,
          borderRadius: BorderRadius.circular(20),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                if (_loading)
                  const SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: UnstuckColors.electricCyan,
                    ),
                  )
                else
                  Icon(
                    _playing ? Icons.stop_rounded : Icons.volume_up_outlined,
                    size: 16,
                    color: palette.accentText,
                  ),
                const SizedBox(width: 5),
                Text(
                  _playing
                      ? 'Stop'
                      : _loading
                          ? 'Loading…'
                          : widget.label,
                  style: UnstuckTypography.labelSm(color: palette.accentText),
                ),
              ],
            ),
          ),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(left: 6, top: 2),
            child: Text(
              _error!,
              style: UnstuckTypography.labelSm(color: palette.errorBorder),
            ),
          ),
      ],
    );
  }
}
