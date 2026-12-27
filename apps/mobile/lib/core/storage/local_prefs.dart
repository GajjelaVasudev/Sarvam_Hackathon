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
}
