# Projet 01 — Smart Home (IoT + Machine Learning)
| Dossier | Contenu |
|---|---|
| firmware/ | projet Wokwi ESP32 (sketch.ino, diagram.json, libraries.txt, secrets.h à compléter) |
| backend/ | API FastAPI, ingestion MQTT, dashboard |
| frontend/ | application Web responsive React installable (PWA), plan SVG et scène 3D |
| mobile_app/ | application Flutter Android, alternative mobile native |
| db/ | schéma PostgreSQL |
| broker/ | Mosquitto TLS + ACL |
| ml/ | dataset synthétique, notebook, modèle, inférence |
| simulator/ | ESP32 virtuel en Python |
| tests/ | 16 tests de bout en bout |
| deploy/ | Docker + Nginx (non testé) |
| docs/ | rapport PDF, guide, API/MQTT, schémas, script et capture vidéo |

Commencer par `docs/GUIDE.md`.

## Plan interactif (React + SVG)

L'interface recommandée se trouve dans `frontend/`. Elle affiche un plan interactif et une villa 3D agrandie avec deux ailes : salon, cuisine, salle de bain, entrée, chambre, bureau, gîte, garage, piscine et jardin. Le dock latéral et les points de vue 3D ouvrent chaque zone précisément. Les lampes, le ventilateur, la porte (`open`/`closed`) et l'alarme sont reliés aux commandes de l'API.

1. Démarrer l'API et PostgreSQL en suivant `docs/GUIDE.md`.
2. Dans `frontend/`, lancer `npm install` puis `npm run dev`.
3. Ouvrir l'adresse locale affichée par Vite (habituellement `http://localhost:5173`).
4. Choisir **Explorer la démo 3D** pour tester l'interface sans API, MQTT ou ESP32. En mode connecté, le navigateur utilise une URL relative `/api`, proxifiée par Vite vers le backend local. Pour un autre backend de développement, régler `VITE_API_PROXY_TARGET`; pour la production, régler `VITE_API_BASE_URL` dans `frontend/.env.local`.

Les valeurs de capteurs et prédictions ne s'affichent que lorsqu'elles sont renvoyées par l'API. La démo locale affiche en revanche une **estimation solaire et une consommation électrique simulées, clairement identifiées** ; leurs hypothèses et leurs unités sont documentées dans [docs/SOLAR.md](docs/SOLAR.md). Le backend ne fournit pas encore de mesure de production ou de consommation électrique : en mode connecté, les sections correspondantes restent indisponibles plutôt que d'inventer des valeurs. Le capteur LDR ne suffit pas à mesurer une production.

Dans la démo Web, le capteur de luminosité représente une pièce intérieure, l'indice de gaz est affiché sur 100 et le contact de porte distingue « Ouverte » / « Fermée ». L'alerte de gaz simulée reste active pendant les rafraîchissements jusqu'à l'annulation du scénario. Le buzzer de démo produit un bip répété via Web Audio uniquement lorsque « Alarme sonore » est activée ; le mode connecté ne joue aucun son de navigateur et reste commandé par l'ESP32.

Le tableau de bord Web peut être installé depuis Chrome/Edge (menu **Installer l’application**) ou Safari iOS/iPadOS (**Partager → Sur l’écran d’accueil**). Le mode démonstration fonctionne sans API ni ESP32; le mode réel exige toujours un backend accessible. Le workflow GitHub Pages publié avec le projet ne déploie que le frontend.

## Application mobile Flutter

`mobile_app/` contient aussi une application Flutter Android utilisant la même API. Elle propose la maquette native avec retrait du toit, les pièces, les capteurs, les commandes et accusés de réception, l'historique, les alertes, les prédictions et la section solaire. Pour l'émulateur Android, lancer `flutter run --dart-define=API_BASE_URL=https://10.0.2.2:8443` après avoir démarré l'API HTTPS et fait approuver son certificat de développement sur l'émulateur. Le bouton **Explorer la démo simulée** utilise les mêmes fonctions sans API ; ses valeurs et son énergie sont explicitement simulées (voir [docs/SOLAR.md](docs/SOLAR.md)).

La prédiction permet de comparer quatre modèles (régression logistique, Random Forest, Extra Trees et Gradient Boosting) avec précision, rappel, exactitude et F1 calculés sur un jeu de test synthétique réservé lorsque ces métriques sont renvoyées par l'API. La démo Flutter ne fabrique pas ces scores. Ces scores ne garantissent pas la précision dans une vraie maison.

**À faire avant de rendre** : compléter la page de garde ; tester le firmware dans Wokwi (non compilé) ; déployer ; enregistrer la vidéo de soutenance.
