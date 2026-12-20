import 'package:flutter_test/flutter_test.dart';
import 'package:smart_home_mobile/demo.dart';
import 'package:smart_home_mobile/lighting.dart';

void main() {
  test('the mobile catalog exposes ten independent lighting zones', () {
    expect(ROOM_LIGHTS, hasLength(10));
    expect(ROOM_LIGHTS.map((room) => room.actuator).toSet(), hasLength(10));
    expect(roomLightActuator('salon'), 'light_salon');
    expect(roomLightActuator('piscine'), 'light_piscine');
  });

  test('legacy led and light_salon are aliases of the salon only', () {
    final house = DemoHouse();
    expect(house.actuators['light_salon'], 'on');
    expect(house.actuators['light_cuisine'], 'off');

    expect(house.command('light_cuisine', 'on')['status'], 'done');
    expect(house.actuators['light_cuisine'], 'on');
    expect(house.actuators['light_salon'], 'on');

    expect(house.command('light_salon', 'off')['status'], 'done');
    expect(house.actuators['led'], 'off');
    expect(house.actuators['light_cuisine'], 'on');

    expect(house.command('led', 'on')['status'], 'done');
    expect(house.actuators['light_salon'], 'on');
    expect(house.actuators['light_cuisine'], 'on');
  });

  test('legacy telemetry does not invent the other room states', () {
    expect(roomLightOn({'led': 'on'}, 'salon'), isTrue);
    expect(roomLightOn({'led': 'on'}, 'cuisine'), isFalse);
    expect(roomLightOn({'light_salon': 1}, 'salon'), isTrue);
    expect(roomLightOn({'led': 'off', 'light_salon': 'on'}, 'salon'), isTrue);
  });

  test('explicit salon telemetry takes precedence over a conflicting legacy alias', () {
    expect(roomLightOn({'led': 'on', 'light_salon': 'off'}, 'salon'), isFalse);
    expect(roomLightOn({'led': 'off', 'light_salon': 'on'}, 'salon'), isTrue);
  });
}
