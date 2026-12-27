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

  test('LocalPrefs persists Stage 5.1 profile, avatar path, focus duration, and spoken responses',
      () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final prefs = await LocalPrefs.create();

    expect(prefs.spokenResponsesEnabled, isTrue);
    expect(prefs.defaultFocusMinutes, 25);
    expect(prefs.avatarPath, isNull);

    await prefs.setSpokenResponsesEnabled(false);
    await prefs.setDefaultFocusMinutes(45);
    await prefs.setDisplayName('Vasudev');
    await prefs.setShortBio('Preparing for placements');
    await prefs.setEducationInfo('CSE Final Year');
    await prefs.setAvatarPath('/data/unstuck_avatar_1.jpg');

    expect(prefs.spokenResponsesEnabled, isFalse);
    expect(prefs.defaultFocusMinutes, 45);
    expect(prefs.displayName, 'Vasudev');
    expect(prefs.shortBio, 'Preparing for placements');
    expect(prefs.educationInfo, 'CSE Final Year');
    expect(prefs.avatarPath, '/data/unstuck_avatar_1.jpg');

    await prefs.clearLocalProfileData();
    expect(prefs.displayName, '');
    expect(prefs.shortBio, '');
    expect(prefs.educationInfo, '');
    expect(prefs.avatarPath, isNull);
    // Settings remain intact when clearing profile info
    expect(prefs.spokenResponsesEnabled, isFalse);
    expect(prefs.defaultFocusMinutes, 45);
  });
}
