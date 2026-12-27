import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Lightweight device-local preference storage.
/// Never stores API keys, OAuth secrets, or backend tokens.
class LocalPrefs {
  LocalPrefs(this._prefs);

  static const String keyThemeMode = 'unstuck_theme';
  static const String keyOnboardingCompleted = 'unstuck_onboarding_completed';
  static const String keyLanguageCode = 'unstuck_language_code';
  static const String keyGentleNudges = 'unstuck_gentle_nudges';
  static const String keyDisplayName = 'unstuck_display_name';
  static const String keyShortBio = 'unstuck_short_bio';
  static const String keyEducationInfo = 'unstuck_education_info';
  static const String keyAvatarPath = 'unstuck_avatar_path';
  static const String keyDefaultFocusMinutes = 'unstuck_default_focus_minutes';
  static const String keySpokenResponses = 'unstuck_spoken_responses';

  final SharedPreferences _prefs;

  static Future<LocalPrefs> create() async {
    final prefs = await SharedPreferences.getInstance();
    return LocalPrefs(prefs);
  }

  ThemeMode get themeMode {
    return switch (_prefs.getString(keyThemeMode)) {
      'dark' => ThemeMode.dark,
      'light' => ThemeMode.light,
      _ => ThemeMode.system,
    };
  }

  Future<void> setThemeMode(ThemeMode mode) {
    final value = switch (mode) {
      ThemeMode.dark => 'dark',
      ThemeMode.light => 'light',
      ThemeMode.system => 'system',
    };
    return _prefs.setString(keyThemeMode, value);
  }

  bool get onboardingCompleted =>
      _prefs.getBool(keyOnboardingCompleted) ?? false;

  Future<void> setOnboardingCompleted(bool value) =>
      _prefs.setBool(keyOnboardingCompleted, value);

  String get languageCode => _prefs.getString(keyLanguageCode) ?? 'en-IN';

  Future<void> setLanguageCode(String code) =>
      _prefs.setString(keyLanguageCode, code);

  bool get gentleNudgesEnabled => _prefs.getBool(keyGentleNudges) ?? true;

  Future<void> setGentleNudgesEnabled(bool value) =>
      _prefs.setBool(keyGentleNudges, value);

  String get displayName => _prefs.getString(keyDisplayName) ?? '';

  Future<void> setDisplayName(String value) =>
      _prefs.setString(keyDisplayName, value.trim());

  String get shortBio => _prefs.getString(keyShortBio) ?? '';

  Future<void> setShortBio(String value) =>
      _prefs.setString(keyShortBio, value.trim());

  String get educationInfo => _prefs.getString(keyEducationInfo) ?? '';

  Future<void> setEducationInfo(String value) =>
      _prefs.setString(keyEducationInfo, value.trim());

  String? get avatarPath => _prefs.getString(keyAvatarPath);

  Future<void> setAvatarPath(String? path) async {
    if (path == null || path.trim().isEmpty) {
      await _prefs.remove(keyAvatarPath);
    } else {
      await _prefs.setString(keyAvatarPath, path.trim());
    }
  }

  int get defaultFocusMinutes =>
      _prefs.getInt(keyDefaultFocusMinutes) ?? 25;

  Future<void> setDefaultFocusMinutes(int minutes) =>
      _prefs.setInt(keyDefaultFocusMinutes, minutes);

  bool get spokenResponsesEnabled =>
      _prefs.getBool(keySpokenResponses) ?? true;

  Future<void> setSpokenResponsesEnabled(bool value) =>
      _prefs.setBool(keySpokenResponses, value);

  Future<void> clearLocalProfileData() async {
    await _prefs.remove(keyDisplayName);
    await _prefs.remove(keyShortBio);
    await _prefs.remove(keyEducationInfo);
    await _prefs.remove(keyAvatarPath);
  }
}
