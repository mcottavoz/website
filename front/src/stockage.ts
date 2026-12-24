// localStorage peut être bloqué : le site doit marcher sans.
export const lire = (cle: string) => { try { return localStorage.getItem(cle); } catch { return null; } };
export const ecrire = (cle: string, valeur: string | null) => {
  try { valeur === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, valeur); } catch { /* tant pis */ }
};
