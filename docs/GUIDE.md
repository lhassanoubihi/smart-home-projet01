# Guide de lancement

## A. Démo locale (Linux ou WSL), avec ESP32 virtuel Python
1. `sudo apt install postgresql mosquitto openssl` puis `pip install -r requirements.txt`
2. Créer une base : `sudo -u postgres createuser -P smarthome` puis `sudo -u postgres createdb -O smarthome smarthome`
3. `cp .env.example .env` et remplacer tous les `CHANGER`
4. `sh scripts/run_local.sh`, ouvrir https://localhost:8443 (comptes : admin, resident, invite)

Pilotage manuel du capteur virtuel (autre terminal, variables de .env chargées) :
`python3 simulator/device_sim.py --interactive` (arrêter d'abord le simulateur automatique : même identifiant MQTT).

## B. Wokwi avec un broker public TLS
Wokwi ne peut pas joindre un broker sur votre PC sans passerelle : utiliser un broker accessible par Internet (ex. HiveMQ Cloud, offre gratuite).
1. Créer deux comptes sur le broker : `esp32-groupe01` et `backend` (restreindre les droits comme dans broker/acl si l'offre le permet).
2. Sur wokwi.com : nouveau projet ESP32, copier `sketch.ino`, `diagram.json`, `libraries.txt`, `secrets.h` (onglets du projet).
3. Dans `secrets.h` : hôte et mot de passe du broker.
4. Dans `.env` : `MQTT_HOST=<hôte>`, `MQTT_CA=` (vide : autorités système), `MQTT_BACKEND_PASSWORD=...`
5. Lancer l'API seule : `set -a; . ./.env; set +a; uvicorn backend.app:app --port 8443 --ssl-keyfile certs/server.key --ssl-certfile certs/server.crt`
   (certificats : `sh scripts/gen_certs.sh certs`). Pour la prédiction immédiate : `python3 scripts/seed_history.py`.

Interaction Wokwi : cliquer sur un capteur pour changer sa valeur ; MFRC522 : Blue = résident, Green = invité, Yellow = révoqué, Red = inconnu ; l'interrupteur = contact de porte.

## C. Serveur Cloud (VPS) avec Docker
Configuration fournie, **non testée** (à valider sur votre serveur).
1. `sh scripts/gen_certs.sh certs DNS:votre-domaine,DNS:mosquitto,DNS:localhost` (en production : Let's Encrypt pour Nginx)
2. `docker run --rm -v "$PWD/certs:/c" eclipse-mosquitto:2 sh -c 'mosquitto_passwd -c -b /c/passwd backend MOTDEPASSE && mosquitto_passwd -b /c/passwd esp32-groupe01 AUTRE && chmod 644 /c/passwd'`
3. Remplir `.env` (dont DB_PASSWORD), puis `docker compose --env-file .env -f deploy/docker-compose.yml up -d --build`
4. Ouvrir seulement les ports 443 et 8883.

## D. Tests et notebook
`pytest tests -v` (PGBIN=/chemin/vers/postgresql/bin si différent) ; `jupyter notebook ml/notebook_presence.ipynb`
Sauvegarde : `DATABASE_URL=... sh scripts/backup.sh`
