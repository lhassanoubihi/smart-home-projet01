import 'dart:math' as math;

import 'lighting.dart';

/// Local, explicitly simulated data for the Flutter demo mode.
/// No value produced here is sent to or presented as an API measurement.
class DemoHouse {
  DemoHouse() {
    _syncRoomLights();
    _seed();
  }

  int tick = 0;
  String mode = 'manual';
  String selectedModel = 'random_forest';
  bool physicalContactOpen = false;
  final actuators = <String, String>{
    'led': 'on',
    ...{for (final room in ROOM_LIGHTS) room.actuator: room.id == 'salon' ? 'on' : 'off'},
    'fan': 'off',
    'door': 'closed',
    'buzzer': 'off',
    'pump': 'off',
  };
  final values = <String, num>{
    'temperature': 23.4,
    'humidity': 47,
    'light': 1450,
    'presence': 1,
    'gas': 16,
    'distance': 82,
  };
  final history = <String, List<Map<String, dynamic>>>{
    'temperature': [],
    'humidity': [],
    'light': [],
    'presence': [],
    'gas': [],
    'distance': [],
    'door_open': [],
  };
  final events = <Map<String, dynamic>>[
    {
      'id': 'demo-presence',
      'type': 'presence',
      'detail': 'Mouvement détecté dans le salon · simulation',
      'timestamp': DateTime.now().toUtc().toIso8601String(),
    },
    {
      'id': 'demo-rfid',
      'type': 'rfid:acces',
      'detail': 'Badge résident fictif accepté · simulation',
      'timestamp': DateTime.now().toUtc().toIso8601String(),
    },
  ];

  String get doorOpen => actuators['door'] ?? 'closed';

  void _syncRoomLights() {
    actuators['light_salon'] = actuators['led'] ?? 'off';
    for (final room in ROOM_LIGHTS) {
      actuators[room.actuator] ??= 'off';
    }
  }

  void _seed() {
    final now = DateTime.now().toUtc();
    for (var index = 23; index >= 0; index--) {
      final date = now.subtract(Duration(minutes: index * 5));
      _appendHistory('temperature', date, 22.7 + math.sin(index * .42) * .65);
      _appendHistory('humidity', date, 49 - math.sin(index * .42) * 2.4);
      _appendHistory('light', date, 350 + math.sin(index * .31) * 250);
      _appendHistory('presence', date, math.sin(index * .31) > -.55 ? 1 : 0);
      _appendHistory('gas', date, 16 + math.sin(index * .17) * 1.8);
      _appendHistory('distance', date, 90 + math.sin(index * .23) * 13);
      _appendHistory('door_open', date, 0);
    }
  }

  void _appendHistory(String sensor, DateTime date, num value) {
    history[sensor]!.add({
      'timestamp': date.toIso8601String(),
      'value': value,
      'unit': sensor == 'temperature'
          ? '°C'
          : sensor == 'humidity'
              ? '%'
              : sensor == 'light'
                  ? 'lux'
                  : sensor == 'distance'
                      ? 'cm'
                      : sensor == 'gas'
                          ? 'indice 0-100'
                          : 'bool',
    });
    if (history[sensor]!.length > 32) history[sensor]!.removeAt(0);
  }

  Map<String, dynamic> _reading(String sensor) => {
        'value': values[sensor],
        'unit': sensor == 'temperature'
            ? '°C'
            : sensor == 'humidity'
                ? '%'
                : sensor == 'light'
                    ? 'lux'
                    : sensor == 'distance'
                        ? 'cm'
                        : sensor == 'gas'
                            ? 'indice 0-100'
                            : 'bool',
        'timestamp': DateTime.now().toUtc().toIso8601String(),
      };

  Map<String, dynamic> latest() => {
        'device': {
          'id': 'esp32-demo',
          'name': 'Villa Les Oliviers',
          'online': true,
          'last_seen': DateTime.now().toUtc().toIso8601String(),
          'state': {
            'mode': mode,
            'actuators': Map<String, String>.from(actuators),
          },
        },
        'simulated': true,
        'measurements': {
          ...values.map((key, value) => MapEntry(key, _reading(key))),
          'door_open': {
            'value': physicalContactOpen || doorOpen == 'open' ? 1 : 0,
            'unit': 'bool',
            'timestamp': DateTime.now().toUtc().toIso8601String(),
          },
        },
      };

  void advance() {
    tick++;
    final wave = math.sin(tick * .19) + math.sin(tick * .071) * .45;
    values['presence'] = wave > -.62 ? 1 : 0;
    values['temperature'] = (values['temperature']! + math.sin(tick * 1.73) * .018).toDouble();
    values['humidity'] = (values['humidity']! + math.sin(tick * .13) * .15).toDouble();
    values['light'] = 350 + math.sin(tick * .31) * 250 + (actuators['led'] == 'on' ? 145 : 0);
    values['distance'] = (values['presence'] == 1 ? 82 : 138) + math.sin(tick * .23) * 13;
    if (mode == 'auto') {
      final dark = values['light']! < 100;
      actuators['led'] = values['presence'] == 1 && dark ? 'on' : 'off';
      _syncRoomLights();
      if (values['temperature']! >= 28 || values['gas']! >= 60) actuators['fan'] = 'on';
      if (values['temperature']! <= 26 && values['gas']! < 50) actuators['fan'] = 'off';
    }
    if (values['gas']! >= 60) actuators['fan'] = 'on';
    final now = DateTime.now().toUtc();
    _appendHistory('temperature', now, values['temperature']!);
    _appendHistory('humidity', now, values['humidity']!);
    _appendHistory('light', now, values['light']!);
    _appendHistory('presence', now, values['presence']!);
    _appendHistory('gas', now, values['gas']!);
    _appendHistory('distance', now, values['distance']!);
    _appendHistory('door_open', now, physicalContactOpen || doorOpen == 'open' ? 1 : 0);
  }

  Map<String, dynamic> command(String actuator, String value) {
    if (values['gas']! >= 60 && actuator == 'fan' && value == 'off') {
      _addEvent('commande:refus', 'Ventilation bloquée : règle locale prioritaire · simulation');
      return {'status': 'rejected', 'reason': 'Alerte air simulée : règle locale prioritaire'};
    }
    if (actuator == 'mode' && (value == 'auto' || value == 'manual')) {
      mode = value;
      if (value == 'auto') actuators['buzzer'] = 'off';
    } else if (actuators.containsKey(actuator) &&
        ((actuator == 'door' && (value == 'open' || value == 'closed')) ||
            (actuator != 'door' && (value == 'on' || value == 'off')))) {
      actuators[actuator] = value;
      if (actuator == 'led') actuators['light_salon'] = value;
      if (actuator == 'light_salon') actuators['led'] = value;
      if (actuator != 'mode') mode = 'manual';
      _syncRoomLights();
    } else {
      return {'status': 'rejected', 'reason': 'Commande inconnue'};
    }
    _addEvent(actuator == 'door' ? 'door' : 'commande', '$actuator=$value · simulation locale');
    return {'status': 'done'};
  }

  void scenario(String id) {
    if (id == 'alerteAir') {
      values['gas'] = 85;
      actuators['fan'] = 'on';
      actuators['buzzer'] = 'on';
      _addEvent('alerte:gas', 'Indice de gaz simulé · maquette basse tension');
      return;
    }
    if (id == 'confort' || id == 'ventilation' || id == 'absence') {
      values['gas'] = 16;
      actuators['buzzer'] = 'off';
    }
    if (id == 'confort') {
      command('mode', 'manual');
      command('led', 'on');
      command('fan', 'off');
    } else if (id == 'ventilation') {
      command('mode', 'manual');
      command('fan', 'on');
    } else if (id == 'absence') {
      command('led', 'off');
      command('fan', 'off');
      command('mode', 'auto');
    }
  }

  void _addEvent(String type, String detail) {
    events.insert(0, {
      'id': 'demo-${DateTime.now().microsecondsSinceEpoch}',
      'type': type,
      'detail': detail,
      'timestamp': DateTime.now().toUtc().toIso8601String(),
    });
    if (events.length > 12) events.removeLast();
  }

  List<Map<String, dynamic>> historyFor(String sensor) =>
      List<Map<String, dynamic>>.from(history[sensor] ?? const []);

  Map<String, dynamic> models() => {
        'selected': selectedModel,
        'simulated': true,
        // The demo simulates selection and inference, not model evaluation metrics.
        'models': [
          {'id': 'logistic_regression', 'name': 'Régression logistique'},
          {'id': 'random_forest', 'name': 'Random Forest'},
          {'id': 'extra_trees', 'name': 'Extra Trees'},
          {'id': 'gradient_boosting', 'name': 'Gradient Boosting'},
        ],
      };

  void chooseModel(String id) => selectedModel = id;

  Map<String, dynamic> prediction() {
    const modelBias = <String, double>{
      'logistic_regression': -.09,
      'random_forest': .015,
      'extra_trees': -.005,
      'gradient_boosting': .025,
    };
    final present = values['presence'] == 1;
    final probability = ((present ? .84 : .12) + (modelBias[selectedModel] ?? 0) + math.sin(tick * .31) * .025).clamp(.05, .96);
    return {
      'available': true,
      'probability': probability,
      'label': probability >= .5 ? 1 : 0,
      'horizon_min': 15,
      'model_version': '$selectedModel · démo',
      'simulated': true,
      'suggestion': probability < .2 ? 'Activer le mode veille' : 'Garder le mode confort',
    };
  }

  Map<String, dynamic> solar() {
    const panels = 6;
    const panelPowerWp = 400;
    const irradiance = 4.8;
    const performanceRatio = .78;
    final daily = panels * (panelPowerWp / 1000) * irradiance * performanceRatio;
    final weights = List<double>.generate(24, (hour) {
      if (hour <= 6 || hour >= 19) return 0.0;
      return math.sin(((hour - 6) / 13) * math.pi);
    });
    final weightTotal = weights.fold<double>(0.0, (total, weight) => total + weight);
    // Chaque tranche représente une heure : ces valeurs sont des énergies en kWh.
    final hourlyEnergyKwh = weights
        .map((weight) => daily * weight / weightTotal)
        .toList();
    final hour = DateTime.now().hour;
    final today = hourlyEnergyKwh
        .take(hour + 1)
        .fold<double>(0.0, (total, value) => total + value);
    final weeklyEnergyKwh = [4.4, 4.9, 5.2, 4.7, 5.0, 4.6, 4.8]
        .map((value) => panels * (panelPowerWp / 1000) * value * performanceRatio)
        .toList();
    return {
      'available': true,
      'simulated': true,
      'daily': daily,
      'today': today,
      // Pour une tranche d'une heure, kWh / 1 h donne une moyenne en kW.
      'currentPowerKw': hourlyEnergyKwh[hour],
      'weeklyEnergyKwh': weeklyEnergyKwh,
      'hourlyEnergyKwh': hourlyEnergyKwh,
      'assumptions': {
        'panelCount': panels,
        'panelPowerWp': panelPowerWp,
        'irradianceKwhM2Day': irradiance,
        'performanceRatio': performanceRatio,
        'installedPowerKw': panels * panelPowerWp / 1000,
        'location': 'Fès, Maroc · profil indicatif',
        'profile': "06:00–19:00 · tranches horaires d'une heure",
      },
      'formula': 'kWh/jour = panneaux × puissance (kWp) × irradiation × rendement',
      'powerFormula': 'kW moyen = énergie de la tranche horaire (kWh) ÷ 1 h',
    };
  }
}
