---
title: "Create your own adventure"
description: "How to write a new world for TaleWeaver: places, characters, creatures, puzzles and maps in plain text files."
---

A TaleWeaver adventure is a living world, not a fixed script. You describe the places, the characters with their goals and secrets, and the clues; your AI decides when each one appears, depending on what the players do.

{{< box >}}
## What a pack contains

A world is a **pack**: a folder of small text files written in Markdown.

- `pack.md`: the world itself, with its premise, tone, key places, adventure hooks and the language it is written in.
- `locations/`: places the players can visit.
- `npcs/`: characters, with what they want and what they hide.
- `creatures/`: what the players might meet on the road.
- `items/`: treasures and objects.
- `adventures/`: adventure starts and scene ideas.
- `puzzles/`: riddles, with the accepted answers and hints. Players never see the answers.
- `maps/`: grid maps drawn with the free [Tiled](https://www.mapeditor.org/) editor and the pixel tiles the play table already uses.

A pack can also have a cover image and a colour theme for the play table.
{{< /box >}}

{{< box >}}
## A file looks like this

This is a character from Aethermoor. The part between the `---` lines tells TaleWeaver what the file is; the rest is for the game master.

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

Players only hear what fits the story: the AI keeps the secrets until the right moment.
{{< /box >}}

{{< box half >}}
## Same rules everywhere

Packs add the story; the rules come from the System Reference Document 5.2.1. A creature or a magic item points to its rules entry (`srd: goblin-warrior`) and adds its own name and flavour, so every pack plays with the same rules.
{{< /box >}}

{{< box half >}}
## Share it

TaleWeaver's code is public. Propose your pack with a pull request in the [GitHub repository](https://github.com/tx2z/taleweaver-mcp). If you have never used GitHub, send it to me at {{% contact %}} and I will help you get it into the game.
{{< /box >}}
