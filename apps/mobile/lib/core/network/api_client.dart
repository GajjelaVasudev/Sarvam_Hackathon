import 'package:dio/dio.dart';

import '../../app/config/app_config.dart';
import 'api_exception.dart';

/// Shared HTTP client configured from `AppConfig.apiBaseUrl` (`--dart-define=API_BASE_URL=...`).
/// Parses the backend's `{ success, data | error }` envelope and throws [ApiException].
class ApiClient {
  ApiClient({
    String? baseUrl,
    Dio? dio,
  }) : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: baseUrl ?? AppConfig.apiBaseUrl,
                connectTimeout: AppConfig.connectTimeout,
                receiveTimeout: AppConfig.receiveTimeout,
                headers: const <String, String>{
                  'Accept': 'application/json',
                  'Content-Type': 'application/json',
                },
              ),
            );

  final Dio _dio;

  String get baseUrl => _dio.options.baseUrl;

  Future<T> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    T Function(dynamic data)? parser,
  }) async {
    return _execute(
      () => _dio.get<dynamic>(path, queryParameters: queryParameters),
      parser: parser,
    );
  }

  Future<T> post<T>(
    String path, {
    Object? body,
    T Function(dynamic data)? parser,
  }) async {
    return _execute(
      () => _dio.post<dynamic>(path, data: body),
      parser: parser,
    );
  }

  Future<T> patch<T>(
    String path, {
    Object? body,
    T Function(dynamic data)? parser,
  }) async {
    return _execute(
      () => _dio.patch<dynamic>(path, data: body),
      parser: parser,
    );
  }

  /// Calls `GET /health` to verify backend reachability.
  Future<Map<String, dynamic>> checkHealth() {
    return get<Map<String, dynamic>>(
      '/health',
      parser: (data) =>
          data is Map<String, dynamic> ? data : <String, dynamic>{},
    );
  }

  Future<T> _execute<T>(
    Future<Response<dynamic>> Function() request, {
    T Function(dynamic data)? parser,
  }) async {
    try {
      final response = await request();
      final payload = response.data;

      if (payload is Map<String, dynamic>) {
        if (payload['success'] == false) {
          throw _fromErrorEnvelope(payload, response.statusCode);
        }
        final data =
            payload.containsKey('data') ? payload['data'] : payload;
        return parser != null ? parser(data) : data as T;
      }

      return parser != null ? parser(payload) : payload as T;
    } on ApiException {
      rethrow;
    } on DioException catch (e) {
      throw _mapDioException(e);
    }
  }

  ApiException _fromErrorEnvelope(
    Map<String, dynamic> payload,
    int? statusCode,
  ) {
    final err = payload['error'];
    if (err is Map<String, dynamic>) {
      return ApiException(
        code: (err['code'] as String?) ?? 'API_ERROR',
        message: (err['message'] as String?) ?? 'Request failed.',
        statusCode: statusCode,
        details: err['details'],
      );
    }
    return ApiException(
      code: 'API_ERROR',
      message: 'Request failed.',
      statusCode: statusCode,
    );
  }

  ApiException _mapDioException(DioException e) {
    final statusCode = e.response?.statusCode;
    final data = e.response?.data;
    if (data is Map<String, dynamic> && data['error'] is Map<String, dynamic>) {
      return _fromErrorEnvelope(data, statusCode);
    }

    return switch (e.type) {
      DioExceptionType.connectionTimeout ||
      DioExceptionType.sendTimeout ||
      DioExceptionType.receiveTimeout ||
      DioExceptionType.transformTimeout =>
        ApiException(
          code: 'CONNECTION_TIMEOUT',
          message:
              'The server is taking longer than usual to respond (it may be waking up). Please try again in a moment.',
          statusCode: statusCode,
        ),
      DioExceptionType.connectionError => ApiException(
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the Unstuck backend.',
          statusCode: statusCode,
        ),
      DioExceptionType.badResponse => ApiException(
          code: 'HTTP_ERROR',
          message: 'Server returned an unexpected error.',
          statusCode: statusCode,
        ),
      DioExceptionType.cancel => ApiException(
          code: 'REQUEST_CANCELLED',
          message: 'The request was cancelled.',
          statusCode: statusCode,
        ),
      DioExceptionType.badCertificate ||
      DioExceptionType.unknown =>
        ApiException(
          code: 'NETWORK_ERROR',
          message: 'A network error occurred.',
          statusCode: statusCode,
        ),
    };
  }
}
