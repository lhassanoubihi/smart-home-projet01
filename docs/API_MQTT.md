# Documentation API REST et MQTT

## API (HTTPS, JSON). Authentification : `Authorization: Bearer <jeton>` (valide 2 h)
| Méthode et chemin | Rôle | Description |
|---|---|---|
| POST /api/auth/login | public | `{username,password}` -> `{token,role,username,id,features}` ; 429 après 5 échecs/min |
| GET /api/auth/me | tous | profil courant et permissions effectives des modules |
| GET /api/modules | tous | jardin, qualité de l’air et assistant vocal avec état activé |
| GET /api/health | public | état API et connexion MQTT |
| GET /api/measurements/latest | tous | dernières mesures et état de l'appareil |
| GET /api/measurements/history?sensor=&start=&end= | tous | historique (ISO 8601 avec fuseau, 31 j max, 300 points max) |
| GET /api/predictions?limit= | tous | prédiction courante et historique |
| GET /api/predictions/models | tous | modèles disponibles et modèle sélectionné |
| PUT /api/predictions/models `{model_id}` | tous | sélectionne un modèle : régression logistique, Random Forest, Extra Trees ou Gradient Boosting |
| POST /api/commands | selon rôle | `{actuator,value}` -> 202 `{id,status}` |
| GET /api/assistant/commands | `voice_assistant` | catalogue exhaustif des actions, scénarios et permissions |
| POST /api/assistant/chat | `voice_assistant` | `{message}` -> réponse et éventuelle action validée |
| GET /api/commands/{id} | auteur ou admin | sent, done, rejected ou expired (10 s) ; 403 pour un autre compte |
| GET /api/events?limit= | tous (invité : alertes seules) | journal |
| GET /api/cards · PATCH /api/cards/{id} `{active,location}` | admin | badges, emplacement et révocation |
| GET /api/users · POST /api/users | admin | liste et création des comptes, rôle et modules initiaux |
| PATCH /api/users/{id} | admin | rôle, activation, mot de passe et modules par utilisateur |
| DELETE /api/users/{id} | admin | retrait logique, révocation des badges et conservation du journal |

Actionneurs : `led`, `fan`, `buzzer`, `pump` (on/off), `door` (open/closed), `mode` (auto/manual), et les dix zones `light_salon`, `light_cuisine`, `light_salle_de_bain`, `light_entree`, `light_chambre`, `light_bureau`, `light_gite`, `light_garage`, `light_jardin`, `light_piscine` (on/off). `led` et `light_salon` pilotent le salon ; les autres zones sont indépendantes. La commande `door=open` reste ouverte jusqu'à `door=closed`; l'ouverture temporaire du badge RFID est distincte. L'invité ne peut commander que `led` et `light_salon`. `pump` exige le rôle resident/admin **et** le module `garden` activé pour le compte. Les modules `air_quality` et `voice_assistant` sont également contrôlés par les permissions ; l’assistant vocal utilise la reconnaissance du navigateur et ne transfère pas d’audio à l’API. Le chat retourne une action validée que le frontend transmet à `/api/commands` ; il ne publie pas une seconde fois sur MQTT. Les scénarios connectés sont envoyés comme plusieurs commandes successives, sans transaction MQTT atomique : en cas d’échec en cours de route, les commandes déjà acceptées par l’API restent effectives et le client doit signaler ce cas partiel. `GEMINI_API_KEY` est lue uniquement par le backend. Dans la démo Web, `buzzer=on` active aussi un bip local simulé via Web Audio ; ce bip s'arrête à `buzzer=off` et n'est jamais joué en mode connecté. Voir [ASSISTANT.md](ASSISTANT.md) pour le catalogue complet.
Il n'existe pas encore de route de mesure de production solaire ou de consommation électrique. Les estimations de la démo sont documentées dans [SOLAR.md](SOLAR.md) et ne doivent pas être confondues avec des mesures API. Pour une future source réelle, les clients lisent un objet `energy` optionnel dans `GET /api/measurements/latest`; son absence laisse la section correspondante indisponible. Une consommation réelle peut être fournie dans `energy.consumption` (ou `consumption`) avec son propre indicateur `available` ; sans cette source, aucune valeur n'est déduite des capteurs.
La documentation OpenAPI interactive est disponible sur `/docs`.

L'API autorise les origines localhost pour Flutter Web en développement ; configurer une liste d'origines explicite avant tout déploiement Web public.

## MQTT (TLS, port 8883, QoS 1), préfixe `iot/groupe01/`
| Topic | Sens | Exemple |
|---|---|---|
| telemetry (toutes les 5 s) | ESP32 -> serveur | `{"msg_id","device_id","ts","values":{temperature,humidity,light,presence,distance,gas,door_open,soil_moisture,pm25},"actuators":{led,fan,door,buzzer,pump,light_salon,light_cuisine,light_salle_de_bain,light_entree,light_chambre,light_bureau,light_gite,light_garage,light_jardin,light_piscine},"mode"}` |
| status (retenu + Last Will) | ESP32 -> serveur | `{"device_id","online":true,"mode":"auto"}` |
| alerts | ESP32 -> serveur | `{"msg_id","type":"gas","detail","ts"}` (gas, air_quality, intrusion, door_left_open) |
| rfid | ESP32 -> serveur | `{"msg_id","uid":"01:02:03:04","role","granted":true,"ts"}` |
| commands | serveur -> ESP32 | `{"id","actuator":"light_cuisine","value":"on","ts"}` (refusée après 30 s ; `led` reste accepté pour le salon) |
| ack | ESP32 -> serveur | `{"id","status":"done","reason":""}` |
| cards (retenu) | serveur -> ESP32 | `{"cards":[{"uid","role","active","location"}]}` |
| predictions | serveur | `{"probability","label","model_version","horizon_min","timestamp"}` |

`soil_moisture` (%) et `pm25` (µg/m³) sont optionnelles : un ancien émetteur peut omettre ces clés. Leur absence n’est jamais remplacée par une mesure fictive en mode connecté. Les permissions sont vérifiées sur `/api/auth/me`, `/api/modules`, les mesures et les commandes.

`cards` est un topic ajouté au contrat du cahier des charges, pour la révocation à distance.
Déduplication : `msg_id` unique en base ; identifiant de commande mémorisé par l'ESP32.
