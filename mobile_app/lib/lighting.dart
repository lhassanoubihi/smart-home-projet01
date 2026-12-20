/// Catalogue partagé par la démo et les contrôles Flutter.
/// `led` reste l'identifiant historique du salon, jamais une commande globale.
class RoomLight {
  const RoomLight(this.id, this.label, this.actuator);

  final String id;
  final String label;
  final String actuator;
}

const ROOM_LIGHTS = <RoomLight>[
  RoomLight('salon', 'Salon', 'light_salon'),
  RoomLight('cuisine', 'Cuisine', 'light_cuisine'),
  RoomLight('salleDeBain', 'Salle de bain', 'light_salle_de_bain'),
  RoomLight('entree', 'Entrée', 'light_entree'),
  RoomLight('chambre', 'Chambre', 'light_chambre'),
  RoomLight('bureau', 'Bureau', 'light_bureau'),
  RoomLight('gite', 'Gîte', 'light_gite'),
  RoomLight('garage', 'Garage', 'light_garage'),
  RoomLight('jardin', 'Jardin', 'light_jardin'),
  RoomLight('piscine', 'Piscine', 'light_piscine'),
];

bool isOn(dynamic value) => value == true
    || value == 'on'
    || value == 1
    || value == '1'
    || value == 'open';

RoomLight? roomLight(String id) {
  for (final room in ROOM_LIGHTS) {
    if (room.id == id) return room;
  }
  return null;
}

String roomLightActuator(String id) => roomLight(id)?.actuator ?? 'led';

String roomLightLabel(String id) => roomLight(id)?.label ?? id;

bool roomLightOn(Map? actuators, String id) {
  final room = roomLight(id);
  if (room == null || actuators == null) return false;
  final value = actuators[room.actuator];
  if (value != null && value != '') return isOn(value);
  if (room.id == 'salon') {
    final legacyValue = actuators['led'];
    if (legacyValue != null && legacyValue != '') return isOn(legacyValue);
  }
  // Un ancien ESP32 ne fournit pas l'état des neuf autres zones.
  return false;
}
