import { stringsFor, type Strings } from "@/lib/i18n";

/** The scene text to show: the saved scene, or a placeholder in the language of `t` when none was saved. */
export const sceneText = (scene: string, t: Strings = stringsFor("en")): string =>
  scene === "" ? t.noScene : scene;
