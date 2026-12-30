---
title: "Crea tu propia aventura"
slug: "crea-una-aventura"
description: "Cómo escribir un mundo nuevo para TaleWeaver: lugares, personajes, criaturas, acertijos y mapas en ficheros de texto."
---

Una aventura de TaleWeaver es un mundo vivo, no un guion cerrado. Tú describes los lugares, los personajes con sus objetivos y secretos, y las pistas; tu IA decide cuándo aparece cada cosa según lo que hagan los jugadores.

{{< box >}}
## Qué lleva un pack

Un mundo es un **pack**: una carpeta de ficheros de texto pequeños escritos en Markdown.

- `pack.md`: el mundo en sí, con su premisa, su tono, los lugares clave, los ganchos de aventura y el idioma en que está escrito.
- `locations/`: lugares que pueden visitar los jugadores.
- `npcs/`: personajes, con lo que quieren y lo que esconden.
- `creatures/`: lo que los jugadores pueden encontrarse por el camino.
- `items/`: tesoros y objetos.
- `adventures/`: inicios de aventura e ideas de escenas.
- `puzzles/`: acertijos, con las respuestas aceptadas y las pistas. Los jugadores nunca ven las respuestas.
- `maps/`: mapas en cuadrícula dibujados con el editor gratuito [Tiled](https://www.mapeditor.org/) y las teselas pixeladas que ya usa la mesa de juego.

Un pack también puede tener una imagen de portada y un tema de color para la mesa de juego.
{{< /box >}}

{{< box >}}
## Así es un fichero

Este es un personaje de Aethermoor. La parte entre las líneas `---` le dice a TaleWeaver qué es el fichero; el resto es para el máster. Los packs se pueden escribir en cualquier idioma: el pack lo indica en `pack.md`.

```markdown
---
id: elder-bronwin
type: npc
name: Elder Bronwin
tags: [village, quest-giver]
related: [millbrook-village, village-unease]
---

## Description

Long white beard, twinkling eyes, walking staff.

## Details

- Personality: Wise, patient, secretly adventurous
- Opening line: "Ah, young ones..."

## Secrets

Secretly adventurous.
```

Los jugadores solo oyen lo que encaja en la historia: la IA guarda los secretos hasta el momento adecuado.
{{< /box >}}

{{< box half >}}
## Las mismas reglas en todos

Los packs aportan la historia; las reglas salen del System Reference Document 5.2.1. Una criatura o un objeto mágico apunta a su entrada de reglas (`srd: goblin-warrior`) y añade su propio nombre y estilo, así que todos los packs se juegan con las mismas reglas.
{{< /box >}}

{{< box half >}}
## Compártelo

El código de TaleWeaver es público. Propón tu pack con un pull request en el [repositorio de GitHub](https://github.com/tx2z/taleweaver-mcp). Si nunca has usado GitHub, envíamelo a {{% contact %}} y te ayudo a meterlo en el juego.
{{< /box >}}
