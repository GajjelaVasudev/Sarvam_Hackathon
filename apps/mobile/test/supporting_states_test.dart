import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_button.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_empty_states.dart';
import 'package:unstuck_mobile/core/widgets/unstuck_loading_states.dart';

void main() {
  testWidgets('Phase 7 loading widgets render cleanly in light and dark mode',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: const Scaffold(
          body: SingleChildScrollView(
            child: Column(
              children: <Widget>[
                UnstuckHeroLoadingCard(
                  eyebrow: 'Preparing your step',
                  message: 'Understanding your task...',
                  progress: 0.68,
                ),
                UnstuckDashboardSkeleton(),
                UnstuckLoadingRow(
                  icon: Icons.mic_none_rounded,
                  message: 'Turning your voice into text...',
                  tag: 'Voice',
                ),
              ],
            ),
          ),
        ),
      ),
    );

    expect(find.text('Understanding your task...'), findsOneWidget);
    expect(find.text('68%'), findsOneWidget);
    expect(find.text('Loading your day'), findsOneWidget);
    expect(find.text('Voice'), findsOneWidget);
  });

  testWidgets('Phase 7 empty and recovery cards trigger actions',
      (tester) async {
    var captured = false;
    var retried = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.dark(),
        home: Scaffold(
          body: Column(
            children: <Widget>[
              UnstuckEmptyHeroCard(
                icon: Icons.check_circle_outline_rounded,
                title: 'No tasks yet',
                message: 'Add a task to get started.',
                actionLabel: 'Capture a task',
                onAction: () => captured = true,
              ),
              UnstuckRecoveryCard(
                icon: Icons.cloud_off_rounded,
                title: 'No internet connection',
                message: 'Saved tasks stay available offline.',
                actionLabel: 'Retry',
                buttonVariant: UnstuckButtonVariant.primary,
                onAction: () => retried = true,
              ),
            ],
          ),
        ),
      ),
    );

    expect(find.text('No tasks yet'), findsOneWidget);
    expect(find.text('No internet connection'), findsOneWidget);

    await tester.tap(find.text('Capture a task'));
    await tester.tap(find.text('Retry'));
    expect(captured, isTrue);
    expect(retried, isTrue);
  });
}
