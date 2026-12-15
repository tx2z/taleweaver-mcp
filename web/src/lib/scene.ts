/** The scene text to show: the saved scene, or a placeholder when none was saved. */
export const sceneText = (scene: string): string => (scene === "" ? "No scene saved yet." : scene)
