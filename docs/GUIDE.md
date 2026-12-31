# Guide de lancement — Smart Home

## 1. Démo Web sans matériel

La démo est la solution la plus rapide pour découvrir l’interface. Elle ne demande ni PostgreSQL, ni broker, ni ESP32.

```bash
cd frontend
npm ci
npm run dev -- --host 0.0.0.0
```

Ouvrir l’adresse Vite affichée (normalement `http://localhost:5173`) puis choisir **Explorer la démo 3D**. Les mesures du jardin, de PM2.5, l’énergie et les commandes de la pompe sont clairement identifiés comme simulés. Le thème Light/Dark reste persistant dans `smart-home-theme`.

Dans la maquette 3D, les boutons **Badge RFID**, **Carte info** et **ESP32 + capteurs** affichent ou masquent chacun leur objet. Le bouton de caméra **Capteurs + câbles** ouvre une vue d’ensemble des huit modules fixés dans les pièces, avec leurs supports, gaines et 24 fils colorés jusqu’au boîtier ESP32. Le boîtier ne contient plus les capteurs. Leur choix est conservé dans `smart-home-scene-overlays`.

## 1 bis. Caméra ESP32-CAM et PIR

Une carte **AI Thinker ESP32-CAM** peut être ajoutée séparément avec un capteur
photo OV2640 et un PIR HC-SR501 sur GPIO13. Le firmware, le câblage, les endpoints
HTTP et les limites de sécurité sont documentés dans
[`firmware/esp32_cam/README.md`](../firmware/esp32_cam/README.md). Ce module ne
modifie ni le sketch ESP32 DevKit ni le broker existant.

## 2. Pile locale avec ESP32 virtuel Python

Prérequis Linux/WSL : PostgreSQL, Mosquitto, OpenSSL et Python 3.

```bash
sudo apt install postgresql mosquitto openssl
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
sudo -u postgres createuser -P smarthome
sudo -u postgres createdb -O smarthome smarthome
cp .env.example .env                 # remplacer tous les CHANGER
sh scripts/run_local.sh
```

Ouvrir `https://localhost:8443` et accepter le certificat de démonstration. Comptes initiaux : `admin`, `resident`, `invite`, avec les mots de passe renseignés dans `.env`.

Pour piloter manuellement le simulateur dans un autre terminal :

```bash
set -a; . ./.env; set +a
python3 simulator/device_sim.py --interactive
```

Commandes interactives utiles : `temp 30`, `gas 80`, `pir 1`, `door 1`, `soil 30`, `pm25 42`, `badge 01:02:03:04`, `off`.

## 3. Frontend connecté à l’API

L’API locale HTTPS écoute sur le port 8443. Pour le développement Vite, configurer le proxy dans `frontend/.env.local` si nécessaire :

```bash
VITE_API_PROXY_TARGET=https://localhost:8443
```

Puis lancer `npm run dev`. En production, `VITE_API_BASE_URL` doit pointer vers une API HTTPS accessible depuis le navigateur ; les origines autorisées sont à renseigner dans `WEB_ORIGINS`. Le frontend ne doit jamais appeler `localhost` depuis un appareil distant.

## 4. Modules et administration

1. Connecter le compte **admin**.
2. Ouvrir **Modules intelligents** dans le dock ou faire défiler jusqu’à cette section.
3. Déployer **Administration des utilisateurs**.
4. Créer un identifiant et un mot de passe temporaire d’au moins 8 caractères, choisir un rôle, puis ouvrir le compte pour régler ses modules.
5. Pour un resident/invité, activer séparément `Jardin automatisé`, `Qualité de l’air` et `Assistant vocal`. La commande `pump` est refusée par l’API si `garden` est désactivé.
6. Activer/désactiver le compte ou changer son rôle ; les badges sont révoqués lors d’une désactivation. Le retrait est logique afin de conserver les commandes et le journal. Un compte admin ne peut pas se retirer lui-même et la maison conserve au moins un admin actif.

Le module jardin utilise une hystérésis : pompe ON sous 35 % d’humidité, OFF au-dessus de 60 %. Le module air signale PM2.5 ≥ 35 µg/m³ et revient au calme sous 25 µg/m³. L’assistant IA utilise la reconnaissance du navigateur (`SpeechRecognition`) et la synthèse vocale locale ; il faut autoriser le microphone et utiliser un navigateur compatible. Le transcrit est envoyé à `/api/assistant/chat` avec le jeton du compte, mais aucune donnée audio n’est envoyée à cette API. Les commandes passent ensuite par `/api/commands` et MQTT. Pour activer les réponses Gemini, renseigner `GEMINI_API_KEY` et `GEMINI_MODEL` uniquement dans le `.env` du backend ; sans clé, le backend utilise des réponses locales marquées. Le catalogue complet est dans [ASSISTANT.md](ASSISTANT.md).

## 5. Projet Wokwi unique avec HiveMQ ou un broker public TLS

Le projet actif pour Haven et le legacy est [`shared-wokwi/`](../shared-wokwi/README.md) : un seul ESP32, deux clients MQTT et deux configurations distinctes. Wokwi ne peut pas joindre directement un broker sur votre PC sans passerelle ; utiliser un broker accessible par Internet, par exemple HiveMQ Cloud ou un VPS.

1. Créer les comptes legacy `esp32-groupe01` et `backend`, avec les droits de `broker/acl`, et les comptes Haven séparés dans `haven/broker/`.
2. Exécuter `python shared-wokwi/setup.py`, puis copier `shared-wokwi/secrets.h.example` vers `shared-wokwi/secrets.h`. Ne jamais versionner les secrets.
3. Renseigner séparément les paramètres legacy (`MQTT_*`, TLS et `CA_CERT`) et Haven (`HAVEN_MQTT_*`). Ne pas recopier les identifiants ou le namespace de l’un dans l’autre.
4. Installer les bibliothèques de `shared-wokwi/libraries.txt` et compiler avec Arduino CLI en suivant la commande du guide du projet partagé. Les fichiers attendus sont `shared-wokwi/build/sketch.ino.bin` et `.elf`.
5. Dans VS Code, sélectionner `shared-wokwi/wokwi.toml` puis **Wokwi: Start Simulator**. Pour Wokwi en ligne, importer `shared-wokwi/diagram.json` ; pour `wokwi-cli`, utiliser les fichiers de chip préparés par `setup.py`.
6. Configurer l’API legacy avec `MQTT_HOST`, `MQTT_PORT=8883`, `MQTT_CA` et `MQTT_BACKEND_PASSWORD` dans `.env`. Haven conserve son propre backend et ses variables `HAVEN_MQTT_*`.

Dans la simulation, les boutons du panneau legacy sont sur le MCP23017 à l’adresse `0x22`. Le salon reste sur GPIO2 ; le ventilateur et la pompe sont sur les canaux 9/10 de l’expanseur `0x20`. Les sorties Haven sont sur `0x21`, avec les stores sur GPIO16/`RX2` et le portail sur GPIO25/`D25`. Les LED et relais sont des sorties : cliquer sur leur image ne génère pas de commande. Les règles de sécurité et les droits de chaque API restent inchangés.

Le circuit partage les huit capteurs physiques : sol sur **GPIO36 (`VP`)**, PM2.5 simulé sur **GPIO39 (`VN`)**, et les autres capteurs selon le catalogue. Le bus I²C utilise **SDA GPIO17/`TX2`**, **SCL GPIO15/`D15`** et des pull-ups de 4,7 kΩ. Les charges sont des LED basse tension de simulation, pas un circuit secteur. Le PM2.5 Wokwi reste un **proxy analogique**, pas un capteur PMS5003 certifié.

Les topics legacy restent `iot/groupe01/telemetry`, `commands`, `alerts`, `status`, `cards`, `rfid`, `ack` et `predictions` ; Haven utilise exclusivement `haven/haven01/...`.

`broker/hivemq.conf` est un modèle HiveMQ TLS, pas un secret ni une configuration validée pour toutes les versions. Adapter les keystores PKCS#12 et les propriétés d’authentification à la version du serveur, fournir les mots de passe par variables d’environnement et tester les refus ACL. Ne jamais désactiver TLS pour contourner un certificat invalide.

## 6. Serveur Cloud avec Docker

Configuration fournie, à valider sur votre serveur.

```bash
sh scripts/gen_certs.sh certs DNS:votre-domaine,DNS:mosquitto,DNS:localhost
docker run --rm -v "$PWD/certs:/c" eclipse-mosquitto:2 sh -c \
  'mosquitto_passwd -c -b /c/passwd backend MOTDEPASSE && mosquitto_passwd -b /c/passwd esp32-groupe01 AUTRE && chmod 644 /c/passwd'
docker compose --env-file .env -f deploy/docker-compose.yml up -d --build
```

N’exposer que les ports 443 et 8883. En production, utiliser Let’s Encrypt pour Nginx et des secrets hors Git.

## 7. Tests, documentation et déploiement

```bash
pytest tests -v                         # PGBIN=/chemin/vers/postgresql/bin si nécessaire
cd frontend && npm run build
```

Les tests d’intégration démarrent une vraie pile PostgreSQL/Mosquitto/API HTTPS/ESP32 virtuel. Les tests unitaires du simulateur et les tests de la scène 3D ne nécessitent pas WebGL.

- [Documentation API et MQTT](API_MQTT.md)
- [Présentation du projet](PRESENTATION.md)
- [Rapport détaillé des modules](Rapport_Smart_Home_Modules.md)
- [Hypothèses solaire et énergie](SOLAR.md)

Le workflow GitHub Pages déploie uniquement le frontend. Après validation, pousser la branche de session, ouvrir une PR vers `main`, puis merger cette PR pour déclencher Pages. Le backend et le broker doivent être déployés séparément sur le VPS.
