# Projet 01 — Smart Home (IoT + Machine Learning)
| Dossier | Contenu |
|---|---|
| shared-wokwi/ | **projet Wokwi unique** : un ESP32 partagé pour Haven et legacy |
| firmware/ | sources legacy du firmware et du diagramme, conservées pour l’audit |
| haven/ | catalogue, backend et sources Haven ; le projet Wokwi actif est dans `shared-wokwi/` |
| backend/ | API FastAPI historique, ingestion MQTT, dashboard |
| frontend/ | Haven React 19/TypeScript + tableau de bord legacy React, plan SVG et scènes 3D |
| mobile_app/ | application Flutter Android, alternative mobile native |
| db/ | schéma PostgreSQL |
| broker/ | Mosquitto TLS + ACL, modèle HiveMQ et matrice des topics |
| ml/ | dataset synthétique, notebook, modèle, inférence |
| simulator/ | ESP32 virtuel en Python |
| tests/ | tests unitaires, modules et bout en bout |
| deploy/ | Docker + Nginx (non testé) |
| docs/ | rapport PDF, guide, API/MQTT, schémas, script et capture vidéo |

Commencer par `docs/GUIDE.md`. Pour lancer séparément les deux backends et utiliser **le seul projet Wokwi partagé**, suivre [docs/TWO_HOMES.md](docs/TWO_HOMES.md) et [shared-wokwi/README.md](shared-wokwi/README.md). La [présentation](docs/PRESENTATION.md) et le [rapport détaillé des modules](docs/Rapport_Smart_Home_Modules.md) réunissent les choix techniques, les tests et les limites.

## Vue Haven (par défaut)

Le frontend ouvre maintenant une **démo Haven interactive** reconstruite d’après la capture et le SPEC fourni : diorama 3D avec maison en coupe, mobilier, jardin et piscine, ciel jour/crépuscule/nuit, cinq moments, climat, pièces, 13 équipements et énergie. Cette vue est simulée localement et ne remplace pas les mesures réelles.

La nouvelle vue Haven utilise **React 19, TypeScript strict, Tailwind CSS v4, React Three Fiber, Zustand et Vite**. Le build de production est un fichier `frontend/dist/index.html` unique, avec les polices et les ressources inlining ; aucune ressource réseau n’est nécessaire pour la démo Haven.

Le bouton **Smart Home API** dans l’en-tête Haven ouvre sa propre page de connexion `?view=haven-login`, adossée au backend Haven avec un compte admin et un jeton Bearer. L’ancienne application reste accessible séparément avec `?view=legacy`, avec son login et son stockage de session historiques. Le bouton **Ouvrir la vue Haven** dans cette application permet de revenir à Haven. Les fichiers de l’ancienne application et son backend sont conservés ; aucun backend historique n’a été réécrit. Haven propose aussi un widget **AI agent** flottant, en démo locale ou avec sa session API, dans la palette vert/crème de Haven. Le dashboard legacy `?view=legacy` a son propre launcher flottant dans la palette violet/ambre du legacy, adossé à `/api/assistant/chat` et à `smart-home-session`; les deux contextes restent séparés.

Haven dispose d’une pile logique indépendante dans [`haven/`](haven/README.md) : backend sur le port 8001 et configuration MQTT `haven/haven01`. Son firmware et le legacy sont intégrés au **projet Wokwi unique** [`shared-wokwi/`](shared-wokwi/README.md), avec un ESP32 et les capteurs physiques partagés ; les sources Haven restent dans `haven/wokwi/` pour la génération et l’audit. Les topics, API et sessions ne sont pas mélangés. Le bouton **map pin** de la scène Haven permet de masquer ou réafficher toutes ses icônes.

## Application Smart Home/API

L'application Smart Home/API reste accessible depuis la vue Haven. Son interface de plan interactif (React + SVG) et sa villa 3D sont décrites ci-dessous. Elle affiche un plan interactif 2D aligné sur la villa, la piscine et le jardin, ainsi qu'une villa 3D agrandie avec deux ailes : salon, cuisine, salle de bain, entrée, chambre, bureau, gîte, garage, piscine et jardin. Le dock latéral et les points de vue 3D ouvrent chaque zone précisément. Les lampes sont commandées séparément dans les dix zones (`light_salon`, `light_cuisine`, etc.) ; le ventilateur, la porte (`open`/`closed`), l'alarme et l'arrosage restent reliés à leurs commandes API. La commande historique `led` reste compatible avec le salon.

1. Démarrer l'API et PostgreSQL en suivant `docs/GUIDE.md`.
2. Dans `frontend/`, lancer `npm install` puis `npm run dev`.
3. Ouvrir l'adresse locale affichée par Vite (habituellement `http://localhost:5173`).
4. Choisir **Explorer la démo 3D** pour tester l'interface sans API, MQTT ou ESP32. En mode connecté, le navigateur utilise une URL relative `/api`, proxifiée par Vite vers le backend local. Pour un autre backend de développement, régler `VITE_API_PROXY_TARGET`; pour la production, régler `VITE_API_BASE_URL` dans `frontend/.env.local`.

Les valeurs de capteurs et prédictions ne s'affichent que lorsqu'elles sont renvoyées par l'API. La démo locale affiche en revanche une **estimation solaire et une consommation électrique simulées, clairement identifiées** ; leurs hypothèses et leurs unités sont documentées dans [docs/SOLAR.md](docs/SOLAR.md). Le backend ne fournit pas encore de mesure de production ou de consommation électrique : en mode connecté, les sections correspondantes restent indisponibles plutôt que d'inventer des valeurs. Le capteur LDR ne suffit pas à mesurer une production.

## Modules optionnels et administration

- **Jardin automatisé** : humidité du sol (`soil_moisture`), hystérésis d’arrosage et commande `pump` via un relais.
- **Qualité de l’air** : particules `pm25` et alerte `air_quality`, en plus de l’indice de gaz historique.
- **Assistant IA texte et voix** : interface moderne avec logo, actions rapides cliquables, commandes par pièce, scénarios et questions d’état, avec reconnaissance française du navigateur et synthèse vocale locale. Le transcrit est envoyé à notre API authentifiée ; aucune donnée audio n’est envoyée à cette API. Gemini reste configuré uniquement côté backend. Voir [docs/ASSISTANT.md](docs/ASSISTANT.md) pour le catalogue exhaustif et le parcours MQTT.
- **Capteurs distribués et 3D** : huit modules sont fixés dans la chambre, le salon, l’entrée, le bureau, la cuisine, le jardin et la salle de bain, avec leurs supports et 24 fils numérotés reliant chaque module au boîtier ESP32. Le boîtier unique ne concentre plus les capteurs ; la vue **Capteurs + câbles** permet d’examiner leur répartition. Les interrupteurs d’affichage restent persistants dans `smart-home-scene-overlays`. Le guide complet des fixations et trajets est dans [docs/DISTRIBUTED_SENSORS.md](docs/DISTRIBUTED_SENSORS.md), et le câblage des relais dans [firmware/ROOM_LIGHTING.md](firmware/ROOM_LIGHTING.md).
- **Administration** : les comptes admin peuvent créer des utilisateurs, changer leurs rôles, activer/désactiver leurs comptes, réinitialiser leur mot de passe et activer chaque module par utilisateur. Le dernier administrateur actif ne peut pas être retiré. Le retrait est logique pour conserver le journal.

Les permissions sont appliquées par l’API (`/api/auth/me`, `/api/modules`, mesures et commandes), pas seulement masquées dans React. Les anciennes télémesures restent compatibles : `soil_moisture` et `pm25` sont omises si l’émetteur ne les fournit pas. Les valeurs de la démo sont toujours explicitement simulées.

Dans la démo Web, le capteur de luminosité représente une pièce intérieure, l'indice de gaz est affiché sur 100 et le contact de porte distingue « Ouverte » / « Fermée ». L'alerte de gaz simulée reste active pendant les rafraîchissements jusqu'à l'annulation du scénario. Le buzzer de démo produit un bip répété via Web Audio uniquement lorsque « Alarme sonore » est activée ; le mode connecté ne joue aucun son de navigateur et reste commandé par l'ESP32.

Le tableau de bord Smart Home/API legacy conserve ses fichiers PWA ; la nouvelle vue Haven est un build HTML autonome sans service worker. Le mode démonstration Haven fonctionne sans API ni ESP32 ; le mode réel de l’application legacy exige toujours un backend accessible. Le workflow GitHub Pages publié avec le projet ne déploie que le frontend.

## Application mobile Flutter

`mobile_app/` contient aussi une application Flutter Android utilisant la même API. Elle propose la maquette native avec retrait du toit, les pièces, les capteurs, les commandes et accusés de réception, l'historique, les alertes, les prédictions et la section solaire. Son interrupteur historique `led` est explicitement limité au salon et lit aussi l’alias `light_salon` ; il ne commande pas les dix zones globalement. Le panneau **Lumières par pièce** et l’explorateur proposent les dix commandes indépendantes. Pour l'émulateur Android, lancer `flutter run --dart-define=API_BASE_URL=https://10.0.2.2:8443` après avoir démarré l'API HTTPS et fait approuver son certificat de développement sur l'émulateur. Le bouton **Explorer la démo simulée** utilise les mêmes fonctions sans API ; ses valeurs et son énergie sont explicitement simulées (voir [docs/SOLAR.md](docs/SOLAR.md)).

La prédiction permet de comparer quatre modèles (régression logistique, Random Forest, Extra Trees et Gradient Boosting) avec précision, rappel, exactitude et F1 calculés sur un jeu de test synthétique réservé lorsque ces métriques sont renvoyées par l'API. La démo Flutter ne fabrique pas ces scores. Ces scores ne garantissent pas la précision dans une vraie maison.

**Validation restante** : compiler et tester le firmware partagé dans Wokwi (non compilé dans le sandbox ; les références du diagramme partagé sont validées statiquement), compiler et tester l’application Flutter avec le SDK Dart/Flutter (indisponible dans le sandbox), valider la pile PostgreSQL/Mosquitto sur une machine disposant de ces services, configurer HiveMQ sur le serveur et enregistrer une vidéo à jour.
