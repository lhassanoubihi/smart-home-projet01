# Rapport détaillé — Smart Home, modules et administration

**Projet 01 · version du 19 décembre 2026**  
**Périmètre :** interface Web, API/PostgreSQL, firmware ESP32, Wokwi, MQTT/HiveMQ, tests et documentation.

## 1. Résumé exécutif

Cette version ajoute une couche de modules optionnels sans rompre les fonctions existantes. La villa 3D propose deux accessoires indépendants — badge RFID et carte d’information — avec des réglages d’affichage persistants. Le tableau de bord présente le jardin automatisé, la qualité de l’air et un assistant vocal. L’administration dispose d’un vrai espace de gestion des utilisateurs, des rôles et des permissions par module.

La chaîne logicielle est synchronisée : `sketch.ino`, `diagram.json`, `wokwi.toml`, simulateur Python, API, schéma SQL, topics MQTT et documentation. Les anciens capteurs, les droits RFID, les thèmes et la distinction démo/connexion sont conservés.

## 2. Traçabilité des exigences

| Exigence | Implémentation | Vérification |
|---|---|---|
| Badge RFID visible dans la 3D | Groupe Three.js `rfid-badge-marker` près de l’entrée | construction de scène testée |
| Carte d’information visible dans la 3D | Groupe `information-card-marker` avec support et libellé | construction de scène testée |
| Affichage oui/non pour chacun | Deux switches accessibles, stockage `smart-home-scene-overlays` | build React + revue des props |
| Jardin intelligent | `soil_moisture`, pompe `pump`, hystérésis 35/60 % | tests simulateur garden |
| Qualité de l’air | `pm25`, alerte `air_quality`, seuils 35/25 µg/m³ | test simulateur PM2.5 |
| Assistant vocal | reconnaissance française et synthèse locale du navigateur | interface conditionnelle ; compatibilité navigateur à tester |
| Gestion admin complète | CRUD logique des comptes, rôles, activation, mot de passe, modules | test d’intégration ajouté |
| Synchronisation Wokwi/HiveMQ | broches GPIO36/VP, GPIO39/VN et GPIO16/RX2, relais, topics et modèle HiveMQ | JSON valide ; compilation Wokwi à faire localement |
| Présentation et guides | `PRESENTATION.md`, `GUIDE.md`, rapport Markdown/PDF | livrables du dossier `docs/` |
| Déploiement | build Pages via PR vers `main` | workflow configuré ; vérification publique après merge |

## 3. Architecture logicielle

```text
React / PWA
  ├── démo locale (aucun appel MQTT)
  └── apiRequest() → API HTTPS
        ├── FastAPI + JWT + contrôle des rôles/permissions
        ├── PostgreSQL
        └── client MQTT/TLS QoS 1
              └── ESP32 C++ ou Device Python
```

Le frontend utilise des URL relatives en développement/production lorsque possible. `VITE_API_BASE_URL` et `VITE_API_PROXY_TARGET` permettent de configurer un backend distinct sans coder une adresse locale dans le navigateur.

### 3.1 Nouveaux fichiers principaux

- `frontend/src/ModulesPanel.jsx` : modules, assistant vocal et administration.
- `frontend/src/modules.css` : styles responsives des modules et comptes.
- `frontend/src/scene-overlays.css` : contrôles des accessoires 3D.
- `broker/hivemq.conf`, `broker/README.md` : modèle HiveMQ et contrat des topics.
- `docs/PRESENTATION.md`, `docs/Rapport_Smart_Home_Modules.md` : livrables de présentation.

## 4. Base de données et permissions

### 4.1 Extensions compatibles

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT 'Entrée';

CREATE TABLE IF NOT EXISTS user_features (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, feature)
);
```

Les modules sont `garden`, `air_quality` et `voice_assistant`. Les valeurs par défaut des résidents/invités sont jardin et air activés, voix désactivée ; les admins ont tous les modules par défaut. Une ligne explicite dans `user_features` permet de désactiver même un module d’un admin. Les permissions effectives sont renvoyées par `/api/auth/me` et `/api/modules`.

### 4.2 Règles de gestion

- Seul un admin peut lister/créer/modifier/retirer des comptes.
- Un admin ne peut pas retirer son propre accès administrateur.
- La maison conserve au moins un administrateur actif.
- La désactivation ou le retrait révoque les badges et bloque les JWT restants via `current_user`.
- Le retrait est logique : les commandes et événements restent rattachés à l’utilisateur pour l’audit.
- Les mots de passe sont hachés avec `scrypt` et ne sont jamais renvoyés par l’API.

## 5. API REST

### 5.1 Profil et modules

```http
GET /api/auth/me
Authorization: Bearer <jwt>
```

Réponse simplifiée :

```json
{
  "id": 2,
  "username": "resident",
  "role": "resident",
  "active": true,
  "features": {
    "garden": true,
    "air_quality": true,
    "voice_assistant": false
  }
}
```

`GET /api/modules` renvoie les libellés, descriptions et états effectifs des trois modules.

### 5.2 Administration

| Route | Action |
|---|---|
| `GET /api/users` | liste des comptes et permissions |
| `POST /api/users` | création avec identifiant, mot de passe, rôle et modules |
| `PATCH /api/users/{id}` | rôle, actif, mot de passe et modules |
| `DELETE /api/users/{id}` | retrait logique et révocation des badges |

Exemple de création :

```json
{
  "username": "claire",
  "password": "mot-de-passe-temporaire",
  "role": "resident",
  "features": {
    "garden": true,
    "air_quality": false,
    "voice_assistant": true
  }
}
```

### 5.3 Commandes et mesures

`pump` accepte `on`/`off` et exige le module `garden`. Les mesures `soil_moisture` et `pm25` sont filtrées si leur module est désactivé pour un non-admin. Les historiques de ces capteurs appliquent la même règle. Les anciennes télémesures sans ces deux clés restent valides.

Les badges acceptent maintenant `active` et `location` dans `PATCH /api/cards/{id}`. Les emplacements possibles sont l’entrée, les pièces principales et le jardin.

## 6. Firmware et Wokwi

### 6.1 Broches

| Fonction | Broche | Commentaire |
|---|---|---|
| Humidité du sol | GPIO36 / VP | potentiomètre Wokwi, pourcentage calculé |
| PM2.5 | GPIO39 / VN | proxy analogique Wokwi, à remplacer par driver réel si disponible |
| Relais pompe | GPIO16 / RX2 | sortie numérique |
| Relais des neuf autres zones | MCP23017, SDA GPIO17 / TX2, SCL GPIO15 / D15 | `GPA0…GPA7` puis `GPB0`, adresse `0x20` |
| Boutons locaux | MCP23017, adresse `0x21` | quatorze entrées active-bas, canaux `0…6` et `8…14` |
| RFID | D5/D18/D23/D19/D22 | comportement existant conservé |
| Capteurs historiques | D4/D34/D35/D27/D26/D33/D32 | inchangés |

### 6.2 Règles ajoutées

- Lecture du sol et de PM2.5 à chaque cycle.
- Pompe automatique avec hystérésis pour éviter les cycles rapides.
- Alerte `air_quality` à 35 µg/m³ et retour au calme à 25 µg/m³.
- Télémétrie `values.soil_moisture`, `values.pm25` et `actuators.pump`.
- Commande MQTT `pump` avec accusé `done`/`rejected`.
- Commandes `light_salon` et `light_*` avec télémétrie des dix zones ; sans expander, les neuf zones hors salon sont refusées explicitement.

### 6.3 Diagramme

`diagram.json` contient les capteurs historiques, le relais de pompe, deux `chip-mcp23017`, neuf relais et leurs charges LED basse tension avec résistances, plus quatorze boutons de commande. Les connexions I²C utilisent `TX2`/`D15`. Le premier expander (`0x20`) utilise `GPA0…GPA7` puis `GPB0` pour les neuf relais ; le second (`0x21`) utilise `GPA0…GPA6` et `GPB0…GPB6` (canaux Adafruit `0…6` et `8…14`) pour les boutons. Le chip externe est épinglé dans `dependencies`; `wokwi.toml` conserve les chemins Arduino attendus. Le JSON et les références de composants sont validés par `tests/test_firmware_diagram.py` et `tests/test_wokwi_local_commands.py`.

**Limite :** la compilation Arduino est validée par GitHub Actions avec des paramètres factices. Le chargement du chip et les clics dans Wokwi restent à valider sur le poste de développement ; aucun secret de production n’est utilisé par ce contrôle.

## 7. MQTT et HiveMQ

Le préfixe reste `iot/groupe01/`. Les nouveaux objets utilisent les topics existants :

```json
{
  "msg_id": "esp32-groupe01-...-42",
  "device_id": "esp32-groupe01",
  "ts": 1766000000,
  "values": {
    "temperature": 23.4,
    "humidity": 47,
    "soil_moisture": 42.1,
    "pm25": 8.2,
    "gas": 16
  },
  "actuators": {
    "led": true,
    "fan": false,
    "door": false,
    "buzzer": false,
    "pump": false
  },
  "mode": "auto"
}
```

`broker/acl` autorise l’ESP32 à écrire telemetry/status/alerts/rfid/ack et à lire commands/cards. Le backend conserve les droits d’écriture des commandes, cartes et prédictions. Aucun droit large n’est ajouté pour les nouveaux modules.

`broker/hivemq.conf` documente un listener TLS 8883, des keystores et une authentification par identifiants. Les variables `HIVEMQ_KEY_STORE_PASSWORD` et `HIVEMQ_TRUST_STORE_PASSWORD` doivent être fournies hors Git. Les propriétés exactes sont à adapter à la version HiveMQ utilisée.

## 8. Interface et accessibilité

- Les switches 3D ont `role="switch"` et `aria-checked`.
- Les modules affichent explicitement `ACTIF`, `DÉSACTIVÉ`, `Non autorisé` ou `Mesure indisponible`.
- Les formulaires admin ont des labels et des états de chargement.
- Le voice assistant indique si la reconnaissance n’est pas disponible ou si le microphone est refusé.
- Les styles utilisent les variables Light/Dark existantes et une mise en page responsive à 700 px.
- Les animations vocales respectent `prefers-reduced-motion`.

## 9. Tests et résultats

### Contrôles exécutés dans le sandbox

- `npm ci` : 67 dépendances installées, aucune vulnérabilité signalée par npm.
- `npm run build` : réussite, 2264 modules transformés ; avertissement de chunk Three.js > 500 kB uniquement.
- Tests Node de démo : mesures `soil_moisture`/`pm25`, commande `pump` et historique OK.
- Construction Three.js avec canvas simulé : les deux marqueurs sont présents dans la scène.
- `pytest tests/test_door_commands.py` : **3 réussis**.
- `pytest tests/test_modules.py -k 'garden or pm25'` : **2 réussis**.
- Import du backend avec variables factices : OK.
- Compilation Python et validation JSON : OK.

### Tests ajoutés mais non exécutés ici

`tests/test_modules.py::test_admin_user_permissions_and_revocation` nécessite la pile PostgreSQL/Mosquitto du fixture `stack`. Les binaires ne sont pas disponibles dans ce sandbox et l’installation apt est bloquée par le réseau. Le test complet `pytest tests -v` reste à lancer sur une machine avec cette pile.

Le test E2E de déduplication a été adapté de 7 à 9 mesures puisque le simulateur publie désormais les deux capteurs optionnels. Les tests de porte et RFID existants restent inchangés.

## 10. Déploiement et exploitation

1. Lancer les tests sur une pile complète et compiler le firmware.
2. Vérifier le build frontend et les parcours Light/Dark, démo, 3D et admin.
3. Pousser la branche de session et ouvrir une PR vers `main`.
4. Merger la PR pour déclencher GitHub Pages ; vérifier l’URL publique.
5. Déployer API/PostgreSQL/Mosquitto ou HiveMQ sur le VPS avec les secrets hors Git.
6. Enregistrer une nouvelle vidéo si une capture à jour est nécessaire.

Le workflow Pages ne déploie que `frontend/dist`. Une réussite Pages ne signifie pas que le backend ou le broker sont en production.

## 11. Conclusion

La version relie une expérience 3D et Web complète à une chaîne IoT réellement configurable. Les modules sont optionnels, les permissions sont côté serveur et les simulations sont distinguées des mesures. Les principaux points de validation restants sont la compilation Wokwi, le test de la pile PostgreSQL/Mosquitto et la configuration réelle de HiveMQ.
