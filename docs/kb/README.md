# Knowledge base

How the code works today: how the parts connect and which file owns what. Each page names its source files on its
opening line and links to them instead of repeating them.

- Design, phases and backlog: [`docs/DESIGN.md`](../DESIGN.md). Decisions: [`docs/decisions.md`](../decisions.md).
- Specified behaviour: [`openspec/specs/`](../../openspec/specs/).
- `.claude/kb-meta.json` maps source paths to pages. `make kb-check` reports the pages behind the code and
  `/update-kb` brings them up to date. Single test cases, pack entries and SRD rule files are not mapped.

| I need to understand... | Read this |
|---|---|
| The packages, the Cloud Function and the path of a request | [architecture.md](architecture.md) |
| How an MCP tool is defined, and which file has each tool | [mcp-tools.md](mcp-tools.md) |
| How an MCP client signs in: OAuth, Google login, tokens | [auth.md](auth.md) |
| The `/api` routes the web calls: invites, joining, reading pace | [rest-api.md](rest-api.md) |
| What is stored in Firestore, who writes it and who can read it | [data-model.md](data-model.md) |
| Character sheets: creation, changes, derived values, SRD tables | [characters.md](characters.md) |
| Dice expressions, d20 checks and randomness | [dice.md](dice.md) |
| Packs, SRD rules, the DM guide, lookup and puzzles | [content.md](content.md) |
| Grid maps: format, movement, fog and drawing | [maps.md](maps.md) |
| The companion web: routes, data, languages, themes | [web-app.md](web-app.md) |
| The table screen: modes, pace, rolls, decisions, notices | [table-view.md](table-view.md) |
| The public Hugo site | [site.md](site.md) |
| The gates, the function bundle, the emulators and the tests | [build-and-test.md](build-and-test.md) |
| What is deployed, from where and by whom | [deploy.md](deploy.md) |
