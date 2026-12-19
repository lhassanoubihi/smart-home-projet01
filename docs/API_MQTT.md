# Documentation API REST et MQTT

## API (HTTPS, JSON). Authentification : `Authorization: Bearer <jeton>` (valide 2 h)
| Méthode et chemin | Rôle | Description |
|---|---|---|
| POST /api/auth/login | public | `{username,password}` -> `{token,role}` ; 429 après 5 échecs/min |
| GET /api/health | public | état API et connexion MQTT |
| GET /api/measurements/latest | tous | dernières mesures et état de l'appareil |
| GET /api/measurements/history?sensor=&start=&end= | tous | historique (ISO 8601 avec fuseau, 31 j max, 300 points max) |
| GET /api/predictions?limit= | tous | prédiction courante et historique |
| GET /api/predictions/models | tous | modèles disponibles et modèle sélectionné |
| PUT /api/predictions/models `{model_id}` | tous | sélectionne un modèle : régression logistique, Random Forest, Extra Trees ou Gradient Boosting |
| POST /api/commands | selon rôle | `{actuator,value}` -> 202 `{id,status}` |
| GET /api/commands/{id} | tous | sent, done, rejected ou expired (10 s) |
| GET /api/events?limit= | tous (invité : alertes seules) | journal |
| GET /api/cards · PATCH /api/cards/{id} `{active}` | admin | badges et révocation |

Actionneurs : led, fan, buzzer (on/off), door (open/closed), mode (auto/manual). La commande `door=open` reste ouverte jusqu'à `door=closed`; l'ouverture temporaire du badge RFID est distincte. L'invité ne peut commander que `led`. Dans la démo Web, `buzzer=on` active aussi un bip local simulé via Web Audio ; ce bip s'arrête à `buzzer=off` et n'est jamais joué en mode connecté.
Il n'existe pas encore de route de mesure de production solaire ou de consommation électrique. Les estimations de la démo sont documentées dans [SOLAR.md](SOLAR.md) et ne doivent pas être confondues avec des mesures API. Pour une future source réelle, les clients lisent un objet `energy` optionnel dans `GET /api/measurements/latest`; son absence laisse la section correspondante indisponible. Une consommation réelle peut être fournie dans `energy.consumption` (ou `consumption`) avec son propre indicateur `available` ; sans cette source, aucune valeur n'est déduite des capteurs.
La documentation OpenAPI interactive est disponible sur `/docs`.

L'API autorise les origines localhost pour Flutter Web en développement ; configurer une liste d'origines explicite avant tout déploiement Web public.

## MQTT (TLS, port 8883, QoS 1), préfixe `iot/groupe01/`
| Topic | Sens | Exemple |
|---|---|---|
| telemetry (toutes les 5 s) | ESP32 -> serveur | `{"msg_id","device_id","ts","values":{temperature,humidity,light,presence,distance,gas,door_open},"actuators":{...},"mode"}` |
| status (retenu + Last Will) | ESP32 -> serveur | `{"device_id","online":true,"mode":"auto"}` |
| alerts | ESP32 -> serveur | `{"msg_id","type":"gas","detail","ts"}` (gas, intrusion, door_left_open) |
| rfid | ESP32 -> serveur | `{"msg_id","uid":"01:02:03:04","role","granted":true,"ts"}` |
| commands | serveur -> ESP32 | `{"id","actuator":"led","value":"on","ts"}` (refusée après 30 s) |
| ack | ESP32 -> serveur | `{"id","status":"done","reason":""}` |
| cards (retenu) | serveur -> ESP32 | `{"cards":[{"uid","role","active"}]}` |
| predictions | serveur | `{"probability","label","model_version","horizon_min","timestamp"}` |

`cards` est un topic ajouté au contrat du cahier des charges, pour la révocation à distance.
Déduplication : `msg_id` unique en base ; identifiant de commande mémorisé par l'ESP32.
