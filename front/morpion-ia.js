// L'IA réfléchit dans un fil à part, pour que la page reste fluide.
import { meilleurCoup } from "/morpion-regles.js";
onmessage = ({ data }) => postMessage({ id: data.id, coup: meilleurCoup(data.partie, data.niveau) });
