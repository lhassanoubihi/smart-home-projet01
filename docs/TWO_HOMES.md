# Deux maisons, deux configurations

Ce guide donne les commandes exactes pour les deux piles logiques. Elles restent séparées dans les API, les sessions, les topics et les configurations MQTT, mais utilisent **un seul projet Wokwi et un seul ESP32** dans `shared-wokwi/`. Les fichiers historiques `backend/`, `broker/`, `firmware/` et `simulator/` ne sont pas réécrits.

| Maison | Backend | MQTT | Firmware et diagramme Wokwi actifs |
|---|---|---|---|
| Smart Home historique | `backend/app.py`, HTTPS port 8443 | `iot/<groupe>` | `shared-wokwi/sketch.ino`, `shared-wokwi/diagram.json` |
| Haven | `haven/backend/app.py`, HTTP port 8001 | `haven/haven01` | `shared-wokwi/sketch.ino`, `shared-wokwi/diagram.json` |

Les sketches et diagrammes `firmware/` et `haven/wokwi/` sont les sources de référence utilisées par le générateur du projet partagé ; ne pas les ouvrir comme deux projets actifs.

## 1. Frontend commun

Depuis la racine du dépôt :

```bash
cd frontend
npm ci
npm run dev -- --host 0.0.0.0
```

Ouvrir l’adresse affichée par Vite, généralement `http://localhost:5173`.

- La vue **Haven** est la vue par défaut (`/`).
- Le bouton **Smart Home API** de Haven ouvre son propre login `?view=haven-login`.
- L’ancienne application et son login historique sont accessibles avec `?view=legacy` ; leurs sessions ne sont pas partagées avec Haven.
- Dans Haven, le bouton **map pin** de la barre inférieure masque ou réaffiche ensemble les 13 icônes d’équipements, les 8 icônes de capteurs et l’icône du contrôleur ESP32.
- Les dashboards Haven et legacy ont chacun leur widget **AI agent** flottant : palette Haven vert/crème pour Haven, palette violet/ambre du legacy pour Smart Home. Haven utilise `/haven-api` et `haven-session`; le legacy réutilise `/api/assistant/chat`, `smart-home-session` et les droits de son compte.

La démo Haven sans session est locale par défaut : elle n’envoie aucune commande API ou MQTT. Le login Haven utilise le proxy relatif `/haven-api` par défaut. Pour configurer explicitement la passerelle, renseigner dans `frontend/.env.local` :

```dotenv
VITE_HAVEN_API_BASE_URL=/haven-api
VITE_HAVEN_API_PROXY_TARGET=http://127.0.0.1:8001
```

Le préfixe `/haven-api` est supprimé par le proxy Vite. Ne pas mettre `localhost` dans le code appelé par un navigateur distant.

Pour comparer les deux pages de connexion sur des ports distincts, lancer le backend Haven puis deux processus Vite :

```bash
# Terminal 1 — backend Haven uniquement
HAVEN_MQTT_ENABLED=false HAVEN_ADMIN_USERNAME=admin HAVEN_ADMIN_PASSWORD=haven1234 \
  python -m uvicorn haven.backend.app:app --host 0.0.0.0 --port 8001

# Terminal 2 — Haven
cd frontend
VITE_HAVEN_API_BASE_URL=/haven-api VITE_HAVEN_API_PROXY_TARGET=http://127.0.0.1:8001 \
  npm run dev -- --host 0.0.0.0 --port 5174 --strictPort

# Terminal 3 — legacy, sans modifier le serveur déjà utilisé sur 5173
cd frontend
npm run dev -- --host 0.0.0.0 --port 5175 --strictPort
```

Ouvrir `http://localhost:5174/?view=haven-login` pour Haven et `http://localhost:5175/?view=legacy` pour le legacy. Le second écran est une inspection visuelle du login historique ; une connexion legacy réelle exige toujours sa pile PostgreSQL/API configurée séparément.

Pour la démo Haven, le compte admin est `admin` / `haven1234`. Définir `HAVEN_ADMIN_USERNAME` et `HAVEN_ADMIN_PASSWORD` sur le backend avant une exposition réseau. Haven stocke son jeton dans `haven-session`; le legacy continue d’utiliser `smart-home-session`.

## 2. Smart Home historique

### Backend et pile locale

Prérequis : Python 3, PostgreSQL, Mosquitto et OpenSSL. Depuis la racine :

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Remplir .env avec les mots de passe et la configuration PostgreSQL.
# Créer la base et l’utilisateur comme indiqué dans docs/GUIDE.md.
sh scripts/run_local.sh
```

`scripts/run_local.sh` lance le broker historique, l’API HTTPS sur le port 8443 et le simulateur ESP32. Ouvrir ensuite `https://localhost:8443` et accepter le certificat de démonstration. Pour lancer seulement l’API après avoir préparé `.env` et les certificats :

```bash
set -a; . ./.env; set +a
python3 -m uvicorn backend.app:app --host 0.0.0.0 --port 8443 \
  --ssl-keyfile certs/server.key --ssl-certfile certs/server.crt
```

Le frontend historique utilise le proxy `/api` vers `VITE_API_PROXY_TARGET` (par exemple `https://localhost:8443`) ou `VITE_API_BASE_URL` en production.

### Projet Wokwi partagé

Le seul projet à ouvrir est [`shared-wokwi/](../shared-wokwi/README.md)` :

- `shared-wokwi/diagram.json` pour l’éditeur Wokwi en ligne ;
- `shared-wokwi/wokwi.toml` avec `shared-wokwi/build/sketch.ino.bin` et `shared-wokwi/build/sketch.ino.elf` pour Wokwi CLI/VS Code.

Le firmware commun conserve les topics `iot/groupe01/...` pour le legacy et `haven/haven01/...` pour Haven, avec deux clients MQTT et deux configurations distinctes. Les sources legacy restent dans `firmware/` ; ne pas les utiliser comme un second projet actif. Voir le guide du projet partagé pour le chip MCP23017, les secrets et la compilation Arduino.

## 3. Haven

### Backend en mode démo

Depuis la racine, avec Python 3.11 ou supérieur :

```bash
python3 -m venv .venv-haven
. .venv-haven/bin/activate
pip install -r haven/backend/requirements.txt
HAVEN_MQTT_ENABLED=false \
  python -m uvicorn haven.backend.app:app --host 0.0.0.0 --port 8001
```

Vérification :

```bash
curl http://127.0.0.1:8001/api/health
curl -X POST http://127.0.0.1:8001/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"haven1234"}'
# Affecter le token à HAVEN_TOKEN, puis utiliser les routes protégées :
curl http://127.0.0.1:8001/api/haven/devices -H "Authorization: Bearer $HAVEN_TOKEN"
curl -X POST http://127.0.0.1:8001/api/haven/devices/pool/command \
  -H "Authorization: Bearer $HAVEN_TOKEN" \
  -H 'Content-Type: application/json' -d '{"value":"off"}'
```

En mode `local-demo`, une réponse `202` et un transport `local-demo` signifient que l’état simulé du backend a été mis à jour. Cela ne prouve pas la réception par un ESP32 physique.

### MQTT Haven facultatif

La configuration séparée est dans `haven/broker/`. Créer les comptes `haven-backend` et `haven-esp32`, puis lancer :

```bash
mosquitto -c haven/broker/mosquitto.conf
```

Le backend MQTT se configure avec `HAVEN_MQTT_ENABLED=true`, `HAVEN_MQTT_HOST`, `HAVEN_MQTT_PORT`, `HAVEN_MQTT_USERNAME=haven-backend` et `HAVEN_MQTT_PASSWORD`. Le firmware utilise `haven-esp32`. Les topics sont `haven/haven01/commands`, `telemetry`, `status` et `ack`; les topics `iot/...` de l’ancienne maison ne sont pas utilisés. `HAVEN_MQTT_TLS` concerne le backend ; le sketch Haven est en MQTT non TLS (`WiFiClient`), donc utiliser une passerelle TLS ou adapter le firmware pour un broker TLS direct. Voir [haven/README.md](../haven/README.md) pour les ACL et les limites.

### Diagramme et firmware Haven dans le projet partagé

Le catalogue `haven/config/catalog.json` reste la source logique des 13 équipements et des 8 capteurs. Après une modification du catalogue, régénérer d’abord la source Haven puis le diagramme actif :

```bash
python haven/scripts/generate_diagram.py
python shared-wokwi/generate_diagram.py
```

Le projet actif est uniquement [`shared-wokwi/](../shared-wokwi/README.md)`. Son firmware utilise un expanseur Haven à l’adresse `0x21` pour les onze sorties numériques ; les stores et le portail utilisent GPIO16/`RX2` et GPIO25/`D25`. Les sources `haven/wokwi/` ne doivent pas être ouvertes comme un second projet. Les relais Haven restent en logique active-haut (`npn`) avec la charge sur `NO`.

## 4. Contrôles avant utilisation matérielle

```bash
# Environnement de test Haven reproductible :
python -m pip install -r haven/backend/requirements-dev.txt

# Contrats Haven (catalogue, sources, firmware et API démo) :
PYTHONPATH=. python -m pytest tests/test_haven_project.py -q

# Projet Wokwi unique (un ESP32, expanders et namespaces MQTT) :
PYTHONPATH=. python -m pytest tests/test_shared_wokwi.py -q

# Frontend :
cd frontend
npm run typecheck
npm test
npm run build
```

Ces contrôles valident la cohérence des fichiers et la démo. La compilation Arduino CLI du firmware partagé, une session Wokwi réelle et le contrôle de l’ESP32 avec les deux brokers restent à effectuer sur une machine disposant de ces outils ; aucun résultat matériel n’est présumé.
