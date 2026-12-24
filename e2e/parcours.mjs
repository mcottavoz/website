// Parcours complet dans un vrai navigateur, contre les services lancés par docker compose.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { chromium } from "playwright";

const SITE = "http://localhost:8080", SECRET = "correct cheval pile";
const erreurs = [];
const nav = await chromium.launch();

const lien = async (adresse, sujet) => {
  for (let i = 0; i < 20; i++) {
    const lignes = execSync("docker compose logs --no-log-prefix auth").toString().split("\n")
      .filter((l) => l.includes(`E-mail pour ${adresse} | ${sujet}`));
    if (lignes.length) return lignes.at(-1).match(/http\S+#\S+/)[0];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Aucun e-mail pour " + adresse);
};
const page = async () => {
  const contexte = await nav.newContext();
  const p = await contexte.newPage();
  p.on("pageerror", (e) => erreurs.push(e.message));
  p.on("console", (m) => /Content Security Policy/.test(m.text()) && erreurs.push(m.text()));
  return p;
};
const compte = async (p, email, nom) => {
  await p.goto(SITE + "/compte.html#inscription");
  await p.fill("#f-inscription [name=nom]", nom);
  await p.fill("#f-inscription [name=email]", email);
  await p.fill("#f-inscription [name=motDePasse]", SECRET);
  await p.click("#f-inscription button");
  await p.getByText("ouvre le lien").waitFor();
  await p.goto(await lien(email, "Confirme"));
  await p.reload().catch(() => {});
  await p.goto("about:blank");
  await p.goto(await lien(email, "Confirme"));
  assert.equal(new URL(p.url()).hash, "", "le jeton doit quitter l'URL");
  await p.click("#f-confirmer button");
  await p.getByText("Adresse confirmée").waitFor();
  await p.fill("#f-connexion [name=email]", email);
  await p.fill("#f-connexion [name=motDePasse]", SECRET);
  await p.click("#f-connexion button");
  await p.locator("#p-nom", { hasText: nom }).waitFor();
};

try {
  const visiteur = await page();
  await visiteur.goto(SITE);
  await visiteur.getByText("Super Morpion", { exact: true }).waitFor();
  await visiteur.fill("#form-contact [name=nom]", "Ana");
  await visiteur.fill("#form-contact [name=email]", "ana@exemple.fr");
  await visiteur.fill("#form-contact [name=message]", "Bonjour <img src=x onerror=alert(1)>");
  await visiteur.click("#form-contact button");
  await visiteur.getByText("Message envoyé").waitFor();
  await visiteur.goto(SITE + "/mur.html");
  await visiteur.getByText("Connecte-toi").waitFor();
  assert.equal(await visiteur.locator("#palette").isVisible(), false);

  const membre = await page();
  await compte(membre, "zoe@exemple.fr", "Zoé");
  const cookies = await membre.context().cookies();
  assert.deepEqual(cookies.map((c) => [c.name, c.httpOnly, c.sameSite]).sort(), [["acces", true, "Strict"], ["session", true, "Strict"]]);
  await membre.goto(SITE + "/mur.html");
  await membre.locator("#palette").waitFor();
  await membre.click("[aria-label=Violet]");
  const r = await membre.locator("#mur").boundingBox();
  await membre.mouse.move(r.x + 5, r.y + 5);
  await membre.mouse.down();
  await membre.mouse.move(r.x + r.width - 5, r.y + 5, { steps: 5 });
  await Promise.all([membre.waitForResponse((x) => x.url().endsWith("/mur") && x.request().method() === "POST" && x.ok()), membre.mouse.up()]);
  await visiteur.reload();
  await visiteur.waitForResponse((x) => x.url().endsWith("/api/contenu/mur"));
  await visiteur.waitForTimeout(300);
  const pixel = await visiteur.evaluate(() => [...document.getElementById("mur").getContext("2d").getImageData(470, 10, 1, 1).data]);
  assert.deepEqual(pixel, [122, 72, 184, 255], "le dessin doit être visible par les autres");

  // Token d'accès expiré : la session se renouvelle toute seule.
  await membre.context().clearCookies({ name: "acces" });
  await membre.goto(SITE + "/compte.html");
  await membre.locator("#p-nom", { hasText: "Zoé" }).waitFor();
  await membre.goto(SITE + "/admin.html");
  await membre.getByText("réservée à l'admin").waitFor();
  await membre.goto(SITE + "/morpion.html");
  await membre.getByText("0 victoire").waitFor();
  await membre.goto(SITE + "/compte.html");
  await membre.getByText("Supprimer mon compte").click();
  await membre.fill("#f-supprimer [name=motDePasse]", SECRET);
  await membre.click("#f-supprimer button");
  await membre.getByText("Ton compte est supprimé").waitFor();

  const admin = await page();
  await compte(admin, "admin@exemple.fr", "Maxime");
  await admin.click("#p-admin");
  await admin.getByText("Bonjour <img src=x").waitFor();
  await admin.click("#ajouter");
  const neuf = admin.locator(".edition").last();
  await neuf.locator("[name=titre]").fill("Projet ajouté");
  await neuf.locator("[name=resume]").fill("Depuis l'espace admin.");
  await neuf.locator("[name=technos]").fill("Java, SQL");
  await neuf.locator("button:not([type])").click();
  await admin.locator("summary", { hasText: "Projet ajouté" }).waitFor();
  await visiteur.goto(SITE);
  await visiteur.getByText("Projet ajouté").waitFor();

  assert.deepEqual(erreurs, []);
  console.log("Parcours complet réussi");
} catch (e) {
  console.log("::error::" + (e.stack + " | " + erreurs.join(" | ")).replaceAll("\n", "%0A").slice(0, 3000));
  process.exitCode = 1;
}
await nav.close();
