/// Runtime configuration supplied via `--dart-define`.
/// Never store API keys, OAuth client secrets, or tokens in the mobile client.
abstract final class AppConfig {
  /// Base URL of the Unstuck backend server.
  /// Android emulator default reaches host machine localhost via `10.0.2.2`.
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );

  /// Generous timeouts to accommodate Render free-tier cold starts (30–60s)
  /// as well as voice transcription and Sarvam 105B generation calls.
  static const Duration connectTimeout = Duration(seconds: 35);
  static const Duration receiveTimeout = Duration(seconds: 65);
}
