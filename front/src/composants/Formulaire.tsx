import { useState, type FormEvent, type ReactNode } from "react";
import { message, type Reveil } from "../api.ts";

type Champs = Record<string, string>;

/** Formulaire avec bouton bloqué pendant l'envoi, et message d'erreur ou de succès dessous. */
export function Formulaire({ action, bouton, danger, children, className }: {
  action: (champs: Champs, reveil: Reveil) => Promise<string | void>;
  bouton: string; danger?: boolean; children?: ReactNode; className?: string;
}) {
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState<{ texte: string; erreur?: boolean } | null>(null);
  const soumettre = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (envoi) return;
    const form = e.currentTarget;
    setEnvoi(true);
    setRetour({ texte: "Envoi…" });
    try {
      const texte = await action(Object.fromEntries(new FormData(form)) as Champs, () => setRetour({ texte: REVEIL }));
      setRetour(texte ? { texte } : null);
      if (texte) form.reset();
    } catch (err) {
      setRetour({ texte: message(err), erreur: true });
    }
    setEnvoi(false);
  };
  return (
    <form onSubmit={soumettre} className={className}>
      {children}
      <button disabled={envoi} className={danger ? "danger" : undefined}>{bouton}</button>
      <p className={retour?.erreur ? "retour erreur" : "retour"} role="status">{retour?.texte}</p>
    </form>
  );
}
export const REVEIL = "Le serveur se réveille, ça peut prendre une minute…";
