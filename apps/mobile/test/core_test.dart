import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unstuck_mobile/core/network/api_client.dart';
import 'package:unstuck_mobile/core/network/api_exception.dart';
import 'package:unstuck_mobile/core/storage/local_prefs.dart';

class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this._handler);

  final ResponseBody Function(RequestOptions options) _handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return _handler(options);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  test('ApiClient parses success envelope', () async {
    final dio = Dio(BaseOptions(baseUrl: 'http://example.test'));
    dio.httpClientAdapter = _FakeAdapter(
      (_) => ResponseBody.fromString(
        jsonEncode(<String, dynamic>{
          'success': true,
          'data': <String, dynamic>{'status': 'ok'},
        }),
        200,
        headers: <String, List<String>>{
          Headers.contentTypeHeader: <String>['application/json'],
        },
      ),
    );

    final client = ApiClient(dio: dio);
    final result = await client.checkHealth();
    expect(result['status'], 'ok');
  });

  test('ApiClient throws ApiException on error envelope', () async {
    final dio = Dio(BaseOptions(baseUrl: 'http://example.test'));
    dio.httpClientAdapter = _FakeAdapter(
      (_) => ResponseBody.fromString(
        jsonEncode(<String, dynamic>{
          'success': false,
          'error': <String, dynamic>{
            'code': 'VALIDATION_ERROR',
            'message': 'Invalid input',
          },
        }),
        400,
        headers: <String, List<String>>{
          Headers.contentTypeHeader: <String>['application/json'],
        },
      ),
    );

    final client = ApiClient(dio: dio);
    await expectLater(
      client.get<dynamic>('/api/tasks'),
      throwsA(
        isA<ApiException>()
            .having((e) => e.code, 'code', 'VALIDATION_ERROR')
            .having((e) => e.statusCode, 'statusCode', 400),
      ),
    );
  });

  test('LocalPrefs persists theme, onboarding, language, and nudges', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final prefs = await LocalPrefs.create();

    expect(prefs.themeMode, ThemeMode.system);
    expect(prefs.onboardingCompleted, isFalse);
    expect(prefs.languageCode, 'en-IN');
    expect(prefs.gentleNudgesEnabled, isTrue);

    await prefs.setThemeMode(ThemeMode.dark);
    await prefs.setOnboardingCompleted(true);
    await prefs.setLanguageCode('hi-IN');
    await prefs.setGentleNudgesEnabled(false);

    expect(prefs.themeMode, ThemeMode.dark);
    expect(prefs.onboardingCompleted, isTrue);
    expect(prefs.languageCode, 'hi-IN');
    expect(prefs.gentleNudgesEnabled, isFalse);
  });
}
