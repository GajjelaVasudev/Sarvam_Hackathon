import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_wordmark.dart';

/// Screen 09 — 3-step Onboarding Flow.
/// Source of truth: design/stitch/screens/09_onboarding_flow_1_3/
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({
    super.key,
    required this.onComplete,
  });

  final VoidCallback onComplete;

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  static const List<_OnboardingStepData> _steps = <_OnboardingStepData>[
    _OnboardingStepData(
      title: 'Too much on your mind?',
      description:
          "Tell Unstuck what's on your mind. Start with a voice note or a few words.",
    ),
    _OnboardingStepData(
      title: 'Find your first step.',
      description:
          "Understand what's holding you back and find one manageable way forward.",
    ),
    _OnboardingStepData(
      title: 'Make progress. Pick up anytime.',
      description:
          'Start small, track real progress and return without losing your place.',
    ),
  ];

  int _currentStep = 0;

  bool get _isFirst => _currentStep == 0;
  bool get _isLast => _currentStep == _steps.length - 1;

  void _goNext() {
    if (_isLast) {
      widget.onComplete();
    } else {
      setState(() => _currentStep += 1);
    }
  }

  void _goBack() {
    if (!_isFirst) {
      setState(() => _currentStep -= 1);
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final step = _steps[_currentStep];

    return Scaffold(
      body: UnstuckCanvas(
        safeAreaBottom: true,
        showRibbons: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.gutterMd,
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.gutterXl,
          ),
          child: Column(
            children: <Widget>[
              // Header: Wordmark + Skip
              Row(
                children: <Widget>[
                  const UnstuckWordmark(),
                  const Spacer(),
                  Semantics(
                    button: true,
                    label: 'Skip onboarding',
                    child: GestureDetector(
                      onTap: widget.onComplete,
                      behavior: HitTestBehavior.opaque,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: UnstuckSpacing.gutterSm,
                          vertical: UnstuckSpacing.gutterXs + 4,
                        ),
                        child: Text(
                          'Skip',
                          style: UnstuckTypography.labelMd(
                            color: palette.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),

              // Center stage + copy (scrollable for compact viewports)
              Expanded(
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    return SingleChildScrollView(
                      physics: const ClampingScrollPhysics(),
                      child: ConstrainedBox(
                        constraints: BoxConstraints(
                          minHeight: constraints.maxHeight,
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            const SizedBox(height: UnstuckSpacing.gutterLg),
                            // Isolated frosted glass stage card (crisp text on inner cards)
                            GlassSurface(
                              variant: GlassVariant.light,
                              blurBackground: true,
                              borderRadius: UnstuckRadii.xlRadius,
                              padding:
                                  const EdgeInsets.all(UnstuckSpacing.gutterLg),
                              child: ConstrainedBox(
                                constraints:
                                    const BoxConstraints(minHeight: 236),
                                child: Center(
                                  child: AnimatedSwitcher(
                                    duration: UnstuckMotion.surfaceEnter,
                                    switchInCurve:
                                        UnstuckMotion.surfaceEnterCurve,
                                    switchOutCurve:
                                        UnstuckMotion.surfaceExitCurve,
                                    child: KeyedSubtree(
                                      key: ValueKey<int>(_currentStep),
                                      child: _buildVisual(_currentStep),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: UnstuckSpacing.gutterXl),

                            // Step title & description
                            AnimatedSwitcher(
                              duration: UnstuckMotion.surfaceEnter,
                              child: Column(
                                key: ValueKey<int>(_currentStep),
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    step.title,
                                    style: UnstuckTypography.displayLgMobile(
                                      color: palette.textPrimary,
                                    ),
                                  ),
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterSm,
                                  ),
                                  Text(
                                    step.description,
                                    style: UnstuckTypography.bodyLg(
                                      color: palette.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: UnstuckSpacing.gutterLg),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),

              // Progress dots
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List<Widget>.generate(_steps.length, (index) {
                  final active = index == _currentStep;
                  return Semantics(
                    button: true,
                    selected: active,
                    label: 'Step ${index + 1}',
                    child: GestureDetector(
                      onTap: () => setState(() => _currentStep = index),
                      child: AnimatedContainer(
                        duration: UnstuckMotion.stateChange,
                        curve: UnstuckMotion.stateChangeCurve,
                        margin: const EdgeInsets.symmetric(
                          horizontal: UnstuckSpacing.gutterXs,
                        ),
                        width: active ? 24 : 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: active
                              ? UnstuckColors.electricCyan
                              : palette.borderSubtle,
                          borderRadius: UnstuckRadii.fullRadius,
                        ),
                      ),
                    ),
                  );
                }),
              ),
              const SizedBox(height: UnstuckSpacing.gutterLg),

              // Actions: Back (steps 2-3) + Next / Get Started
              if (_isFirst)
                UnstuckButton(
                  label: 'Next',
                  fullWidth: true,
                  leadingIcon: Icons.arrow_forward_rounded,
                  onPressed: _goNext,
                )
              else
                Row(
                  children: <Widget>[
                    UnstuckButton(
                      label: 'Back',
                      variant: UnstuckButtonVariant.secondary,
                      compact: true,
                      minHeight: 52,
                      onPressed: _goBack,
                    ),
                    const SizedBox(width: UnstuckSpacing.gutterMd),
                    Expanded(
                      child: UnstuckButton(
                        label: _isLast ? 'Get Started' : 'Next',
                        fullWidth: true,
                        leadingIcon: Icons.arrow_forward_rounded,
                        onPressed: _goNext,
                      ),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildVisual(int stepIndex) {
    return switch (stepIndex) {
      0 => const _Step1CaptureVisual(),
      1 => const _Step2FirstStepVisual(),
      _ => const _Step3ProgressVisual(),
    };
  }
}

class _OnboardingStepData {
  const _OnboardingStepData({
    required this.title,
    required this.description,
  });

  final String title;
  final String description;
}

class _Step1CaptureVisual extends StatelessWidget {
  const _Step1CaptureVisual();

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final innerCardBg =
        palette.isDark ? UnstuckColors.deepSlate : UnstuckColors.pureWhite;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        // Dark-slate voice input row
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
          decoration: BoxDecoration(
            color: UnstuckColors.deepSlate,
            borderRadius: UnstuckRadii.lgRadius,
            border: palette.isDark
                ? Border.all(color: const Color(0x26FFFFFF))
                : null,
          ),
          child: Row(
            children: <Widget>[
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: UnstuckColors.electricCyan.withValues(alpha: 0.20),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.mic_none_rounded,
                  size: 18,
                  color: UnstuckColors.electricCyan,
                ),
              ),
              const SizedBox(width: UnstuckSpacing.gutterMd),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      '"Need to finish OS Lab..."',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: UnstuckTypography.labelSm(
                        color: UnstuckColors.pureWhite,
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Row(
                      children: <Widget>[
                        _AnimatedWaveform(),
                        SizedBox(width: 8),
                        Text(
                          'Listening',
                          style: TextStyle(
                            fontSize: 12,
                            color: UnstuckColors.mutedBlueGrey,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: UnstuckSpacing.gutterSm),
        Icon(Icons.south_rounded, size: 18, color: palette.accentText),
        const SizedBox(height: UnstuckSpacing.gutterSm),
        // Recognized task card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
          decoration: BoxDecoration(
            color: innerCardBg,
            borderRadius: UnstuckRadii.lgRadius,
            border: Border.all(color: palette.borderSubtle),
          ),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      'Recognized task',
                      style: UnstuckTypography.labelSm(
                        color: palette.accentText,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Finish OS Lab record',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: UnstuckTypography.titleMd(
                        color: palette.textPrimary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: UnstuckSpacing.gutterSm),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: UnstuckSpacing.gutterSm + 2,
                  vertical: UnstuckSpacing.gutterXs,
                ),
                decoration: BoxDecoration(
                  color: palette.surfaceInset,
                  borderRadius: UnstuckRadii.fullRadius,
                ),
                child: Text(
                  'Voice',
                  style: UnstuckTypography.labelSm(
                    color: palette.isDark
                        ? UnstuckColors.pureWhite
                        : UnstuckColors.deepSlate,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Step2FirstStepVisual extends StatelessWidget {
  const _Step2FirstStepVisual();

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final innerCardBg =
        palette.isDark ? UnstuckColors.deepSlate : UnstuckColors.pureWhite;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        // Task + blocker card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
          decoration: BoxDecoration(
            color: innerCardBg,
            borderRadius: UnstuckRadii.lgRadius,
            border: Border.all(color: palette.borderSubtle),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      'Finish OS Lab record',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: UnstuckTypography.titleMd(
                        color: palette.textPrimary,
                      ),
                    ),
                  ),
                  Icon(
                    Icons.psychology_outlined,
                    size: 18,
                    color: palette.accentText,
                  ),
                ],
              ),
              const SizedBox(height: UnstuckSpacing.gutterXs + 2),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: UnstuckSpacing.gutterSm,
                  vertical: UnstuckSpacing.gutterXs,
                ),
                decoration: BoxDecoration(
                  color: palette.surfaceInset,
                  borderRadius: UnstuckRadii.mdRadius,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(
                      Icons.block_rounded,
                      size: 14,
                      color: palette.accentText,
                    ),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        'Blocker: Feels too big to start',
                        style: UnstuckTypography.labelSm(
                          color: palette.isDark
                              ? UnstuckColors.pureWhite
                              : UnstuckColors.deepSlate,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: UnstuckSpacing.gutterSm),
        Icon(Icons.south_rounded, size: 18, color: palette.accentText),
        const SizedBox(height: UnstuckSpacing.gutterSm),
        // Highlighted first step card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
          decoration: BoxDecoration(
            color: UnstuckColors.deepSlate,
            borderRadius: UnstuckRadii.lgRadius,
            border: palette.isDark
                ? Border.all(color: const Color(0x26FFFFFF))
                : null,
          ),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      'First small step',
                      style: UnstuckTypography.labelSm(
                        color: UnstuckColors.electricCyan,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '1. Open lab doc & write title',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: UnstuckTypography.labelLg(
                        color: UnstuckColors.pureWhite,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: UnstuckSpacing.gutterSm),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: UnstuckSpacing.gutterSm + 2,
                  vertical: UnstuckSpacing.gutterXs,
                ),
                decoration: BoxDecoration(
                  color: UnstuckColors.electricCyan.withValues(alpha: 0.20),
                  borderRadius: UnstuckRadii.fullRadius,
                ),
                child: Text(
                  '2 min',
                  style: UnstuckTypography.labelSm(
                    color: UnstuckColors.electricCyan,
                    tabular: true,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Step3ProgressVisual extends StatelessWidget {
  const _Step3ProgressVisual();

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final innerCardBg =
        palette.isDark ? UnstuckColors.deepSlate : UnstuckColors.pureWhite;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        // Active progress card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
          decoration: BoxDecoration(
            color: innerCardBg,
            borderRadius: UnstuckRadii.lgRadius,
            border: Border.all(color: palette.borderSubtle),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      'OS Lab Record',
                      style: UnstuckTypography.titleMd(
                        color: palette.textPrimary,
                      ),
                    ),
                  ),
                  Text(
                    '60%',
                    style: UnstuckTypography.labelMd(
                      color: palette.accentText,
                      tabular: true,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: UnstuckSpacing.gutterSm),
              ClipRRect(
                borderRadius: UnstuckRadii.fullRadius,
                child: Container(
                  height: 8,
                  width: double.infinity,
                  color: palette.surfaceInset,
                  alignment: Alignment.centerLeft,
                  child: TweenAnimationBuilder<double>(
                    tween: Tween<double>(begin: 0.18, end: 0.60),
                    duration: const Duration(milliseconds: 750),
                    curve: Curves.easeOutCubic,
                    builder: (context, value, _) {
                      return FractionallySizedBox(
                        widthFactor: value,
                        child: Container(
                          height: 8,
                          decoration: BoxDecoration(
                            color: UnstuckColors.electricCyan,
                            borderRadius: UnstuckRadii.fullRadius,
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
              const SizedBox(height: UnstuckSpacing.gutterSm),
              Row(
                children: <Widget>[
                  Text(
                    '2 of 3 steps complete',
                    style: UnstuckTypography.labelSm(
                      color: palette.textSecondary,
                      tabular: true,
                    ),
                  ),
                  const Spacer(),
                  Text(
                    'In progress',
                    style: UnstuckTypography.labelSm(
                      color: palette.accentText,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: UnstuckSpacing.gutterSm),
        // Saved restart point row
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(
            horizontal: UnstuckSpacing.gutterMd,
            vertical: UnstuckSpacing.gutterSm + 2,
          ),
          decoration: BoxDecoration(
            color: palette.surfaceInset,
            borderRadius: UnstuckRadii.lgRadius,
            border: Border.all(
              color: palette.borderSubtle.withValues(alpha: 0.7),
            ),
          ),
          child: Row(
            children: <Widget>[
              Icon(
                Icons.bookmark_added_outlined,
                size: 18,
                color: palette.accentText,
              ),
              const SizedBox(width: UnstuckSpacing.gutterSm),
              Expanded(
                child: Text(
                  'Saved spot · Resume at Step 3',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: UnstuckTypography.labelSm(
                    color: palette.isDark
                        ? UnstuckColors.pureWhite
                        : UnstuckColors.deepSlate,
                  ),
                ),
              ),
              Container(
                width: 8,
                height: 8,
                decoration: const BoxDecoration(
                  color: UnstuckColors.electricCyan,
                  shape: BoxShape.circle,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _AnimatedWaveform extends StatefulWidget {
  const _AnimatedWaveform();

  @override
  State<_AnimatedWaveform> createState() => _AnimatedWaveformState();
}

class _AnimatedWaveformState extends State<_AnimatedWaveform>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1150),
  );

  static const List<double> _baseHeights = <double>[8, 14, 10, 16, 8];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduceMotion) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: List<Widget>.generate(_baseHeights.length, (i) {
            final wave = 0.55 +
                0.45 *
                    ((_controller.value + (i * 0.18)) % 1.0 - 0.5).abs() *
                    2;
            return Container(
              width: 2.5,
              height: _baseHeights[i] * wave,
              margin: const EdgeInsets.only(right: 3),
              decoration: BoxDecoration(
                color: UnstuckColors.electricCyan,
                borderRadius: UnstuckRadii.fullRadius,
              ),
            );
          }),
        );
      },
    );
  }
}
