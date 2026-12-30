# TaleWeaver MCP: documento de diseño

Fecha: 2026-12-13. Estado: borrador para revisión.

## 1. Objetivo

Jugar partidas de rol estilo D&D en familia (niños de 9-12 años y un adulto) usando una IA como dungeon master. Yo juego con ellos como un jugador más; no tengo experiencia como DM.

Respecto a jugar en un chat suelto, quiero:

- Reglas de verdad (D&D 5e ligero) con tiradas que tengan en cuenta ficha, habilidades e inventario, sin que yo tenga que hacer las cuentas.
- Fichas de personaje que evolucionan y campañas largas que se retoman semanas después sin perder el hilo.
- Mundos con lore, NPCs y aventuras ("packs").
- Decisiones abiertas: guiado pero libre.
- Acertijos y, más adelante, minijuegos.
- Una pantalla de apoyo (tele / móviles) con fichas, tiradas y escena.

No es objetivo ahora: negocio, monetización, gestión de muchos usuarios. El diseño no lo impide (multiusuario desde el día 1), pero no se construye nada para ello.

## 2. Decisiones tomadas

| Tema                | Decisión                                                                                                                                                                                |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quién hace de DM    | La IA del cliente de chat (Claude Desktop u otro cliente con soporte MCP). Todo debe funcionar con cualquier modelo.                                                                    |
| Interacción         | Todo pasa por el chat. Si se tira en otra pantalla o con dados físicos, se le dice a la IA ("ya he tirado" / "he sacado un 14") y ella lo lee con una herramienta.                      |
| Servidor            | MCP **remoto** en **Firebase Cloud Functions** (2ª gen), plan **Blaze** (se espera quedar dentro de la cuota gratuita; alerta de presupuesto de 10 €).                                  |
| Datos               | **Firestore** para el estado de las partidas. Packs y reglas en markdown dentro del repo, desplegados con la función.                                                                   |
| Web de apoyo        | **Firebase Hosting**, tiempo real con suscripciones de Firestore. Fase 2 en adelante.                                                                                                   |
| Auth del MCP        | **OAuth 2.1** sobre **Firebase Auth** (login con Google). Permite que otros lo usen creándose una cuenta.                                                                               |
| Auth de jugadores   | **QR / enlace de invitación sin cuenta**: sesión anónima de Firebase ligada a una campaña, revocable. Cuentas de jugador para grupos adultos quizá más adelante, mismo modelo de datos. |
| Personajes          | Se crean en el chat al empezar la partida, con la IA guiando a cada jugador (`create_character`). Son de la campaña; cada jugador reclama el suyo desde el móvil con la invitación. No se crean en la web.          |
| Reglas              | "5e ligero" basado en el **SRD 5.2** (CC-BY-4.0), que crece con el nivel.                                                                                                               |
| Instrucciones de DM | Viven en el servidor y se entregan como **respuesta de herramienta** (no skills de Claude, no depender de resources/prompts MCP, cuyo soporte varía entre clientes).                    |
| Partida guiada      | Dos prompts MCP opcionales como puntos de entrada: `nueva-partida` y `continuar-partida` (en Claude Code `/mcp__<servidor>__nueva-partida`; en Claude Desktop y claude.ai, en el menú +). Solo dicen qué herramienta llamar. Los guiones viven en las respuestas: `list_packs` (elegir mundo) y el "Next step" de `start_session` (partida nueva, primera sesión de un grupo ya creado, reanudar). Nada de la mesa se guarda (edades, modo de dados, pantalla, móviles: solo en el chat). |
| Tiradas de jugadores | La IA nunca tira por un personaje de jugador sin parar antes: pide los dados físicos o pregunta "¿tiro los dados de X?" y llama a la herramienta solo tras la respuesta. Las tiradas de monstruos son del DM. Es una regla de la guía, sin comprobación en el servidor. |
| Minijuegos          | Fase 1: acertijos y problemas numéricos en el chat. Minijuegos visuales y point & click: aplazados (ver sección 10).                                                                    |

## 3. Arquitectura

```
Cliente MCP (Claude Desktop, ChatGPT, ...)
   |  Streamable HTTP + OAuth 2.1 (Bearer token)
   v
Cloud Function "mcp" (MCP, OAuth con página de login y /api)  ---- lee ----> packs/ y rules/ (markdown empaquetado con la función)
   |  firebase-admin
   v
Firestore  <---- onSnapshot (tiempo real) ---- Web de apoyo (Hosting) en tele / móviles
                                                (Firebase Auth: dueño con Google, jugadores anónimos vía QR)
```

- Una sola Cloud Function HTTP, `mcp`, sirve MCP, OAuth y `/api` en rutas distintas.
- MCP en modo **stateless** (sin sesión en memoria): cada petición lee y escribe Firestore. Encaja con funciones que escalan a cero.
- Arranque en frío de unos segundos en la primera llamada: aceptado.

### Stack

- TypeScript en todo, Node 24, ESM, **pnpm workspaces**.
- `@modelcontextprotocol/sdk` (servidor MCP, transporte Streamable HTTP y utilidades de auth).
- `firebase-functions` v2, `firebase-admin`.
- **Zod** para validar en todas las fronteras.
- Web (fase 2): **React + Vite**, SPA estática en Hosting con el SDK cliente de Firestore. No se necesita SSR, así que nada de Next.js.
- Desarrollo local con **Firebase Emulator Suite** (Functions, Firestore, Auth; no requiere Docker) y **MCP Inspector**.

### Estructura del repo

```
docs/              DESIGN.md (este documento), memory/
packs/<pack-id>/   contenido de mundos y aventuras (sección 6)
rules/             subconjunto del SRD 5.2 en markdown + atribución CC-BY
dm-guide.md        instrucciones de DM que entrega start_session
core/              dominio puro: tipos y esquemas zod, motor de reglas, dados, fichas derivadas,
                   parser y validador de packs, comprobación de acertijos. Sin dependencias de Firebase.
functions/         adaptadores: herramientas MCP, OAuth, repositorios Firestore. Usa core.
web/               web de apoyo (a partir de fase 2). Usa core.
site/              sitio público en Hugo (taleweaver-ai-rpg.web.app)
```

`core` existe porque la web y las funciones necesitan los mismos tipos y el mismo cálculo de la ficha derivada (la web lee Firestore directamente y calcula CA, modificadores, etc.). Es una sola fuente de verdad para ambos.

## 3b. Estándares técnicos

Objetivo: que el compilador y las herramientas atrapen los errores antes que nosotros. Con KISS, DRY y clean code.

**Tipado estricto**

- `tsconfig` base compartida: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`, `isolatedModules`.
- Prohibidos `any`, las aserciones no nulas (`!`) y los `as` salvo en límites justificados y comentados. Se usa `unknown` y se estrecha con zod.
- Uniones discriminadas para los estados y los tipos de evento, con `switch` exhaustivos (la regla de lint obliga a cubrir todos los casos).

**Validación en las fronteras (zod)**

- Los esquemas zod son el único dueño de cada forma de dato; los tipos TS se infieren de ellos (`z.infer`) y nunca se escriben dos veces.
- Se valida: la entrada de las herramientas MCP (el SDK ya usa zod), todo lo que se lee y escribe en Firestore (convertidores tipados que validan con zod), el frontmatter de los packs y las peticiones OAuth.
- Nada que venga de fuera (cliente MCP, Firestore, ficheros, navegador) se usa sin validar.

**Arquitectura**

- `core` es puro: funciones sin efectos secundarios, sin Firebase, sin reloj ni aleatoriedad global. El generador de números aleatorios se inyecta (`crypto.randomInt` en producción y un RNG con semilla en los tests), igual que el reloj.
- `functions` y `web` son adaptadores delgados: validan, llaman a `core` y persisten o pintan. Las dependencias van en un solo sentido (`functions`/`web` → `core`, nunca al revés).
- Errores de dominio tipados (resultado `ok`/`error` con código y mensaje accionable). Las herramientas MCP los devuelven como error de herramienta con un mensaje que le dice a la IA qué corregir; nunca se filtra una traza interna.

**Lint y formato**

- ESLint (flat config) con `typescript-eslint` `strictTypeChecked` + `stylisticTypeChecked`, más `switch-exhaustiveness-check`, y las reglas de React (hooks) en `web`.
- Prettier para el formato. Lint y formato se ejecutan sin advertencias permitidas (`--max-warnings 0`).

**Tests**

- `vitest run` (nunca en modo watch).
- `core` con cobertura mínima del 90 %: motor de reglas, tiradas y desgloses, ficha derivada, validación de personajes, acertijos.
- Tests de integración de las herramientas MCP contra el emulador de Firestore.
- Validador de packs como test: esquema del frontmatter, ids únicos e iguales al nombre de fichero, `related` existentes, acertijos con respuestas.
- Fase 2: tests de reglas de seguridad de Firestore con `@firebase/rules-unit-testing`.

**Verificación**

- Dos comandos en la raíz (Makefile de forja): `make check` (typecheck + lint + formato de todo el repo) y `make verify` (además los tests en los emuladores, la build del sitio con Playwright y Lighthouse y la auditoría de dependencias).
- Hook de pre-commit que ejecuta `make check`. CI (GitHub Actions) ejecuta `make check` y los `verify` de functions, core y web; el sitio se verifica en `deploy.yml`.

**Despliegue de funciones**

- `firebase deploy` sube la carpeta `functions/` y ejecuta `npm install` en la nube, lo que rompe las dependencias `workspace:*` de pnpm. Por eso las funciones se empaquetan con **esbuild** (o tsup) en un único fichero que incluye `core`; `packs/`, `rules/` y `dm-guide.md` se copian a su lado (`deployAssets`), y se despliega esa carpeta.

**Clean code**

- Funciones pequeñas con un solo propósito, nombres descriptivos y sin código muerto.
- Comentarios que explican qué hace el código, no la historia del cambio.
- Código, identificadores y comentarios en inglés.

## 4. Principios del servidor MCP

1. **Solo las herramientas son universales.** Todo lo esencial (instrucciones de DM, resumen, fichas) llega como resultado de herramienta. Resources, prompts e instrucciones del servidor se pueden añadir como extra, nunca como única vía.
2. **Carga progresiva.** La IA nunca recibe el mundo entero: `start_session` da lo mínimo para jugar y `lookup` trae el resto bajo demanda.
3. **La IA narra y decide; el servidor calcula y recuerda.** La IA elige qué tirada pedir y su dificultad (CD). El servidor tira los dados, aplica modificadores de ficha e inventario y guarda todo.
4. **Los secretos de juego no salen del servidor.** Las soluciones de acertijos nunca se devuelven a la IA: ella envía la respuesta de los jugadores y el servidor dice si es correcta.
5. **Respuestas explicables.** Toda tirada devuelve su desglose (`d20 (12) + DES 3 + competencia 2 + capa élfica 1 = 18 vs CD 13: éxito`), que la IA puede leer en voz alta y la web muestra.
6. **Motor SRD, packs intercambiables.** El motor de reglas es el SRD 5.2.1 fiel. Los packs solo aportan contenido (lore, lugares, NPCs, aventuras, acertijos), referencian el motor por id y no definen reglas propias; así cualquier mundo compatible funciona sin tocar código.
7. **Idioma.** Los packs pueden estar en cualquier idioma (Aethermoor está en inglés). Cada campaña tiene un `language` (por defecto `es`) y la guía de DM pide narrar en ese idioma.

## 5. Herramientas de la fase 1

Nombres en inglés (son código). Contratos orientativos; se afinan al implementar.

| Herramienta                                                                                          | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_packs`                                                                                         | Packs disponibles con su resumen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `list_campaigns`                                                                                     | Campañas del usuario autenticado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `create_campaign(pack_id, name, language?)`                                                          | Crea una campaña.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `set_tutorial(campaign_id, on)`                                                                      | Activa o desactiva el modo tutorial de la campaña (por defecto activo): activo, la IA explica cada regla la primera vez que aparece; desactivado, solo cuando un jugador lo pide. `start_session` muestra el modo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ask(campaign_id, character, question, options)` | Fase 5: muestra una decisión en la pantalla de la mesa: la pregunta (máx. 200 caracteres) para el jugador nombrado y 2-3 opciones (máx. 80 cada una); la pantalla añade "otra cosa". Registra un evento `ask`. La IA la llama solo cuando ofrece opciones numeradas, antes de escribir la narración como mensaje final. |
| `start_session(campaign_id)`                                                                         | Devuelve: guía de DM, resumen del pack con su idioma, recap de la campaña, hilos abiertos, escena actual, estado de los acertijos empezados o resueltos (resuelto, pistas reveladas), fichas del grupo (una línea de estado y otra compacta con objetos notables, monedas y recursos que quedan; es un resumen, para decidir se usa `get_character`) y reglas activas para el nivel del grupo. Es lo primero que llama la IA en cada chat.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `lookup(campaign_id, query, section?)`                                                               | Busca en el pack (por id o texto) y en `rules/`. Por id devuelve el documento; si es largo (más de unos 3000 caracteres) devuelve una introducción y la lista de sus secciones, y `section` pide una (el texto previo al primer `##` se pide como `Intro`; una subsección `###` como `Padre > Encabezado`). Un documento sin encabezados se devuelve entero. Por texto devuelve una lista compacta (id, tipo, nombre, fragmento) con un máximo de coincidencias; de las demás da el número y los ids de las primeras 20 ("more ids"). Nunca devuelve soluciones de acertijos.                                                                                                                                                                                                                                                                                                                                                                                   |
| `create_character(campaign_id, sheet)`                                                               | Crea un personaje validando contra las reglas (características con array estándar o compra por puntos, clase, especie, trasfondo, competencias, equipo inicial). `sheet.portrait` (1 a 40) es el aspecto que eligió el jugador en la galería de la tele; si falta, el servidor asigna uno al azar que no use otro personaje de la campaña. Devuelve la ficha calculada o los errores.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `get_character(campaign_id, character, sections?)`                                                   | Ficha con valores derivados (modificadores, CA, bonus de competencia, habilidades, ataques, conjuros y libro de conjuros, rasgos, inventario). `sections` pide solo las partes necesarias (`summary`, `abilities`, `attacks`, `spells`, `features`, `inventory`, `conditions`); sin él devuelve la ficha completa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `update_character(campaign_id, character, changes)`                                                  | Cambios atómicos: PV (`heal` y `damage` con `amount` fijo o `dice` que tira el servidor, `dieValues` para dados físicos en orden y `critical` que duplica los dados del daño), condiciones, objetos (añadir/quitar/equipar), monedas, XP, `set_portrait` (cambia el aspecto, 1 a 40), usos de rasgos y conjuros, descansos. Subida de nivel cuando toque. Los rasgos que curan (Second Wind) se usan con `use_feature`: el servidor tira la curación (1d10 + nivel de Guerrero) y la aplica; `heal: false` gasta el uso sin curar (Tactical Mind) y `dieValues` admite dados físicos. Una poción o un conjuro de curación son `item_remove` o `spend_slot` en quien los da y `heal` con dados en el objetivo. El aviso de XP indica el nivel siguiente y los XP que faltan ("tras curar" si el personaje está a 0 PV). Un personaje a 0 PV o incapacitado no puede usar una curación. Devuelve los cambios y, si tocaron objetos, monedas, espacios o usos, una línea compacta con el estado del personaje. |
| `roll(campaign_id, expression, critical?, die_values?, reason?)`                                     | Tirada libre: `1d20`, `2d6+3`, `4d6kh3`. Si la expresión tiene un único d20 (también con kh/kl), marca el 20 y el 1 naturales. `die_values`: todos los dados físicos en orden.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `check(campaign_id, character, kind, name?, dc?, advantage?, die_values?, against?, tool?, reason?)` | Prueba de característica, habilidad, salvación, ataque o iniciativa de un personaje del grupo. Aplica todos los modificadores de la ficha y el inventario. `advantage`: `advantage` / `disadvantage` / `none`. `die_values` para dados físicos (BYOD): un d20, o dos si la tirada tiene ventaja o desventaja. `tool`: id de herramienta en una prueba de característica (suma competencia si la tiene). Devuelve desglose y, si hay CD, éxito/fallo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `puzzle_attempt(campaign_id, puzzle_id, answer)`                                                     | Comprueba una respuesta, que la IA traduce antes al idioma del pack. Máximo 3 respuestas por minuto (al superarlo indica los segundos de espera); las respuestas numéricas van en cifras. Devuelve correcto/incorrecto (al fallar recuerda el idioma en que se compara) y, si es correcto, el texto de resolución.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `puzzle_hint(campaign_id, puzzle_id)`                                                                | Devuelve la siguiente pista de la escalera. Cada pista puede exigir una prueba superada (p. ej. Investigación CD 12): el servidor lo indica y, al repetir la llamada con `character`, tira él la prueba.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `list_maps(campaign_id)` | Fase 4: mapas del pack de la campaña, con tamaño, zonas y apariciones de criaturas; el mapa cuyo id acaba en `-world` es el mapa del mundo del pack y se marca "(world map)". |
| `map(campaign_id, actions?)` | Fase 4: sin `actions` devuelve el mapa actual como texto (cuadrícula completa con el suelo sin revelar marcado, leyenda de fichas y zonas). Con `actions` (máximo 20, todo o nada, un solo evento por llamada con las líneas visibles para los jugadores) ejecuta en orden: `load {map_id}`, `place_character {character, x?, y?}`, `place_creature {label, creature?, x?, y?}`, `move {token, x, y, dash?}`, `remove {token}`, `reveal {zone}`; fase 3 de la vista de mesa: `damage {token, amount? | dice?, dieValues?, critical?}` y `heal {token, amount}` sobre criaturas, `start_combat {order}`, `next_turn` y `end_combat`, y `place_creature` admite `side` y `hp`. Detalle en la sección 9, fases 4 y 5. |
| `save_recap(campaign_id, summary, open_threads, current_scene)`                                      | Cierra la sesión: guarda el resumen de toda la historia hasta ahora (condensado, fusionando el recap anterior con la sesión), los hilos abiertos y dónde se quedó el grupo, todo en el idioma de la campaña, y debe mencionar los descansos hechos y los recursos gastados o recuperados (PV, espacios de conjuro, usos de rasgos). La guía de DM pide llamarla al terminar y en pausas largas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Todas las herramientas que cambian estado registran un evento en la campaña (sección 7). Es la fuente para la web de apoyo y para depurar.

### Guía de DM (`dm-guide.md`)

La entrega `start_session`. Contenido mínimo:

- Público: niños de 9-12 años y un adulto que juega con ellos. Tono de aventura, peligro con emoción pero sin crueldad gráfica.
- Guiado pero libre: nunca forzar el camino; ofrecer 2-3 opciones y dejar siempre abierta la opción de "otra cosa"; si los jugadores hacen algo inesperado, decir que sí y buscar la consecuencia.
- Turnos: dar protagonismo a cada jugador por turnos, llamarlos por el nombre de su personaje.
- Tiradas: pedirlas solo cuando el resultado es incierto y hay algo en juego; usar siempre `check`, `roll` o los dados de `heal`/`damage` en `update_character`, nunca inventar resultados ni tirar dos veces; el daño de un monstruo a un personaje va como `damage` con dados (`critical: true` si es crítico); leer el desglose; aceptar dados físicos con `die_values`.
- Estado: actualizar la ficha con `update_character` cada vez que algo cambie; no llevar el estado de memoria.
- Acertijos: nunca dar la solución; usar `puzzle_attempt` y `puzzle_hint`, traduciendo antes la respuesta de los jugadores al idioma del pack.
- Fichas: el resumen del grupo de `start_session` es solo un punto de partida; llamar a `get_character` (pidiendo solo las secciones necesarias) cuando una decisión dependa de la ficha, y nunca inventar lo que lleva un personaje. Traer solo lo necesario: secciones de `get_character` y `section` de `lookup` en vez de documentos enteros.
- Enseñar las reglas poco a poco, explicando cada mecánica la primera vez que aparece.
- Cerrar con `save_recap`.
- Narrar en el idioma de la campaña.

## 6. Packs (mundos y aventuras)

Un pack es un **escenario vivo**, no un guion: lugares, NPCs con objetivos y secretos, pistas sueltas que la IA coloca según lo que hagan los jugadores, y un conflicto que avanza si no actúan.

```
packs/<pack-id>/
  pack.md              visión general: premisa, tono, facciones, lugares clave, ganchos de aventura; su frontmatter declara `language`
  locations/<id>.md
  npcs/<id>.md
  creatures/<id>.md
  items/<id>.md
  adventures/<id>.md   inicios de aventura / semillas de escena
  puzzles/<id>.md      acertijos (la solución nunca sale del servidor)
  maps/<id>.json       mapas en cuadrícula (subconjunto de Tiled JSON, ver abajo)
  legacy/              material de referencia no estructurado (solo Aethermoor)
```

Cada fichero de entidad lleva frontmatter YAML:

```yaml
---
id: <slug, igual al nombre del fichero>
type: pack | location | npc | creature | item | adventure | puzzle | legacy
name: <nombre visible>
tags: [...]
related: [<ids de entidades relacionadas>]
---
```

El frontmatter de `pack.md` añade `language: <código>` (obligatorio, p. ej. `en`, `es`, `pt-BR`): el idioma del contenido del pack y de las respuestas de sus acertijos. Aethermoor declara `language: en`. `start_session` y `list_packs` lo muestran, y la IA traduce al idioma del pack las respuestas de los jugadores antes de llamar a `puzzle_attempt`.

El frontmatter de `pack.md` puede declarar `theme: <id>` (opcional): uno de los themes de 8bitcn, que la web aplica en las páginas de las campañas de ese pack; el validador rechaza un id que no exista y, si falta, se usa el theme por defecto. Aethermoor declara `theme: ancient-runes`.

El frontmatter de `pack.md` puede declarar `cover: <fichero>` (opcional): una imagen `png`, `svg` o `webp` que está en la carpeta del pack y que la web muestra como cabecera de las páginas de las campañas de ese pack; el validador rechaza un nombre que no cumpla el formato y un test comprueba que el fichero existe. Aethermoor declara `cover: cover.svg`.

Secciones del cuerpo (las que apliquen): `## Description` (lo que perciben los jugadores), `## Details` (hechos para el DM), `## Goals` (NPCs), `## Secrets` (solo DM), `## Hooks`, `## Stats`.

Los objetos, criaturas y NPCs con mecánica añaden `srd: <id del SRD 5.2.1>` (p. ej. `srd: cloak-of-elvenkind`, `srd: goblin-warrior`): las reglas o el bloque de estadísticas salen del SRD (`core` y `rules/`) y el pack solo aporta nombre y sabor. Una entidad sin `srd` es solo narrativa. Los packs no definen efectos propios, para que sean intercambiables. En core se codifican solo los objetos mágicos del SRD que use algún pack; el validador falla si un `srd` no existe.

Los acertijos añaden al frontmatter:

```yaml
answers: ["shadow", "a shadow"] # respuestas aceptadas en el idioma del pack (con sinónimos); se comparan normalizadas (minúsculas, sin acentos salvo la ñ, sin artículos ni puntuación)
hints:
  - text: "..."
  - text: "..."
    requires: { kind: skill, name: investigation, dc: 12 }
```

El servidor elimina `answers` y las pistas no reveladas de cualquier respuesta de `lookup`. El texto que se revela al acertar va en la sección `## Resolution` del acertijo, que `lookup` tampoco devuelve. Los acertijos no usan juegos de palabras (la IA traduce el enunciado al idioma de la campaña); son de lógica, descripción o números.

**Mapas** (fase 4, confirmado 2026-12-15). `packs/<pack-id>/maps/<map-id>.json` (el id es el nombre del fichero, en kebab-case) es un subconjunto de Tiled JSON (.tmj) que se puede editar con Tiled. Es contenido visible: viaja en el bundle de la web, así que no puede llevar secretos. `core` (`parseGameMap`) es el único dueño del formato y lo valida el validador de packs:

- Mapa ortogonal de hasta 40x30 celdas, teselas de 16 px y una o más hojas de Kenney (CC0, sin separación entre teselas, en `web/src/assets/kenney/<hoja>/tilemap_packed.png`). El campo `tilesets` es el de Tiled: `[{ "firstgid": 1, "name": "tiny-town" }, ...]`; `name` identifica una hoja conocida (`tiny-dungeon`, `tiny-town` y `tiny-farm`, de 12x11 teselas, y `tiny-battle`, de 18x11; la tabla `TILESETS` de `core` es la única lista) y `firstgid` es el gid de su primera tesela. Una celda de capa guarda el gid: `firstgid` más el índice de la tesela en su hoja (por filas), el 0 es vacío. Las hojas van en orden ascendente de `firstgid`, sin solaparse ni repetirse; un gid que no cae en ninguna hoja o un nombre de hoja desconocido es un error. Un mapa que solo lista `tiny-dungeon` con `firstgid` 1 (los mapas de mazmorra) sigue siendo válido tal cual.
- Capas de teselas: `floor` (suelo, obligatoria), `walls` (cualquier tesela no vacía bloquea el movimiento, sea un muro, un árbol, agua o una casa; obligatoria), `decor` (opcional, solo se pinta). Una celda es transitable si tiene suelo y no tiene muro.
- Capa de objetos `zones`: rectángulos con `name` único. Cada zona se revela como una unidad; el rectángulo puede incluir el anillo de muros. Tiene que caer dentro del mapa; cada celda transitable y cada muro contiguo (8 vecinos) a una celda transitable tiene que estar en alguna zona (así se revelan también los bordes), y una celda transitable solo puede estar en dos zonas si es un umbral (muros a ambos lados en horizontal o en vertical). Una capa repetida es un error. Una zona puede llevar propiedades personalizadas `name_<idioma>` (p. ej. `name_es`, de tipo cadena) con su nombre visible en ese idioma; `parseGameMap` las lee como `zone.names` y las valida (cadena no vacía). El mapa lleva las propiedades `name` y `name_<idioma>` con su nombre visible (`map.name`, `map.names`); el aviso "Nuevo mapa" de la tele lo usa. El evento `map` guarda `mapId` (el mapa en juego) y `loaded` (la llamada cargó un mapa): la tele nombra las zonas revelando contra el mapa del propio evento y, si fue una carga, muestra un solo aviso "Nuevo mapa: <nombre>" en vez de la lista de zonas.
- Capa de objetos `spawns`: puntos sobre celdas transitables. `party` (uno o más) es el inicio del grupo; cualquier otro nombre es el id de una criatura del pack (el validador falla si no existe) y marca dónde puede aparecer.
- Mapas de Aethermoor: los de mazmorra usan solo `tiny-dungeon` (suelo 0 con variantes 12 y 24, suelo de arena 48 y 49, muro 40, pilar 18, estantería 63, mesa 72, barril 66, yunque 74, cofre 89, runa 101, estandarte 29; lagos y estanques son celdas sin suelo ni muro, se pintan en negro y no se pueden pisar). `aethermoor-world`, `whispering-woods` y `millbrook` son exteriores y usan `tiny-town` (firstgid 1: hierba, árboles, caminos, casas, vallas, pozo, muros de piedra), `tiny-farm` (firstgid 133: cultivos, granero, pesebres, animales) y de `tiny-battle` (firstgid 265) solo el agua (estanque 18 a 20, 36 a 38 y 54 a 56, costa 73, río 57) y el árbol 94. En esos mapas el suelo es hierba o tierra, y los árboles, el agua, las casas y las vallas van en `walls` (bloquean); los cultivos, las puertas y los animales van en `decor`. Ningún pack de Tiny trae cerdos: el corral de Millbrook lleva comedero y heno, y el paddock, oveja, vaca y gallinas.
- Nombres en otros idiomas: el frontmatter de cualquier entidad (también `pack.md`) puede llevar `names: { es: "Aldea de Millbrook" }` (opcional; claves con el formato de `language`, valores no vacíos) y `name` queda como nombre por defecto. `localizedName(entidad, idioma)` de `core` devuelve el nombre en el idioma (si no, en su idioma base, si no, `name`); `zone.names` de un mapa sigue la misma regla. Los nombres de los objetos del SRD en español están en `itemNamesEs` (`core/src/srd/item-names.ts`, por id de objeto) y `itemName(id, idioma, nombreEnInglés)` los devuelve; un test comprueba que todo id del SRD tiene nombre en español. Aethermoor trae nombres en español para sus lugares, `pack.md` y las zonas de todos sus mapas.

**Primer pack: Aethermoor**, convertido desde la app iOS anterior (archivada). Sus clases originales quedan solo como referencia en `packs/aethermoor/legacy/classes.md`; el pack usa las clases del SRD (sección 8). Aethermoor no traía acertijos: hay que escribir al menos dos para la fase 1. La conversión dejó anotadas incoherencias del original (lugares citados que no existen, NPCs sin escenas, "Crystal Peaks" frente a "Dragon's Rest Mountains"); se corrigen en la fase 1, junto con la adaptación del pack al SRD.

## 7. Modelo de datos (Firestore)

```
campaigns/{campaignId}                       ownerUid, packId, name, language, createdAt,
                                             currentScene, recapCount, tutorial, readingPace
campaigns/{campaignId}/characters/{charId}   ficha base: name, playerName, species, class, level, xp,
                                             portrait? (1 a 40), abilities, PV actuales y temporales, conditions[],
                                             inventory[], coins, featureUses, spellSlotsUsed... (esquema completo:
                                             `characterSheetSchema` de `core`; competencias y PV máximos se derivan)
campaigns/{campaignId}/events/{eventId}      type (campaign | roll | check | character_change | puzzle | ask | recap | map),
                                             payload (incluye el desglose), createdAt
campaigns/{campaignId}/puzzles/{puzzleId}    solved, hintsRevealed, attempts, recentAttempts
campaigns/{campaignId}/map/current          fase 4: packId, mapId, tokens[], revealedZones[], combat? ({ round, order, turn }), updatedAt (el mapa en juego)
campaigns/{campaignId}/recaps/{n}            historial de save_recap: summary, openThreads[], currentScene; el vigente es n = recapCount
campaigns/{campaignId}/invites/{sha256(token)}   fase 2: createdAt, expiresAt (la invitación vigente)
campaigns/{campaignId}/players/{anonUid}     fase 2: characterId?, joinedAt
campaigns/{campaignId}/characterClaims/{characterId}   fase 2: uid del jugador que lo eligió (solo servidor)
oauth_clients/*, oauth_codes/*, oauth_tokens/*, oauth_pending/*   solo servidor; los secretos se guardan con hash SHA-256 (id del documento)
```

- Aspecto (`portrait`): número opcional de la galería de 40 retratos de `PORTRAITS` en `core` (hoja `roguelike-characters` de Kenney, CC0, descrita por `PORTRAIT_SHEET` y fuera de `TILESETS`, que son solo las hojas de los mapas: el retrato `n` es la celda `n - 1`). Un número no se repite en la campaña: `create_character` y `set_portrait` rechazan uno que ya tiene otro personaje y listan números libres. Una ficha sin él (anterior a la galería) sigue mostrando el aspecto por especie y clase. Se guarda en la ficha y la web lo pinta en todas partes (tarjetas, fichas del mapa, combate) con un único ayudante, `characterTile` en `web/src/lib/sprites.ts`.
- Los valores derivados (modificadores, CA, bonus de ataque) no se guardan: el servidor y la web los calculan al leer con la misma función, `deriveSheet` de `core`.
- Visibilidad en la web (fase 2): el dueño ve fichas, feed de tiradas, escena actual, resumen e hilos abiertos, y gestiona la invitación. Los jugadores y la "vista de mesa" (botón del dueño pensado para la tele) ven fichas, feed y escena, nunca el resumen ni los hilos abiertos. La web es opcional: se puede jugar solo con el chat.
- Invitaciones (fase 2): una por campaña (un enlace y su QR para todo el grupo), caduca a las 24 h, el dueño puede revocarla o crear otra. Cada personaje lo elige un solo jugador. Cerrar para todos (revocar) quita el acceso a todos los jugadores de la campaña, entraran con el enlace que entraran.
- Fase 1: las reglas de Firestore deniegan todo acceso desde clientes; solo el servidor (admin SDK) lee y escribe. En la fase 2 se abre la lectura al dueño y a los jugadores de cada campaña; los clientes nunca escriben: crear o revocar invitaciones, entrar con una invitación y elegir personaje pasan por rutas `/api/...` de la misma función, que verifican el ID token de Firebase.
- Decisiones de la fase 2 (confirmado 2026-12-15): lo que los jugadores no deben ver es ilegible a nivel de reglas, no solo no se pinta. El resumen y los hilos abiertos viven solo en `recaps/{n}` (el vigente es `recapCount`), nunca en el documento de la campaña, que solo guarda datos públicos. Crear una invitación reescribe el documento de la campaña con su esquema, lo que borra los campos antiguos `recap` y `openThreads` de las campañas anteriores; un jugador solo puede llegar después de que exista una invitación, y `save_recap` también reescribe el documento.
- Token de invitación (confirmado 2026-12-15): `<campaignId>.<16 bytes aleatorios en base64url>` (128 bits de secreto). Solo se guarda su hash SHA-256 (id del documento de `invites`), como en `oauth_tokens`; la ruta devuelve ese id junto al token para que la web sepa si la invitación vigente es la que creó. El enlace es `https://<origen>/join#<token>`: el fragmento no llega a los logs del servidor ni al Referer. Crear una invitación sustituye a la anterior (el enlace viejo deja de funcionar; quien ya entró conserva el acceso). Revocar borra la invitación (en su propia transacción, para que nadie más entre) y después, por páginas, todas las membresías y reclamaciones de personaje de la campaña, también las de invitaciones ya sustituidas. El dueño solo ve el enlace y el QR al crearla; después la web solo muestra su caducidad y cuántos jugadores han entrado. Los botones dicen «New link» (sustituir: el enlace viejo deja de funcionar y todos siguen dentro) y «Close for everyone» (revocar: el enlace deja de funcionar y todos los móviles pierden el acceso); este último se ve mientras haya jugadores dentro, aunque el enlace haya caducado. Pasar el móvil a otro jugador no necesita nada: elige su personaje con «Change character». Una campaña admite como máximo 12 jugadores (la invitación número 13 recibe 409); volver a entrar uno que ya es miembro no cuenta.
- Membresía y personaje (confirmado 2026-12-15): `players/{uid}` guarda `characterId` opcional y `joinedAt`. Un jugador elige un personaje que ningún otro tenga: la transacción crea `characterClaims/{characterId}` con su uid (falla si lo tiene otro, también con peticiones simultáneas) y puede cambiarlo solo a uno libre (al cambiar se borra la reclamación del anterior). La web no sabe qué personajes están cogidos: si el elegido lo tiene otro jugador, el servidor responde 409.
- Reglas de lectura (confirmado 2026-12-15): el dueño (Google) lee su campaña, `characters`, `events`, `map`, `recaps`, `invites` y `players`. Un jugador (anónimo) lee la campaña, `characters`, `events` y `map` de las campañas donde existe su membresía, y su propia membresía (para saber su personaje y si le han quitado el acceso). `puzzles`, `characterClaims`, las membresías de otros jugadores, `oauth_*` y todo lo demás está denegado; ningún cliente escribe. Un oyente abierto de un jugador al que se revoca el acceso recibe `permission-denied` en cuanto llega un cambio (comprobado en el emulador); queda la ventana de la vida del ID token para nuevas lecturas, que las reglas ya deniegan al desaparecer la membresía.
- Rutas `/api` (confirmado 2026-12-15): `POST /api/campaigns/:id/invite` (crea o sustituye; devuelve `id`, `token` y `expiresAt`, el token solo esta vez) y `DELETE /api/campaigns/:id/invite` (revoca), ambas del dueño (proveedor `google.com`, dueño de la campaña); `POST /api/join {token}` (jugador anónimo; devuelve `campaignId`, un token no válido o caducado da 404 sin distinguir el motivo), `POST /api/campaigns/:id/character {characterId}` (jugador con membresía) y `PUT /api/campaigns/:id/reading-pace {pace}` (del dueño; `slow`, `normal` o `fast`; 204). Cada ruta exige un ID token de Firebase en `Authorization: Bearer`, verificado con `checkRevoked`, un cuerpo JSON validado con zod y la cabecera `Origin` igual al origen público (`PUBLIC_BASE_URL`; sin `Origin` también se rechaza) y un límite por dirección de 100 peticiones cada 15 minutos. Los endpoints OAuth usan los límites por dirección del SDK (`/token` no tiene) y `/mcp` limita por usuario (`MCP_RATE_MAX_REQUESTS` por minuto en cada instancia). Un `characterId` o `:id` con caracteres fuera de `[A-Za-z0-9_-]{1,64}` se rechaza (400/404), no llega a Firestore. `/mcp` sigue rechazando cualquier `Origin`.
- Web de jugadores (confirmado 2026-12-15): `/join#<token>` inicia sesión anónima, llama a `/api/join` y va a `/play/:campaignId`, donde el jugador elige personaje y ve el tablero compartido (escena, fichas y feed) con el suyo resaltado, nunca el resumen ni los hilos, y puede cambiar de personaje o salir (cierra su sesión anónima). `/join` borra el token de la barra de direcciones al leerlo y pasa a `/play` sin dejar la página `/join` en el historial. Si el navegador ya tiene la sesión del dueño, `/join` no la sustituye. El resumen vigente se lee como `recaps/{recapCount}`, igual que en el servidor. El QR se dibuja en el navegador (librería `uqr`, SVG). La sesión anónima de Firebase Auth debe estar activada en cada proyecto.
- Toda consulta filtra por `ownerUid` del usuario autenticado.

## 8. Reglas: 5e ligero

Fuente: SRD 5.2.1 (CC-BY-4.0), resumido en `rules/` con la atribución exacta que exige la licencia.

Fase 1 (niveles 1-3):

- Seis características, modificadores, bonus de competencia.
- Habilidades y salvaciones con competencia.
- Ventaja / desventaja.
- Clase de armadura, puntos de golpe, iniciativa, ataque y daño, críticos.
- Puntos de golpe al subir de nivel: valor fijo de la clase + modificador de CON (sin tirar).
- Descanso corto y largo.
- Clases: Guerrero, Pícaro, Mago y Clérigo, con sus nombres del SRD. Las cinco clases del iOS original no se usan.
- Especies: las nueve del SRD 5.2 (Dracónido, Enano, Elfo, Gnomo, Goliat, Mediano, Humano, Orco, Tiflin), con sus linajes y ancestros. Trasfondos: los cuatro del SRD 5.2 (Acólito, Criminal, Sabio, Soldado).
- Conjuros: los que el SRD da a las clases incluidas en los niveles 1-3 (trucos, nivel 1 y, a partir del nivel 3 de personaje, nivel 2). En general, los niveles 1-3 siguen el SRD tal cual.
- Equipo inicial: solo los paquetes fijos de clase y trasfondo (opción A del SRD); al crear solo se equipan la armadura y el escudo, y los ataques se derivan de todas las armas que lleva el personaje; sin compra con oro al crear el personaje. Las monedas se usan durante el juego.
- Equipo básico y objetos mágicos sencillos con bonus (los que necesite el pack).

Las reglas se desbloquean al subir de nivel; `start_session` solo entrega las relevantes para el nivel del grupo.

## 9. Fases

### Fase 1: jugable sin web

Alcance: secciones 4-8 completas, OAuth funcionando, pack Aethermoor con al menos dos acertijos.

Criterio de aceptación:

1. Añado el conector en Claude Desktop pegando la URL, hago login con Google y aparecen las herramientas.
2. Creo una campaña en Aethermoor y creamos tres personajes guiados por la IA.
3. Jugamos una sesión con pruebas de habilidad, un combate, un acertijo con pistas y cambios de inventario y PV; todas las tiradas pasan por el servidor con su desglose.
4. Cierro con `save_recap`. Otro día, en un chat nuevo, `start_session` retoma la partida de forma coherente.
5. El mismo conector funciona con un segundo cliente MCP (además del MCP Inspector).

### Fase 2: pantalla de solo lectura

Web en Hosting: el dueño entra con Google y ve sus campañas; QR de invitación para que los jugadores entren sin cuenta y elijan su personaje. Fichas del grupo, feed de tiradas con desglose y escena actual, en tiempo real.

### Fase 3: móviles interactivos

Cada jugador ve su ficha en su móvil y tira dados desde ahí; la tirada queda pendiente hasta que la IA la lee ("ya he tirado"). Primeros minijuegos visuales (sección 10).

### Fase 4: mapa en cuadrícula

Mapa con fichas que la IA coloca y mueve mediante herramientas; se ve en la web.

Decisiones de la primera versión (confirmadas 2026-12-15):

- Teselas: hojas Tiny de Kenney (CC0), la misma fuente de sprites que ya usa la web. Hojas y formato de los mapas en la sección 6.
- Estado: un documento `campaigns/{id}/map/current` con `packId`, `mapId`, `tokens` (`id` `t1`..`t35`, `kind` `character` o `creature`, `characterId?`, `label` único, `sprite?` con el id de la criatura del pack cuyo aspecto usa, `x`, `y`; las criaturas también `side`, `hp` y `ac`), `revealedZones` (nombres), `combat` mientras hay combate (fase 5) y `updatedAt`. El dueño y los jugadores lo leen (reglas); ningún cliente escribe. Aviso: el documento lleva todas las fichas, también las de zonas sin revelar; la niebla es de presentación (la web no las pinta), no una barrera de seguridad, igual que el resto de datos que leen los jugadores.
- Herramientas: `list_maps` y una sola `map` con `actions` (misma idea que `changes` en `update_character`): varias acciones por llamada, todo o nada (si una falla no se escribe nada y el error dice cuál). La vista de texto (cuadrícula con `#` muro, `.` suelo revelado, `,` suelo sin revelar y un símbolo por ficha; solo la ve la IA, los jugadores no) va envuelta en `<game-data>` porque las etiquetas pueden llevar nombres de personajes. La cuadrícula completa se devuelve en `load`, cuando alguna acción revela una zona nueva y al leer sin acciones; en el resto, las líneas de los pasos y la leyenda de fichas.
- Cargar un mapa (`load`) sustituye al actual, borra las fichas, pone a todo el grupo en los `party` (los sobrantes en la celda libre más cercana) y revela las zonas de esos puntos de inicio. `place_character` coloca un personaje del grupo (por defecto en el `party` libre más cercano alcanzable); si ya está en el mapa, `x` e `y` son obligatorios y lo llevan directamente a esa casilla, con la misma ficha y sin comprobar camino ni velocidad; `place_creature` coloca una criatura enemiga o del otro bando que bloquea a los personajes (con `creature` toma el aspecto, la velocidad y, sin `x`/`y`, la primera aparición libre de ese nombre; sin `creature` hace falta `x` e `y`). Su `label` es único, no puede parecerse a un id de ficha (`t` y número) ni coincidir con el nombre de un personaje del grupo. La respuesta da el id (`Ogro (t3)`); un id se puede reutilizar tras `remove`. Colocar un personaje revela su zona; colocar una criatura no. Las fichas se buscan por id y, si no, por etiqueta.
- Movimiento (`move`): el servidor calcula el camino más corto en 8 direcciones. Cada paso cuesta 5 pies, también el diagonal (cuadrícula del SRD 5.2.1), y un diagonal no puede cortar la esquina de un muro. Bloquean los muros, las celdas sin suelo y las fichas hostiles (equipos: personajes y criaturas `ally` contra criaturas `foe`; las `neutral` no son hostiles a nadie; las fichas de un mismo equipo y las neutrales se pueden atravesar). El destino tiene que estar libre. Distancia máxima: velocidad × 5 ft por celda (la de `deriveSheet` para personajes; la de la ficha del monstruo en `rules/monsters` para criaturas con `srd`, 30 ft si no hay), el doble con `dash: true`. Un personaje con la condición Prone avanza a rastras (cada pie cuesta uno más, es decir, la distancia se reduce a la mitad); un movimiento rechazado por eso sugiere quitar Prone (levantarse cuesta la mitad de la velocidad, `rules/conditions/prone.md`). Los pies de varios movimientos de una ficha en una misma llamada se suman contra la distancia máxima; entre llamadas lo lleva la IA. Un movimiento rechazado dice el motivo y, si un `dash` bastaría, lo sugiere. Simplificaciones aceptadas: una ficha ocupa una celda sea cual sea el tamaño de la criatura y solo cuenta la velocidad andando (no vuelo, trepar ni nadar).
- Niebla: al mover un personaje se revelan las zonas por las que pasa su camino; mover una criatura nunca revela. `reveal` revela una zona por nombre. No hay forma de ocultar de nuevo.
- Feed: cada cambio que los jugadores pueden ver escribe un único evento `map` por llamada con una línea corta por cambio; un movimiento de una criatura que sale de una zona revelada hacia una sin revelar dice solo "X moved out of sight" (sin coordenadas; el detalle va en la respuesta a la IA); los cambios que solo afectan a fichas en zonas sin revelar no escriben evento, para no desvelar emboscadas.
- Turnos: solo durante un combate iniciado con `start_combat` (fase 5).
- Web: `MapView` pinta el mapa con una cuadrícula CSS de celdas (varias capas de fondo de la hoja de teselas, `image-rendering: pixelated`) y las fichas encima, también de la hoja de teselas (`web/src/lib/tiles.ts`, un solo sistema de sprites con los retratos e iconos); se ajusta al ancho. Se ve en la página del dueño (zonas sin revelar atenuadas pero visibles), en la vista de mesa y en la de los jugadores (zonas sin revelar en negro y sus fichas ocultas), en tiempo real; sin mapa cargado no se muestra nada. Los mapas llegan en el bundle con un módulo virtual de Vite (`virtual:pack-maps`, los `.json` de los packs; la web los reparte con el `MAP_PATH_PATTERN` de core y los valida con `parseGameMap`, y un mapa inválido se anuncia en la consola); los aspectos de personajes y criaturas salen de `web/src/lib/sprites.ts`.
- Mapas de Aethermoor: `crystal-caves` (30x24, 6 zonas), `starfall-tower` (24x26, 6), `sunken-temple` (28x22, 6) y `fort-ironhold` (30x22, 6) y `dragons-rest-lair` (26x22, 5), `mistmoors-barrow` (30x24, 5), `thieves-guild-cellar` (26x22, 5) y `druid-circle-grove` (28x26, 5), con apariciones de las criaturas del pack.

### Fase 5: vista de mesa por modos

La vista de mesa (TV o tablet de 13") cambia de pantalla según lo que pasa en la partida. Maquetas aceptadas en `docs/specs/table-view/` (la parte de decisión de la maqueta 4, a pantalla completa, ya no se aplica). Se construye en tres entregas: 1 (modos Reposo y Escena, columna de avisos y colores de las tiradas), 2 (Tirada a pantalla completa, decisión en franja y la herramienta `ask`) y 3 (Combate).

- Prioridad de modos: overlay de Tirada > Combate (si `map/current` tiene combate) > Escena (si hay un mapa cargado) > Reposo. La columna de avisos está en todos. La web deriva el modo de los datos; el servidor no guarda ningún modo.
- Reposo: sin mapa cargado. Las fichas completas del grupo: PV, CA, iniciativa, velocidad, recursos como bolitas (llenas = quedan), inventario con lo equipado primero y los objetos de la historia (★ = objetos que no son del SRD, `isStoryItem` de core) y las monedas de oro. Fase 2: franja de decisión, a partir del último evento `ask`.
- Reposo antes de empezar la historia (sin mapa y sin ningún recap guardado): sobre las tarjetas se muestra la galería numerada de 40 retratos ("Elige tu aspecto: di el número al DM"); un número que ya tiene un personaje aparece atenuado con su nombre. El jugador dice el número, la IA lo pasa como `portrait` en `create_character` (sin tele se omite y el servidor asigna uno al azar libre). En cuanto hay mapa o un recap, la galería desaparece; el guion de inicio manda cargar el mapa del mundo con el grupo.
- Escena: hay un mapa cargado. El mapa recortado alrededor de las zonas reveladas donde está el grupo (`sceneWindow`; todas las reveladas si el grupo no está en ninguna), el nombre de la zona donde está el grupo (`zonesAt` de las fichas de personaje) y las fichas en versión compacta. El mapa del mundo (`*-world`) es un mapa más: no hay campo de lugar actual, y el grupo se mueve por él con `place_character` y `x`/`y`.
- Combate (fase 3): `map/current.combat` con `{ round, order, turn }`, fichas de criatura con PV, CA y bando, y acciones `damage`, `heal`, `start_combat`, `next_turn` y `end_combat`. La caja de última acción se compone en la web. `placeToken` guarda `side` (por defecto `foe`); `damage`/`heal` sobre una ficha sin PV los toman de la ficha del monstruo; `start_combat` con un combate en marcha se rechaza; el turno nunca queda en una criatura derrotada (al empezar, ni al quitar la ficha del turno actual); `start_combat` solo anuncia a los jugadores las fichas visibles.
- Tirada: un `check` o `roll` fuera de combate cubre la pantalla (dado rodando hasta que se cumple el retardo de la tirada, número 1,5 s y resultado 3 s más). Con dados físicos (`physical: true` cuando llegaron `die_values`) no se muestra nada hasta que se cumple el retardo y empieza en el número. En la página del dueño el dado rueda 2 s. Colores con `rollTone`: verde éxito, rojo fallo con el mensaje amable "No esta vez", naranja "¡Por los pelos!" cuando es éxito con el total exactamente igual a la CD o CA, dorado con 20 natural; sin CD, neutro. En la fase 1 los colores ya se aplican a la revelación de la columna de avisos.
- Decisión (fase 2): herramienta nueva `ask(campaign_id, character, question, options)` con 2 o 3 opciones; escribe un evento `ask`. El DM solo la llama cuando ofrece opciones numeradas a un jugador con nombre; la web añade "otra cosa". El DM llama primero a `ask` y después escribe la narración entera como mensaje final, que acaba con la misma pregunta y opciones: el texto escrito antes de una llamada puede no llegar al lector. Se ve en una franja con la pregunta y las opciones numeradas, sin tapar el mapa ni las fichas: en Escena y Combate hasta el siguiente evento o 2 minutos (al abrir la página, una decisión guardada solo se ve el tiempo que le quede desde que se creó); en Reposo hasta que la sustituya una decisión más nueva.
- Ritmo de lectura: la vista de mesa y la página de los jugadores muestran cada cambio en vivo con un retardo desde que llega a la página, para que quien narra lo lea antes: 10 s las tiradas, 45 s las decisiones y 15 s el resto (eventos, personajes, mapa y escena). Nunca se muestra un cambio antes que otro que llegó primero. Cada evento espera su propio retardo, del más antiguo al más nuevo. Una decisión que aún espera cuando llega un evento más nuevo ya está contestada: sale al momento, con todo lo que esperaba antes que ella. Mientras espera, una tirada de la app se ve con el dado rodando, sin número ni resultado (con varias esperando, rueda la más antigua). Al abrir o recargar se ve el estado actual al momento, y la página del dueño va en directo. El dueño elige el ritmo (`readingPace` de la campaña: `slow` ×1,5, `normal`, `fast` ×0,6; sin valor es `normal`), que se aplica a los cambios que lleguen después. La web lo hace con una sola cola por página (`web/src/lib/pace.ts`); el servidor no temporiza nada.
- Columna de avisos: a la derecha, 7 avisos, el más nuevo resaltado 4 s y los antiguos apagándose, textos cortos que nunca se cortan con "...". La web compone los textos en el idioma de la campaña a partir de los campos estructurados `amount` y `ref` de cada cambio de `character_change` y de `revealed` de los eventos `map`; `text` se queda para la IA y el feed del dueño. Los movimientos de fichas no se muestran. Las ganancias de XP iguales del grupo en menos de 3 s se juntan en un aviso.
  - `amount` (entero con signo): PV, XP u oro. `ref`: id de condición, id SRD del objeto (solo si conserva su nombre SRD), clave de recurso o resultado de una salvación contra la muerte; `amount` también lleva el nivel nuevo, el nivel de agotamiento y el nivel del espacio gastado. Un evento antiguo sin estos campos muestra su `text`.
  - Los eventos `map` llevan `{ text, revealed?, hits? }`: los nombres de las zonas que reveló esa llamada y los golpes a criaturas `{ label, amount, current, max, breakdown? }`.
- Nombres: zonas, lugares y objetos se muestran en el idioma de la campaña; el pack da los nombres en español y los objetos del SRD se nombran con `itemName` de `core` (sección 7).
- Fuente: la fuente pixelada nunca se fuerza a mayúsculas (Press Start 2P no tiene mayúsculas acentuadas); hay un test que lo vigila.

## 10. Aplazado (no olvidar)

Ideas aceptadas para fases posteriores. **No se construyen en la fase 1, pero tienen que estar en la hoja de ruta:**

- **Estilo narrativo de la guía de DM** (lo siguiente): abrir la primera sesión y retomar ya están hechos (guiones en `start_session`). Queda el límite de longitud de cada narración, el ritmo y el cierre de sesión (gancho final y `save_recap`). Se ajusta jugando una partida real, dentro del presupuesto de tamaño de `start_session`.
- **Retrato a medida**: el servidor compone un personaje por capas (cuerpo, pelo, ropa, arma) a partir de lo que describe el jugador.
- **Minijuegos visuales en la web**: runas, puzles de piezas, memoria, cifrados. Planificados en la fase 3 o después.
- **Combinación de objetos estilo point & click**: examinar escenas, encontrar objetos y combinarlos (`cuerda + gancho = garfio`), con las combinaciones definidas en el pack y validadas por el servidor.
- **Botón "comprobar tirada" dentro del chat** con MCP Apps, como extra para los clientes que lo soporten (la base sigue siendo escribir "ya he tirado").
- Cuentas de jugador para grupos adultos, y con ellas personajes del jugador que pasan de una campaña a otra.
- Copia del mapa para los jugadores sin las fichas de zonas sin revelar (hoy la niebla es solo de presentación; confirmado 2026-12-15 para grupos de niños), para grupos donde importe.
- Elegir la unidad de distancia al crear la campaña (casillas, pies o metros) para grupos adultos. Hoy los jugadores ven siempre casillas (1 casilla = 5 pies) y el motor calcula en pies.
- La parte de negocio: web que guarda tu partida y da la capa visual.
- Client ID Metadata Documents (CIMD) para el registro de clientes OAuth.
- Compañeros y familiares en las fichas (la maqueta de Reposo los muestra, hoy no hay campo).
- Minimapa del mundo con el camino recorrido en la vista de mesa.
- Juntar en un solo aviso un hechizo y su curación entre personajes distintos.

## 11. Preguntas abiertas

1. Resuelta (2026-12-13): el pack se adapta a las clases del SRD (sección 8).
2. Resuelta (2026-12-13): Tailwind CSS v4 + shadcn/ui con los componentes retro de 8bitcn (registro shadcn `@8bitcn`, MIT). La fuente pixelada (Press Start 2P) solo en títulos, etiquetas y números; el texto largo usa una fuente legible.
3. Resuelta (2026-12-13): una sola función HTTP sirve MCP y OAuth en rutas distintas.
4. Resuelta (2026-12-13): tokens de acceso y de refresco opacos, guardados con hash en Firestore (`oauth_tokens/*`); revocar es borrar el documento.

## 12. Riesgos

- **Compatibilidad OAuth entre clientes.** Cada cliente MCP implementa el flujo con matices. Hay que probar pronto con Claude Desktop y con un segundo cliente. Implementar: metadatos de recurso protegido (`/.well-known/oauth-protected-resource`), metadatos del servidor de autorización (`/.well-known/oauth-authorization-server`), registro dinámico de clientes, PKCE S256 y refresh tokens.
- **Contexto en sesiones largas.** Un chat muy largo degrada al DM. Mitigación: `save_recap` en pausas y empezar un chat nuevo con `start_session`.
- **La IA se salta las herramientas** (inventa tiradas, no actualiza la ficha). Mitigación: guía de DM clara, respuestas de herramienta que recuerdan el siguiente paso y probar con más de un modelo.
- **Coste.** Alerta de presupuesto en Blaze desde el primer día.
