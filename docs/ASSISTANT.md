# Assistant IA — texte, voix et commandes de la villa

## Fonctionnement

L’assistant est accessible dans **Modules intelligents → Assistant IA · texte et voix**.
Il accepte une demande écrite ou dictée en français. La reconnaissance vocale utilise
`SpeechRecognition` du navigateur ; la synthèse vocale utilise `speechSynthesis`.
Le microphone et la synthèse sont facultatifs : le champ texte reste utilisable.

En mode connecté, le parcours est :

1. le navigateur envoie le **transcrit** à `POST /api/assistant/chat` avec le jeton Bearer ;
2. le backend filtre les mesures selon les droits du compte et analyse l’intention avec
   du code local, sans laisser Gemini choisir une action ;
3. une action valide est renvoyée au frontend, qui appelle le circuit existant
   `POST /api/commands` ;
4. l’API vérifie une nouvelle fois le rôle, le module et l’actionneur, puis publie sur
   `iot/<GROUP_ID>/commands` ;
5. l’ESP32 ou le simulateur Wokwi exécute la commande et renvoie ses télémesures/accusés ;
6. le jumeau 3D et le plan 2D reçoivent l’état optimiste puis l’état réel de la télémesure.

Une réponse `sent` signifie donc **envoyée**, pas encore **exécutée**. Le frontend attend
l’accusé `/api/commands/{id}` et actualise les mesures. En démo, le même panneau utilise
uniquement le simulateur local : il indique « simulation locale » et n’envoie aucun MQTT.

## Catalogue exhaustif des commandes

Les 12 actions ci-dessous sont celles exposées par l’API. Les exemples sont également
affichés dans le panneau et renvoyés par `GET /api/assistant/commands`.

| Action | Valeur MQTT | Exemple français | Permission |
|---|---|---|---|
| Éclairage | `led=on` | « Allume la lumière » | admin, resident |
| Éclairage | `led=off` | « Éteins la lumière » | admin, resident |
| Ventilation | `fan=on` | « Active la ventilation » | admin, resident |
| Ventilation | `fan=off` | « Arrête la ventilation » | admin, resident |
| Alarme sonore | `buzzer=on` | « Active l’alarme » | admin, resident |
| Alarme sonore | `buzzer=off` | « Désactive l’alarme » | admin, resident |
| Porte d’entrée | `door=open` | « Ouvre la porte » | admin, resident |
| Porte d’entrée | `door=closed` | « Ferme la porte » | admin, resident |
| Mode maison | `mode=auto` | « Mets la maison en mode automatique » | admin, resident |
| Mode maison | `mode=manual` | « Mets la maison en mode manuel » | admin, resident |
| Arrosage | `pump=on` | « Lance l’arrosage » | admin, resident + module `garden` |
| Arrosage | `pump=off` | « Arrête l’arrosage » | admin, resident + module `garden` |

Un invité ne peut utiliser que `led=on` et `led=off`. Les droits sont contrôlés côté
serveur pour le chat et pour `/api/commands` ; masquer un bouton dans React ne suffit pas.
Les formulations descriptives comme « la ventilation est active » ne déclenchent pas
d’action. Les formulations polies (« Peux-tu ouvrir la porte ? », « Je voudrais fermer la porte »)
sont reconnus.

### Scénarios

| Scénario | Exemple | Contenu |
|---|---|---|
| Confort | « Active le scénario Confort » | mode manuel, lumière ON, ventilation OFF |
| Ventilation | « Active le scénario Ventilation » | mode manuel, ventilation ON |
| Absence | « Active le scénario Absence » | lumière OFF, ventilation OFF, mode auto |
| Alerte air | « Active le scénario Alerte air » | démo locale uniquement : ventilation ON, alarme ON |

Le scénario Alerte air est refusé en mode connecté. Les trois autres scénarios sont
soumis aux permissions de chacune de leurs commandes.

## Questions sur l’état actuel

L’assistant peut répondre avec les mesures et l’état renvoyés par le backend, par exemple :

- « Quelle est la température actuelle ? »
- « Quel est le taux d’humidité ? »
- « La maison est-elle occupée ? »
- « La porte est-elle ouverte ? »
- « Quelle est la qualité de l’air ? » / « Quelle est la qualité PM2.5 ? »
- « Quelle est l’humidité du sol ? »
- « Quel est le mode de la maison ? »
- « Quelle est la distance ? »
- « Quelle est la production solaire ? » — répond indisponible si aucune mesure réelle n’existe.

Si une mesure est absente ou son module est désactivé, la réponse le dit au lieu d’inventer
une valeur. Les données de démo sont toujours marquées comme simulées.

## Configuration Gemini côté serveur

Dans le `.env` du backend (jamais dans `frontend/.env`, le code React ou le stockage local) :

```bash
GEMINI_API_KEY=votre_cle_serveur
GEMINI_MODEL=gemini-2.0-flash
```

La clé est transmise à l’API Google dans l’en-tête `x-goog-api-key`, jamais dans l’URL.
Le frontend ne reçoit que `gemini_configured` (booléen) et le nom du modèle. Sans clé,
ou si Gemini est indisponible, le backend utilise une réponse locale fondée sur les mesures
et le marque `provider: "local"` / `fallback: true`. Les commandes restent toujours validées
localement, même lorsque Gemini est configuré.

`deploy/docker-compose.yml` transmet ces variables au conteneur API. Le workflow GitHub
Pages ne déploie que le frontend ; le backend et le broker doivent être déployés séparément
sur le VPS avec leurs secrets.

## API

```text
GET  /api/assistant/commands     # catalogue + permissions du compte
POST /api/assistant/chat         # corps JSON : {"message":"Ouvre la porte"}
```

Les deux routes exigent un compte actif, le jeton Bearer et le module
`voice_assistant`. Une action valide mais interdite retourne HTTP 403 ; une intention
contradictoire ou invalide retourne HTTP 422. Le chat ne publie pas lui-même sur MQTT : il retourne une action validée que le
frontend transmet au point d’entrée de commandes existant, ce qui évite les doubles publications.

## Limites à valider sur le matériel

- La reconnaissance vocale dépend du navigateur et de sa connexion ; elle n’est pas un
  service de transcription hébergé par ce projet.
- Le firmware Wokwi, HiveMQ et le broker PostgreSQL/Mosquitto doivent être testés sur une
  installation disposant de ces services. Une réussite du build Pages ne prouve pas cette
  chaîne matérielle.
- Ne jamais mettre `GEMINI_API_KEY` dans `frontend/`, les logs, les screenshots ou Git.
