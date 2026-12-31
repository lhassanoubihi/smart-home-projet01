# Projet Wokwi unique — Haven + Smart Home legacy

Ce dossier est le **seul projet Wokwi actif** pour la maison partagée. Il contient
un seul `wokwi-esp32-devkit-v1` (`esp`) et un firmware qui fait coexister les deux
namespaces MQTT. Les huit capteurs sont partagés physiquement ; les commandes,
les authentifications, les sessions et les configurations MQTT restent séparées.

Les anciens `firmware/diagram.json` et `haven/wokwi/diagram.json` sont conservés
comme sources de référence pour la génération et l'audit. Ne pas les ouvrir comme
deux projets actifs : utiliser uniquement `shared-wokwi/wokwi.toml` et
`shared-wokwi/diagram.json`.

## Fichiers

- `diagram.json` : 93 composants, 227 connexions, un ESP32 et trois MCP23017 ;
- `sketch.ino` : firmware commun, avec deux clients MQTT indépendants ;
- `wokwi.toml` : configuration Wokwi pour VS Code/CLI ;
- `generate_diagram.py` : régénération et validation du diagramme ;
- `setup.py` : récupération vérifiée du chip MCP23017 `v0.0.1` et préparation de
  trois variantes locales pour isoler l'état de chaque expander ;
- `libraries.txt` : bibliothèques Arduino ;
- `secrets.h.example` : modèle local à copier, jamais à committer.

Les fichiers `chip.wasm`, `chip.json`, les trois paires de variantes MCP23017 et
`build/` sont ignorés par Git. Le script `setup.py` les prépare localement sans
demander de mot de passe ni de jeton. Les variantes utilisent le même binaire
épinglé mais des noms de chip distincts : le modèle upstream conserve son état
dans une variable globale, qui ne permet pas d'utiliser trois instances sous un
nom unique.

## 1. Cloner et préparer dans VS Code

```bash
git clone https://github.com/lhassanoubihi/smart-home-projet01
cd smart-home-projet01
# Se placer sur la branche contenant ce changement, puis :
python shared-wokwi/setup.py
cp shared-wokwi/secrets.h.example shared-wokwi/secrets.h
```

Renseigner `shared-wokwi/secrets.h` localement. Ne jamais copier ce fichier,
un vrai certificat, un mot de passe ou un jeton Wokwi dans Git.

Ouvrir le dépôt dans VS Code avec l'extension **Wokwi for VS Code**. Si le dossier
racine est ouvert, choisir dans la palette de commandes :

1. **Wokwi: Select Config File** → `shared-wokwi/wokwi.toml` ;
2. compiler le firmware comme ci-dessous ;
3. **Wokwi: Start Simulator**.

On peut aussi ouvrir directement le dossier `shared-wokwi/` comme workspace.

## 2. Compiler le firmware

Installer Arduino CLI, le core ESP32 et les bibliothèques de `libraries.txt`.
Arduino CLI exige que le dossier du sketch porte le même nom que le fichier `.ino` ;
le copy temporaire ci-dessous produit les noms attendus par `wokwi.toml` :

```bash
rm -rf /tmp/shared-wokwi-sketch
mkdir -p /tmp/shared-wokwi-sketch/sketch
cp shared-wokwi/sketch.ino /tmp/shared-wokwi-sketch/sketch/sketch.ino
cp shared-wokwi/secrets.h /tmp/shared-wokwi-sketch/sketch/secrets.h
arduino-cli compile --fqbn esp32:esp32:esp32 \
  --output-dir shared-wokwi/build /tmp/shared-wokwi-sketch/sketch
```

Vérifier la présence de `shared-wokwi/build/sketch.ino.bin` et
`shared-wokwi/build/sketch.ino.elf` avant de lancer la simulation.

Pour le chip externe local, `python shared-wokwi/setup.py --check` vérifie
l'empreinte SHA-256 des artefacts upstream ainsi que les trois paires locales.
Les trois types du diagramme correspondent aux trois entrées `[[chip]]` de
`wokwi.toml`. La simulation locale Wokwi exige les fichiers préparés par
`setup.py` ; le fonctionnement de l'éditeur Wokwi en ligne avec ces variantes
n'est pas établi.

## 3. Séparation Haven / legacy

| Contexte | API et session | MQTT | Firmware |
|---|---|---|---|
| Haven | `/haven-api`, `haven-session` | `haven/haven01/...`, hôte/port `HAVEN_MQTT_*`, `WiFiClient` non TLS | `havenMqtt`, `havenNet` |
| Smart Home legacy | `/api`, `smart-home-session` | `iot/groupe01/...`, hôte/port `MQTT_*`, TLS avec `CA_CERT` | `legacyMqtt`, `legacyNet` |

Les routes frontend restent `/`, `?view=haven-login` et `?view=legacy`. Les deux
clients partagent seulement le WiFi et les mesures des capteurs physiques. Ils ne
partagent ni topics, ni identifiants MQTT, ni sessions, ni configurations de broker.

Un broker sur le PC n'est pas automatiquement accessible depuis Wokwi. La
compatibilité du broker privé/Private Gateway avec `wokwi-cli` reste à valider ;
aucune création en ligne ni simulation réelle n'est affirmée par ce dossier.

## 4. Adressage du matériel partagé

Le bus I²C utilise SDA GPIO17 (`TX2`), SCL GPIO15 (`D15`) et des pull-ups de
4,7 kΩ vers 3V3. Les trois expanders ont des adresses distinctes :

| Expander | Adresse | Usage |
|---|---:|---|
| `room_relay_expander` | `0x20` | neuf lumières legacy sur GPA0–GPA7/GPB0, ventilateur GPB1, pompe GPB2 |
| `haven_relay_expander` | `0x21` | onze sorties numérique Haven sur les canaux 0–10 |
| `command_input_expander` | `0x22` | quatorze boutons legacy ; il était auparavant à `0x21` |

Le salon legacy reste sur GPIO2. Les servos Haven utilisent GPIO16 (`RX2`) pour
les stores et GPIO25 (`D25`) pour le portail. Le servo de porte legacy reste sur
GPIO13, le buzzer sur GPIO14, le bouton AUTO/MANU sur GPIO21 et le RFID sur ses
broches SPI/CS/RST existantes. GPIO12 n'est pas utilisé comme solution de contournement.

Pour régénérer et vérifier le diagramme :

```bash
python shared-wokwi/generate_diagram.py
PYTHONPATH=. python -m pytest tests/test_shared_wokwi.py -q
```

Ces contrôles sont statiques. La compilation Arduino, le chargement effectif du
chip dans Wokwi, les deux connexions MQTT et le comportement des actionneurs dans
une session Wokwi réelle restent à valider sur la machine de développement.
