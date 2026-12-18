#!/bin/sh
# Demo locale (Linux). Prerequis : PostgreSQL, mosquitto, openssl, pip install -r requirements.txt
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Copiez .env.example vers .env et changez les mots de passe"; exit 1; }
set -a; . ./.env; set +a
[ -f certs/ca.crt ] || sh scripts/gen_certs.sh certs
rm -f certs/passwd; touch certs/passwd
mosquitto_passwd -b certs/passwd backend "$MQTT_BACKEND_PASSWORD"
mosquitto_passwd -b certs/passwd "esp32-$GROUP_ID" "$MQTT_DEVICE_PASSWORD"
if [ "$(id -u)" = 0 ]; then chmod 644 certs/passwd; else chmod 600 certs/passwd; fi
mosquitto -c broker/mosquitto.conf & B=$!
python3 -m uvicorn backend.app:app --port 8443 --ssl-keyfile certs/server.key --ssl-certfile certs/server.crt --timeout-graceful-shutdown 3 & A=$!
sleep 4
python3 scripts/seed_history.py
python3 simulator/device_sim.py & S=$!
trap 'kill $S $A $B' EXIT INT TERM
echo "Dashboard : https://localhost:8443  (accepter le certificat de demo)"
wait
