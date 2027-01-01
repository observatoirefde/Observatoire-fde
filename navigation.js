// Navigation du site : toutes les rubriques et toutes les pages sont décrites ici, et seulement ici.
// Ce fichier produit le bandeau, les menus, la colonne latérale, le fil d'Ariane, le menu mobile et les titres de page (app.js gère l'affichage des vues).
// Pour ajouter une page : ajouter une ligne dans « pages » (voir NAVIGATION.md). Une page sans contenu porte aVenir:true : elle n'est affichée nulle part.
// Champs d'une page : k (adresse #k), l (titre), d (description), vue (bloc affiché, k par défaut), params (paramètres d'adresse propres à la page), mots (autres mots reconnus par la recherche).
(function(){
  'use strict';
  const RUBRIQUES = [
    {id:'elections', l:'Élections', arrivee:'cfde', d:'Résultats officiels, cartes et simulateur', groupes:[
      {l:'Résultats', pages:[
        {k:'cfde', l:"Conseillers des Français de l'étranger 2026", d:'130 circonscriptions, listes, voix et sièges', mots:'cfde consulaires resultats carte'},
        {k:'leg24', l:'Législatives 2024', d:'Carte par tour, voix des candidats et comparaison avec 2026', mots:'legislatives anticipees resultats carte'},
        {k:'leg22', l:'Législatives 2022', d:'Résultats des deux tours et élections partielles de 2023', mots:'resultats carte'},
        {k:'senatoriales', l:'Sénatoriales', aVenir:true}]},
      {l:'Analyses', pages:[
        {k:'sim', l:'Simulateur législatif', d:'Scores, participation et reports de voix modifiables', mots:'simulateur 2027 projection sieges scenarios'},
        {k:'contentieux', l:'Contentieux électoral', d:"Recours contre les élections de 2026 jugés par le Conseil d'État", mots:'recours annulation'},
        {k:'circonscriptions', l:'Fiches par circonscription', aVenir:true},
        {k:'vote-internet', l:'Étude sur le vote par internet', aVenir:true}]},   // vote-internet.html : lien suspendu à la demande de l'éditeur (16/12/2026)
      {l:'Candidats', pages:[{k:'candidats', l:'Espace candidats', aVenir:true}]}]},
    {id:'representants', l:'Représentants', arrivee:'rep-cfde', d:"Annuaire des élus des Français de l'étranger", groupes:[
      {l:'Parlement', pages:[
        {k:'dep', l:'Députés', d:'11 élus, carte et fiches', mots:'assemblee nationale'},
        {k:'sen', l:'Sénateurs', d:'12 élus, groupes et commissions', mots:'senat'}]},
      {l:'Conseils consulaires et AFE', pages:[
        {k:'rep-cfde', l:"Conseillers des Français de l'étranger", d:'433 élus, recherche par nom ou circonscription', mots:'cfde conseillers consulaires annuaire'},
        {k:'cafe', l:"Assemblée des Français de l'étranger", d:'90 conseillers, groupes, commissions et hémicycle', mots:'afe cafe annuaire'},
        {k:'delegues', l:'Délégués consulaires', aVenir:true}]}]},
    {id:'veille', l:'Veille', arrivee:'tableau', laterale:true, d:'Parlement, Journal officiel et réseaux sociaux', groupes:[
      {l:'', pages:[{k:'tableau', l:'Tableau de bord', d:'Prochaines échéances et dernières publications, toutes sources réunies', mots:'veille synthese'}]},
      {l:'Parlement', pages:[
        {k:'agenda', l:'Agenda et délais', d:"Textes inscrits à l'ordre du jour et délais de dépôt des amendements", mots:'agenda legislatif calendrier ordre du jour'},
        {k:'textes', l:'Textes de loi', d:'Propositions des élus et textes de tous les auteurs', vue:'legislatif', params:['vue'], mots:'activite legislative propositions de loi ppl projets dossiers'},
        {k:'amendements', l:'Amendements', d:'Sort des amendements et recherche de rédactions proches', vue:'legislatif', params:['vue'], mots:'activite legislative amendements similaires'},
        {k:'questions', l:'Questions et réponses', d:'Questions des députés et des sénateurs, réponses du Gouvernement', mots:'questions parlementaires ecrites orales ministres'}]},
      {l:'Gouvernement et institutions', pages:[
        {k:'jo', l:'Journal officiel', d:"Lois, décrets et arrêtés visant les Français de l'étranger", vue:'institutionnel', mots:'veille institutionnelle jo decrets arretes'},
        {k:'chantiers', l:'Réformes et chantiers', d:"Dossiers institutionnels, état d'avancement et échéances", vue:'institutionnel', params:['chantier'], mots:'chantiers institutionnels veille institutionnelle'},
        {k:'lois', l:'Application des lois', d:"Mesures prévues, décrets et arrêtés d'application", vue:'institutionnel', mots:'decrets application veille institutionnelle'}]},
      {l:'Réseaux sociaux', pages:[
        {k:'veille', l:'Publications', d:'Publications des députés et des sénateurs sur les réseaux', mots:'reseaux sociaux bluesky instagram fil'},
        {k:'veille-comptes', l:'Comptes des parlementaires', d:'Comptes publics vérifiés des 23 parlementaires', mots:'reseaux sociaux comptes'}]},
      {l:'Alertes', pages:[{k:'alertes', l:'Alertes et synthèses', aVenir:true}]}]},
    {id:'politiques', l:'Politiques publiques', arrivee:'politiques', laterale:true, d:'Dispositifs, budgets et positions des acteurs', groupes:[
      // pages « th-… » : identifiants et noms des thématiques de data/politiques/politiques.json (concordance vérifiée par les tests)
      {l:'Thématiques', pages:[
        {k:'politiques', l:"Vue d'ensemble", d:'Catalogue des dispositifs documentés', params:['politique'], mots:'politiques publiques fiches dispositifs catalogue'},
        {k:'th-protection-sociale', l:'Protection sociale', d:"Assurance maladie, retraite, aides sociales et entraide", vue:'politiques', mots:'cfe retraites sante'},
        {k:'th-enseignement-jeunesse', l:'Enseignement et jeunesse', d:'Réseau scolaire, bourses et élèves handicapés', vue:'politiques', mots:'aefe bourses aesh ecoles lycees'},
        {k:'th-administration-services-consulaires', l:'Administration et services consulaires', d:"Titres d'identité, état civil et registre", vue:'politiques', mots:'consulats passeports'},
        {k:'th-citoyennete-representation', l:'Citoyenneté et représentation', d:'Instances, élections et vie associative', vue:'politiques', mots:'stafe associations'},
        {k:'th-fiscalite-droits-economiques', l:'Fiscalité et droits économiques', d:'Non-résidents, conventions fiscales et banques', vue:'politiques', mots:'impots csg'},
        {k:'th-securite-protection', l:'Sécurité et protection consulaire', d:'Crises, détention et violences', vue:'politiques', mots:'urgence'},
        {k:'th-retraites', l:'Retraites', aVenir:true}]},
      {l:'Comparer', pages:[
        {k:'pol-budget', l:'Budgets et indicateurs', d:'Budget 2027, séries par année, analyses et pays', vue:'politiques', params:['volet'], mots:'credits programme 151 185 finances financement'},
        {k:'pol-positions', l:'Positions des acteurs', d:'Gouvernement, élus, associations et syndicats', vue:'politiques', mots:'arguments'}]}]},
    {id:'ressources', l:'Ressources', arrivee:'biblio', laterale:true, d:'Rapports, recherche, méthode et données', groupes:[
      {l:'Documents', pages:[
        {k:'biblio', l:'Rapports et publications', d:"Documents du Sénat, de l'AFE, de la Cour des comptes et d'autres institutions", vue:'institutionnel', mots:'bibliotheque documentaire missions information'},
        {k:'pol-recherche', l:'Recherche documentaire', d:'Textes, amendements, questions, rapports et décrets par politique publique', params:['recherche','q'], mots:'recherche par politique publique'},
        {k:'institutions', l:'Institutions', aVenir:true}]},
      {l:'Le site', pages:[
        {k:'methode', l:'Méthode et limites', d:'Sources des résultats et classement politique des listes', mots:'methodologie'},
        {k:'donnees', l:'Données ouvertes', d:'Sources officielles et fichiers réutilisables', mots:'open data json telecharger'},
        {k:'apropos', l:'À propos et mentions légales', d:'Éditeur, hébergeur et données personnelles', mots:'contact rgpd'}]}]}
  ];
  const ACCUEIL = {k:'home', l:'Accueil', d:'', vue:'home', r:'accueil', params:[]};
  const SITE = "Observatoire des Français de l'étranger";

  // ---------- Lecture de la description ----------
  const PAGES = new Map([['home', ACCUEIL]]);
  RUBRIQUES.forEach(r => r.groupes.forEach(g => g.pages.forEach(p => { if(!p.aVenir) PAGES.set(p.k, Object.assign({vue:p.k, params:[], r:r.id, g:g.l}, p)); })));
  const PARAMS = [...new Set([...PAGES.values()].flatMap(p => p.params).concat('module'))];
  const rubrique = id => RUBRIQUES.find(r => r.id===id);
  const groupesVisibles = r => r.groupes.map(g => ({l:g.l, pages:g.pages.filter(p => !p.aVenir)})).filter(g => g.pages.length);
  // adresses d'avant janvier 2027, toujours acceptées
  const ANCIENNES = {
    legislatif: () => 'textes',
    institutionnel: q => q.get('chantier') ? 'chantiers' : q.get('module')==='application' ? 'lois' : 'jo',
    scen: () => 'cfde'
  };
  // page désignée par une adresse (#ancre et paramètres), ou null
  const resoudre = (ancre, q) => { const k = Object.hasOwn(ANCIENNES, ancre) ? ANCIENNES[ancre](q || new URLSearchParams()) : ancre; return PAGES.has(k) ? k : null; };

  // ---------- Rendu ----------
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const $ = (s, el=document) => el.querySelector(s);
  const lien = (k, interieur, actif, plus='') => `<a href="./#${k}"${actif ? ' aria-current="page"' : ''}${plus}>${interieur}</a>`;
  let BARRE=null, OUVERT='', ROUTE='home', ACTIF='home';
  const liste = (r, det) => groupesVisibles(r).map(g => `<div class="nv-grp">${g.l ? `<p class="nv-gl">${esc(g.l)}</p>` : ''}<ul>${g.pages.map(p => `<li>${lien(p.k, det ? `<b>${esc(p.l)}</b><small>${esc(p.d)}</small>` : esc(p.l), p.k===ACTIF)}</li>`).join('')}</ul></div>`).join('');

  const feuille = () => new Promise(ok => { const l=document.createElement('link'); l.rel='stylesheet'; l.href='./navigation.css'; l.onload=l.onerror=ok; document.head.appendChild(l); });

  // pose le bandeau dans l'en-tête fourni ; recherche : bloc existant à conserver (site principal)
  async function monter(entete, {logo='', recherche=null}={}){
    await feuille();
    BARRE=entete; entete.classList.add('nv-bar');
    entete.innerHTML = `<a class="nv-logo" href="./#home">${logo}<b>${SITE}</b></a>
      <nav class="nv-rub" aria-label="Rubriques">${RUBRIQUES.map(r => `<button type="button" data-rub="${r.id}" aria-expanded="false" aria-controls="nvPan">${r.l}</button>`).join('')}</nav>
      <span class="nv-rech"></span>
      ${recherche ? '<button type="button" class="nv-loupe" aria-expanded="false" aria-label="Rechercher"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>' : ''}
      <button type="button" class="nv-menu" data-rub="menu" aria-expanded="false" aria-controls="nvPan">Menu</button>
      <div class="nv-pan" id="nvPan" hidden></div>`;
    if(recherche) $('.nv-rech').replaceWith(recherche); else $('.nv-rech').remove();
    entete.insertAdjacentHTML('beforebegin', '<a class="nv-evite" href="#contenu">Aller au contenu</a>');
    $('.nv-evite').addEventListener('click', e => { e.preventDefault(); const m=$('main'); m.tabIndex=-1; m.focus(); m.scrollIntoView(); });
    entete.addEventListener('click', e => {
      const b=e.target.closest('button[data-rub]'); if(b){ ouvrir(OUVERT===b.dataset.rub ? '' : b.dataset.rub);
        if(OUVERT && !e.detail){ const x=$('#nvPan a, #nvPan summary'); if(x) x.focus(); }      // ouverture au clavier : la lecture se poursuit dans le menu
        return; }
      if(e.target.closest('.nv-loupe')){ const on=entete.classList.toggle('cherche'); $('.nv-loupe').setAttribute('aria-expanded', on); ouvrir(''); if(on) $('input', entete).focus(); return; }
      if(e.target.closest('a')) ouvrir('');
    });
    document.addEventListener('click', e => { if(OUVERT && !entete.contains(e.target) && !e.target.closest('[data-ouvre]')) ouvrir(''); });
    document.addEventListener('keydown', e => { if(e.key!=='Escape') return;
      if(OUVERT){ const b=$(`button[data-rub="${OUVERT}"]`, entete); ouvrir(''); if(b) b.focus(); }
      else if(entete.classList.contains('cherche')) fermerRecherche(); });
    // le menu d'une rubrique et le menu mobile n'existent pas aux mêmes largeurs
    matchMedia('(max-width:1020px)').addEventListener('change', () => ouvrir(''));
  }
  function fermerRecherche(){ if(!BARRE) return; BARRE.classList.remove('cherche'); const l=$('.nv-loupe', BARRE); if(l) l.setAttribute('aria-expanded', 'false'); }
  const etroit = () => matchMedia('(max-width:1020px)').matches;

  function ouvrir(id){
    if(!BARRE) return;
    if(id && id!=='menu' && etroit()){ ouvrir('menu'); return; }
    OUVERT=id; if(id) fermerRecherche();
    BARRE.querySelectorAll('button[data-rub]').forEach(b => b.setAttribute('aria-expanded', b.dataset.rub===id));
    const p=$('#nvPan'); p.hidden=!id; if(!id){ p.innerHTML=''; return; }
    const r0=PAGES.get(ROUTE).r;
    p.className='nv-pan'+(id==='menu' ? ' nv-mob' : '');
    p.innerHTML = id==='menu'
      ? RUBRIQUES.map(r => `<details name="nvMob"${r.id===r0 ? ' open' : ''}><summary>${r.l}</summary>${liste(r, false)}</details>`).join('')
      : liste(rubrique(id), true);
    p.scrollTop=0;
  }

  // colonne latérale et fil d'Ariane ; fil : niveaux ajoutés par la page (fiche ouverte), actif : page à signaler dans la colonne
  function rendre(route, {fil=[], actif=route}={}){
    const p=PAGES.get(route); ROUTE=route; ACTIF=actif;
    const r=rubrique(p.r), a=PAGES.get(actif)||p;
    if(BARRE) BARRE.querySelectorAll('.nv-rub button').forEach(b => { const on=!!r && b.dataset.rub===r.id; b.classList.toggle('on', on); if(on) b.setAttribute('aria-current','true'); else b.removeAttribute('aria-current'); });
    const c=$('#nvCote'); if(c){ const lat=!!(r && r.laterale); document.body.classList.toggle('avec-colonne', lat); c.hidden=!lat; if(lat){ c.setAttribute('aria-label', r.l); c.innerHTML=liste(r, false); } }
    const f=$('#nvFil'); if(f){ f.hidden=!r;
      const niveaux=[lien('home','Accueil')]; if(r){ niveaux.push(`<button type="button" data-ouvre="${r.id}">${r.l}</button>`);
        if(fil.length){ niveaux.push(lien(actif, esc(a.l))); fil.forEach(x => niveaux.push(`<span aria-current="page">${esc(x)}</span>`)); } else niveaux.push(`<span aria-current="page">${esc(p.l)}</span>`); }
      f.innerHTML=`<ol>${niveaux.map(n => `<li>${n}</li>`).join('')}</ol>`; }
    titre(route, fil[fil.length-1]);
  }
  function titre(route, precision){ const p=PAGES.get(route); document.title = route==='home' ? SITE : `${precision || p.l} · ${SITE}`; }

  // cadre du site principal : colonne latérale à gauche, fil d'Ariane, bandeau de page et contenu à droite
  function encadrer(hero, main){
    const d=document.createElement('div'); d.className='nv-cadre';
    d.innerHTML='<nav id="nvCote" class="nv-cote" hidden></nav><div class="nv-page"><nav id="nvFil" class="nv-fil" aria-label="Fil d\'Ariane"></nav></div>';
    hero.before(d); d.lastElementChild.append(hero, main);
    $('#nvFil').addEventListener('click', e => { const b=e.target.closest('[data-ouvre]'); if(b){ ouvrir(OUVERT ? '' : b.dataset.ouvre); const x=$('#nvPan a'); if(x) x.focus({preventScroll:true}); } });
  }

  // pages proposées par la recherche du bandeau
  const index = () => [...PAGES.values()].map(p => ({type:'page', k:p.k, label:p.l, sub:[rubrique(p.r)?.l, p.d].filter(Boolean).join(' · '), cle:[p.l, rubrique(p.r)?.l, p.d, p.mots].filter(Boolean).join(' ')}));

  window.NAVIGATION = {RUBRIQUES, PAGES, PARAMS, ANCIENNES, resoudre, groupesVisibles, rubrique, monter, encadrer, rendre, ouvrir, index, fermerRecherche};

  // page autonome « suivi-legislatif-fde.html » : le bandeau se pose seul dans l'en-tête marqué data-navigation
  if(typeof document!=='undefined'){ const h=document.querySelector('header[data-navigation]'); if(h && !document.documentElement.classList.contains('embedded')) monter(h, {logo:h.dataset.logo||''}).then(() => rendreAutonome(h.dataset.navigation)); }
  function rendreAutonome(k){ const t=document.title; rendre(k); document.title=t; }
})();
