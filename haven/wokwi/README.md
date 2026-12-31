# Haven Wokwi — sources historiques

Ce dossier ne décrit **pas** un second projet actif. Le projet Wokwi unique pour
Haven et le legacy est [`../../shared-wokwi/`](../../shared-wokwi/README.md), avec
un seul ESP32 et un firmware commun.

Les fichiers suivants sont conservés pour la génération et l’audit :

- `diagram.json` : source Haven autonome de 38 composants ;
- `sketch.ino` : source Haven autonome, avec ses topics `haven/haven01/...` ;
- `libraries.txt`, `wokwi.toml` et `secrets.h.example` : références du projet
  autonome historique, à ne pas sélectionner comme configuration active ;
- `../config/catalog.json` : catalogue logique partagé avec le backend et le
  frontend.

Après modification du catalogue, régénérer la source puis le projet actif :

```bash
python haven/scripts/generate_diagram.py
python shared-wokwi/generate_diagram.py
```

Le firmware actif utilise le projet `shared-wokwi/` et ses propres paramètres
`HAVEN_MQTT_*`, sans réutiliser les paramètres `MQTT_*` du legacy. Les routes
frontend `/haven-api` et `haven-session`, ainsi que les routes legacy `/api` et
`smart-home-session`, restent inchangées.

Pour la compilation Arduino, le chip MCP23017 et le lancement VS Code/Wokwi, suivre
uniquement le [guide du projet partagé](../../shared-wokwi/README.md). La
compilation et une session Wokwi réelle restent à valider sur la machine de
développement.
