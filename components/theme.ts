export type ThemePref = "system" | "light" | "dark";

export const THEME_KEY = "today-body-theme";

/** Runs before paint (inlined in <head>) to avoid a flash of the wrong theme. */
export const themeInitScript = `(function(){try{var p=localStorage.getItem('${THEME_KEY}')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export function applyTheme(pref: ThemePref) {
  localStorage.setItem(THEME_KEY, pref);
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function readTheme(): ThemePref {
  if (typeof localStorage === "undefined") return "system";
  return (localStorage.getItem(THEME_KEY) as ThemePref) || "system";
}
