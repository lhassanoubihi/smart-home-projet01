import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:smart_home_mobile/main.dart';

void main() {
  test('login feature payloads preserve explicit false values', () {
    expect(decodeFeatures({'garden': true, 'air_quality': false}), {
      'garden': true,
      'air_quality': false,
    });
    expect(decodeFeatures(null), isEmpty);
  });

  testWidgets('login screen renders the Smart Home branding', (tester) async {
    await tester.pumpWidget(const SmartHomeApp());

    expect(find.text('NESTORA'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
    expect(find.byType(TextField), findsNWidgets(2));
  });
}
