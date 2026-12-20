# Éclairage par zone

La répartition des huit capteurs et de leurs 24 câbles est documentée dans
[docs/DISTRIBUTED_SENSORS.md](../docs/DISTRIBUTED_SENSORS.md).

Le salon conserve la sortie historique `PIN_LED = GPIO2` et la commande `led`.
Les dix zones exposent également les identifiants `light_salon`, `light_cuisine`,
`light_salle_de_bain`, `light_entree`, `light_chambre`, `light_bureau`,
`light_gite`, `light_garage`, `light_jardin` et `light_piscine`.

## Extension matérielle nécessaire

Pour piloter les neuf zones hors salon, ajouter un **MCP23017** et une carte de
relais 16 canaux :

- SDA : GPIO17 ;
- SCL : GPIO24 ;
- adresse I²C : `0x20` ;
- alimentation et masses selon la fiche technique de la carte de relais.

Canaux du MCP23017 (un canal par zone, hors salon) :

| Canal | Zone | Commande MQTT |
|---|---|---|
| 0 | Cuisine | `light_cuisine` |
| 1 | Salle de bain | `light_salle_de_bain` |
| 2 | Entrée | `light_entree` |
| 3 | Chambre | `light_chambre` |
| 4 | Bureau | `light_bureau` |
| 5 | Gîte | `light_gite` |
| 6 | Garage | `light_garage` |
| 7 | Jardin | `light_jardin` |
| 8 | Piscine | `light_piscine` |

Les valeurs acceptées sont `on` et `off`. Le salon accepte aussi `light_salon`
et reste synchronisé avec `led`. Les telemetry MQTT publient chaque état de zone
dans `actuators`.

Sans MCP23017, le firmware continue de fonctionner pour le salon et refuse les
commandes des autres zones avec `extension relais I2C indisponible`. Le simulateur
Python accepte toutes les zones afin de tester l’interface sans matériel.

## Diagramme Wokwi

`diagram.json` conserve le circuit historique et ajoute le `MCP23017`, les neuf
relais et une charge LED basse tension avec résistance de 220 Ω par zone. Les
relais sont configurés en logique active-haut (`npn`) : le firmware écrit `HIGH`
pour `on` et `LOW` pour `off`. Les entrées des relais sont reliées à `GPA0…GPA7`
puis `GPB0`, dans le même ordre que le tableau ci-dessus. Le salon reste sur
`GPIO2` et n’utilise pas l'expander.

Le chip est une dépendance Wokwi externe épinglée à
`github:mohankumargupta/wokwi-mcp23017@v0.0.1`.
L’éditeur Wokwi en ligne doit pouvoir la récupérer. Pour un simulateur local avec
`wokwi-cli`, placer les fichiers `dist/chip.wasm` et `dist/chip.json` de cette
même version à côté de `wokwi.toml`, puis déclarer :

```toml
[[chip]]
name = "mcp23017"
binary = "chip.wasm"
```

Les LED et les relais du diagramme sont des charges de simulation en 3,3 V, pas
une installation secteur. La compilation Arduino, le chargement du chip local et
le test des neuf relais dans Wokwi restent à effectuer sur une machine disposant
de ces outils ; seuls le JSON et ses références sont validés automatiquement ici.
