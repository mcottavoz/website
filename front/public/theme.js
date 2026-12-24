// Lu avant l'affichage, pour que la page n'apparaisse jamais dans le mauvais thème.
(function () {
  var choix = null;
  try { choix = localStorage.getItem("theme"); } catch (e) { /* stockage bloqué */ }
  var sombre = choix ? choix === "sombre" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = sombre ? "sombre" : "clair";
  document.querySelector("meta[name=theme-color]").content = sombre ? "#10182a" : "#dfe5e3";
})();
