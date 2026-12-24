// L'IA réfléchit dans un fil à part, pour que la page reste fluide.
import { meilleurCoup, type Niveau, type Partie } from "./regles.ts";
onmessage = ({ data }: MessageEvent<{ id: number; partie: Partie; niveau: Niveau }>) =>
  postMessage({ id: data.id, coup: meilleurCoup(data.partie, data.niveau) });
