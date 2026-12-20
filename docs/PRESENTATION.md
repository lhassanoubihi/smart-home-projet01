# Maison connectée — Présentation du projet

**Projet 01 · IoT, domotique et intelligence artificielle**  
**Version de présentation : 19 décembre 2026**

## Le projet en une phrase

Maison connectée qui réunit une villa 3D interactive, un tableau de bord Web, une API sécurisée, un ESP32 simulable sous Wokwi et un broker MQTT/TLS pour piloter et observer une habitation.

## Problématique

Une installation domotique devient difficile à exploiter lorsque les capteurs, les commandes, les accès RFID et les permissions des occupants sont dispersés entre plusieurs outils. Le projet propose une expérience unique et compréhensible, avec une démo sans matériel et une chaîne réelle compatible avec un ESP32.

## Vision et publics

- **Occupant / résident** : consulter les mesures, piloter les équipements autorisés et découvrir les modules.
- **Invité** : utiliser les fonctions autorisées sans accéder aux badges ni au journal sensible.
- **Administrateur** : gérer les utilisateurs, les rôles, les modules par compte et les badges RFID.
- **Équipe projet / enseignant** : examiner l’architecture, les tests, le firmware et la documentation.

## Expérience utilisateur

1. Choisir **Explorer la démo 3D** pour une visite immédiate sans installation.
2. Explorer la villa en maquette orbitale ou en visite immersive ; retirer le toit pour voir l’intérieur.
3. Afficher ou masquer séparément le **badge RFID** et la **carte d’information** dans la 3D.
4. Consulter Climat, Appareils, Énergie, Activité et les trois modules intelligents.
5. En mode connecté, utiliser les permissions du compte ; en démo, identifier visuellement les valeurs simulées.

Le thème Light/Dark et ses préférences sont conservés. Les mesures absentes restent « indisponibles » en mode connecté ; aucune estimation solaire ou électrique n’est présentée comme une mesure réelle.

## Modules intelligents

| Module | Fonction | Comportement |
|---|---|---|
| Jardin automatisé | Humidité du sol et pompe | Hystérésis ON < 35 %, OFF > 60 % ; commande `pump` |
| Qualité de l’air | PM2.5 et indice de gaz | Alerte PM2.5 ≥ 35 µg/m³, retour au calme < 25 µg/m³ |
| Assistant vocal | Commandes françaises locales | Reconnaissance et synthèse du navigateur, permissions du compte |

## Administration et sécurité

Le compte administrateur peut créer des utilisateurs, modifier leurs rôles, activer/désactiver leurs comptes, changer leur mot de passe et activer chaque module individuellement. Le retrait est logique pour préserver la traçabilité. Les badges sont révoqués avec le compte. Le dernier administrateur actif est protégé contre sa suppression ou sa rétrogradation.

L’API vérifie le JWT, le compte actif, le rôle et les permissions à chaque requête. MQTT utilise TLS, QoS 1, des identifiants séparés et des ACL de moindre privilege. Les mots de passe, certificats et `secrets.h` ne sont pas versionnés.

## Architecture

```text
Navigateur React / PWA
  ├─ démo locale explicite
  └─ API HTTPS FastAPI (JWT + permissions)
        ├─ PostgreSQL : utilisateurs, modules, mesures, cartes, commandes, événements
        └─ MQTT/TLS QoS 1
              └─ ESP32 / simulateur Python / Wokwi
                    ├─ 8 capteurs distribués dans les pièces, câblés jusqu'au boîtier
                    ├─ sol GPIO36/VP, PM2.5 GPIO39/VN (proxy Wokwi), RFID MFRC522
                    ├─ salon LED D2 + MCP23017 I2C pour les 9 autres zones
                    └─ ventilateur, servo, buzzer, relais pompe GPIO16/RX2
```

Les topics partagés sont `telemetry`, `status`, `commands`, `ack`, `cards`, `rfid`, `alerts` et `predictions`. Les nouveaux capteurs voyagent dans le telemetry existant ; aucune ACL supplémentaire n’est nécessaire.

## Réalisme et limites assumées

- La démo Web simule localement ses valeurs et son énergie ; le mode connecté n’injecte aucune valeur fictive.
- Le PM2.5 de Wokwi est une entrée analogique de simulation, pas un capteur certifié.
- La compilation Arduino et le test Wokwi doivent être effectués sur le poste de l’utilisateur avec les bibliothèques et secrets locaux.
- Le modèle HiveMQ fourni est un modèle à adapter à la version du serveur ; Mosquitto/TLS reste la pile de test locale.
- GitHub Pages héberge le frontend ; API, PostgreSQL et broker sont déployés séparément.

## Livrables

- Application React/PWA et scène Three.js.
- API FastAPI, schéma PostgreSQL et simulateur Python.
- Firmware ESP32, diagramme Wokwi et configuration MQTT/HiveMQ.
- Guide de lancement, documentation API/MQTT, présentation et rapport détaillé.
- Tests unitaires, tests d’intégration et contrôles de build.

## Prochaines étapes recommandées

1. Compiler et valider le firmware dans Wokwi avec les bibliothèques locales.
2. Tester la pile complète sur PostgreSQL/Mosquitto ou sur le VPS.
3. Configurer HiveMQ avec des keystores et mots de passe hors Git.
4. Déployer le frontend via la PR vers `main` et vérifier l’URL publique.
5. Enregistrer la démonstration vidéo avec les nouveaux modules et la 3D.

**Documentation d’accompagnement :** [Guide de lancement](GUIDE.md) · [API/MQTT](API_MQTT.md) · [Rapport détaillé](Rapport_Smart_Home_Modules.md)
