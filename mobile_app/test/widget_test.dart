import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:smart_home_mobile/main.dart';

void main() {
  testWidgets('login screen renders the Smart Home branding', (tester) async {
    await tester.pumpWidget(const SmartHomeApp());

    expect(find.text('NESTORA'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
    expect(find.byType(TextField), findsNWidgets(2));
  });
}
