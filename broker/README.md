# Broker MQTT

## Topics partagés

Le préfixe est `iot/groupe01/` (ou `GROUP_ID` dans l’API et le firmware).

| Topic | Émetteur | Contenu |
| --- | --- | --- |
| `telemetry` | ESP32 / simulateur | `values` : température, humidité, lumière, présence, distance, gaz, contact, `soil_moisture`, `pm25` ; `actuators` : LED, ventilateur, porte, buzzer, `pump` |
| `status` | ESP32 / backend | état en ligne et mode auto/manuel, message retained |
| `commands` | backend | `{id, actuator, value, ts}` ; `pump` accepte `on`/`off` |
| `ack` | ESP32 / simulateur | confirmation ou refus d’une commande |
| `cards` | backend | badges, rôle, actif et emplacement, message retained |
| `rfid` | ESP32 / simulateur | UID, rôle et décision d’accès |
| `alerts` | ESP32 / simulateur | `gas`, `air_quality`, `intrusion`, etc. |
| `predictions` | backend | prédiction de présence du modèle ML |

Les mesures `soil_moisture` et `pm25` sont optionnelles dans l’API : un ancien
émetteur peut continuer à publier les sept mesures d’origine. En mode connecté,
une absence de mesure reste affichée comme indisponible ; seule la démo locale
injecte des valeurs simulées.

## Mosquitto et HiveMQ

`mosquitto.conf` et `acl` constituent la pile de test locale avec TLS obligatoire.
`hivemq.conf` est le modèle de configuration HiveMQ pour le même port TLS 8883.
Les keystores, les mots de passe et le fichier `hivemq-users.properties` doivent
être fournis par l’exploitant et ne jamais être versionnés. Les droits sont les
mêmes que dans `acl` : l’ESP32 ne peut pas publier de commande ni lire les
prédictions ; le backend ne peut pas usurper les télémesures de l’appareil.

Pour HiveMQ, adapter les noms de keystores et les propriétés d’authentification à
la version du serveur, puis tester la connexion avec un client TLS et vérifier les
refus ACL. Ne pas désactiver TLS pour contourner une erreur de certificat.
