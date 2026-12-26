// Script du navigateur, commun à toutes les pages (servi en /app.<empreinte>.js, chargé en « defer »).
// Tout le contenu est déjà dans la page : ce script ajoute la recherche, les filtres, les photos de secours et la mesure d'audience.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // ---------- Photos ----------
  // Photo absente : deuxième adresse si elle existe (data-secours), sinon on la retire et les initiales restent visibles
  const photoKo = (img) => { const s = img.dataset.secours; if (s) { delete img.dataset.secours; img.src = s; } else img.remove(); };
  document.addEventListener('error', (e) => { if (e.target.matches?.('img[data-photo]')) photoKo(e.target); }, true);
  $$('img[data-photo]').forEach((i) => { if (i.complete && i.src && !i.naturalWidth) photoKo(i); });

  // ---------- Recherche de joueur ----------
  const champ = (boite) => {
    const input = $('input', boite), liste = $('.trouve', boite.parentElement) || $('.trouve', boite);
    let minuteur, demande = '';
    const montre = (items) => {
      liste.textContent = '';
      if (!items.length) { const p = document.createElement('p'); p.textContent = 'Aucun joueur trouvé. Vérifiez l’orthographe du nom.'; liste.append(p); return; }
      for (const j of items) {
        const a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span');
        a.href = j.url; b.textContent = j.name; s.textContent = [j.team, j.sport.toUpperCase()].filter(Boolean).join(' · ');
        a.append(b, s); liste.append(a);
      }
    };
    const cherche = async () => {
      const q = input.value.trim();
      if (q.length < 2) { demande = ''; liste.textContent = ''; return; }
      if (q === demande) return;
      demande = q;
      try { const r = await fetch('/api/search?q=' + encodeURIComponent(q)), d = await r.json(); if (q === demande) montre(d); } catch { /* réseau coupé : la prochaine frappe relance */ }
    };
    input.addEventListener('input', () => { clearTimeout(minuteur); minuteur = setTimeout(cherche, 160); });
    boite.closest('form')?.addEventListener('submit', (e) => { e.preventDefault(); const a = $('a', liste); if (a) location.href = a.href; });
    // flèches haut et bas pour parcourir les résultats
    boite.parentElement.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const l = [input, ...$$('a', liste)], i = l.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault(); l[Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
    });
  };
  $$('.cherche').forEach(champ);
  const dialogue = $('dialog.recherche');
  if (dialogue?.showModal) {
    $$('[data-recherche]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); dialogue.showModal(); $('input', dialogue).select(); }));
    dialogue.addEventListener('click', (e) => { if (e.target === dialogue || e.target.closest('.ferme')) dialogue.close(); });
    document.addEventListener('keydown', (e) => { if (e.key === '/' && !/^(input|textarea|select)$/i.test(document.activeElement.tagName) && !dialogue.open) { e.preventDefault(); dialogue.showModal(); } });
  }

  // ---------- Onglets et filtres ----------
  // L'onglet actif reste visible quand la rangée défile
  $$('.onglets').forEach((n) => { const a = $('[aria-current], [aria-selected="true"], [aria-pressed="true"]', n); if (a) n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2; });
  // Onglets de panneaux : <div role="tablist"> et boutons aria-controls
  $$('[role="tablist"]').forEach((n) => {
    const t = $$('[role="tab"]', n);
    const choisit = (b, focus) => { t.forEach((x) => { const on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; }); if (focus) b.focus(); };
    n.addEventListener('click', (e) => { const b = e.target.closest('[role="tab"]'); if (b) choisit(b); });
    n.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = t.indexOf(document.activeElement); if (d && i >= 0) { e.preventDefault(); choisit(t[(i + d + t.length) % t.length], true); } });
  });
  // Filtre d'une liste : <div data-filtre="#liste"> avec des boutons data-v ; les éléments portent data-f
  $$('[data-filtre]').forEach((n) => {
    const liste = $(n.dataset.filtre), rien = $(n.dataset.filtre + '-vide');
    n.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('button', n).forEach((x) => x.setAttribute('aria-pressed', x === b));
      let vus = 0;
      $$('[data-f]', liste).forEach((x) => { const ok = b.dataset.v === '*' || x.dataset.f.split(' ').includes(b.dataset.v); x.hidden = !ok; if (ok) vus++; });
      if (rien) rien.hidden = vus > 0;
    });
  });

  // ---------- Courbes ----------
  // <div class="courbe" data-points="[[x %, y %, valeur, légende], …]"> : repère et bulle sur le point le plus proche, à la souris, au doigt ou avec les flèches du clavier
  $$('.courbe[data-points]').forEach((c) => {
    const points = JSON.parse(c.dataset.points), pose = (dans, balise, classe = '') => { const e = document.createElement(balise); e.className = classe; dans.append(e); return e; };
    const vu = pose(c, 'span', 'vu'); vu.hidden = true; vu.setAttribute('aria-hidden', 'true'); // lecteurs d'écran : résumé dans aria-label, valeurs par semaine dans le tableau
    pose(vu, 'i', 'trait'); pose(vu, 'i', 'bout');
    const bulle = pose(vu, 'span', 'bulle'), valeur = pose(bulle, 'b'), legende = pose(bulle, 'small');
    let i = points.length - 1;
    const montre = () => {
      const p = points[i]; vu.hidden = false; vu.style.setProperty('--x', p[0] + '%'); vu.style.setProperty('--y', p[1] + '%'); [valeur.textContent, legende.textContent] = [p[2], p[3]];
      const m = bulle.offsetWidth / 2; bulle.style.left = `clamp(${m}px, ${p[0]}%, calc(100% - ${m}px))`; // jamais hors de la courbe, même après une rotation de l'écran
    };
    const cache = () => { vu.hidden = true; };
    const vise = (e) => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100; i = points.reduce((a, q, k) => (Math.abs(q[0] - x) < Math.abs(points[a][0] - x) ? k : a), 0); montre(); };
    c.addEventListener('pointermove', vise); c.addEventListener('pointerdown', vise);
    c.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') cache(); }); // au doigt, la bulle reste jusqu'au toucher suivant ailleurs…
    c.addEventListener('pointercancel', cache); // … sauf si le geste fait défiler la page
    document.addEventListener('pointerdown', (e) => { if (!c.contains(e.target)) cache(); });
    c.tabIndex = 0; c.addEventListener('blur', cache); c.addEventListener('focus', () => { if (c.matches(':focus-visible')) montre(); });
    c.addEventListener('keydown', (e) => {
      const n = points.length - 1, k = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: n }[e.key];
      if (k != null) { e.preventDefault(); i = Math.min(n, Math.max(0, k)); montre(); } else if (e.key === 'Escape') cache();
    });
  });

  // ---------- Mesure d'audience ----------
  // Une page vue par visite réelle : ni robots, ni personnes qui ont refusé (page Confidentialité). Aucun cookie.
  let refus = false;
  try { refus = !!localStorage.getItem('pv-off'); } catch { /* stockage bloqué : on compte sans rien garder */ }
  const bouton = $('[data-mesure]');
  if (bouton) {
    const etat = $('[data-mesure-etat]');
    const affiche = () => { bouton.textContent = refus ? 'Compter à nouveau mes visites' : 'Ne plus compter mes visites'; etat.textContent = refus ? 'Vos visites ne sont pas comptées sur cet appareil.' : ''; };
    bouton.hidden = false; affiche();
    bouton.addEventListener('click', () => { refus = !refus; try { refus ? localStorage.setItem('pv-off', '1') : localStorage.removeItem('pv-off'); } catch { refus = false; } affiche(); });
  }
  if (!refus && !navigator.webdriver) {
    const q = new URLSearchParams(location.search), src = q.get('src') || q.get('utm_source') || '';
    const corps = JSON.stringify({ p: location.pathname, r: document.referrer, s: src.slice(0, 40) });
    if (!navigator.sendBeacon?.('/pv', corps)) fetch('/pv', { method: 'POST', body: corps, keepalive: true }).catch(() => {});
  }
})();
