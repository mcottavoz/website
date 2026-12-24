import { useSyncExternalStore } from "react";
import { ecrire, lire } from "./stockage.ts";

const racine = document.documentElement;
const ecoutes = new Set<() => void>();
function poser(sombre: boolean) {
  racine.dataset.theme = sombre ? "sombre" : "clair";
  document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content = sombre ? "#10182a" : "#dfe5e3";
  ecoutes.forEach((f) => f());
}
// Tant que le visiteur n'a rien choisi, le site suit son appareil.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => { if (!lire("theme")) poser(e.matches); });

export function useTheme() {
  const sombre = useSyncExternalStore(
    (f) => { ecoutes.add(f); return () => { ecoutes.delete(f); }; },
    () => racine.dataset.theme === "sombre");
  return { sombre, basculer: () => { ecrire("theme", sombre ? "clair" : "sombre"); poser(!sombre); } };
}
