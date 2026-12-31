# Haven — seconde maison intelligente

Haven est une pile logique distincte de l’ancien **Smart Home**. Les deux interfaces restent accessibles depuis le frontend, mais leurs backends, topics MQTT, authentifications, sessions et configurations MQTT ne sont pas mélangés. Leur matériel Wokwi est en revanche partagé : le projet actif est [`../shared-wokwi/`](../shared-wokwi/README.md), avec un seul ESP32. Le guide de lancement comparatif est [`../docs/TWO_HOMES.md`](../docs/TWO_HOMES.md).

> Les ajouts Haven ne réécrivent pas les fichiers historiques `backend/`, `firmware/`, `broker/`, `simulator/` ou l’application legacy `frontend/src/main.jsx`. Les modifications déjà présentes dans la branche sont conservées.

## 1. Architecture des deux maisons

| Élément | Ancien Smart Home | Haven |
|---|---|---|
| Interface | application legacy avec `?view=legacy` et son login historique | vue Haven par défaut + login Haven `?view=haven-login` (`frontend/src/main.tsx`) |
| Backend | `backend/app.py`, configuration et base PostgreSQL historiques | `haven/backend/app.py`, API autonome en mémoire pour la démo |
| Firmware actif | `shared-wokwi/sketch.ino` (source legacy dans `firmware/`) | `shared-wokwi/sketch.ino` (source Haven dans `haven/wokwi/`) |
| Diagramme Wokwi actif | `shared-wokwi/diagram.json` | `shared-wokwi/diagram.json` |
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

## 5. Firmware et diagramme Wokwi dans le projet partagé

Le projet actif est [`../shared-wokwi/`](../shared-wokwi/README.md). Le catalogue [`config/catalog.json`](config/catalog.json) reste la source logique des équipements et capteurs ; les fichiers `haven/wokwi/` sont des sources de référence, pas un second projet à ouvrir.

Après une modification du catalogue :

```bash
python haven/scripts/generate_diagram.py
python shared-wokwi/generate_diagram.py
```

Pour compiler et lancer la simulation unique, copier `shared-wokwi/secrets.h.example` vers `shared-wokwi/secrets.h`, renseigner les deux configurations MQTT séparément, puis suivre les commandes Arduino CLI et VS Code du [guide du projet partagé](../shared-wokwi/README.md). Ne pas utiliser `haven/wokwi/secrets.h` comme configuration du firmware partagé.

Un broker accessible depuis le PC n’est pas automatiquement joignable depuis Wokwi. Pour tester le MQTT dans Wokwi, utiliser un broker accessible par Internet ou une passerelle, avec TLS si nécessaire. La compatibilité du broker privé avec `wokwi-cli` reste à valider ; le backend HTTP et les tests statiques peuvent être exécutés séparément.

## 6. Les 13 équipements commandés par l’ESP32 Haven

| ID Haven | Équipement | Actionneur MQTT | Sortie dans le projet partagé | Valeurs |
|---|---|---|---|---|
| `living` | Floor lamp | `light_living` | expanseur `0x21`, GPA0 | `on`, `off` |
| `climate` | Climate | `climate` | expanseur `0x21`, GPA1 | `on`, `off` |
| `ventilation` | Ventilation | `ventilation` | expanseur `0x21`, GPA2 | `on`, `off` |
| `kitchen` | Island pendants | `light_kitchen` | expanseur `0x21`, GPA3 | `on`, `off` |
| `speaker` | Kitchen speaker | `speaker` | expanseur `0x21`, GPA4 | `on`, `off` |
| `dining` | Dining globe | `light_dining` | expanseur `0x21`, GPA5 | `on`, `off` |
| `bedroom` | Bedside lamps | `light_bedroom` | expanseur `0x21`, GPA6 | `on`, `off` |
| `shades` | Bedroom shade | `shades` | GPIO16, endpoint Wokwi `RX2` | `open`, `closed` |
| `garden` | Garden lights | `light_garden` | expanseur `0x21`, GPA7 | `on`, `off` |
| `pool` | **Pool light** | `light_pool` | expanseur `0x21`, GPB0 | `on`, `off` |
| `irrigation` | Lawn irrigation | `irrigation` | expanseur `0x21`, GPB1 | `on`, `off` |
| `gate` | Front gate | `gate` | GPIO25, endpoint Wokwi `D25` | `locked`, `unlocked` |
| `camera` | Garden camera | `camera` | expanseur `0x21`, GPB2 | `on`, `off` |

Les broches `D16`/`D17` du catalogue sont les noms logiques des sources Haven ; le projet partagé n’utilise plus ces sorties directement. Les relais sont configurés en `npn` avec la charge sur `NO`, pour que `HIGH` (`on`) ferme le contact. Le bus I²C utilise GPIO15/`D15` ; sur une carte physique, vérifier le strapping de cette broche avant une installation réelle. Les LED et relais du diagramme sont des charges basse tension de simulation, pas une installation secteur.

La scène Haven affiche **24 fils de capteurs + 13 liens d’équipements logiques = 37 routes**. Le diagramme actif `shared-wokwi/diagram.json` contient 227 connexions physiques et partage les huit capteurs avec le legacy. Le panneau Hardware liste chaque équipement, son actionneur et sa broche logique ; l’adressage physique complet est dans [shared-wokwi/README.md](../shared-wokwi/README.md).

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

# Sources legacy conservées pour l'audit :
# firmware/diagram.json + firmware/sketch.ino
# Le seul projet Wokwi actif est shared-wokwi/wokwi.toml + shared-wokwi/diagram.json.
```

Ne pas remplacer les sources legacy par le diagramme Haven et ne pas changer les topics `iot/groupe01` pour Haven. Les deux namespaces restent séparés dans le firmware partagé.

## 10. Tests et limites

```bash
# Environnement de test Haven reproductible :
python -m pip install -r haven/backend/requirements-dev.txt

# Tests du catalogue, du backend Haven et des sources Haven :
python -m pytest tests/test_haven_project.py -q

# Tests du projet Wokwi unique :
python -m pytest tests/test_shared_wokwi.py -q

# Tests du frontend :
cd frontend
npm run typecheck
npm test
npm run build
```

Les tests valident les contrats JSON, l’API en mode démo, la scène et le projet partagé, pas une compilation Arduino ou une session Wokwi réelle. Compiler le firmware partagé et tester les deux brokers avec l’ESP32 sur une machine disposant de ces outils reste nécessaire avant une utilisation physique.
