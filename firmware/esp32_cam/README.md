# ESP32-CAM · OV2640 + PIR

Firmware distinct pour une carte **AI Thinker ESP32-CAM avec PSRAM** et un
capteur photo **OV2640**. Il ne remplace pas `firmware/sketch.ino`, qui reste
destiné à l'ESP32 DevKit et à ses huit capteurs.

## Matériel

| Élément | Raccordement |
|---|---|
| Carte | AI Thinker ESP32-CAM, board Arduino `esp32:esp32:esp32cam` |
| Capteur photo | OV2640, broches caméra AI Thinker, PSRAM recommandé |
| PIR HC-SR501 | VCC → 5 V, GND → GND, OUT → **GPIO13** |
| Alimentation PIR | Le module HC-SR501 est alimenté en 5 V ; sa sortie est lue en 3,3 V |

Broches caméra utilisées : PWDN 32, RESET -1, XCLK 0, SIOD 26, SIOC 27,
Y9 35, Y8 34, Y7 39, Y6 36, Y5 21, Y4 19, Y3 18, Y2 5, VSYNC 25,
HREF 23, PCLK 22. Ces valeurs reprennent l'exemple officiel Arduino ESP32.

Le PIR détecte un mouvement ; il ne fait pas de reconnaissance faciale ou
d'analyse d'image. La caméra et le PIR sont deux capteurs distincts.

## Configuration

Le sketch utilise `WIFI_SSID`, `WIFI_PASS` et `WIFI_CHANNEL`. Pour ne pas
commiter les identifiants, créer `firmware/esp32_cam/secrets.h` avec :

```cpp
#define WIFI_SSID "votre-reseau"
#define WIFI_PASS "votre-mot-de-passe"
#define WIFI_CHANNEL 1
```

Ce fichier est ignoré par Git. Sans `secrets.h`, le sketch compile avec des
valeurs `CHANGE_ME` qu'il faut remplacer avant une utilisation réelle.

## Compilation et flash

Avec Arduino CLI et le core ESP32 3.0.7 :

```bash
arduino-cli core update-index \
  --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core install esp32:esp32@3.0.7 \
  --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli compile --fqbn esp32:esp32:esp32cam --warnings all firmware/esp32_cam
arduino-cli upload --fqbn esp32:esp32:esp32cam --port /dev/ttyUSB0 firmware/esp32_cam
```

Le driver `esp32-camera` est fourni par le core Arduino ESP32 ; aucune
bibliothèque Arduino externe supplémentaire n'est nécessaire. Le code utilise
JPEG en VGA et retombe sur la DRAM si la PSRAM est absente.

## endpoints locaux

Une fois la carte connectée au Wi-Fi, son adresse est affichée dans le moniteur
série :

- `http://<IP-du-esp32-cam>/` : page avec le flux et l'état du PIR ;
- `http://<IP-du-esp32-cam>/stream` : flux MJPEG JPEG ;
- `http://<IP-du-esp32-cam>/capture` : une image JPEG ;
- `http://<IP-du-esp32-cam>/api/status` : état caméra, capteur, PIR et mouvement.

Le PIR conserve un mouvement pendant **5 secondes** après la dernière détection,
avec un anti-rebond de **100 ms**.

## Limites volontaires

- Ce firmware ne publie pas de telemetry MQTT et ne modifie pas `backend/app.py`,
  `broker/acl` ou les droits du broker. Le flux HTTP est local au réseau de la
  carte ; une intégration au tableau de bord nécessiterait une configuration
  réseau et une validation séparée.
- Le serveur HTTP de démonstration n'a pas d'authentification ni de TLS. Ne pas
  l'exposer sur Internet ; le limiter à un réseau de confiance.
- La compilation CI vérifie le code pour `esp32cam`, mais ne remplace pas un test
  sur la carte, la caméra OV2640 et le PIR réels.
