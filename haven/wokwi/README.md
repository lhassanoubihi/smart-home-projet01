# Haven Wokwi

Ce dossier contient le projet Wokwi **Haven uniquement**. Il ne remplace pas et ne modifie pas `firmware/diagram.json`, le projet Wokwi de l’ancien Smart Home.

## Fichiers

- `diagram.json` : ESP32 DevKit, 8 capteurs et 13 équipements commandés ;
- `sketch.ino` : firmware MQTT Haven avec les mêmes identifiants ;
- `libraries.txt` : bibliothèques Arduino ;
- `wokwi.toml` : configuration du firmware compilé pour Wokwi CLI ;
- `secrets.h.example` : modèle local à copier, jamais à committer ;
- `../config/catalog.json` : catalogue source pour le backend, le frontend et ce diagramme.

Le diagramme contient 38 composants et 85 connexions physiques. La vue 3D Haven représente séparément les 24 fils de capteurs et les 13 routes logiques d’équipements. Sur ce composant ESP32, GPIO16/GPIO17 sont câblés via les pins Wokwi `RX2`/`TX2`.

## Régénérer le diagramme

Depuis la racine du dépôt :

```bash
python haven/scripts/generate_diagram.py
```

Le script lit uniquement `haven/config/catalog.json` et réécrit `haven/wokwi/diagram.json`. Il ne lit pas le diagramme historique.

## Compiler et ouvrir

1. Copier `secrets.h.example` en `secrets.h` et renseigner les identifiants WiFi/MQTT localement.
2. Installer les bibliothèques de `libraries.txt`.
3. Compiler :

   ```bash
   arduino-cli compile --fqbn esp32:esp32:esp32 \
     --output-dir haven/wokwi/build haven/wokwi/sketch.ino
   ```

4. En ligne, importer `diagram.json` sur Wokwi et ajouter le sketch/bibliothèques. En local, utiliser `wokwi.toml` avec `build/sketch.ino.bin` et `build/sketch.ino.elf`.

Les sorties sont des LED/relais/servomoteurs de simulation basse tension. Les relais utilisent `npn` avec la charge sur `NO`, selon le comportement actif-au-niveau-haut du simulateur Wokwi, pour que `HIGH` représente `on`. Le PM2.5 est un proxy analogique (`wokwi-gas-sensor` sur VN) et le sol un potentiomètre (`VP`). La caméra est seulement commandée par un relais ; le diagramme ne fournit pas de flux vidéo.

## MQTT

Le firmware publie et écoute sur `haven/haven01/commands`, `telemetry`, `status` et `ack`. Les topics de l’ancien projet `iot/groupe01` ne sont pas utilisés. Voir [`../README.md`](../README.md) pour les ACL, le backend et le lancement Mosquitto.

Un broker sur le PC n’est pas automatiquement accessible depuis Wokwi : utiliser un broker accessible par Internet ou une passerelle pour le test MQTT. Le sketch utilise `WiFiClient` non TLS ; pour un broker TLS, utiliser une passerelle TLS ou adapter le sketch avec `WiFiClientSecure`. La compilation Arduino et une session Wokwi réelle restent à valider sur la machine de développement.
