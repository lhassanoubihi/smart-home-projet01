# Éclairage par zone — source legacy

> Les adresses et le câblage ci-dessous décrivent le diagramme legacy autonome.
> Le seul projet Wokwi actif est [`../shared-wokwi/`](../shared-wokwi/README.md) :
> le panneau de boutons y est à `0x22`, le ventilateur et la pompe sont sur les
> canaux 9/10 de `0x20`, et Haven utilise un troisième expanseur à `0x21`.

La répartition des huit capteurs et de leurs 24 câbles est documentée dans
[docs/DISTRIBUTED_SENSORS.md](../docs/DISTRIBUTED_SENSORS.md).

Le salon conserve la sortie historique `PIN_LED = GPIO2` et la commande `led`.
Les dix zones exposent également les identifiants `light_salon`, `light_cuisine`,
`light_salle_de_bain`, `light_entree`, `light_chambre`, `light_bureau`,
`light_gite`, `light_garage`, `light_jardin` et `light_piscine`.

## Extension matérielle nécessaire

Pour piloter les neuf zones hors salon, ajouter un **MCP23017** et une carte de
relais 16 canaux :

- SDA : GPIO17 (connecteur Wokwi `TX2`) ;
- SCL : GPIO15 (connecteur Wokwi `D15`) ;
- adresse I²C : `0x20` ;
- alimentation et masses selon la fiche technique de la carte de relais.

Canaux du MCP23017 (un canal par zone, hors salon) :

| Canal | Zone | Commande MQTT |
|---|---|---|
| 0 | Cuisine | `light_cuisine` |
| 1 | Salle de bain | `light_salle_de_bain` |
| 2 | Entrée | `light_entree` |
| 3 | Chambre | `light_chambre` |
| 4 | Bureau | `light_bureau` |
| 5 | Gîte | `light_gite` |
| 6 | Garage | `light_garage` |
| 7 | Jardin | `light_jardin` |
| 8 | Piscine | `light_piscine` |

Les valeurs acceptées sont `on` et `off`. Le salon accepte aussi `light_salon`
et reste synchronisé avec `led`. Les telemetry MQTT publient chaque état de zone
dans `actuators`.

Sans MCP23017, le firmware continue de fonctionner pour le salon et refuse les
commandes des autres zones avec `extension relais I2C indisponible`. Le simulateur
Python accepte toutes les zones afin de tester l’interface sans matériel.

## Diagramme Wokwi

`diagram.json` conserve le circuit historique et ajoute le `MCP23017`, les neuf
relais et une charge LED basse tension avec résistance de 220 Ω par zone. Les
relais sont configurés en logique active-haut (`npn`) : le firmware écrit `HIGH`
pour `on` et `LOW` pour `off`. Les entrées des relais sont reliées à `GPA0…GPA7`
puis `GPB0`, dans le même ordre que le tableau ci-dessus. Le salon reste sur
`GPIO2` et n’utilise pas l'expander.

Le chip est une dépendance Wokwi externe épinglée à
`github:mohankumargupta/wokwi-mcp23017@v0.0.1`.
L’éditeur Wokwi en ligne doit pouvoir la récupérer. Pour un simulateur local avec
`wokwi-cli`, placer les fichiers `dist/chip.wasm` et `dist/chip.json` de cette
même version à côté de `wokwi.toml`, puis déclarer :

```toml
[[chip]]
name = "mcp23017"
binary = "chip.wasm"
```

Les LED et les relais du diagramme sont des charges de simulation en 3,3 V, pas
une installation secteur. La compilation Arduino est validée par le workflow
GitHub Actions. Le chargement du chip local et le test des neuf relais dans Wokwi
restent à effectuer sur une machine disposant de ces outils.

## Boutons de commande cliquables

Les LED et les relais sont des **sorties** dans Wokwi : cliquer sur leur image ne
peut pas envoyer une commande. Le diagramme ajoute donc un panneau de 14 boutons
étiquetés (`cmd_<actionneur>`) pour représenter les commandes physiques. Dans la
simulation en cours d'exécution, cliquer sur un bouton de ce panneau inverse
l'état de l'actionneur correspondant. Le bouton historique `btn` continue à
basculer uniquement AUTO/MANU sur GPIO21.

Les boutons sont des entrées active-bas avec `INPUT_PULLUP` sur un second
`MCP23017`, à l'adresse I²C `0x21` (`A0=3V3`, `A1=A2=GND`, `RESET=3V3`). Le
`RESET` du premier expander (`0x20`) est également relié à `3V3`. Le
firmware utilise l'API actuelle `Adafruit_MCP23X17` et `begin_I2C()` de la
bibliothèque Adafruit MCP23017. Ils
partagent SDA GPIO17 (`TX2`) et SCL GPIO15 (`D15`) avec le premier expander
(`0x20`). Sur le connecteur `wokwi-esp32-devkit-v1`, le sol GPIO36 est `VP`, le
PM2.5 GPIO39 est `VN` et la pompe GPIO16 est `RX2` ; les masses disponibles sont
`GND.1` et `GND.2`. Le composant de sol Wokwi est un potentiomètre analogique
sur `SIG`/`VP`, car le type `wokwi-soil-moisture-sensor` n’est pas fourni par le
simulateur ; la lecture `analogRead`, son inversion et les seuils d’arrosage du
firmware restent identiques. La mapping des boutons est la suivante :

| Bouton | Actionneur | Broche du second expander | Canal Adafruit |
|---|---|---|---|
| Salon | `light_salon` | GPA0 | 0 |
| Cuisine | `light_cuisine` | GPA1 | 1 |
| Salle de bain | `light_salle_de_bain` | GPA2 | 2 |
| Entrée | `light_entree` | GPA3 | 3 |
| Chambre | `light_chambre` | GPA4 | 4 |
| Bureau | `light_bureau` | GPA5 | 5 |
| Gîte | `light_gite` | GPA6 | 6 |
| Garage | `light_garage` | GPB0 | 8 |
| Jardin | `light_jardin` | GPB1 | 9 |
| Piscine | `light_piscine` | GPB2 | 10 |
| Ventilateur | `fan` | GPB3 | 11 |
| Porte | `door` | GPB4 | 12 |
| Buzzer | `buzzer` | GPB5 | 13 |
| Pompe | `pump` | GPB6 | 14 |

GPA7 et GPB7 ne sont pas utilisés par ce panneau de quatorze entrées ; ils
restent disponibles sur le MCP23017 physique. Chaque pression stable est
debouncée pendant 30 ms et déclenche une seule commande. Les commandes locales
passent par la même fonction `handleCommand` que le MQTT, avec un identifiant
local unique ; elles ne donnent pas au compte ESP32 le droit d'écrire sur
`iot/groupe01/commands`. Dans le firmware, une commande locale force la
telemetry de la boucle suivante ; les commandes MQTT conservent leur cadence
historique. Le modèle Python publie aussi immédiatement après une commande
acceptée. Les alertes gaz conservent leur priorité et le contact magnétique de
la porte reste prioritaire sur son état physique.

Si le second expander est absent, les boutons locaux sont signalés dans le port
série et les autres fonctions du firmware continuent de fonctionner. Les tests
automatiques vérifient le JSON et le modèle Python ; la compilation Arduino est
contrôlée en CI. Un test de clic dans Wokwi et une validation sur le matériel
restent nécessaires avant utilisation sur le terrain.
