import { classes } from "./classes.js";
import { feats } from "./feats.js";
import { srdItemLabel } from "./item-names.js";
import { species } from "./species.js";
import { spells } from "./spells.js";

/** Spanish names of the SRD species by species id. */
export const speciesNamesEs: Readonly<Record<string, string>> = {
  dragonborn: "Dracónido",
  dwarf: "Enano",
  elf: "Elfo",
  gnome: "Gnomo",
  goliath: "Goliat",
  halfling: "Mediano",
  human: "Humano",
  orc: "Orco",
  tiefling: "Tiefling",
};

/** Spanish names of the SRD classes by class id. */
export const classNamesEs: Readonly<Record<string, string>> = {
  cleric: "Clérigo",
  fighter: "Guerrero",
  rogue: "Pícaro",
  wizard: "Mago",
};

/** Spanish names of the class and subclass features, species traits, lineage options and feats by their id. */
export const featureNamesEs: Readonly<Record<string, string>> = {
  // Fighter
  "fighting-style": "Estilo de lucha",
  "second-wind": "Tomar aliento",
  "weapon-mastery": "Maestría con armas",
  "action-surge": "Oleada de acción",
  "tactical-mind": "Mente táctica",
  "improved-critical": "Crítico mejorado",
  "remarkable-athlete": "Atleta notable",
  // Rogue
  expertise: "Pericia",
  "sneak-attack": "Ataque furtivo",
  "thieves-cant": "Jerga de ladrones",
  "cunning-action": "Acción astuta",
  "steady-aim": "Puntería firme",
  "fast-hands": "Manos rápidas",
  "second-story-work": "Trepar paredes",
  // Wizard
  spellcasting: "Lanzamiento de conjuros",
  "ritual-adept": "Experto en rituales",
  "arcane-recovery": "Recuperación arcana",
  scholar: "Erudito",
  "evocation-savant": "Sabio de evocación",
  "potent-cantrip": "Truco potente",
  // Cleric
  "divine-order": "Orden divina",
  "channel-divinity": "Canalizar divinidad",
  "divine-spark": "Chispa divina",
  "turn-undead": "Expulsar muertos vivientes",
  "disciple-of-life": "Discípulo de la vida",
  "preserve-life": "Preservar la vida",
  // Species traits
  "draconic-ancestry": "Ascendencia dracónica",
  "breath-weapon": "Aliento",
  "damage-resistance": "Resistencia al daño",
  "dwarven-resilience": "Resistencia enana",
  "dwarven-toughness": "Dureza enana",
  stonecunning: "Astucia pétrea",
  "elven-lineage": "Linaje élfico",
  "fey-ancestry": "Ascendencia feérica",
  "keen-senses": "Sentidos agudos",
  trance: "Trance",
  "gnomish-cunning": "Astucia gnoma",
  "gnomish-lineage": "Linaje gnomo",
  "giant-ancestry": "Ascendencia gigante",
  "powerful-build": "Complexión poderosa",
  brave: "Valiente",
  "halfling-nimbleness": "Agilidad mediana",
  luck: "Suerte",
  "naturally-stealthy": "Sigilo natural",
  resourceful: "Ingenioso",
  skillful: "Habilidoso",
  versatile: "Versátil",
  "adrenaline-rush": "Subidón de adrenalina",
  "relentless-endurance": "Resistencia incansable",
  "fiendish-legacy": "Legado infernal",
  "otherworldly-presence": "Presencia de otro mundo",
  // Lineage options
  "black-dragon": "Dragón negro",
  "blue-dragon": "Dragón azul",
  "brass-dragon": "Dragón de latón",
  "bronze-dragon": "Dragón de bronce",
  "copper-dragon": "Dragón de cobre",
  "gold-dragon": "Dragón de oro",
  "green-dragon": "Dragón verde",
  "red-dragon": "Dragón rojo",
  "silver-dragon": "Dragón de plata",
  "white-dragon": "Dragón blanco",
  drow: "Drow",
  "high-elf": "Alto elfo",
  "wood-elf": "Elfo de los bosques",
  "forest-gnome": "Gnomo del bosque",
  "rock-gnome": "Gnomo de las rocas",
  "clouds-jaunt": "Paseo de las nubes",
  "fires-burn": "Quemadura del fuego",
  "frosts-chill": "Frío de la escarcha",
  "hills-tumble": "Derribo de la colina",
  "stones-endurance": "Aguante de la piedra",
  "storms-thunder": "Trueno de la tormenta",
  abyssal: "Abisal",
  chthonic: "Ctónico",
  infernal: "Infernal",
  // Feats
  alert: "Alerta",
  "magic-initiate": "Iniciado en la magia",
  "savage-attacker": "Atacante salvaje",
  skilled: "Habilidoso",
  archery: "Tiro con arco",
  defense: "Defensa",
  "great-weapon-fighting": "Lucha con armas grandes",
  "two-weapon-fighting": "Lucha con dos armas",
};

/** Spanish names of the SRD spells by spell id. */
export const spellNamesEs: Readonly<Record<string, string>> = {
  // Cantrips
  "acid-splash": "Salpicadura de ácido",
  "chill-touch": "Toque helado",
  "dancing-lights": "Luces danzantes",
  druidcraft: "Druidismo",
  elementalism: "Elementalismo",
  "fire-bolt": "Rayo de fuego",
  guidance: "Orientación",
  light: "Luz",
  "mage-hand": "Mano de mago",
  mending: "Reparar",
  message: "Mensaje",
  "minor-illusion": "Ilusión menor",
  "poison-spray": "Rociada venenosa",
  prestidigitation: "Prestidigitación",
  "produce-flame": "Producir llama",
  "ray-of-frost": "Rayo de escarcha",
  resistance: "Resistencia",
  "sacred-flame": "Llama sagrada",
  shillelagh: "Garrote mágico",
  "shocking-grasp": "Toque electrizante",
  "spare-the-dying": "Estabilizar",
  "starry-wisp": "Voluta estelar",
  thaumaturgy: "Taumaturgia",
  "true-strike": "Golpe certero",
  // Level 1
  alarm: "Alarma",
  "animal-friendship": "Amistad animal",
  bane: "Perdición",
  bless: "Bendición",
  "burning-hands": "Manos ardientes",
  "charm-person": "Hechizar persona",
  "chromatic-orb": "Orbe cromático",
  "color-spray": "Rociada de color",
  command: "Orden imperiosa",
  "comprehend-languages": "Comprender idiomas",
  "create-or-destroy-water": "Crear o destruir agua",
  "cure-wounds": "Curar heridas",
  "detect-evil-and-good": "Detectar el bien y el mal",
  "detect-magic": "Detectar magia",
  "detect-poison-and-disease": "Detectar venenos y enfermedades",
  "disguise-self": "Disfrazarse",
  entangle: "Enmarañar",
  "expeditious-retreat": "Retirada presurosa",
  "faerie-fire": "Fuego feérico",
  "false-life": "Vida falsa",
  "feather-fall": "Caída de pluma",
  "find-familiar": "Encontrar familiar",
  "floating-disk": "Disco flotante",
  "fog-cloud": "Nube de niebla",
  goodberry: "Bayas buenas",
  grease: "Grasa",
  "guiding-bolt": "Rayo guía",
  "healing-word": "Palabra de curación",
  "hellish-rebuke": "Reprensión infernal",
  "hideous-laughter": "Risa horrible",
  "ice-knife": "Daga de hielo",
  identify: "Identificar",
  "illusory-script": "Escritura ilusoria",
  "inflict-wounds": "Infligir heridas",
  jump: "Salto",
  longstrider: "Zancada larga",
  "mage-armor": "Armadura de mago",
  "magic-missile": "Proyectil mágico",
  "protection-from-evil-and-good": "Protección contra el bien y el mal",
  "purify-food-and-drink": "Purificar comida y bebida",
  "ray-of-sickness": "Rayo nauseabundo",
  sanctuary: "Santuario",
  shield: "Escudo",
  "shield-of-faith": "Escudo de la fe",
  "silent-image": "Imagen silenciosa",
  sleep: "Dormir",
  "speak-with-animals": "Hablar con los animales",
  thunderwave: "Ola atronadora",
  "unseen-servant": "Sirviente invisible",
  // Level 2
  "acid-arrow": "Flecha ácida",
  aid: "Ayuda",
  "alter-self": "Alterar el propio aspecto",
  "arcane-lock": "Cerradura arcana",
  "arcanists-magic-aura": "Aura mágica del arcanista",
  augury: "Augurio",
  "blindness-deafness": "Ceguera/Sordera",
  blur: "Desenfoque",
  "calm-emotions": "Calmar emociones",
  "continual-flame": "Llama continua",
  darkness: "Oscuridad",
  darkvision: "Visión en la oscuridad",
  "detect-thoughts": "Detectar pensamientos",
  "dragons-breath": "Aliento de dragón",
  "enhance-ability": "Potenciar característica",
  "enlarge-reduce": "Agrandar/Reducir",
  "find-traps": "Encontrar trampas",
  "flaming-sphere": "Esfera de fuego",
  "gentle-repose": "Descanso apacible",
  "gust-of-wind": "Ráfaga de viento",
  "hold-person": "Inmovilizar persona",
  invisibility: "Invisibilidad",
  knock: "Golpe",
  "lesser-restoration": "Restauración menor",
  levitate: "Levitar",
  "locate-object": "Localizar objeto",
  "magic-mouth": "Boca mágica",
  "magic-weapon": "Arma mágica",
  "mind-spike": "Púa mental",
  "mirror-image": "Imagen múltiple",
  "misty-step": "Paso brumoso",
  "prayer-of-healing": "Oración de curación",
  "protection-from-poison": "Protección contra el veneno",
  "ray-of-enfeeblement": "Rayo debilitador",
  "rope-trick": "Truco de la cuerda",
  "scorching-ray": "Rayo abrasador",
  "see-invisibility": "Ver invisibilidad",
  shatter: "Estallido",
  silence: "Silencio",
  "spider-climb": "Trepar como arañas",
  "spiritual-weapon": "Arma espiritual",
  suggestion: "Sugestión",
  "warding-bond": "Vínculo protector",
  web: "Telaraña",
  "zone-of-truth": "Zona de verdad",
  sending: "Mensajero",
};

/** English names of every feature, trait, lineage option and feat of the SRD by id. */
export const featureNamesEn: ReadonlyMap<string, string> = new Map(
  [
    ...classes.flatMap((cls) => [
      ...cls.features,
      ...cls.subclasses.flatMap((sub) => sub.features),
    ]),
    ...species.flatMap((entry) => [...entry.traits, ...(entry.lineage?.options ?? [])]),
    ...feats,
  ].map((entry) => [entry.id, entry.name]),
);

/** English names of the SRD spells by id. */
export const spellNamesEn: ReadonlyMap<string, string> = new Map(
  spells.map((spell) => [spell.id, spell.name]),
);

const isSpanish = (language: string): boolean => language.split("-")[0] === "es";

const named = (
  id: string,
  language: string,
  english: ReadonlyMap<string, string>,
  es: Readonly<Record<string, string>>,
): string | undefined => {
  const name = english.get(id);
  return name === undefined ? undefined : ((isSpanish(language) ? es[id] : undefined) ?? name);
};

/** The name of a species in a language code such as `es` or `pt-BR`; `fallback` (the English name) when there is none. */
export const speciesName = (id: string, language: string, fallback: string): string =>
  (isSpanish(language) ? speciesNamesEs[id] : undefined) ?? fallback;

/** The name of a class in a language code such as `es` or `pt-BR`; `fallback` (the English name) when there is none. */
export const characterClassName = (id: string, language: string, fallback: string): string =>
  (isSpanish(language) ? classNamesEs[id] : undefined) ?? fallback;

/**
 * The name of what a limited-use key (`second-wind`, `lineage:faerie-fire`, `magic-initiate:cleric:bless`,
 * `item:potion-of-healing`) tracks, in a language code such as `es`; `undefined` when the key is not an SRD one.
 */
export function featureUseName(key: string, language: string): string | undefined {
  const [kind, ...rest] = key.split(":");
  if (rest.length === 0) return named(key, language, featureNamesEn, featureNamesEs);
  if (kind === "item") return srdItemLabel(rest.join(":"), language);
  return named(rest[rest.length - 1] ?? "", language, spellNamesEn, spellNamesEs);
}

const spellIdsByName = new Map(spells.map((spell) => [spell.name, spell.id]));

/** The name of an SRD spell given its English name in a language code such as `es`; any other name is returned as it is. */
export function localizedSpellName(name: string, language: string): string {
  const id = spellIdsByName.get(name);
  return id === undefined ? name : (named(id, language, spellNamesEn, spellNamesEs) ?? name);
}
