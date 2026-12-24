// Parcours complet dans de vrais navigateurs, contre les services lancés par docker compose.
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
  const p = await (await nav.newContext()).newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => erreurs.push(e.message));
  p.on("console", (m) => /Content Security Policy/.test(m.text()) && erreurs.push(m.text()));
  return p;
};
const titre = (p, texte) => p.getByRole("heading", { name: texte }).waitFor();
/** Remplit l'inscription déjà ouverte, confirme l'adresse et se connecte. */
const compte = async (p, email, pseudo) => {
  await titre(p, "Créer un compte");
  await p.fill("[name=pseudo]", pseudo);
  await p.fill("[name=email]", email);
  await p.fill("[name=motDePasse]", SECRET);
  await p.click("button:has-text('Créer mon compte')");
  await p.getByText("ouvre le lien").waitFor();
  await p.goto(await lien(email, "Confirme"));
  await titre(p, "Confirme ton adresse");
  assert.equal(new URL(p.url()).hash, "", "le jeton doit quitter l'URL");
  await p.click("button:has-text('Confirmer mon adresse')");
  await p.getByText("Adresse confirmée").waitFor();
  await p.fill("[name=email]", email);
  await p.fill("[name=motDePasse]", SECRET);
  await p.click("button:has-text('Se connecter')");
  await p.locator(".mon-compte .large-ecran", { hasText: pseudo }).waitFor();
};

try {
  const visiteur = await page();
  await visiteur.goto(SITE);
  await titre(visiteur, "BIENVENUE");
  await visiteur.fill("[name=pseudo]", "Léa-7");
  await titre(visiteur, "Léa-7");
  assert.equal(await visiteur.locator(".lettre").count(), 5);
  await visiteur.getByText("Connecte-toi pour défier").waitFor();

  // Une lettre lancée tombe et y reste ; Réinitialiser la remet à sa place.
  const lettre = visiteur.locator(".lettre").nth(1), bouton = visiteur.getByRole("button", { name: "Réinitialiser" });
  const depart = await lettre.boundingBox();
  await visiteur.mouse.move(depart.x + 10, depart.y + 10);
  await visiteur.mouse.down();
  await visiteur.mouse.move(depart.x + 80, depart.y - 20, { steps: 4 });
  await visiteur.mouse.up();
  await visiteur.waitForTimeout(2500);
  assert.ok((await lettre.boundingBox()).y > depart.y + 20, "la lettre doit tomber");
  await bouton.click();
  await visiteur.waitForTimeout(1500);
  assert.ok(Math.abs((await lettre.boundingBox()).y - depart.y) < 2, "la lettre doit revenir");
  assert.equal(await bouton.isDisabled(), true);

  await visiteur.click(".theme");
  assert.equal(await visiteur.evaluate(() => document.documentElement.dataset.theme), "sombre");
  await visiteur.goto(SITE + "/mur.html");
  await visiteur.waitForURL(SITE + "/mur");
  assert.equal(await visiteur.evaluate(() => document.documentElement.dataset.theme), "sombre", "le thème est gardé");
  await visiteur.getByText("pour dessiner").waitFor();
  await visiteur.goto(SITE + "/a-propos");
  await visiteur.fill("[name=nom]", "Ana");
  await visiteur.fill("[name=email]", "ana@exemple.fr");
  await visiteur.fill("[name=message]", "Bonjour <img src=x onerror=alert(1)>");
  await visiteur.click("button:has-text('Envoyer le message')");
  await visiteur.getByText("Message envoyé").waitFor();

  // Zoé crée une partie, Tom s'inscrit depuis le lien et revient dessus tout seul.
  const zoe = await page(), tom = await page();
  await zoe.goto(SITE + "/compte#inscription");
  await compte(zoe, "zoe@exemple.fr", "Zoé");
  const cookies = await zoe.context().cookies();
  assert.deepEqual(cookies.map((c) => [c.name, c.httpOnly, c.sameSite]).sort(), [["acces", true, "Strict"], ["session", true, "Strict"]]);
  await titre(zoe, "Zoé");
  await zoe.click("button:has-text('Défier un pote')");
  await titre(zoe, "Envoie ce lien");
  const invitation = await zoe.inputValue("input[readonly]");
  await tom.goto(invitation);
  await tom.click("a:has-text('Créer un compte')");
  await compte(tom, "tom@exemple.fr", "tom");
  await titre(tom, "Zoé te défie");
  await tom.click("button:has-text('Rejoindre la partie')");
  await titre(tom, "Contre Zoé");
  await titre(zoe, "Contre tom");
  const joueurs = [zoe, tom];
  const libres = ".grille button:not(:disabled)";
  await Promise.race(joueurs.map((p) => p.locator(libres).first().waitFor()));
  let tour = (await zoe.locator(libres).count()) ? 0 : 1;
  for (let n = 0; n < 6; n++, tour = 1 - tour) {
    const p = joueurs[tour];
    await p.locator(libres).first().waitFor();
    assert.equal(await joueurs[1 - tour].locator(libres).count(), 0, "un seul joueur à la fois");
    await p.locator(libres).nth(n).click();
  }
  await zoe.waitForTimeout(2500);
  const etat = (p) => p.locator(".plateau").innerText();
  assert.equal(await etat(zoe), await etat(tom), "les deux voient la même partie");
  // Tom abandonne pendant le tour de Zoé : elle doit l'apprendre sans rien faire.
  if (await tom.locator(libres).count()) { await tom.locator(libres).first().click(); await zoe.locator(libres).first().waitFor(); }
  await tom.click("button:has-text('Abandonner')");
  await tom.click("button:has-text('Oui, j')");
  await tom.getByText("Tu as perdu par abandon").waitFor();
  await zoe.getByText("Tu as gagné par abandon").waitFor();
  await zoe.click("a:has-text('Mes parties')");
  await zoe.locator(".classement .moi", { hasText: "1220" }).waitFor();
  await zoe.locator(".matchs", { hasText: "Contre tom : gagné (+20)" }).waitFor();

  await zoe.goto(SITE + "/mur");
  await zoe.click("[aria-label=Violet]");
  const r = await zoe.locator("canvas.mur").boundingBox();
  await zoe.mouse.move(r.x + 5, r.y + 5);
  await zoe.mouse.down();
  await zoe.mouse.move(r.x + r.width - 5, r.y + 5, { steps: 5 });
  await Promise.all([zoe.waitForResponse((x) => x.url().endsWith("/mur") && x.request().method() === "POST" && x.ok()), zoe.mouse.up()]);
  await visiteur.goto(SITE + "/mur");
  await visiteur.waitForFunction(() => [...document.querySelector("canvas.mur").getContext("2d").getImageData(470, 10, 1, 1).data].join() === "122,72,184,255");

  // Token d'accès expiré : la session se renouvelle toute seule.
  await zoe.context().clearCookies({ name: "acces" });
  await zoe.goto(SITE + "/compte");
  await titre(zoe, "Zoé");
  await zoe.goto(SITE + "/admin");
  await zoe.getByText("réservée à l'admin").waitFor();
  await zoe.goto(SITE + "/compte");
  await zoe.getByText("Supprimer mon compte").click();
  const suppression = zoe.locator("details", { hasText: "Supprimer mon compte" });
  await suppression.locator("[name=motDePasse]").fill(SECRET);
  await suppression.locator("button").click();
  await zoe.getByText("Ton compte est supprimé").waitFor();

  const admin = await page();
  await admin.goto(SITE + "/compte#inscription");
  await compte(admin, "admin@exemple.fr", "mcottavoz");
  await admin.click(".mon-compte");
  await admin.click("a:has-text('Gérer le site')");
  await admin.getByText("Bonjour <img src=x").waitFor();
  await admin.click("button:has-text('Ajouter un projet')");
  const neuf = admin.locator("details[open]");
  await neuf.locator("[name=titre]").fill("Projet ajouté");
  await neuf.locator("[name=resume]").fill("Depuis l'espace admin.");
  await neuf.locator("[name=technos]").fill("Java, SQL");
  await neuf.locator("button:has-text('Enregistrer')").click();
  await admin.locator("summary", { hasText: "Projet ajouté" }).waitFor();
  await visiteur.goto(SITE + "/a-propos");
  await visiteur.getByText("Projet ajouté").waitFor();

  assert.deepEqual(erreurs, []);
  console.log("Parcours complet réussi");
} catch (e) {
  console.log("::error::" + (e.stack + " | " + erreurs.join(" | ")).replaceAll("\n", "%0A").slice(0, 3000));
  process.exitCode = 1;
}
await nav.close();
