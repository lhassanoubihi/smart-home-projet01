# Production solaire — simulation et mesures

## Principes

La section **Énergie** ne doit jamais présenter une estimation comme une mesure du compteur ou de la maison. Le web et l’application Flutter ont deux modes distincts :

- **Démo locale** : les capteurs, les commandes, les alertes, les prédictions, la production solaire et la consommation électrique du web sont explicitement marqués `simulé` / `simulated`. La production solaire et la consommation sont des estimations pédagogiques, pas des mesures.
- **Mode connecté** : les capteurs, les événements, les prédictions et les états des actionneurs viennent de l’API. Le backend actuel ne fournit aucune mesure de production solaire ou de consommation électrique. Les sections correspondantes restent donc **indisponibles** tant qu’une source réelle n’est pas fournie. Le capteur LDR mesure la luminosité et ne permet pas, à lui seul, de calculer une énergie produite ou consommée.

Pour une intégration réelle future, le web et le Flutter lisent un objet `energy` optionnel dans la réponse de `GET /api/measurements/latest`. S’il est absent ou `null`, l’interface reste indisponible. S’il est présent, il doit indiquer `available`, `simulated`, les valeurs et leurs unités (`daily`/`today` en kWh, `currentPowerKw` en kW, et éventuellement `weekly` ou `weeklyEnergyKwh`). Une mesure réelle doit avoir `simulated: false` et une provenance explicite ; une estimation renvoyée par l’API doit rester marquée comme telle.

## Hypothèses de la démo

Profil indicatif pour Fès, Maroc ; ce ne sont pas des mesures de l’installation :

| Hypothèse | Valeur |
|---|---:|
| Nombre de panneaux | 6 |
| Puissance de chaque panneau | 400 Wp |
| Puissance installée | 2,4 kWp |
| Irradiation journalière supposée | 4,8 kWh/m²/jour |
| Rendement global supposé | 0,78 (78 %) |
| Profil horaire | 06:00 à 19:00, tranches d’une heure |

La formule journalière est :

```text
énergie journalière (kWh) =
  nombre de panneaux × puissance unitaire (kWp)
  × irradiation supposée (kWh/m²/jour) × rendement global

6 × 0,4 × 4,8 × 0,78 = 8,9856 kWh/jour ≈ 8,99 kWh/jour
```

Le profil solaire est une fonction sinus normalisée sur les 24 tranches horaires. Chaque valeur de `hourlyEnergyKwh` est une **énergie en kWh pour une tranche d’une heure**. La somme des tranches reconstitue l’estimation journalière ; `today` additionne les tranches jusqu’à l’heure courante.

Pour la puissance moyenne d’une tranche :

```text
puissance moyenne (kW) = énergie de la tranche (kWh) ÷ 1 h
```

`currentPowerKw` est donc une **puissance moyenne horaire estimée**, pas une puissance instantanée mesurée. Les valeurs hebdomadaires `energyKwh` utilisent la même formule avec une irradiation quotidienne variable.

## Contrat des données simulées

`createSolarEstimate()` renvoie notamment :

- `available: true` et `simulated: true` ;
- `kind: "solar_estimate"` ;
- `daily` et `today` en kWh ;
- `currentPowerKw` en kW, moyenne de la tranche courante ;
- `hourlyEnergyKwh` en kWh par tranche d’une heure ;
- `weekly[].energyKwh` en kWh par jour ;
- `assumptions`, `formula` et `powerFormula` pour rendre le calcul transparent.

### Consommation simulée du web

La démo Web ajoute un objet `consumption` distinct de `energy`. `createConsumptionProfile()` fournit `profiles.day` (24 tranches horaires), `profiles.month` (les jours du mois) et `profiles.year` (12 mois), ainsi que `totals.day`, `totals.month` et `totals.year` en kWh. Les totaux sont réconciliés avec les profils : les 24 heures font le jour courant, les jours font le mois courant et les 12 mois font l’année. Ces valeurs sont locales et simulées ; elles ne modifient pas le calcul solaire.

En mode connecté, le web ne lit que `energy.consumption` ou `consumption` si l’API le fournit explicitement. L’objet doit indiquer `available` et `simulated`, avec des profils et/ou totaux en kWh. Une mesure réelle doit avoir `simulated: false`. Si le compteur ou le profil demandé est absent, l’interface affiche `indisponible` au lieu de reprendre le profil de démo.

La démo Flutter utilise les mêmes hypothèses et les mêmes unités. Elle ne fabrique pas de métriques d’évaluation pour les modèles IA : la démo simule seulement la sélection du modèle et la prédiction. En mode connecté, les métriques affichées proviennent de `/api/predictions/models` et restent des scores sur le jeu de test fourni par l’API, pas une garantie pour une maison réelle.

## Limites et intégration réelle

L’estimation ne tient pas compte d’un pyranomètre, d’un compteur ou d’un onduleur réel, ni de l’orientation, des ombres, de la température des panneaux ou des pertes variables. Elle ne sert pas à la facturation.

Pour brancher une installation réelle, ajouter une source API explicitement identifiée comme mesurée, avec ses unités, son horodatage et sa provenance. Ne pas déduire cette source du capteur LDR et ne jamais marquer une mesure réelle comme `simulated: true`.
