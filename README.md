# TaleWeaver

Play tabletop role-playing games with your AI as the game master.

TaleWeaver is a remote [MCP](https://modelcontextprotocol.io) server. It gives any compatible AI chat the tools to run a D&D 5e-lite game: rules, dice, character sheets, maps, puzzles and campaigns that you can pick up weeks later. A companion web shows the map, the scene, the sheets and every roll on a shared screen or a phone.

![The play table: the party on the map of Millbrook village, with their character cards and the latest notices](site/assets/images/play-map.png)

## Play

1. In Claude (or another compatible AI chat), add a custom connector with this address: `https://taleweaver-mcp.web.app/mcp`
2. Sign in with your Google account.
3. Write: "I want to start a new game."

More on the website: [taleweaver-ai-rpg.web.app](https://taleweaver-ai-rpg.web.app), in English and Spanish.

## Create your own world

Worlds are content packs written in Markdown. Start with the [adventure guide](https://taleweaver-ai-rpg.web.app/create-an-adventure/) and use [`packs/aethermoor`](packs/aethermoor) as an example.

## Develop

You need Node 24, pnpm (through `corepack enable`) and JDK 25 for the Firestore emulator.

```sh
pnpm install
make hooks      # install the pre-commit hook
make dev-stack  # full local stack at http://localhost:5080
make check      # typecheck, lint and format
make verify     # full gate: tests, site build, Lighthouse, dependency audit
```

| Path | What it holds |
|---|---|
| `functions/` | The MCP server, OAuth and REST API (Firebase Cloud Functions, Firestore) |
| `core/` | Domain shared by the server and the web: rules engine, dice, pack parser |
| `web/` | The companion web (React, Vite) |
| `site/` | The public website (Hugo) |
| `packs/`, `rules/`, `dm-guide.md` | Worlds, rules and the guide the AI follows as game master |

The design and its decisions are in [`docs/DESIGN.md`](docs/DESIGN.md) (in Spanish).

## Contribute

Issues and pull requests are welcome. For a larger change, open an issue first. Run `make verify` before you open a pull request.

## Support

TaleWeaver is free. If you enjoy it, you can [support it on Ko-fi](https://ko-fi.com/tx2z_).

## License

- Code: [MIT](LICENSE).
- Content (`packs/`, `rules/` and `dm-guide.md`): [CC-BY-4.0](LICENSE-CONTENT).
- `rules/` includes material from the System Reference Document 5.2.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0; see [`rules/attribution.md`](rules/attribution.md).
- Third-party assets keep their own licenses: the sprites by [Kenney](https://www.kenney.nl) (CC0) and the Press Start 2P font (OFL 1.1).

TaleWeaver is not affiliated with or endorsed by Wizards of the Coast.
