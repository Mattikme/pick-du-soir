// Garde en mémoire le résultat d'une fonction pendant quelques minutes. Les demandes simultanées partagent le même calcul, une erreur n'est pas gardée.
export function memo(minutes, f, max = 60) {
  const cache = new Map();
  return (...args) => {
    const k = JSON.stringify(args), vu = cache.get(k);
    if (vu && Date.now() - vu.t < minutes * 6e4) return vu.p;
    const p = Promise.resolve().then(() => f(...args)).catch((e) => { cache.delete(k); throw e; });
    cache.delete(k); cache.set(k, { t: Date.now(), p });
    if (cache.size > max) cache.delete(cache.keys().next().value);
    return p;
  };
}
