# Script de la vidéo de soutenance (environ 5 minutes)

1. **(30 s) Problème et architecture.** Montrer le schéma : React/PWA, API FastAPI, PostgreSQL, MQTT/TLS et ESP32. Expliquer que la démo est locale et le mode connecté utilise les vraies mesures.
2. **(45 s) Villa 3D.** Montrer la maquette et la visite immersive. Afficher puis masquer séparément le **badge RFID** et la **carte d’information**, en précisant que leurs choix sont persistants.
3. **(60 s) Capteurs et commandes Wokwi.** Baisser la lumière et déclencher le PIR ; monter la température à 30 °C ; déclencher le gaz. Montrer les commandes et les accusés de réception.
4. **(45 s) RFID.** Montrer une carte Blue acceptée, une carte Red refusée et une carte Yellow révoquée. Rappeler que les droits et la révocation sont vérifiés côté serveur.
5. **(60 s) Nouveaux modules.** Ouvrir **Modules intelligents** : humidité du sol et pompe avec hystérésis, PM2.5 et alerte air, puis l’assistant vocal si le navigateur le prend en charge. Dire que PM2.5 Wokwi est un proxy analogique.
6. **(45 s) Administration.** Avec le compte admin, créer un utilisateur, changer son rôle et activer/désactiver un module. Montrer qu’un invité ne peut pas accéder à cette administration.
7. **(30 s) IA et énergie.** Comparer les **quatre** modèles sur les données synthétiques. Rappeler que les estimations solaires/électriques de démo ne sont pas des mesures de production.
8. **(15 s) Conclusion.** Couper la simulation pour montrer l’état hors ligne. Conclure sur la sécurité, la traçabilité et les validations restant à faire sur Wokwi et le VPS.
