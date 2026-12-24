// Fichiers : export (partage sur iPad, téléchargement sur ordinateur) et import.
import { BOM } from '../domain/csv.js';

const isTouch = () => navigator.maxTouchPoints > 0;

/** Propose le fichier à l'utilisateur. Renvoie 'shared', 'downloaded' ou 'cancelled'. */
export async function saveFile(name, content, type, { bom = false } = {}) {
  const blob = content instanceof Blob ? content : new Blob([(bom ? BOM : '') + content], { type });
  const file = new File([blob], name, { type });
  if (isTouch() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // Partage refusé : on retombe sur le téléchargement.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

/** Ouvre le sélecteur de fichiers et renvoie le texte choisi (ou null si annulé). */
export function pickText(accept = '') {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.style.display = 'none';
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      resolve(f ? await f.text() : null);
    });
    input.addEventListener('cancel', () => { input.remove(); resolve(null); });
    document.body.append(input);
    input.click();
  });
}
