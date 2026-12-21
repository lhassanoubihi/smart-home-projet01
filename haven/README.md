# Haven — seconde maison intelligente

Haven est une seconde maison connectée, distincte de l’ancien **Smart Home**. Les deux interfaces restent accessibles depuis le frontend, mais leurs backends, firmwares, topics MQTT, configurations Wokwi et documentations ne sont pas mélangés. Le guide de lancement comparatif est [`../docs/TWO_HOMES.md`](../docs/TWO_HOMES.md).

> Les ajouts Haven ne réécrivent pas les fichiers historiques `backend/`, `firmware/`, `broker/`, `simulator/` ou l’application legacy `frontend/src/main.jsx`. Les modifications déjà présentes dans la branche sont conservées.

## 1. Architecture des deux maisons

| Élément | Ancien Smart Home | Haven |
|---|---|---|
| Interface | application legacy avec `?view=legacy` et son login historique | vue Haven par défaut + login Haven `?view=haven-login` (`frontend/src/main.tsx`) |
| Backend | `backend/app.py`, configuration et base PostgreSQL historiques | `haven/backend/app.py`, API autonome en mémoire pour la démo |
| Firmware | `firmware/sketch.ino` | `haven/wokwi/sketch.ino` |
| Diagramme Wokwi | `firmware/diagram.json` | `haven/wokwi/diagram.json` |
| Broker | configuration existante `broker/` | configuration séparée `haven/broker/` |
| Topics MQTT | `iot/groupe01/...` | `haven/haven01/...` |
| API locale | HTTPS sur le port 8443 avec `scripts/run_local.sh` | HTTP sur le port 8001 |
| Documentation | `docs/GUIDE.md` et `docs/API_MQTT.md` | ce fichier et `haven/wokwi/README.md` |

Les deux maisons peuvent utiliser un broker commun si les listeners, les comptes et les ACL sont séparés. Haven ne lit ni n’écrit les topics `iot/...` de l’ancien projet.

## 2. Lancer la démo Haven sans matériel

```bash
cd frontend
npm ci
npm run dev -- --host 0.0.0.0
```

La démo fonctionne sans API, sans broker et sans ESP32. Les mesures et les commandes sont locales et identifiées comme simulées.

Le bouton **Smart Home API** de Haven ouvre maintenant sa propre page `?view=haven-login`, et non le login legacy. Le legacy reste disponible avec `?view=legacy`. Les deux pages ont des sessions séparées : Haven utilise `haven-session`, tandis que le legacy conserve `smart-home-session`.

### Connexion administrateur Haven

Le backend Haven expose `POST /api/auth/login`, `GET /api/auth/me` et `POST /api/auth/logout`. Pour la démo locale, le compte est `admin` avec le mot de passe `haven1234`. Avant une exposition réseau, définir `HAVEN_ADMIN_USERNAME` et un mot de passe `HAVEN_ADMIN_PASSWORD` personnel ; ne pas réutiliser les identifiants du legacy. La session Bearer expire après `HAVEN_SESSION_TTL_SECONDS` secondes (8 heures par défaut).

Les routes de lecture et de commande `/api/haven/...` exigent `Authorization: Bearer <jeton Haven>`. Les routes techniques `/api/haven/telemetry` et `/api/haven/status` restent réservées à la réception du contrôleur. Le frontend n'envoie une commande API que si une session Haven est présente ; la démo locale reste utilisable sans jeton.

### Assistant IA flottant

Le dashboard Haven contient une fenêtre **AI agent** en superposition fixe, avec historique et champ de message. Sans session, ses réponses sont explicitement marquées **démo locale**. Avec une session Haven, `POST /api/haven/assistant/chat` utilise l’état du backend Haven et peut exécuter une commande validée. Sa palette suit le dashboard Haven vert/crème.

Le dashboard legacy possède également un launcher **AI agent** flottant, avec sa propre palette violet/ambre. Il réutilise le composant `AssistantPanel` existant, `/api/assistant/chat`, `smart-home-session` et les permissions du compte legacy ; il ne réutilise ni le jeton ni les routes Haven. Le grand panneau assistant legacy reste disponible.

### Masquer les icônes Haven

Dans la barre d’outils inférieure de la scène 3D, utiliser le bouton **map pin** :

- icône active : les icônes sont visibles ;
- icône inactive : **Hide equipment icons** masque les icônes des 13 équipements, des 8 capteurs et de l’ESP32 ;
- un second clic les réaffiche.

La maison 3D, les câbles et les commandes du panneau latéral restent disponibles. Ce réglage ne modifie pas l’ancien Smart Home.

## 3. Lancer le backend Haven seul

Prérequis : Python 3.11 ou supérieur.

```bash
python3 -m venv .venv-haven
. .venv-haven/bin/activate
pip install -r haven/backend/requirements.txt
HAVEN_MQTT_ENABLED=false HAVEN_API_PORT=8001 \
  python -m uvicorn haven.backend.app:app --host 0.0.0.0 --port 8001
```

Vérifier depuis un terminal serveur :

```bash
curl http://127.0.0.1:8001/api/health
curl -X POST http://127.0.0.1:8001/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"haven1234"}'
# Utiliser le token retourné pour les routes protégées :
curl http://127.0.0.1:8001/api/haven/devices \
  -H "Authorization: Bearer $HAVEN_TOKEN"
curl -X POST http://127.0.0.1:8001/api/haven/devices/pool/command \
  -H "Authorization: Bearer $HAVEN_TOKEN" \
  -H 'Content-Type: application/json' -d '{"value":"off"}'
```

Dans le dernier exemple, affecter `HAVEN_TOKEN` au champ `token` de la réponse de login. Le mode `HAVEN_MQTT_ENABLED=false` est une démo locale : la commande met à jour l’état du backend et retourne `transport: local-demo`. Ce n’est pas une preuve qu’un ESP32 physique a reçu la commande.

### Routes Haven

| Méthode et chemin | Usage |
|---|---|
| `GET /api/health` | état de l’API, du broker et les nombres de composants (public) |
| `POST /api/auth/login` | login admin Haven et retour du jeton Bearer |
| `GET /api/auth/me` | session Haven courante (Bearer requis) |
| `POST /api/auth/logout` | révocation locale du jeton présenté (Bearer requis) |
| `GET /api/haven/state` | contrôleur, 13 équipements, mesures et commandes (Bearer requis) |
| `GET /api/haven/devices` | catalogue des 13 équipements et leurs valeurs (Bearer requis) |
| `GET /api/haven/sensors` | catalogue des 8 capteurs et mesures (Bearer requis) |
| `POST /api/haven/devices/{id}/command` | commande `{ "value": "on" }` ou valeur prévue par le catalogue (Bearer requis) |
| `GET /api/haven/commands/{command_id}` | statut et accusé d’une commande (Bearer requis) |
| `POST /api/haven/assistant/chat` | réponse Haven et éventuelle commande validée (Bearer requis) |
| `POST /api/haven/telemetry` | réception HTTP de mesures et d’états d’actionneurs (contrôleur) |
| `POST /api/haven/status` | réception de l’état en ligne du contrôleur (contrôleur) |

La documentation OpenAPI est disponible sur `/docs` lorsque le backend est lancé.

## 4. Connecter Haven à MQTT

La configuration Haven utilise le listener local `1883` et le namespace `haven/haven01`. Elle ne modifie pas le listener TLS `8883` ni les ACL de l’ancien projet.

Créer les comptes et l’ACL sur la machine qui héberge Mosquitto :

```bash
sudo mkdir -p /run/haven-mosquitto
sudo cp haven/broker/acl /run/haven-mosquitto/acl
sudo mosquitto_passwd -c /run/haven-mosquitto/passwd haven-backend
sudo mosquitto_passwd /run/haven-mosquitto/passwd haven-esp32
sudo chmod 640 /run/haven-mosquitto/passwd
mosquitto -c haven/broker/mosquitto.conf
```

Renseigner les mots de passe de manière interactive, sans les committer. Démarrer ensuite le backend avec :

```bash
HAVEN_MQTT_ENABLED=true \
HAVEN_MQTT_HOST=127.0.0.1 HAVEN_MQTT_PORT=1883 \
HAVEN_MQTT_USERNAME=haven-backend \
HAVEN_MQTT_PASSWORD='CHANGE_MOI' \
python -m uvicorn haven.backend.app:app --host 0.0.0.0 --port 8001
```

Variables principales :

- `HAVEN_GROUP_ID=haven01` : doit correspondre au namespace du catalogue et des ACL ;
- `HAVEN_MQTT_HOST`, `HAVEN_MQTT_PORT` : broker accessible depuis le backend ;
- `HAVEN_MQTT_USERNAME`, `HAVEN_MQTT_PASSWORD` : compte `haven-backend` ;
- `HAVEN_MQTT_TLS=true` et `HAVEN_MQTT_CA=/chemin/ca.crt` pour un broker TLS ;
- `HAVEN_WEB_ORIGINS` : origines HTTPS autorisées si le frontend appelle l’API directement.

Le firmware utilise le compte `haven-esp32`. Les ACL autorisent uniquement :

| Topic Haven | Sens | Droit |
|---|---|---|
| `haven/haven01/commands` | backend → ESP32 | backend écrit, ESP32 lit |
| `haven/haven01/telemetry` | ESP32 → backend | ESP32 écrit, backend lit |
| `haven/haven01/status` | ESP32 → backend | ESP32 écrit, backend lit |
| `haven/haven01/ack` | ESP32 → backend | ESP32 écrit, backend lit |

Pour deux maisons sur un seul broker, conserver les topics `iot/groupe01/...` de l’ancien projet et ajouter ce listener/ACL Haven séparé. Ne pas réutiliser les mots de passe des deux namespaces.

> Le listener `1883` fourni est destiné au développement local. En production, utiliser TLS, des certificats valides, des secrets hors Git et une exposition réseau maîtrisée. `HAVEN_MQTT_TLS` concerne le **backend Python** ; le sketch fourni utilise `WiFiClient` en MQTT non TLS. Pour un broker TLS, placer une passerelle TLS devant le firmware ou adapter celui-ci avec `WiFiClientSecure` et son certificat CA.

## 5. Firmware et diagramme Wokwi Haven

Le projet complet est dans [`haven/wokwi/`](wokwi/README.md). Le diagramme est généré depuis [`config/catalog.json`](config/catalog.json), le même catalogue que le backend et le frontend.

```bash
# Après toute modification du catalogue :
python haven/scripts/generate_diagram.py

# Préparer les identifiants locaux (ne pas committer secrets.h) :
cp haven/wokwi/secrets.h.example haven/wokwi/secrets.h
# Éditer haven/wokwi/secrets.h avec WiFi, broker et groupe Haven.

# Compiler avec Arduino CLI :
arduino-cli compile --fqbn esp32:esp32:esp32 \
  --output-dir haven/wokwi/build haven/wokwi/sketch.ino
```

Installer les bibliothèques indiquées dans `haven/wokwi/libraries.txt`. Pour Wokwi en ligne, importer `haven/wokwi/diagram.json` et ajouter le sketch et les bibliothèques. Pour Wokwi CLI, utiliser `haven/wokwi/wokwi.toml` avec les fichiers `build/sketch.ino.bin` et `build/sketch.ino.elf`.

Un broker accessible depuis le PC n’est pas automatiquement joignable depuis Wokwi. Pour tester le MQTT dans Wokwi, utiliser un broker accessible par Internet ou une passerelle, avec TLS si nécessaire, comme expliqué dans le guide historique. Le diagramme et le backend HTTP peuvent être testés séparément.

## 6. Les 13 équipements commandés par l’ESP32 Haven

| ID Haven | Équipement | Actionneur MQTT | GPIO | Sortie Wokwi | Valeurs |
|---|---|---|---|---|---|
| `living` | Floor lamp | `light_living` | D2 | LED + résistance | `on`, `off` |
| `climate` | Climate | `climate` | D18 | relais | `on`, `off` |
| `ventilation` | Ventilation | `ventilation` | D19 | relais | `on`, `off` |
| `kitchen` | Island pendants | `light_kitchen` | D5 | LED + résistance | `on`, `off` |
| `speaker` | Kitchen speaker | `speaker` | D21 | relais | `on`, `off` |
| `dining` | Dining globe | `light_dining` | D13 | LED + résistance | `on`, `off` |
| `bedroom` | Bedside lamps | `light_bedroom` | D14 | LED + résistance | `on`, `off` |
| `shades` | Bedroom shade | `shades` | D22 | servomoteur | `open`, `closed` |
| `garden` | Garden lights | `light_garden` | D16 | LED + résistance | `on`, `off` |
| `pool` | **Pool light** | `light_pool` | D17 | LED + résistance | `on`, `off` |
| `irrigation` | Lawn irrigation | `irrigation` | D15 | relais | `on`, `off` |
| `gate` | Front gate | `gate` | D23 | servomoteur | `locked`, `unlocked` |
| `camera` | Garden camera | `camera` | D25 | relais d’alimentation | `on`, `off` |

Sur le composant Wokwi ESP32 DevKit v1, `D16` et `D17` sont exposés sous les noms `RX2` et `TX2`; le générateur utilise donc ces alias pour le jardin et la piscine, tandis que le firmware conserve les GPIO16/17. GPIO15 est un pin de boot sur certaines cartes ESP32 ; si la carte l’impose, choisir un autre GPIO libre dans le catalogue, le firmware et le diagramme. Les LED et relais du diagramme sont des charges basse tension de simulation, pas une installation secteur. Les relais Haven sont configurés en `npn` avec la charge sur `NO`, selon le comportement actif-au-niveau-haut du simulateur Wokwi, afin que le `HIGH` du firmware (`on`) ferme bien le contact.

La scène Haven affiche **24 fils de capteurs + 13 liens d’équipements logiques = 37 routes**. Le diagramme Wokwi contient ses propres 85 connexions physiques (alimentation, masse, signaux et charges). Le panneau Hardware liste chaque équipement, son actionneur et sa broche. Les 24 fils et le diagramme de l’ancien Smart Home restent séparés.

## 7. Les 8 capteurs Haven

| ID | Capteur | Broche(s) signal | Fils dans le catalogue |
|---|---|---|---:|
| `dht` | DHT22 | D4 | 3 |
| `ldr` | LDR | D34 | 3 |
| `pir` | PIR | D27 | 3 |
| `sr04` | HC-SR04 | D26 + D33 | 4 |
| `mq2` | MQ-2 | D35 | 3 |
| `soil` | humidité du sol | VP / GPIO36 | 3 |
| `pm25` | PM2.5 | VN / GPIO39 | 3 |
| `contact` | contact de porte | D32 | 2 |

Le potentiomètre Wokwi représente le sol et le capteur gaz représente le PM2.5 comme **proxy analogique**. Un vrai PMS5003 nécessite son driver UART sur matériel réel. La caméra Haven est commandée par relais ; aucune vidéo en direct n’est affirmée.

## 8. Option : relier le frontend Haven au backend

Par défaut, le frontend utilise le proxy relatif `/haven-api` pour le login Haven. Sans session, la démo locale ne fait aucune requête de commande. Pour configurer explicitement la passerelle en développement :

```bash
cd frontend
cp .env.example .env.local
# Dans .env.local :
# VITE_HAVEN_API_BASE_URL=/haven-api
# VITE_HAVEN_API_PROXY_TARGET=http://127.0.0.1:8001  # côté serveur Vite uniquement
npm run dev -- --host 0.0.0.0
```

Vite proxifie `/haven-api` vers le backend Haven et supprime ce préfixe avant la transmission. En production, configurer une URL HTTPS publique ou un reverse proxy équivalent ; ne pas coder `localhost` dans le code du navigateur. Les commandes changées dans Haven sont alors envoyées au backend, qui peut les publier sur `haven/haven01/commands`. En cas d’indisponibilité, la démo locale sans session continue de fonctionner ; une session API en erreur affiche une erreur au lieu de prétendre être connectée.

## 9. Lancer et tester l’ancien Smart Home

L’ancien projet conserve sa procédure et ses fichiers :

```bash
#Configuration, PostgreSQL, certificats et pile historique :
# voir docs/GUIDE.md
sh scripts/run_local.sh

# Diagramme historique :
# firmware/diagram.json + firmware/sketch.ino + firmware/wokwi.toml
```

Ne pas remplacer `firmware/diagram.json` par le diagramme Haven et ne pas changer les topics `iot/groupe01` pour Haven.

## 10. Tests et limites

```bash
# Environnement de test Haven reproductible :
python -m pip install -r haven/backend/requirements-dev.txt

# Tests du catalogue, du backend Haven et du diagramme Haven :
python -m pytest tests/test_haven_project.py -q

# Tests du frontend :
cd frontend
npm run typecheck
npm test
npm run build
```

Les tests valident les contrats JSON, l’API en mode démo et la scène, pas une compilation Arduino ou une session Wokwi réelle. Compiler le firmware et tester le broker/ESP32 sur une machine disposant de ces outils reste nécessaire avant une utilisation physique.
