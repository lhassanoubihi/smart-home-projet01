# Capteurs distribués et câblage

## Principe

Le projet ne présente plus un panneau unique contenant les huit capteurs. Le
boîtier ESP32 reste le point de commande et de termination, mais chaque module
est installé à son usage dans la villa. Les câbles partent de chaque module vers
le boîtier par des gaines au plafond ou le long des murs extérieurs.

La source unique des positions, orientations, fixations et trajets est
`frontend/src/villaLayout.js` (`DISTRIBUTED_SENSORS`, `SENSOR_CABLE_ROUTES` et
`SENSOR_CONTROLLER`). Le plan SVG et la scène Three.js utilisent ces mêmes
données ; ils ne définissent pas un second emplacement divergent.

| Module | Lieu et fixation | Broches ESP32 | Fils |
|---|---|---|---:|
| DHT22 | Chambre, mur arrière, hauteur 1,45 m | D4, 3V3, GND | 3 |
| LDR | Salon, mur arrière, hauteur 1,65 m | D34, 3V3, GND | 3 |
| PIR | Entrée, cloison latérale, hauteur 1,35 m | D27, VIN, GND | 3 |
| HC-SR04 | Bureau, mur latéral, hauteur 1,25 m | D26, D33, VIN, GND | 4 |
| MQ-2 | Cuisine, cloison latérale, hauteur 1,35 m | D35, VIN, GND | 3 |
| Sonde de sol | Jardin, massif, hauteur 0,32 m | D36, 3V3, GND | 3 |
| PM2.5 | Salle de bain, cloison, hauteur 1,75 m | D39, VIN, GND | 3 |
| Contact magnétique | Porte d’entrée, dormant, hauteur 1,35 m | D32, GND | 2 |
| **Total** | **8 modules dans 7 emplacements** | | **24** |

Chaque module comporte une patte de fixation, une entretoise et des vis dans la
représentation 3D. Les trajets comportent des points de gaine ; les fils sont
identifiés par `cable-<module>-<index>-<broche>` dans la scène. Les codes couleur
conservent la convention rouge = alimentation, noir = masse, vert = signal.

## Éclairage des pièces

Le salon utilise la sortie historique `GPIO2` et les identifiants `led` /
`light_salon`. Pour les neuf autres zones, le firmware attend un MCP23017 en
I²C et une carte de relais ; la répartition des canaux est détaillée dans
[firmware/ROOM_LIGHTING.md](../firmware/ROOM_LIGHTING.md). Sans expander, le
firmware refuse ces commandes au lieu de simuler une exécution matérielle.
Le simulateur Python accepte toutes les zones pour tester l’interface.

## Vérifications

```bash
cd frontend
npm test
npm run build
cd ..
pytest -q tests/test_room_lighting.py tests/test_assistant.py tests/test_firmware_diagram.py tests/test_command_status.py
```

Le test JavaScript vérifie les huit modules répartis sur sept emplacements,
les 24 connexions, les trajets jusqu’au boîtier et la présence d’une lampe pour
chacune des dix zones. Le rendu SSR du plan vérifie également 8 modules SVG et
24 fils. Le test Python vérifie l’indépendance des commandes et la telemetry MQTT.

## Limites matérielles

Ce document décrit l’architecture et la maquette, pas une installation déjà
certifiée. Avant une pose réelle, faire valider par un électricien la section des
conducteurs, les gaines, la séparation des tensions, la terre, les relais et les
contraintes d’humidité notamment en salle de bain et dans le jardin. Le PM2.5 de
Wokwi reste une entrée analogique simulée, pas un capteur certifié. La compilation
Arduino et le test sur carte sont à effectuer sur le poste de l’utilisateur.
