import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/integration_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/integrations_api.dart';
import '../../core/storage/local_prefs.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_input.dart';
import '../../core/widgets/unstuck_overlays.dart';

/// Screen 07 — Profile & Preferences.
/// Source of truth: design/stitch/screens/07_profile_preferences/
///
/// Connects directly to real Gmail & Google Calendar OAuth status, auth URL,
/// and disconnect endpoints. Never exposes tokens or client secrets in Flutter.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({
    super.key,
    required this.integrationsApi,
    required this.prefs,
    required this.isDark,
    required this.onToggleTheme,
    this.authUrlLauncher,
  });

  final IntegrationsApi integrationsApi;
  final LocalPrefs? prefs;
  final bool isDark;
  final VoidCallback onToggleTheme;

  /// Injectable launcher for deterministic widget testing of OAuth redirect handoff.
  final Future<bool> Function(Uri uri)? authUrlLauncher;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen>
    with WidgetsBindingObserver {
  ProfileSummaryData? _summary;
  bool _loading = true;
  bool _gmailBusy = false;
  bool _calendarBusy = false;
  bool _awaitingOAuthReturn = false;

  late String _displayName = widget.prefs?.displayName ?? '';
  late String _shortBio = widget.prefs?.shortBio ?? '';
  late String _educationInfo = widget.prefs?.educationInfo ?? '';
  late String? _avatarPath = widget.prefs?.avatarPath;
  late String _languageCode = widget.prefs?.languageCode ?? 'en-IN';
  late bool _gentleNudges = widget.prefs?.gentleNudgesEnabled ?? true;
  late bool _spokenResponses = widget.prefs?.spokenResponsesEnabled ?? true;
  late int _defaultMinutes = widget.prefs?.defaultFocusMinutes ?? 25;

  final ImagePicker _picker = ImagePicker();

  bool get _hasValidAvatar =>
      _avatarPath != null &&
      _avatarPath!.isNotEmpty &&
      File(_avatarPath!).existsSync();

  int get _profileCompletedFields {
    var count = 0;
    if (_displayName.trim().isNotEmpty) count++;
    if (_shortBio.trim().isNotEmpty) count++;
    if (_educationInfo.trim().isNotEmpty) count++;
    if (_hasValidAvatar) count++;
    if (_summary?.calendarStatus?.connected ?? false) count++;
    if (_summary?.gmailStatus?.connected ?? false) count++;
    return count;
  }

  Future<void> _manageAvatar() async {
    final action = await UnstuckOverlays.showBottomSheet<String>(
      context,
      title: 'Profile photo',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (_hasValidAvatar) ...<Widget>[
            Center(
              child: ClipOval(
                child: Image.file(
                  File(_avatarPath!),
                  width: 96,
                  height: 96,
                  fit: BoxFit.cover,
                ),
              ),
            ),
            const SizedBox(height: UnstuckSpacing.gutterMd),
          ],
          UnstuckButton(
            label: _hasValidAvatar ? 'Replace photo' : 'Choose from gallery',
            fullWidth: true,
            leadingIcon: Icons.photo_library_outlined,
            onPressed: () => Navigator.of(context).pop('pick'),
          ),
          if (_hasValidAvatar) ...<Widget>[
            const SizedBox(height: UnstuckSpacing.gutterSm),
            UnstuckButton(
              label: 'Remove photo',
              variant: UnstuckButtonVariant.secondary,
              fullWidth: true,
              onPressed: () => Navigator.of(context).pop('remove'),
            ),
          ],
        ],
      ),
    );

    if (action == null || !mounted) return;

    if (action == 'remove') {
      final oldPath = _avatarPath;
      await widget.prefs?.setAvatarPath(null);
      if (oldPath != null) {
        try {
          final f = File(oldPath);
          if (await f.exists()) await f.delete();
        } catch (_) {}
      }
      if (mounted) {
        setState(() => _avatarPath = null);
        UnstuckOverlays.showToast(context, message: 'Profile photo removed.');
      }
      return;
    }

    try {
      final picked = await _picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 512,
        maxHeight: 512,
        imageQuality: 82,
      );
      if (picked == null || !mounted) return;

      final docsDir = await getApplicationDocumentsDirectory();
      final ext = picked.path.contains('.')
          ? picked.path.split('.').last.toLowerCase()
          : 'jpg';
      final safeExt =
          const <String>{'jpg', 'jpeg', 'png', 'webp'}.contains(ext)
              ? ext
              : 'jpg';
      final destPath =
          '${docsDir.path}/unstuck_avatar_${DateTime.now().millisecondsSinceEpoch}.$safeExt';

      final oldPath = _avatarPath;
      await File(picked.path).copy(destPath);
      await widget.prefs?.setAvatarPath(destPath);
      if (oldPath != null && oldPath != destPath) {
        try {
          final oldFile = File(oldPath);
          if (await oldFile.exists()) await oldFile.delete();
        } catch (_) {}
      }

      if (mounted) {
        setState(() => _avatarPath = destPath);
        UnstuckOverlays.showToast(context, message: 'Profile photo updated.');
      }
    } catch (_) {
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: 'Could not select image. Check gallery permissions.',
        variant: UnstuckToastVariant.error,
      );
    }
  }

  static const List<({String code, String label})> _languages =
      <({String code, String label})>[
    (code: 'en-IN', label: 'English (India)'),
    (code: 'hi-IN', label: 'हिन्दी (Hindi)'),
    (code: 'te-IN', label: 'తెలుగు (Telugu)'),
    (code: 'ta-IN', label: 'தமிழ் (Tamil)'),
    (code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)'),
  ];

  String get _languageLabel {
    for (final lang in _languages) {
      if (lang.code == _languageCode) return lang.label;
    }
    return 'English (India)';
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _awaitingOAuthReturn) {
      _awaitingOAuthReturn = false;
      _load();
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final data = await widget.integrationsApi.fetchProfileSummary();
    if (!mounted) return;
    setState(() {
      _summary = data;
      _loading = false;
    });
  }

  Future<void> _launchOAuthUrl(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null || rawUrl.isEmpty) {
      throw const ApiException(
        code: 'INVALID_AUTH_URL',
        message: 'Backend did not return a valid OAuth URL.',
      );
    }
    _awaitingOAuthReturn = true;
    final launched = widget.authUrlLauncher != null
        ? await widget.authUrlLauncher!(uri)
        : await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched) {
      _awaitingOAuthReturn = false;
      throw const ApiException(
        code: 'BROWSER_ERROR',
        message: 'Could not open browser for Google sign-in.',
      );
    }
  }

  Future<void> _handleCalendarAction() async {
    if (_calendarBusy) return;
    final connected = _summary?.calendarStatus?.connected ?? false;

    if (connected) {
      final confirm = await UnstuckOverlays.showConfirmationDialog(
        context,
        eyebrow: 'Google Calendar',
        title: 'Disconnect Calendar?',
        message:
            'Unstuck will revoke its read-only access and stop syncing free slots until you reconnect.',
        cancelLabel: 'Keep connected',
        confirmLabel: 'Disconnect',
        icon: Icons.calendar_today_outlined,
      );
      if (!confirm || !mounted) return;

      setState(() => _calendarBusy = true);
      try {
        await widget.integrationsApi.disconnectCalendar();
        await _load();
        if (!mounted) return;
        UnstuckOverlays.showToast(context, message: 'Google Calendar disconnected.');
      } on ApiException catch (e) {
        if (!mounted) return;
        UnstuckOverlays.showToast(
          context,
          message: e.message,
          variant: UnstuckToastVariant.error,
        );
      } finally {
        if (mounted) setState(() => _calendarBusy = false);
      }
      return;
    }

    final proceed = await UnstuckOverlays.showConfirmationDialog(
      context,
      eyebrow: 'Read-only access',
      title: 'Connect Google Calendar',
      message:
          'Unstuck reads today’s events to find realistic free focus windows. It does not create, edit, or delete calendar events.',
      cancelLabel: 'Not now',
      confirmLabel: 'Continue',
      icon: Icons.calendar_today_outlined,
    );
    if (!proceed || !mounted) return;

    setState(() => _calendarBusy = true);
    try {
      final url = await widget.integrationsApi.getCalendarAuthUrl();
      await _launchOAuthUrl(url);
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: 'Finish sign-in in your browser, then return here.',
        variant: UnstuckToastVariant.offline,
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
      );
    } finally {
      if (mounted) setState(() => _calendarBusy = false);
    }
  }

  Future<void> _handleGmailAction() async {
    if (_gmailBusy) return;
    final connected = _summary?.gmailStatus?.connected ?? false;

    if (connected) {
      final confirm = await UnstuckOverlays.showConfirmationDialog(
        context,
        eyebrow: 'Gmail',
        title: 'Disconnect Gmail?',
        message:
            'Unstuck will revoke its Gmail access and remove stored encrypted tokens from the backend.',
        cancelLabel: 'Keep connected',
        confirmLabel: 'Disconnect',
        icon: Icons.mail_outline_rounded,
      );
      if (!confirm || !mounted) return;

      setState(() => _gmailBusy = true);
      try {
        await widget.integrationsApi.disconnectGmail();
        await _load();
        if (!mounted) return;
        UnstuckOverlays.showToast(context, message: 'Gmail disconnected.');
      } on ApiException catch (e) {
        if (!mounted) return;
        UnstuckOverlays.showToast(
          context,
          message: e.message,
          variant: UnstuckToastVariant.error,
        );
      } finally {
        if (mounted) setState(() => _gmailBusy = false);
      }
      return;
    }

    final proceed = await UnstuckOverlays.showConfirmationDialog(
      context,
      eyebrow: 'Minimum scopes',
      title: 'Connect Gmail',
      message:
          'Unstuck reads relevant emails and prepares drafts only when asked. It never sends emails without your explicit approval.',
      cancelLabel: 'Not now',
      confirmLabel: 'Continue',
      icon: Icons.mail_outline_rounded,
    );
    if (!proceed || !mounted) return;

    setState(() => _gmailBusy = true);
    try {
      final url = await widget.integrationsApi.getGmailAuthUrl();
      await _launchOAuthUrl(url);
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: 'Finish sign-in in your browser, then return here.',
        variant: UnstuckToastVariant.offline,
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
      );
    } finally {
      if (mounted) setState(() => _gmailBusy = false);
    }
  }

  Future<void> _editName() async {
    final result = await showModalBottomSheet<
        ({String name, String bio, String education})>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _EditProfileSheet(
        initialName: _displayName,
        initialBio: _shortBio,
        initialEducation: _educationInfo,
      ),
    );
    if (result == null || !mounted) return;
    await widget.prefs?.setDisplayName(result.name);
    await widget.prefs?.setShortBio(result.bio);
    await widget.prefs?.setEducationInfo(result.education);
    if (mounted) {
      setState(() {
        _displayName = result.name;
        _shortBio = result.bio;
        _educationInfo = result.education;
      });
    }
  }

  Future<void> _clearLocalProfile() async {
    final confirm = await UnstuckOverlays.showConfirmationDialog(
      context,
      eyebrow: 'Privacy',
      title: 'Clear local profile info?',
      message:
          'Removes your saved name, bio, and study info from this device. Your backend tasks and sessions are kept intact. Temporary voice recordings are always deleted immediately after transcription.',
      cancelLabel: 'Cancel',
      confirmLabel: 'Clear',
      icon: Icons.privacy_tip_outlined,
    );
    if (!confirm || !mounted) return;
    await widget.prefs?.clearLocalProfileData();
    if (!mounted) return;
    setState(() {
      _displayName = '';
      _shortBio = '';
      _educationInfo = '';
    });
    UnstuckOverlays.showToast(context, message: 'Local profile info cleared.');
  }

  Future<void> _pickLanguage() async {
    final chosen = await UnstuckOverlays.showBottomSheet<String>(
      context,
      title: 'Language',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          ..._languages.map((lang) {
            final active = lang.code == _languageCode;
            final palette = UnstuckPalette.of(context);
            return ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                lang.label,
                style: UnstuckTypography.bodyLg(color: palette.textPrimary),
              ),
              subtitle: Text(
                lang.code == 'en-IN'
                    ? 'Full UI & voice support'
                    : 'Voice & AI supported · Full UI translation pending',
                style: UnstuckTypography.labelSm(color: palette.textSecondary),
              ),
              trailing: active
                  ? const Icon(
                      Icons.check_rounded,
                      color: UnstuckColors.electricCyan,
                    )
                  : null,
              onTap: () => Navigator.of(context).pop(lang.code),
            );
          }),
        ],
      ),
    );
    if (chosen == null || !mounted) return;
    await widget.prefs?.setLanguageCode(chosen);
    if (mounted) setState(() => _languageCode = chosen);
  }

  Future<void> _pickFocusDuration() async {
    final chosen = await UnstuckOverlays.showBottomSheet<int>(
      context,
      title: 'Default focus session',
      child: Row(
        children: <int>[15, 25, 45].map((mins) {
          final active = mins == _defaultMinutes;
          return Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: UnstuckButton(
                label: '${mins}m',
                compact: true,
                variant: active
                    ? UnstuckButtonVariant.primary
                    : UnstuckButtonVariant.subtle,
                onPressed: () => Navigator.of(context).pop(mins),
              ),
            ),
          );
        }).toList(growable: false),
      ),
    );
    if (chosen == null || !mounted) return;
    await widget.prefs?.setDefaultFocusMinutes(chosen);
    if (mounted) setState(() => _defaultMinutes = chosen);
  }

  String _formatWeekly(int seconds) {
    if (seconds <= 0) return '0m';
    final mins = seconds ~/ 60;
    if (mins < 60) return '${mins}m';
    final h = mins ~/ 60;
    final m = mins % 60;
    return m == 0 ? '${h}h' : '${h}h ${m}m';
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final cal = _summary?.calendarStatus;
    final gmail = _summary?.gmailStatus;
    final connectedEmail = cal?.email ?? gmail?.email;
    final effectiveName =
        _displayName.isNotEmpty ? _displayName : 'Student';

    return UnstuckCanvas(
      child: RefreshIndicator(
        color: UnstuckColors.electricCyan,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.gutterMd,
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.dockedBottomClearance,
          ),
          children: <Widget>[
            // Header
            Row(
              children: <Widget>[
                Text(
                  'Profile',
                  style: UnstuckTypography.headlineLg(
                    color: palette.textPrimary,
                  ),
                ),
                const Spacer(),
                GlassSurface(
                  variant: GlassVariant.pill,
                  onTap: () => UnstuckOverlays.showToast(
                    context,
                    message:
                        'Multi-user sign-out is not enabled yet (single-user MVP).',
                    variant: UnstuckToastVariant.offline,
                  ),
                  padding: const EdgeInsets.all(11),
                  child: Icon(
                    Icons.logout_rounded,
                    size: 18,
                    color: palette.textPrimary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: UnstuckSpacing.gutterLg),

            // Hero Profile Card
            GlassSurface(
              variant: GlassVariant.light,
              padding: const EdgeInsets.all(UnstuckSpacing.gutterSm),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Stack(
                    clipBehavior: Clip.none,
                    children: <Widget>[
                      Container(
                        height: 84,
                        width: double.infinity,
                        decoration: BoxDecoration(
                          borderRadius: UnstuckRadii.lgRadius,
                          gradient: const LinearGradient(
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                            colors: <Color>[
                              Color(0xFF00B4F0),
                              Color(0xFF7ADBFD),
                              Color(0xFFEAF5FB),
                            ],
                          ),
                        ),
                      ),
                      Positioned(
                        left: 12,
                        bottom: -28,
                        child: GestureDetector(
                          onTap: _manageAvatar,
                          child: Container(
                            width: 64,
                            height: 64,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: UnstuckColors.deepSlate,
                              border: Border.all(
                                color: palette.isDark
                                    ? UnstuckColors.deepSlate
                                    : UnstuckColors.pureWhite,
                                width: 4,
                              ),
                            ),
                            child: _hasValidAvatar
                                ? ClipOval(
                                    child: Image.file(
                                      File(_avatarPath!),
                                      width: 56,
                                      height: 56,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, _, _) => const Icon(
                                        Icons.person_rounded,
                                        size: 32,
                                        color: UnstuckColors.electricCyan,
                                      ),
                                    ),
                                  )
                                : const Icon(
                                    Icons.person_rounded,
                                    size: 32,
                                    color: UnstuckColors.electricCyan,
                                  ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Align(
                          alignment: Alignment.centerRight,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: palette.surfaceInset,
                              borderRadius: UnstuckRadii.fullRadius,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                Container(
                                  width: 6,
                                  height: 6,
                                  decoration: const BoxDecoration(
                                    color: UnstuckColors.electricCyan,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                                const SizedBox(width: 5),
                                Text(
                                  'Profile $_profileCompletedFields/6',
                                  style: UnstuckTypography.labelSm(
                                    color: palette.accentText,
                                    tabular: true,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    effectiveName,
                                    style: UnstuckTypography.headlineMd(
                                      color: palette.textPrimary,
                                    ),
                                  ),
                                  if (connectedEmail != null) ...<Widget>[
                                    const SizedBox(height: 2),
                                    Text(
                                      connectedEmail,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: UnstuckTypography.bodyMd(
                                        color: palette.textSecondary,
                                      ),
                                    ),
                                  ],
                                  if (_educationInfo.isNotEmpty) ...<Widget>[
                                    const SizedBox(height: 2),
                                    Text(
                                      _educationInfo,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: UnstuckTypography.labelSm(
                                        color: palette.accentText,
                                      ),
                                    ),
                                  ],
                                  if (_shortBio.isNotEmpty) ...<Widget>[
                                    const SizedBox(height: 4),
                                    Text(
                                      _shortBio,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: UnstuckTypography.bodyMd(
                                        color: palette.textSecondary,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            GlassSurface(
                              variant: GlassVariant.pill,
                              onTap: _editName,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 8,
                              ),
                              child: Text(
                                'Edit',
                                style: UnstuckTypography.labelSm(
                                  color: palette.textPrimary,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: _StatTile(
                                icon: Icons.timer_outlined,
                                value: _loading
                                    ? '—'
                                    : _formatWeekly(
                                        _summary?.weeklyFocusSeconds ?? 0,
                                      ),
                                label: 'This week',
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _StatTile(
                                icon: Icons.check_circle_outline_rounded,
                                value: _loading
                                    ? '—'
                                    : '${_summary?.completedTasksCount ?? 0} tasks',
                                label: 'Completed',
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

            const SizedBox(height: UnstuckSpacing.gutterLg),
            Text(
              'Connections & rhythm',
              style: UnstuckTypography.labelMd(color: palette.textSecondary),
            ),
            const SizedBox(height: UnstuckSpacing.gutterSm),

            GlassSurface(
              variant: GlassVariant.light,
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: <Widget>[
                  _IntegrationRow(
                    icon: Icons.calendar_today_outlined,
                    title: 'Google Calendar',
                    subtitle: _summary?.calendarError != null
                        ? 'Unable to check status'
                        : (cal?.connected ?? false)
                            ? 'Read-only · Syncing free slots'
                            : 'Connect to view free windows',
                    connected: cal?.connected ?? false,
                    busy: _calendarBusy,
                    onTap: _handleCalendarAction,
                  ),
                  Divider(
                    color: palette.borderSubtle,
                    height: 1,
                    indent: 64,
                  ),
                  _IntegrationRow(
                    icon: Icons.mail_outline_rounded,
                    title: 'Gmail',
                    subtitle: _summary?.gmailError != null
                        ? 'Unable to check status'
                        : (gmail?.connected ?? false)
                            ? 'Authorized · Draft & approve'
                            : 'Connect for inbox context',
                    connected: gmail?.connected ?? false,
                    busy: _gmailBusy,
                    onTap: _handleGmailAction,
                  ),
                  Divider(
                    color: palette.borderSubtle,
                    height: 1,
                    indent: 64,
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: UnstuckSpacing.gutterLg,
                      vertical: UnstuckSpacing.gutterSm + 2,
                    ),
                    child: Row(
                      children: <Widget>[
                        _IconWell(icon: Icons.notifications_none_rounded),
                        const SizedBox(width: UnstuckSpacing.gutterMd),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                'Gentle nudges',
                                style: UnstuckTypography.titleMd(
                                  color: palette.textPrimary,
                                ),
                              ),
                              Text(
                                'Soft restart reminders',
                                style: UnstuckTypography.bodyMd(
                                  color: palette.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Switch(
                          value: _gentleNudges,
                          activeThumbColor: UnstuckColors.pureWhite,
                          activeTrackColor: UnstuckColors.electricCyan,
                          onChanged: (value) async {
                            setState(() => _gentleNudges = value);
                            await widget.prefs?.setGentleNudgesEnabled(value);
                          },
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: UnstuckSpacing.gutterLg),
            Text(
              'Preferences',
              style: UnstuckTypography.labelMd(color: palette.textSecondary),
            ),
            const SizedBox(height: UnstuckSpacing.gutterSm),

            GlassSurface(
              variant: GlassVariant.light,
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: <Widget>[
                  _PrefRow(
                    icon: widget.isDark
                        ? Icons.dark_mode_outlined
                        : Icons.light_mode_outlined,
                    title: 'Appearance',
                    subtitle: widget.isDark ? 'Dark mode' : 'Light mode',
                    onTap: widget.onToggleTheme,
                  ),
                  Divider(color: palette.borderSubtle, height: 1, indent: 64),
                  _PrefRow(
                    icon: Icons.translate_rounded,
                    title: 'Language',
                    subtitle: _languageLabel,
                    onTap: _pickLanguage,
                  ),
                  Divider(color: palette.borderSubtle, height: 1, indent: 64),
                  _PrefRow(
                    icon: Icons.schedule_rounded,
                    title: 'Default focus session',
                    subtitle: '$_defaultMinutes min',
                    onTap: _pickFocusDuration,
                  ),
                  Divider(color: palette.borderSubtle, height: 1, indent: 64),
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: UnstuckSpacing.gutterLg,
                      vertical: UnstuckSpacing.gutterSm + 2,
                    ),
                    child: Row(
                      children: <Widget>[
                        const _IconWell(icon: Icons.volume_up_outlined),
                        const SizedBox(width: UnstuckSpacing.gutterMd),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                'Spoken responses',
                                style: UnstuckTypography.titleMd(
                                  color: palette.textPrimary,
                                ),
                              ),
                              Text(
                                'Voice playback via Sarvam Bulbul',
                                style: UnstuckTypography.bodyMd(
                                  color: palette.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Switch(
                          value: _spokenResponses,
                          activeThumbColor: UnstuckColors.pureWhite,
                          activeTrackColor: UnstuckColors.electricCyan,
                          onChanged: (value) async {
                            setState(() => _spokenResponses = value);
                            await widget.prefs?.setSpokenResponsesEnabled(value);
                          },
                        ),
                      ],
                    ),
                  ),
                  Divider(color: palette.borderSubtle, height: 1, indent: 64),
                  _PrefRow(
                    icon: Icons.privacy_tip_outlined,
                    title: 'Privacy & voice data',
                    subtitle: 'Temp audio deleted after transcription · Clear local profile',
                    onTap: _clearLocalProfile,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({
    required this.icon,
    required this.value,
    required this.label,
  });

  final IconData icon;
  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Container(
      padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
      decoration: BoxDecoration(
        color: palette.surfaceInset.withValues(alpha: 0.55),
        borderRadius: UnstuckRadii.lgRadius,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(icon, size: 16, color: palette.accentText),
          const SizedBox(height: 6),
          Text(
            value,
            style: UnstuckTypography.titleLg(
              color: palette.textPrimary,
              tabular: true,
            ),
          ),
          Text(
            label,
            style: UnstuckTypography.labelSm(color: palette.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _IconWell extends StatelessWidget {
  const _IconWell({required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: palette.surfaceInset,
        borderRadius: UnstuckRadii.baseRadius,
      ),
      child: Icon(icon, size: 19, color: palette.accentText),
    );
  }
}

class _IntegrationRow extends StatelessWidget {
  const _IntegrationRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.connected,
    required this.busy,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final bool connected;
  final bool busy;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return InkWell(
      onTap: busy ? null : onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: UnstuckSpacing.gutterLg,
          vertical: UnstuckSpacing.gutterMd,
        ),
        child: Row(
          children: <Widget>[
            _IconWell(icon: icon),
            const SizedBox(width: UnstuckSpacing.gutterMd),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    title,
                    style: UnstuckTypography.titleMd(
                      color: palette.textPrimary,
                    ),
                  ),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: UnstuckTypography.bodyMd(
                      color: connected
                          ? palette.accentText
                          : palette.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: UnstuckSpacing.gutterSm),
            AnimatedContainer(
              duration: UnstuckMotion.stateChange,
              curve: UnstuckMotion.stateChangeCurve,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: connected
                    ? UnstuckColors.electricCyan.withValues(alpha: 0.18)
                    : UnstuckColors.deepSlate,
                borderRadius: UnstuckRadii.fullRadius,
                border: Border.all(
                  color: connected
                      ? UnstuckColors.electricCyan.withValues(alpha: 0.45)
                      : UnstuckColors.deepSlate,
                ),
              ),
              child: Text(
                busy ? '...' : (connected ? 'Connected' : 'Connect'),
                style: UnstuckTypography.labelSm(
                  color:
                      connected ? palette.accentText : UnstuckColors.pureWhite,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PrefRow extends StatelessWidget {
  const _PrefRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: UnstuckSpacing.gutterLg,
          vertical: UnstuckSpacing.gutterMd,
        ),
        child: Row(
          children: <Widget>[
            _IconWell(icon: icon),
            const SizedBox(width: UnstuckSpacing.gutterMd),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    title,
                    style: UnstuckTypography.titleMd(
                      color: palette.textPrimary,
                    ),
                  ),
                  Text(
                    subtitle,
                    style: UnstuckTypography.bodyMd(
                      color: palette.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: palette.textSecondary),
          ],
        ),
      ),
    );
  }
}

/// Safe modal sheet owning and disposing its TextEditingControllers inside
/// State.dispose() so modal exit animations never access disposed controllers.
class _EditProfileSheet extends StatefulWidget {
  const _EditProfileSheet({
    required this.initialName,
    required this.initialBio,
    required this.initialEducation,
  });

  final String initialName;
  final String initialBio;
  final String initialEducation;

  @override
  State<_EditProfileSheet> createState() => _EditProfileSheetState();
}

class _EditProfileSheetState extends State<_EditProfileSheet> {
  late final TextEditingController _nameController =
      TextEditingController(text: widget.initialName);
  late final TextEditingController _bioController =
      TextEditingController(text: widget.initialBio);
  late final TextEditingController _educationController =
      TextEditingController(text: widget.initialEducation);

  @override
  void dispose() {
    _nameController.dispose();
    _bioController.dispose();
    _educationController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.only(
        left: UnstuckSpacing.gutterMd,
        right: UnstuckSpacing.gutterMd,
        bottom: bottomInset + UnstuckSpacing.gutterMd,
      ),
      child: GlassSurface(
        variant: GlassVariant.light,
        blurBackground: true,
        padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                'Edit profile',
                style: UnstuckTypography.headlineMd(color: palette.textPrimary),
              ),
              const SizedBox(height: UnstuckSpacing.gutterMd),
              UnstuckInput(
                controller: _nameController,
                hintText: 'Display name',
              ),
              const SizedBox(height: UnstuckSpacing.gutterSm),
              UnstuckInput(
                controller: _educationController,
                hintText: 'Branch / year / college (optional)',
              ),
              const SizedBox(height: UnstuckSpacing.gutterSm),
              UnstuckInput(
                controller: _bioController,
                hintText: 'Short bio or study focus (optional)',
                maxLines: 2,
              ),
              const SizedBox(height: UnstuckSpacing.gutterLg),
              UnstuckButton(
                label: 'Save',
                fullWidth: true,
                onPressed: () => Navigator.of(context).pop((
                  name: _nameController.text.trim(),
                  bio: _bioController.text.trim(),
                  education: _educationController.text.trim(),
                )),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
