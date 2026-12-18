#!/bin/sh
# Autorite de certification locale + certificat serveur (broker MQTT et HTTPS). Demo uniquement.
set -eu
D=${1:-certs}; SAN=${2:-DNS:localhost,IP:127.0.0.1,DNS:mosquitto}
mkdir -p "$D"; cd "$D"
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=SmartHome-CA" -keyout ca.key -out ca.crt \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=localhost" -keyout server.key -out server.csr 2>/dev/null
printf "subjectAltName=%s\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature,keyEncipherment\nbasicConstraints=CA:FALSE\nauthorityKeyIdentifier=keyid\n" "$SAN" > ext.cnf
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 825 -extfile ext.cnf -out server.crt 2>/dev/null
rm server.csr ext.cnf; chmod 644 server.key
echo "Certificats dans $D/"
