import { armor, equipmentGear, weapons } from "./equipment.js";
import { magicItems } from "./magic-items.js";

/** Spanish names of every SRD item (weapon, armor, gear, tool, pack and magic item) by item id. */
export const itemNamesEs: Readonly<Record<string, string>> = {
  // Weapons
  club: "Garrote",
  dagger: "Daga",
  greatclub: "Gran garrote",
  handaxe: "Hacha de mano",
  javelin: "Jabalina",
  "light-hammer": "Martillo ligero",
  mace: "Maza",
  quarterstaff: "Bastón",
  sickle: "Hoz",
  spear: "Lanza",
  dart: "Dardo",
  "light-crossbow": "Ballesta ligera",
  shortbow: "Arco corto",
  sling: "Honda",
  battleaxe: "Hacha de batalla",
  flail: "Mayal",
  glaive: "Guja",
  greataxe: "Gran hacha",
  greatsword: "Espada a dos manos",
  halberd: "Alabarda",
  lance: "Lanza de caballería",
  longsword: "Espada larga",
  maul: "Mazo",
  morningstar: "Lucero del alba",
  pike: "Pica",
  rapier: "Estoque",
  scimitar: "Cimitarra",
  shortsword: "Espada corta",
  trident: "Tridente",
  warhammer: "Martillo de guerra",
  "war-pick": "Pico de guerra",
  whip: "Látigo",
  blowgun: "Cerbatana",
  "hand-crossbow": "Ballesta de mano",
  "heavy-crossbow": "Ballesta pesada",
  longbow: "Arco largo",
  musket: "Mosquete",
  pistol: "Pistola",
  // Armor
  "padded-armor": "Armadura acolchada",
  "leather-armor": "Armadura de cuero",
  "studded-leather-armor": "Armadura de cuero tachonado",
  "hide-armor": "Armadura de pieles",
  "chain-shirt": "Camisa de cota de malla",
  "scale-mail": "Cota de escamas",
  breastplate: "Coraza",
  "half-plate-armor": "Media armadura de placas",
  "ring-mail": "Cota de anillas",
  "chain-mail": "Cota de malla",
  "splint-armor": "Armadura de bandas",
  "plate-armor": "Armadura de placas",
  shield: "Escudo",
  // Adventuring gear
  "arcane-focus": "Foco arcano",
  arrows: "Flechas",
  bolts: "Virotes",
  "firearm-bullets": "Balas de arma de fuego",
  "sling-bullets": "Balas de honda",
  needles: "Agujas",
  backpack: "Mochila",
  "ball-bearings": "Bolas de rodamiento",
  bell: "Campana",
  blanket: "Manta",
  book: "Libro",
  caltrops: "Abrojos",
  candle: "Vela",
  crowbar: "Palanca",
  "gaming-set": "Juego de mesa",
  "healers-kit": "Botiquín de sanador",
  "holy-symbol": "Símbolo sagrado",
  "holy-water": "Agua bendita",
  "hooded-lantern": "Linterna sorda",
  ink: "Tinta",
  "ink-pen": "Pluma de tinta",
  lamp: "Lámpara",
  oil: "Aceite",
  parchment: "Pergamino",
  pouch: "Bolsa",
  quiver: "Carcaj",
  rations: "Raciones",
  robe: "Túnica",
  rope: "Cuerda",
  spellbook: "Libro de conjuros",
  tinderbox: "Yesquero",
  torch: "Antorcha",
  "travelers-clothes": "Ropa de viajero",
  waterskin: "Odre",
  // Tools
  "calligraphers-supplies": "Útiles de caligrafía",
  "thieves-tools": "Herramientas de ladrón",
  "dice-set": "Dados",
  "dragonchess-set": "Ajedrez de dragones",
  "playing-cards-set": "Naipes",
  "three-dragon-ante-set": "Apuesta de los tres dragones",
  // Packs
  "burglars-pack": "Equipo de ladrón",
  "dungeoneers-pack": "Equipo de explorador de mazmorras",
  "priests-pack": "Equipo de sacerdote",
  "scholars-pack": "Equipo de erudito",
  // Magic items
  "cloak-of-elvenkind": "Capa élfica",
  "boots-of-striding-and-springing": "Botas de zancada y salto",
  "potion-of-healing": "Poción de curación",
  "potion-of-healing-greater": "Poción de curación (mayor)",
  "potion-of-healing-superior": "Poción de curación (superior)",
  "potion-of-healing-supreme": "Poción de curación (suprema)",
  "sending-stones": "Piedras de comunicación",
  "feather-token": "Ficha de pluma",
  "stone-of-good-luck": "Piedra de la buena suerte",
  "rope-of-climbing": "Cuerda de escalada",
  "wand-of-wonder": "Varita de maravillas",
  "lantern-of-revealing": "Linterna reveladora",
  "helm-of-comprehending-languages": "Yelmo de comprensión de idiomas",
};

const srdItems = [...weapons, ...armor, ...equipmentGear, ...magicItems];

/** Every item id of the SRD rules content. */
export const srdItemIds: readonly string[] = srdItems.map((item) => item.id);

const srdItemLabels = new Map(srdItems.map((item) => [item.id, item.name]));

/** The name of an SRD item in a language code such as `es`; `undefined` when `id` is not an SRD item. */
export function srdItemLabel(id: string, language: string): string | undefined {
  const english = srdItemLabels.get(id);
  return english === undefined ? undefined : itemName(id, language, english);
}

/** The name of an item in a language code such as `es` or `pt-BR`; `fallback` (the English name) when there is none. */
export function itemName(id: string, language: string, fallback: string): string {
  return language.split("-")[0] === "es" ? (itemNamesEs[id] ?? fallback) : fallback;
}

/** Spanish words of the `detail` that picks a variant of a starting item, such as `Arcane Focus (quarterstaff)`. */
export const itemDetailsEs: Readonly<Record<string, string>> = {
  quarterstaff: "bastón",
  prayers: "oraciones",
  history: "historia",
};

const srdItemIdsByName = new Map(srdItems.map((item) => [item.name, item.id]));

/**
 * The name of an item as stored on a sheet in a language code such as `es`: an SRD name, or an SRD name with a
 * parenthesised variant (`Arcane Focus (quarterstaff)`), is translated; any other name is returned as it is.
 */
export function localizedItemName(name: string, language: string): string {
  const exact = srdItemIdsByName.get(name);
  if (exact !== undefined) return itemName(exact, language, name);
  const variant = /^(.+) \((.+)\)$/.exec(name);
  const baseId = variant?.[1] === undefined ? undefined : srdItemIdsByName.get(variant[1]);
  if (baseId === undefined || variant?.[1] === undefined || variant[2] === undefined) return name;
  const detail =
    language.split("-")[0] === "es" ? (itemDetailsEs[variant[2]] ?? variant[2]) : variant[2];
  return `${itemName(baseId, language, variant[1])} (${detail})`;
}
