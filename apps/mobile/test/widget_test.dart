import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unstuck_mobile/app/theme/unstuck_colors.dart';
import 'package:unstuck_mobile/app/theme/unstuck_spacing.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/widgets/glass_surface.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_bottom_dock.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_button.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_canvas.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_input.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_overlays.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_wordmark.dart';

Widget _wrap(Widget child, {ThemeData? theme}) {
  return MaterialApp(
    theme: theme ?? UnstuckTheme.light(),
    home: Scaffold(body: child),
  );
}

void main() {
  testWidgets('UnstuckWordmark renders unstuck text', (tester) async {
    await tester.pumpWidget(_wrap(const UnstuckWordmark()));
    expect(find.text('unstuck'), findsOneWidget);
  });

  testWidgets('UnstuckCanvas renders child in light and dark modes',
      (tester) async {
    await tester.pumpWidget(
      _wrap(const UnstuckCanvas(child: Text('Canvas body'))),
    );
    expect(find.text('Canvas body'), findsOneWidget);

    await tester.pumpWidget(
      _wrap(
        const UnstuckCanvas(child: Text('Dark body')),
        theme: UnstuckTheme.dark(),
      ),
    );
    expect(find.text('Dark body'), findsOneWidget);
  });

  testWidgets('GlassSurface stays crisp without BackdropFilter by default',
      (tester) async {
    await tester.pumpWidget(
      _wrap(const GlassSurface(child: Text('Crisp card'))),
    );
    expect(find.text('Crisp card'), findsOneWidget);
    expect(find.byType(BackdropFilter), findsNothing);
  });

  testWidgets('GlassSurface isolates BackdropFilter when blurBackground is true',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        const GlassSurface(
          blurBackground: true,
          child: Text('Blurred bg card'),
        ),
      ),
    );
    expect(find.text('Blurred bg card'), findsOneWidget);
    expect(find.byType(BackdropFilter), findsOneWidget);
  });

  testWidgets('UnstuckButton triggers callback and uses approved colors',
      (tester) async {
    var tapped = false;
    await tester.pumpWidget(
      _wrap(
        Column(
          children: <Widget>[
            UnstuckButton(
              label: 'Start Focus',
              fullWidth: true,
              onPressed: () => tapped = true,
            ),
            UnstuckButton(
              label: 'Secondary',
              compact: true,
              variant: UnstuckButtonVariant.secondary,
              onPressed: () {},
            ),
          ],
        ),
      ),
    );

    await tester.tap(find.text('Start Focus'));
    expect(tapped, isTrue);

    final primaryDecor = tester
        .widget<AnimatedContainer>(find.byType(AnimatedContainer).first)
        .decoration! as BoxDecoration;
    expect(primaryDecor.color, UnstuckColors.electricCyan);
    expect(primaryDecor.borderRadius, UnstuckRadii.fullRadius);

    final secondaryDecor = tester
        .widget<AnimatedContainer>(find.byType(AnimatedContainer).last)
        .decoration! as BoxDecoration;
    expect(secondaryDecor.color, UnstuckColors.deepSlate);
    expect(secondaryDecor.borderRadius, UnstuckRadii.mdRadius);
  });

  testWidgets('UnstuckButton ignores taps when loading or disabled',
      (tester) async {
    var tapped = false;
    await tester.pumpWidget(
      _wrap(
        Column(
          children: <Widget>[
            UnstuckButton(
              label: 'Loading...',
              isLoading: true,
              onPressed: () => tapped = true,
            ),
            const UnstuckButton(
              label: 'Disabled',
              onPressed: null,
            ),
          ],
        ),
      ),
    );

    await tester.tap(find.text('Loading...'));
    await tester.tap(find.text('Disabled'));
    expect(tapped, isFalse);
  });

  testWidgets('UnstuckInput displays hint and error helper text',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        const UnstuckInput(
          hintText: 'Task title',
          errorText: 'Please choose a future date',
        ),
      ),
    );
    expect(find.text('Task title'), findsOneWidget);
    expect(find.text('Please choose a future date'), findsOneWidget);
  });

  testWidgets('UnstuckBottomDock renders 5 actions and uses 14px blur',
      (tester) async {
    UnstuckDockTab? selected;
    var captured = false;

    await tester.pumpWidget(
      _wrap(
        UnstuckBottomDock(
          activeTab: UnstuckDockTab.home,
          onTabSelected: (tab) => selected = tab,
          onCapturePressed: () => captured = true,
        ),
      ),
    );

    expect(UnstuckSpacing.dockBlurSigma, 14);
    expect(find.byType(BackdropFilter), findsOneWidget);
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Tasks'), findsOneWidget);
    expect(find.text('Focus'), findsOneWidget);
    expect(find.text('Profile'), findsOneWidget);

    await tester.tap(find.text('Tasks'));
    expect(selected, UnstuckDockTab.tasks);

    await tester.tap(find.byIcon(Icons.add_rounded));
    expect(captured, isTrue);
  });

  testWidgets('UnstuckOverlays dialog and toast variants work', (tester) async {
    await tester.pumpWidget(
      _wrap(
        Builder(
          builder: (context) => Column(
            children: <Widget>[
              UnstuckButton(
                label: 'Open Dialog',
                onPressed: () => UnstuckOverlays.showConfirmationDialog(
                  context,
                  eyebrow: 'Confirmation dialog',
                  title: 'Complete this session?',
                  message: 'Save your focus progress.',
                  cancelLabel: 'Keep going',
                  confirmLabel: 'Save & finish',
                ),
              ),
              const UnstuckToastBanner(
                message: 'Progress saved',
                variant: UnstuckToastVariant.success,
                actionLabel: 'Undo',
              ),
              const UnstuckToastBanner(
                message: 'Offline mode',
                variant: UnstuckToastVariant.offline,
              ),
              const UnstuckToastBanner(
                message: 'Transcription unavailable.',
                variant: UnstuckToastVariant.error,
                actionLabel: 'Retry',
              ),
            ],
          ),
        ),
      ),
    );

    expect(find.text('Progress saved'), findsOneWidget);
    expect(find.text('Offline mode'), findsOneWidget);
    expect(find.text('Transcription unavailable.'), findsOneWidget);

    await tester.tap(find.text('Open Dialog'));
    await tester.pumpAndSettle();
    expect(find.text('Complete this session?'), findsOneWidget);
    await tester.tap(find.text('Save & finish'));
    await tester.pumpAndSettle();
    expect(find.text('Complete this session?'), findsNothing);
  });
}
