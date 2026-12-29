import { createContext, useContext } from "react";
import { localizedItemName, localizedSpellName, type AbilityId } from "@taleweaver/core";

/** Texts of the table screen in one language; the English dictionary is the fallback for any other language. */
export interface Strings {
  /** Language code of the dictionary, for names that live outside it (items, places). */
  language: string;
  loading: (subject: string) => string;
  loadFailed: (subject: string) => string;
  subjects: { party: string; feed: string; map: string };
  noCharacters: string;
  noEvents: string;
  sheetUnavailable: string;
  noScene: string;
  mapGrid: string;
  latestEvent: string;
  previousEvents: string;
  hitPoints: string;
  hitPointsShort: string;
  temporary: string;
  armorClassShort: string;
  conditionsLabel: string;
  inventoryLabel: string;
  equipped: string;
  spellSlots: string;
  abilities: Record<AbilityId, string>;
  /** Skill names by their English name. */
  skills: Record<string, string>;
  /** Condition names by id. */
  conditions: Record<string, string>;
  exhaustion: (level: number) => string;
  proficiency: string;
  expertise: string;
  dieRolling: string;
  dieShowing: (value: number) => string;
  difficulty: string;
  armorClass: string;
  keepsTheHigher: (die: number) => string;
  keepsTheLower: (die: number) => string;
  rerolled: string;
  criticalDice: string;
  naturalCritical: string;
  naturalOne: string;
  droppedDice: string;
  rolling: string;
  autoFail: string;
  autoFailShort: string;
  campaignStarted: (name: string) => string;
  sessionSaved: string;
  puzzle: (id: string) => string;
  puzzleActions: Record<
    "attempt_correct" | "attempt_incorrect" | "hint_revealed" | "hint_withheld",
    string
  >;
  hintNumber: (n: number) => string;
  levelShort: (level: number) => string;
  initiativeShort: string;
  speedSquares: (squares: number) => string;
  canUse: string;
  spellsLevel: (level: number) => string;
  carries: string;
  storyItem: string;
  moreItems: (count: number) => string;
  gold: (amount: number) => string;
  noticesLabel: string;
  /** `name`'s turn to decide on the table screen. */
  turnOf: (name: string) => string;
  somethingElse: string;
  /** Title of the portrait gallery shown before the story starts. */
  choosePortrait: string;
  /** Accessible name of portrait number `n` of the gallery. */
  portraitNumber: (n: number) => string;
  /** Texts of the combat screen. */
  combat: {
    banner: string;
    round: (n: number) => string;
    orderLabel: string;
    foesLabel: string;
    neutralsLabel: string;
    heroesLabel: string;
    lastActionLabel: string;
    damage: (amount: number) => string;
  };
  /** Texts of the full-screen roll. */
  rollOverlay: {
    needs: (target: number) => string;
    verdict: Record<"success" | "failure" | "close" | "critical", string>;
  };
  /** Notice texts of the table screen's column. */
  notice: {
    roll: string;
    damage: (name: string, amount: number) => string;
    heal: (name: string, amount: number) => string;
    tempHp: (name: string, amount: number) => string;
    xp: (name: string, amount: number) => string;
    partyXp: (amount: number) => string;
    coinsGained: (name: string, amount: number) => string;
    coinsSpent: (name: string, amount: number) => string;
    conditionAdded: (name: string, condition: string) => string;
    conditionRemoved: (name: string, condition: string) => string;
    exhaustion: (name: string, level: number) => string;
    itemAdded: (name: string, item: string) => string;
    itemRemoved: (name: string, item: string) => string;
    itemEquipped: (name: string, item: string) => string;
    itemUnequipped: (name: string, item: string) => string;
    levelUp: (name: string, level: number) => string;
    shortRest: string;
    longRest: string;
    created: (name: string) => string;
    featureUsed: (name: string, feature: string) => string;
    featureRestored: (name: string, feature: string) => string;
    slotSpent: (name: string, level: number) => string;
    arcaneRecovery: (name: string) => string;
    spellsUpdated: (name: string) => string;
    portraitChanged: (name: string) => string;
    itemAttuned: (name: string, item: string) => string;
    itemUnattuned: (name: string, item: string) => string;
    stabilized: (name: string) => string;
    /** A death save by its outcome: `revived` is a natural 20. */
    deathSave: Record<
      "success" | "failure" | "stable" | "dead" | "revived",
      (name: string) => string
    >;
    newZones: (zones: string) => string;
    newMap: (name: string) => string;
  };
  checkLabels: {
    initiative: string;
    save: (ability: string) => string;
    check: (ability: string) => string;
    skillCheck: (ability: string, skill: string) => string;
    attack: (name: string) => string;
    spellAttack: (name: string) => string;
    unarmedStrike: string;
  };
  /** Lines of a map event as the server writes them in English, in the campaign language. */
  mapLines: {
    moved: (name: string, cell: string, squares: number, notes: string[]) => string;
    movedOutOfSight: (name: string) => string;
    placed: (name: string, cell: string) => string;
    reveals: (zones: string) => string;
    takesDamage: (name: string, amount: number) => string;
    defeated: (name: string) => string;
    regains: (name: string, amount: number) => string;
    combat: (names: string) => string;
    removed: (name: string) => string;
    /** A movement note the server writes (`dash`, `crawling`). */
    notes: Record<string, string>;
  };
}

const en: Strings = {
  language: "en",
  loading: (subject) => `Loading ${subject}...`,
  loadFailed: (subject) =>
    `${subject.charAt(0).toUpperCase() + subject.slice(1)} could not be loaded.`,
  subjects: { party: "the party", feed: "the feed", map: "the map" },
  noCharacters: "No characters yet.",
  noEvents: "Nothing has happened yet.",
  sheetUnavailable: "This sheet cannot be shown.",
  noScene: "No scene saved yet.",
  mapGrid: "Map grid",
  latestEvent: "Latest event",
  previousEvents: "Previous events",
  hitPoints: "Hit points",
  hitPointsShort: "HP",
  temporary: "temp",
  armorClassShort: "AC",
  conditionsLabel: "Conditions",
  inventoryLabel: "Inventory",
  equipped: "equipped",
  spellSlots: "Spell slots",
  abilities: {
    str: "Strength",
    dex: "Dexterity",
    con: "Constitution",
    int: "Intelligence",
    wis: "Wisdom",
    cha: "Charisma",
  },
  skills: {},
  conditions: {},
  exhaustion: (level) => `exhaustion ${String(level)}`,
  proficiency: "proficiency",
  expertise: "expertise",
  dieRolling: "d20 rolling",
  dieShowing: (value) => `d20 showing ${String(value)}`,
  difficulty: "difficulty",
  armorClass: "AC",
  keepsTheHigher: (die) => `keeps the ${String(die)}`,
  keepsTheLower: (die) => `keeps the ${String(die)}`,
  rerolled: "rerolled a 1",
  criticalDice: "critical: dice doubled",
  naturalCritical: "natural 20!",
  naturalOne: "natural 1",
  droppedDice: "does not count",
  rolling: "Rolling",
  autoFail: "automatic failure",
  autoFailShort: "auto-fail",
  campaignStarted: (name) => `Campaign "${name}" started`,
  sessionSaved: "Session saved",
  puzzle: (id) => `Puzzle ${id}`,
  puzzleActions: {
    attempt_correct: "answered correctly",
    attempt_incorrect: "wrong answer",
    hint_revealed: "hint revealed",
    hint_withheld: "hint withheld",
  },
  hintNumber: (n) => `hint ${String(n)}`,
  levelShort: (level) => `Lvl ${String(level)}`,
  initiativeShort: "Init.",
  speedSquares: (squares) => `${String(squares)} squares`,
  canUse: "CAN USE",
  spellsLevel: (level) => `Spells lvl ${String(level)}`,
  carries: "CARRIES",
  storyItem: "Story item",
  moreItems: (count) => `+${String(count)} more`,
  gold: (amount) => `${String(amount)} gold`,
  noticesLabel: "Notices",
  turnOf: (name) => `${name}'s turn`,
  somethingElse: "Something else: whatever you think of!",
  choosePortrait: "Pick your look: tell the DM your number",
  portraitNumber: (n) => `Portrait ${String(n)}`,
  combat: {
    banner: "⚔ FIGHT!",
    round: (n) => `ROUND ${String(n)}`,
    orderLabel: "Turn order",
    foesLabel: "Enemies",
    neutralsLabel: "Bystanders",
    heroesLabel: "Heroes",
    lastActionLabel: "Last action",
    damage: (amount) => `${String(amount)} damage`,
  },
  rollOverlay: {
    needs: (target) => `Needs ${String(target)}`,
    verdict: {
      success: "Success!",
      failure: "Not this time",
      close: "Just barely!",
      critical: "Natural 20!",
    },
  },
  notice: {
    roll: "Roll",
    damage: (name, amount) => `${name} -${String(amount)} HP`,
    heal: (name, amount) => `${name} +${String(amount)} HP`,
    tempHp: (name, amount) => `${name} +${String(amount)} temporary HP`,
    xp: (name, amount) => `${name} gains +${String(amount)} XP`,
    partyXp: (amount) => `The party gains +${String(amount)} XP`,
    coinsGained: (name, amount) => `${name} gains ${String(amount)} gold`,
    coinsSpent: (name, amount) => `${name} spends ${String(amount)} gold`,
    conditionAdded: (name, condition) => `${name} is ${condition}`,
    conditionRemoved: (name, condition) => `${name} is no longer ${condition}`,
    exhaustion: (name, level) => `${name}: exhaustion ${String(level)}`,
    itemAdded: (name, item) => `${name} receives ${item}`,
    itemRemoved: (name, item) => `${name} loses ${item}`,
    itemEquipped: (name, item) => `${name} equips ${item}`,
    itemUnequipped: (name, item) => `${name} puts away ${item}`,
    levelUp: (name, level) => `${name} reaches level ${String(level)}!`,
    shortRest: "Short rest",
    longRest: "Long rest",
    created: (name) => `${name} joins the party`,
    featureUsed: (name, feature) => `${name} uses ${feature}`,
    featureRestored: (name, feature) => `${name} recovers ${feature}`,
    slotSpent: (name, level) => `${name} spends a level ${String(level)} spell slot`,
    arcaneRecovery: (name) => `${name} recovers spell slots`,
    spellsUpdated: (name) => `${name} changes their spells`,
    portraitChanged: (name) => `${name} changes their look`,
    itemAttuned: (name, item) => `${name} attunes to ${item}`,
    itemUnattuned: (name, item) => `${name} ends the attunement to ${item}`,
    stabilized: (name) => `${name} is stable`,
    deathSave: {
      success: (name) => `${name} succeeds a death save`,
      failure: (name) => `${name} fails a death save`,
      stable: (name) => `${name} is stable`,
      dead: (name) => `${name} dies`,
      revived: (name) => `${name} rolls a natural 20 and is back on their feet`,
    },
    newZones: (zones) => `New zone: ${zones}`,
    newMap: (name) => `New map: ${name}`,
  },
  checkLabels: {
    initiative: "Initiative",
    save: (ability) => `${ability} saving throw`,
    check: (ability) => `${ability} check`,
    skillCheck: (ability, skill) => `${ability} (${skill}) check`,
    attack: (name) => `${name} attack`,
    spellAttack: (name) => `${name} spell attack`,
    unarmedStrike: "Unarmed Strike",
  },
  mapLines: {
    moved: (name, cell, squares, notes) =>
      `${name} moved to ${cell} (${String(squares)} square${squares === 1 ? "" : "s"}${notes.map((note) => `, ${note}`).join("")})`,
    movedOutOfSight: (name) => `${name} moved out of sight`,
    placed: (name, cell) => `${name} placed at ${cell}`,
    reveals: (zones) => `reveals ${zones}`,
    takesDamage: (name, amount) => `${name} takes ${String(amount)} damage`,
    defeated: (name) => `${name} defeated`,
    regains: (name, amount) => `${name} regains ${String(amount)} HP`,
    combat: (names) => `Combat: ${names}`,
    removed: (name) => `${name} removed`,
    notes: { dash: "dash", crawling: "crawling" },
  },
};

const es: Strings = {
  language: "es",
  loading: (subject) => `Cargando ${subject}...`,
  loadFailed: (subject) => `No se pudo cargar ${subject}.`,
  subjects: { party: "el grupo", feed: "el registro", map: "el mapa" },
  noCharacters: "Todavía no hay personajes.",
  noEvents: "Todavía no ha pasado nada.",
  sheetUnavailable: "No se puede mostrar esta ficha.",
  noScene: "Todavía no hay escena guardada.",
  mapGrid: "Cuadrícula del mapa",
  latestEvent: "Último suceso",
  previousEvents: "Sucesos anteriores",
  hitPoints: "Puntos de golpe",
  hitPointsShort: "PG",
  temporary: "temp.",
  armorClassShort: "CA",
  conditionsLabel: "Estados",
  inventoryLabel: "Inventario",
  equipped: "equipado",
  spellSlots: "Espacios de conjuro",
  abilities: {
    str: "Fuerza",
    dex: "Destreza",
    con: "Constitución",
    int: "Inteligencia",
    wis: "Sabiduría",
    cha: "Carisma",
  },
  skills: {
    Acrobatics: "Acrobacias",
    "Animal Handling": "Trato con animales",
    Arcana: "Arcanos",
    Athletics: "Atletismo",
    Deception: "Engaño",
    History: "Historia",
    Insight: "Perspicacia",
    Intimidation: "Intimidación",
    Investigation: "Investigación",
    Medicine: "Medicina",
    Nature: "Naturaleza",
    Perception: "Percepción",
    Performance: "Interpretación",
    Persuasion: "Persuasión",
    Religion: "Religión",
    "Sleight of Hand": "Juego de manos",
    Stealth: "Sigilo",
    Survival: "Supervivencia",
  },
  conditions: {
    blinded: "Cegado",
    charmed: "Hechizado",
    deafened: "Ensordecido",
    exhaustion: "Agotamiento",
    frightened: "Asustado",
    grappled: "Agarrado",
    incapacitated: "Incapacitado",
    invisible: "Invisible",
    paralyzed: "Paralizado",
    petrified: "Petrificado",
    poisoned: "Envenenado",
    prone: "Derribado",
    restrained: "Apresado",
    stunned: "Aturdido",
    unconscious: "Inconsciente",
  },
  exhaustion: (level) => `agotamiento ${String(level)}`,
  proficiency: "competencia",
  expertise: "pericia",
  dieRolling: "d20 rodando",
  dieShowing: (value) => `d20 muestra ${String(value)}`,
  difficulty: "dificultad",
  armorClass: "CA",
  keepsTheHigher: (die) => `se queda el ${String(die)}`,
  keepsTheLower: (die) => `se queda el ${String(die)}`,
  rerolled: "repite un 1",
  criticalDice: "crítico: dados dobles",
  naturalCritical: "¡20 natural!",
  naturalOne: "1 natural",
  droppedDice: "no cuenta",
  rolling: "Tirando",
  autoFail: "fallo automático",
  autoFailShort: "fallo auto.",
  campaignStarted: (name) => `Campaña "${name}" iniciada`,
  sessionSaved: "Partida guardada",
  puzzle: (id) => `Acertijo ${id}`,
  puzzleActions: {
    attempt_correct: "respuesta correcta",
    attempt_incorrect: "respuesta incorrecta",
    hint_revealed: "pista revelada",
    hint_withheld: "pista guardada",
  },
  hintNumber: (n) => `pista ${String(n)}`,
  levelShort: (level) => `niv. ${String(level)}`,
  initiativeShort: "Inic.",
  speedSquares: (squares) => `${String(squares)} casillas`,
  canUse: "PUEDE USAR",
  spellsLevel: (level) => `Hechizos niv. ${String(level)}`,
  carries: "LLEVA",
  storyItem: "Objeto de la historia",
  moreItems: (count) => `+${String(count)} más`,
  gold: (amount) => `${String(amount)} monedas de oro`,
  noticesLabel: "Avisos",
  turnOf: (name) => `Le toca a ${name}`,
  somethingElse: "Otra cosa: ¡lo que se os ocurra!",
  choosePortrait: "Elige tu aspecto: di el número al DM",
  portraitNumber: (n) => `Retrato ${String(n)}`,
  combat: {
    banner: "⚔ ¡COMBATE!",
    round: (n) => `RONDA ${String(n)}`,
    orderLabel: "Orden de turnos",
    foesLabel: "Enemigos",
    neutralsLabel: "Neutrales",
    heroesLabel: "Héroes",
    lastActionLabel: "Última acción",
    damage: (amount) => `${String(amount)} de daño`,
  },
  rollOverlay: {
    needs: (target) => `Necesita ${String(target)}`,
    verdict: {
      success: "¡Lo consigue!",
      failure: "No esta vez",
      close: "¡Por los pelos!",
      critical: "¡20 natural!",
    },
  },
  notice: {
    roll: "Tirada",
    damage: (name, amount) => `${name} -${String(amount)} PG`,
    heal: (name, amount) => `${name} +${String(amount)} PG`,
    tempHp: (name, amount) => `${name} +${String(amount)} PG temporales`,
    xp: (name, amount) => `${name} gana +${String(amount)} XP`,
    partyXp: (amount) => `El grupo gana +${String(amount)} XP`,
    coinsGained: (name, amount) => `${name} gana ${String(amount)} monedas de oro`,
    coinsSpent: (name, amount) => `${name} gasta ${String(amount)} monedas de oro`,
    conditionAdded: (name, condition) => `${name} sufre ${condition.toLowerCase()}`,
    conditionRemoved: (name, condition) => `${name} deja de sufrir ${condition.toLowerCase()}`,
    exhaustion: (name, level) => `${name}: agotamiento ${String(level)}`,
    itemAdded: (name, item) => `${name} recibe ${item}`,
    itemRemoved: (name, item) => `${name} pierde ${item}`,
    itemEquipped: (name, item) => `${name} se equipa ${item}`,
    itemUnequipped: (name, item) => `${name} guarda ${item}`,
    levelUp: (name, level) => `¡${name} sube a nivel ${String(level)}!`,
    shortRest: "Descanso corto",
    longRest: "Descanso largo",
    created: (name) => `${name} se une al grupo`,
    featureUsed: (name, feature) => `${name} usa ${feature}`,
    featureRestored: (name, feature) => `${name} recupera ${feature}`,
    slotSpent: (name, level) => `${name} gasta un espacio de conjuro de nivel ${String(level)}`,
    arcaneRecovery: (name) => `${name} recupera espacios de conjuro`,
    spellsUpdated: (name) => `${name} cambia sus conjuros`,
    portraitChanged: (name) => `${name} cambia de aspecto`,
    itemAttuned: (name, item) => `${name} se sintoniza con ${item}`,
    itemUnattuned: (name, item) => `${name} deja de estar sintonizado con ${item}`,
    stabilized: (name) => `${name} está estable`,
    deathSave: {
      success: (name) => `${name} supera una salvación contra la muerte`,
      failure: (name) => `${name} falla una salvación contra la muerte`,
      stable: (name) => `${name} está estable`,
      dead: (name) => `${name} muere`,
      revived: (name) => `${name} saca un 20 natural y se levanta`,
    },
    newZones: (zones) => `Nueva zona: ${zones}`,
    newMap: (name) => `Nuevo mapa: ${name}`,
  },
  checkLabels: {
    initiative: "Iniciativa",
    save: (ability) => `Salvación de ${ability}`,
    check: (ability) => `Prueba de ${ability}`,
    skillCheck: (ability, skill) => `${skill} (${ability})`,
    attack: (name) => `Ataque con ${name.toLowerCase()}`,
    spellAttack: (name) => `Ataque de conjuro: ${name}`,
    unarmedStrike: "Golpe sin armas",
  },
  mapLines: {
    moved: (name, cell, squares, notes) =>
      `${name} se mueve a ${cell} (${String(squares)} casilla${squares === 1 ? "" : "s"}${notes.map((note) => `, ${note}`).join("")})`,
    movedOutOfSight: (name) => `${name} se pierde de vista`,
    placed: (name, cell) => `${name} entra en el mapa en ${cell}`,
    reveals: (zones) => `descubre ${zones}`,
    takesDamage: (name, amount) => `${name} recibe ${String(amount)} de daño`,
    defeated: (name) => `${name} cae derrotado`,
    regains: (name, amount) => `${name} recupera ${String(amount)} PG`,
    combat: (names) => `Combate: ${names}`,
    removed: (name) => `${name} sale del mapa`,
    notes: { dash: "carrera", crawling: "a rastras" },
  },
};

const dictionaries: Record<string, Strings> = { en, es };

/** The dictionary of a language code such as `es` or `pt-BR` (its base language counts); English when unknown. */
export function stringsFor(language: string): Strings {
  return dictionaries[language.split("-")[0] ?? ""] ?? en;
}

export const StringsContext = createContext<Strings>(en);

/** The texts of the language set by the nearest `StringsContext`; English outside the table view. */
export const useStrings = (): Strings => useContext(StringsContext);

const englishAbilityIds = new Map<string, AbilityId>(
  Object.entries(en.abilities).map(([id, title]) => [title, id as AbilityId]),
);

/** An ability id (`str`) or its short code (`STR`) as the language's full name; other labels are kept as they are. */
export function abilityName(label: string, t: Strings): string {
  const id = label.toLowerCase();
  return id in t.abilities && label.length === 3 ? t.abilities[id as AbilityId] : label;
}

/**
 * A check label as the server records it (`Dexterity (Stealth) check`, `Wisdom saving throw`, `Initiative`,
 * `Dagger attack`) in the language of `t`; a label that matches none of those forms is kept.
 */
export function checkLabel(label: string, t: Strings): string {
  const ability = (title: string): string => {
    const id = englishAbilityIds.get(title);
    return id === undefined ? title : t.abilities[id];
  };
  if (label === "Initiative") return t.checkLabels.initiative;
  const save = /^(.+) saving throw$/.exec(label)?.[1];
  if (save !== undefined) return t.checkLabels.save(ability(save));
  const spell = /^(.+) spell attack$/.exec(label)?.[1];
  if (spell !== undefined) return t.checkLabels.spellAttack(localizedSpellName(spell, t.language));
  const attack = /^(.+) attack$/.exec(label)?.[1];
  if (attack !== undefined) {
    return t.checkLabels.attack(
      attack === "Unarmed Strike"
        ? t.checkLabels.unarmedStrike
        : localizedItemName(attack, t.language),
    );
  }
  const specific = /^(\S+) \((.+)\) check$/.exec(label);
  if (specific?.[1] !== undefined && specific[2] !== undefined) {
    return t.checkLabels.skillCheck(ability(specific[1]), t.skills[specific[2]] ?? specific[2]);
  }
  const plain = /^(\S+) check$/.exec(label)?.[1];
  return plain === undefined ? label : t.checkLabels.check(ability(plain));
}

/** A condition id as the language's name; `exhaustion N` is handled by `t.exhaustion`. */
export const conditionName = (id: string, t: Strings): string => t.conditions[id] ?? id;
