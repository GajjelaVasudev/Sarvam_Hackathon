/// Typed API error matching the backend envelope `{ success: false, error: { code, message } }`.
class ApiException implements Exception {
  const ApiException({
    required this.code,
    required this.message,
    this.statusCode,
    this.details,
  });

  final String code;
  final String message;
  final int? statusCode;
  final Object? details;

  bool get isNetworkError =>
      code == 'NETWORK_ERROR' || code == 'CONNECTION_TIMEOUT';

  @override
  String toString() => 'ApiException($code, status=$statusCode): $message';
}
