/**
 * Interface language. English text in the source is the message key; the catalogues map it to Chinese and
 * Japanese. A key missing from a catalogue falls back to English. Placeholders are written {name}.
 *
 * Two layers: the main repository's catalogues (`locales/zh.json`, `locales/ja.json`, copied unchanged by
 * `npm run sync:locales`), which hold the engine's messages and every string the plugin has, and the
 * application's own strings (`locales/app/`), which no sync overwrites. Brought from the earlier application's
 * `desktop/i18n.ts`, cleaned.
 */
import zh from "../../locales/zh.json";
import ja from "../../locales/ja.json";
import appZh from "../../locales/app/zh.json";
import appJa from "../../locales/app/ja.json";

export type Locale = "en" | "zh" | "ja";
export type MessageVars = Record<string, string | number>;

const catalogues: Record<Exclude<Locale, "en">, Record<string, string>> = {
  zh: { ...(zh as Record<string, string>), ...(appZh as Record<string, string>) },
  ja: { ...(ja as Record<string, string>), ...(appJa as Record<string, string>) },
};

const tags: Record<Locale, string> = { en: "en-US", zh: "zh-CN", ja: "ja-JP" };

/** The first of the preferred languages that is supported; English otherwise. */
export function resolveLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (base === "en" || base === "zh" || base === "ja") return base;
  }
  return "en";
}

export function translate(locale: Locale, text: string, vars?: MessageVars): string {
  const message = locale === "en" ? text : (catalogues[locale][text] ?? text);
  if (!vars) return message;
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars[name];
    if (value === undefined) return whole;
    return typeof value === "number" ? value.toLocaleString(tags[locale]) : value;
  });
}

/** A translator bound to one locale. */
export const translator = (locale: Locale) => (text: string, vars?: MessageVars) => translate(locale, text, vars);
