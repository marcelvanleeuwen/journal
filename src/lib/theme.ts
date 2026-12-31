export const THEMES = ["auto", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "theme";

/** "auto" follows the setting of the computer or phone. */
export function parseTheme(text: string | undefined): Theme {
  return THEMES.find((t) => t === text) ?? "auto";
}
