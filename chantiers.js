// Veille institutionnelle → module « Chantiers institutionnels » (chargé à la demande par institutionnel.js).
// Fiches éditoriales : data/institutionnel/chantiers.json (modifiables par demande de fusion).
// Références et rapprochements automatiques : data/institutionnel/chantiers-liens.json (collecteur/chantiers.mjs).
// Les rapprochements automatiques sont affichés à part, comme non vérifiés ; ils ne changent jamais l'état d'un chantier.
(function(){
  'use strict';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’']/g,"'").replace(/œ/g,'oe');
  const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const dateFr = s => { const m=/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s||''); if(!m) return s||'—'; return m[3] ? `${+m[3]===1?'1er':+m[3]} ${MOIS[+m[2]-1]} ${m[1]}` : m[2] ? `${MOIS[+m[2]-1]} ${m[1]}` : m[1]; };
  // couleur de l'état : gris-bleu (amont), ambre (décision attendue), vert (adopté, appliqué), rouge (arrêté), gris (non confirmé)
  const STATUTS = [['Annoncé','amont'],['En consultation','amont'],["En cours d'élaboration",'amont'],["En cours d'examen parlementaire",'examen'],["En attente d'arbitrage",'examen'],
    ['Adopté','acquis'],['En cours de mise en œuvre','acquis'],['Mis en œuvre','fait'],['Suspendu','arret'],['Abandonné','arret'],['État non confirmé','nc']];
  const TON = Object.fromEntries(STATUTS), RANG = Object.fromEntries(STATUTS.map(([s],i) => [s,i]));
  const ARCHIVES = ['Suspendu','Abandonné'];
  const TYPES = {annonce:'Annonce', recommandation:'Recommandation', proposition:'Proposition législative', decision:'Décision', mise_en_oeuvre:'Mise en œuvre', etape:'Étape'};
  const FAMILLES = [['bibliotheque','Bibliothèque documentaire'],['jo','Journal officiel'],['dossiers','Propositions de loi'],['amendements','Amendements des élus'],['questions','Questions parlementaires']];
  const NOUVEAU = 45, ANCIEN = 183;                       // jours
  const $ = id => document.getElementById(id);
  const charger = f => fetch('./data/institutionnel/'+f, {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null);
  let C=null, L=null, Q=[], OUVERT=null, onChange=null, PRET=null;

  const ref = id => (L && L.references && L.references[id]) || null;
  const auto = c => (L && L.fiches && L.fiches[c.id]) || {suggestions:{}, a_revoir:[], echues:[]};
  const age = d => { const t=Date.parse((d||'').length===7 ? d+'-28' : d); return isNaN(t) ? Infinity : (Date.now()-t)/864e5; };
  const fraicheur = c => { const a=age(c.derniere_evolution.date); return a<=NOUVEAU ? 'nouveau' : a>ANCIEN ? 'ancien' : ''; };
  const pastille = s => `<span class="ch-etat ch-${TON[s]||'nc'}"><i aria-hidden="true"></i>${esc(s)}</span>`;
  const sources = s => [].concat(s||[]).map(id => { const r=ref(id); return r ? `<a class="ch-src" href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.titre)}">${esc(libelle(id, r))}</a>` : ''; }).filter(Boolean).join(' ');
  // libellé court d'une source : « Sénat, avis budgétaire, novembre 2026 »
  // un amendement se reconnaît à son numéro : sa date est celle du dépôt, pas celle du vote
  const numero = r => /^Amendement/.test(r.type||'') && (/n° ?([\w-]+)/.exec(r.titre||'')||[])[1];
  const libelle = (id, r) => numero(r) ? `${/Gouvernement/.test(r.type) ? 'Gouvernement' : r.institution}, amendement n° ${numero(r)}` : `${r.institution}${r.famille==='jo' ? '' : ', '+(r.type||'document').toLowerCase()}, ${dateFr((r.date||'').slice(0,7))}`;

  function texteDe(c){
    if(!c._t) c._t = norm([c.titre, c.thematique, c.statut, c.nature, c.resume, c.contexte, (c.enjeux||[]).join(' '), (c.institutions||[]).join(' '), (c.acteurs||[]).join(' '), c.derniere_evolution.texte,
      ...['chronologie','decisions','en_attente','echeances','mesures','consequences'].flatMap(k => (c[k]||[]).map(e => e.texte)), ...Object.values(c.liens||{}).flat().map(id => (ref(id)||{}).titre)].join(' '));
    return c._t;
  }
  const recherche = q => ((C && C.chantiers) || []).filter(c => q.every(m => texteDe(c).includes(m)));

  function filtrer(){
    const th=$('chTh').value, ins=$('chInst').value, st=$('chEtat').value, ev=$('chEvol').value, tri=$('chTri').value;
    const l = recherche(Q).filter(c => (!th || c.thematique===th) && (!ins || c.institutions.includes(ins))
      && (!st || (st==='archives' ? ARCHIVES.includes(c.statut) : st==='actifs' ? !ARCHIVES.includes(c.statut) : c.statut===st))
      && (!ev || (ev==='ancien' ? age(c.derniere_evolution.date)>ANCIEN : age(c.derniere_evolution.date)<=+ev)));
    const parDate = (a,b) => (b.derniere_evolution.date).localeCompare(a.derniere_evolution.date) || a.titre.localeCompare(b.titre,'fr');
    return l.sort((a,b) => (ARCHIVES.includes(a.statut)-ARCHIVES.includes(b.statut))
      || (tri==='titre' ? a.titre.localeCompare(b.titre,'fr') : tri==='etat' ? RANG[a.statut]-RANG[b.statut] || parDate(a,b) : tri==='theme' ? a.thematique.localeCompare(b.thematique,'fr') || parDate(a,b) : parDate(a,b)));
  }

  function squelette(el){
    el.innerHTML = `
      <div class="ch-synthese" id="chSynth" role="group" aria-label="Filtrer par état d'avancement"></div>
      <div class="glass rtools">
        <select id="chTh" aria-label="Thématique"><option value="">Toutes les thématiques</option></select>
        <select id="chInst" aria-label="Institution compétente"><option value="">Toutes les institutions</option></select>
        <select id="chEtat" aria-label="État d'avancement"><option value="">Tous les états</option><option value="actifs">Dossiers ouverts</option><option value="archives">Archives (suspendus, abandonnés)</option></select>
        <select id="chEvol" aria-label="Dernière évolution"><option value="">Toutes les dates d'évolution</option><option value="30">Évolution depuis 30 jours</option><option value="90">Évolution depuis 90 jours</option><option value="183">Évolution depuis 6 mois</option><option value="ancien">Sans évolution depuis plus de 6 mois</option></select>
        <select id="chTri" aria-label="Tri"><option value="date">Trier par actualité</option><option value="etat">Trier par état d'avancement</option><option value="theme">Trier par thématique</option><option value="titre">Trier par titre</option></select>
        <button type="button" class="lnk" id="chRaz" hidden>Effacer les filtres</button>
        <button type="button" class="lnk ch-csv" id="chCsv">Exporter en CSV</button>
      </div>
      <p class="small ch-nb" id="chNb" aria-live="polite"></p>
      <div class="ch-grille" id="chListe"></div>
      <p class="hint" id="chSource"></p>
      <dialog class="ch-panneau" id="chPanneau" aria-labelledby="chTitre"><div class="ch-corps" id="chCorps"></div></dialog>`;
    ['chTh','chInst','chEtat','chEvol','chTri'].forEach(id => $(id).addEventListener('change', rendre));
    $('chRaz').addEventListener('click', () => { ['chTh','chInst','chEtat','chEvol'].forEach(id => { $(id).value=''; }); rendre(); });
    $('chCsv').addEventListener('click', exporter);
    $('chSynth').addEventListener('click', e => { const b=e.target.closest('button'); if(!b) return; const s=$('chEtat'); s.value = s.value===b.dataset.s ? '' : b.dataset.s; rendre(); });
    $('chListe').addEventListener('click', e => { const b=e.target.closest('[data-ch]'); if(b) ouvrir(b.dataset.ch); });
    const p=$('chPanneau');
    p.addEventListener('click', e => {
      if(e.target===p || e.target.closest('.ch-fermer')) { p.close(); return; }
      const v=e.target.closest('[data-voisin]'); if(v) ouvrir(v.dataset.voisin);
      const k=e.target.closest('.ch-lien'); if(k) copier(k);
    });
    p.addEventListener('close', () => { OUVERT=null; document.body.classList.remove('modal-open'); adresse(null); });
  }

  function remplir(){
    const T=C.chantiers, opt=(id,l) => $(id).insertAdjacentHTML('beforeend', l.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join(''));
    const uniq = f => [...new Set(T.flatMap(f))];
    opt('chTh', C.thematiques.filter(t => T.some(c => c.thematique===t)));
    opt('chInst', uniq(c => c.institutions).sort((a,b) => a.localeCompare(b,'fr')));
    opt('chEtat', STATUTS.map(s => s[0]).filter(s => T.some(c => c.statut===s)));
    $('chSource').innerHTML = `${esc(C.methode)}${L && L.controle_le ? ` Dernier contrôle automatique des sources : ${dateFr(L.controle_le)}.` : ''}`;
  }

  function rendre(){
    if(!C || !$('chListe')) return;
    const l=filtrer(), etat=$('chEtat').value, tous=recherche(Q);
    $('chSynth').innerHTML = STATUTS.map(([s,t]) => [s,t,tous.filter(c => c.statut===s).length]).filter(x => x[2]).map(([s,t,n]) =>
      `<button type="button" class="ch-cpt ch-${t}${etat===s?' on':''}" data-s="${esc(s)}" aria-pressed="${etat===s}"><i aria-hidden="true"></i><b>${n}</b> ${esc(s)}</button>`).join('');
    $('chRaz').hidden = !['chTh','chInst','chEtat','chEvol'].some(id => $(id).value);
    $('chNb').textContent = `${l.length} chantier${l.length>1?'s':''} sur ${C.chantiers.length}`;
    $('chListe').innerHTML = l.length ? l.map(carte).join('') : '<div class="vi-empty">Aucun chantier ne correspond à ces critères.</div>';
  }

  function carte(c){
    const f=fraicheur(c), a=auto(c), n=Object.values(c.liens||{}).flat().filter(ref).length;
    return `<article class="glass ch-carte${f==='ancien'?' ch-vieux':''}${ARCHIVES.includes(c.statut)?' ch-archive':''}">
      <div class="ch-tete">${pastille(c.statut)}${f==='nouveau' ? '<span class="ch-neuf">Évolution récente</span>' : ''}${f==='ancien' ? '<span class="ch-tag">Sans évolution depuis plus de 6 mois</span>' : ''}${ARCHIVES.includes(c.statut) ? '<span class="ch-tag">Archives</span>' : ''}${a.a_revoir.length ? '<span class="ch-tag">Nouvelle étape à vérifier</span>' : ''}</div>
      <h4><button type="button" data-ch="${esc(c.id)}" aria-haspopup="dialog">${esc(c.titre)}</button></h4>
      <div class="vi-sub">${esc(c.thematique)} · ${esc(c.institutions.join(', '))}</div>
      <p class="ch-res">${esc(c.resume)}</p>
      <p class="ch-evo"><b>${dateFr(c.derniere_evolution.date)}</b> ${esc(c.derniere_evolution.texte)}</p>
      <div class="ch-pied">${n} document${n>1?'s':''} lié${n>1?'s':''} · fiche vérifiée le ${dateFr(c.verifie_le)}</div>
    </article>`;
  }

  // ---------- Panneau de consultation ----------
  const bloc = (titre, html, cls='') => html ? `<section class="ch-bloc ${cls}"><h4>${titre}</h4>${html}</section>` : '';
  const faits = (l, vide) => (l&&l.length) ? `<ul class="ch-faits">${l.map(e => `<li>${e.date ? `<span class="ch-quand">${dateFr(e.date)}</span> ` : ''}${e.type ? `<span class="ch-type ch-t-${esc(e.type)}">${esc(TYPES[e.type]||e.type)}</span> ` : ''}${esc(e.texte)} ${sources(e.source)}</li>`).join('')}</ul>` : `<p class="ch-vide">${vide}</p>`;
  function lignes(ids){
    return `<ul class="ch-docs">${ids.map(id => { const r=ref(id); return r ? `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.titre)}</a><span>${[r.institution, r.famille==='jo' ? '' : r.type, r.auteur, dateFr(r.date)].filter(Boolean).map(esc).join(' · ')}${r.etape ? ` · <b>${esc(r.etape)}</b>` : ''}</span></li>` : ''; }).join('')}</ul>`;
  }
  function documents(c){
    const par={}; Object.values(c.liens||{}).flat().forEach(id => { const r=ref(id); if(r) (par[r.famille]=par[r.famille]||[]).push(id); });
    return FAMILLES.filter(([k]) => par[k]).map(([k,n]) => `<h5>${n}</h5>${lignes([...new Set(par[k])].sort((a,b) => (ref(b).date||'').localeCompare(ref(a).date||'')))}`).join('');
  }
  function rapprochements(c){
    const s=auto(c).suggestions||{}, F=FAMILLES.filter(([k]) => s[k] && s[k].ids.some(ref)), n=F.reduce((t,[k]) => t+s[k].total, 0);
    if(!n) return '';
    return `<details class="ch-auto"><summary>Afficher ${n} rapprochement${n>1?'s':''} automatique${n>1?'s':''} non vérifié${n>1?'s':''}</summary>
      <p class="hint">Repérés par mots-clés dans les données du site. Ils peuvent être hors sujet et n'ont aucun effet sur l'état du chantier.</p>
      ${F.map(([k,nom]) => `<h5>${nom} (${s[k].total}${s[k].total>s[k].ids.length ? `, ${s[k].ids.length} plus récents affichés` : ''})</h5>${lignes(s[k].ids)}`).join('')}</details>`;
  }
  // montants d'un budget à chaque étape de l'examen ; seule la dernière colonne correspond au texte définitif
  const millions = v => v==null ? '—' : (v/1e6).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const ecart = l => { const d=(l[l.length-1]||0)-(l[0]||0); return d ? (d>0?'+':'−')+millions(Math.abs(d)) : '0'; };
  function comparatif(k){
    if(!k) return '';
    const table = (cle,nom) => `<div class="ch-defile" tabindex="0" role="region" aria-label="${nom}"><table class="ch-table"><caption>${nom}, en millions d'euros</caption>
      <thead><tr><th scope="col">Programme</th>${k.etapes.map((e,i) => `<th scope="col"${i===k.etapes.length-1?' class="ch-def"':''}>${esc(e.nom)}<span>${dateFr(e.date)}</span></th>`).join('')}<th scope="col">Écart avec le projet initial</th></tr></thead>
      <tbody>${k.lignes.map(l => `<tr${l.total?' class="ch-total"':''}><th scope="row">${esc(l.programme)}</th>${l[cle].map((v,i) => `<td data-t="${esc(k.etapes[i].nom)}"${i===k.etapes.length-1?' class="ch-def"':''}>${millions(v)}</td>`).join('')}<td data-t="Écart avec le projet initial">${ecart(l[cle])}</td></tr>`).join('')}</tbody></table></div>`;
    return `${table('cp','Crédits de paiement')}<details class="ch-plus"><summary>Afficher les autorisations d'engagement</summary>${table('ae',"Autorisations d'engagement")}</details><p class="hint">${esc(k.note)} ${sources(k.etapes.map(e => e.source))}</p>`;
  }
  const ISSUES = [['retenue','Retenues dans le texte définitif'],['modifiee','Modifiées'],['ecartee','Écartées du texte définitif']];
  const mesures = l => ISSUES.map(([k,nom]) => [nom, (l||[]).filter(m => m.issue===k)]).filter(([,x]) => x.length)
    .map(([nom,x]) => `<h5>${nom} (${x.length})</h5><ul class="ch-faits">${x.map(m => `<li>${esc(m.texte)}<br><span class="vi-sub">${esc(m.debats)}</span> ${sources(m.source)}</li>`).join('')}</ul>`).join('');
  const consequences = l => (l||[]).map(e => `<h5>${esc(e.domaine)}</h5><p>${esc(e.texte)} ${sources(e.source)}</p>`).join('');
  function fiche(c){
    const a=auto(c), chrono=[...(c.chronologie||[])].sort((x,y) => y.date.localeCompare(x.date)), suite=filtrer(), i=suite.findIndex(x => x.id===c.id);
    const nav = (x,t) => x ? `<button type="button" class="lnk" data-voisin="${esc(x.id)}" title="${esc(x.titre)}">${t}</button>` : '';
    return `<header class="ch-entete">
        <div class="ch-tete">${pastille(c.statut)}<span class="ch-tag">${esc(c.nature)}</span>${fraicheur(c)==='nouveau' ? '<span class="ch-neuf">Évolution récente</span>' : ''}</div>
        <h3 id="chTitre" tabindex="-1">${esc(c.titre)}</h3>
        <div class="vi-sub">${esc(c.thematique)}</div>
        <button type="button" class="modal-x ch-fermer" aria-label="Fermer la fiche">×</button>
      </header>
      ${a.a_revoir.length || a.echues.length ? `<p class="ch-alerte">${a.a_revoir.length ? 'Un texte lié a franchi une étape ou a été publié au Journal officiel depuis la dernière vérification de la fiche.' : 'Une échéance indiquée est passée.'} L'état affiché reste celui de la dernière vérification.</p>` : ''}
      <p class="ch-lead">${esc(c.resume)}</p>
      ${bloc("État d'avancement", `<p>${pastille(c.statut)} ${esc(c.statut_justification.texte)} ${sources(c.statut_justification.source)}</p>`, 'ch-just')}
      ${bloc('Dernière évolution connue', `<p><span class="ch-quand">${dateFr(c.derniere_evolution.date)}</span> ${esc(c.derniere_evolution.texte)} ${sources(c.derniere_evolution.source)}</p>`)}
      ${bloc('Montants à chaque étape', comparatif(c.comparatif))}
      ${bloc('Mesures examinées et sort final', mesures(c.mesures))}
      ${bloc('Conséquences relevées', consequences(c.consequences))}
      ${bloc('Contexte et origine', `<p>${esc(c.contexte)} ${sources(c.contexte_sources)}</p>`)}
      ${bloc('Enjeux et objectifs', (c.enjeux||[]).length ? `<ul class="ch-faits">${c.enjeux.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '')}
      ${bloc('Institutions et acteurs', `<p>${esc(c.institutions.join(', '))}${(c.acteurs||[]).length ? `<br><span class="vi-sub">Également concernés : ${esc(c.acteurs.join(', '))}</span>` : ''}</p>`)}
      ${bloc('Décisions prises', faits(c.decisions, 'Aucune décision adoptée relevée dans les sources consultées.'))}
      ${bloc('Mesures et recommandations en attente', faits(c.en_attente, 'Aucune mesure en attente relevée dans les sources consultées.'))}
      ${bloc('Prochaines échéances annoncées', faits(c.echeances, 'Aucune échéance officielle relevée dans les sources consultées.'))}
      ${bloc('Chronologie', chrono.length ? `<ol class="ch-chrono">${chrono.map(e => `<li class="ch-t-${esc(e.type)}"><div><span class="ch-quand">${dateFr(e.date)}</span><span class="ch-type ch-t-${esc(e.type)}">${esc(TYPES[e.type]||e.type)}</span></div><p>${esc(e.texte)} ${sources(e.source)}</p></li>`).join('')}</ol>` : '')}
      ${bloc('Documents et textes liés', documents(c) + rapprochements(c))}
      <footer class="ch-bas"><p>Fiche vérifiée le ${dateFr(c.verifie_le)}.${L && L.controle_le ? ` Sources contrôlées automatiquement le ${dateFr(L.controle_le)}.` : ''}${c.a_verifier ? ` À vérifier : ${esc(c.a_verifier)}` : ''}</p>
        <div>${nav(suite[i-1],'Fiche précédente')}${i>=0 ? nav(suite[i+1],'Fiche suivante') : ''}<button type="button" class="lnk ch-lien">Copier le lien de la fiche</button></div></footer>`;
  }
  // adresse partageable : ?chantier=identifiant#institutionnel
  function adresse(id){ try{ const u=new URL(location.href); if(id) u.searchParams.set('chantier', id); else u.searchParams.delete('chantier'); if(id) u.hash='institutionnel'; history.replaceState(null,'',u); }catch(e){} }
  function ouvrir(id){
    const c=C && C.chantiers.find(x => x.id===id), p=$('chPanneau'); if(!c || !p) return false;
    OUVERT=id; $('chCorps').innerHTML=fiche(c); if(!p.open) p.showModal(); document.body.classList.add('modal-open'); p.scrollTop=0; $('chTitre').focus({preventScroll:true}); adresse(id); return true;
  }
  function copier(b){
    const fini = t => { b.textContent=t; setTimeout(() => { b.textContent='Copier le lien de la fiche'; }, 2000); };
    if(navigator.clipboard) navigator.clipboard.writeText(location.href).then(() => fini('Lien copié'), () => fini('Copie impossible')); else fini('Copie impossible');
  }

  // ---------- Export CSV (point-virgule et BOM pour Excel) ----------
  const cellule = v => { let s=String(v==null?'':v).replace(/\s+/g,' ').trim(); if(/^[=+\-@]/.test(s)) s="'"+s; return '"'+s.replace(/"/g,'""')+'"'; };
  function csv(l){
    const liens = ids => [].concat(ids||[]).map(id => (ref(id)||{}).url).filter(Boolean).join(' ');
    const bloc = k => c => (c[k]||[]).map(e => [e.date ? dateFr(e.date) : '', TYPES[e.type], e.texte].filter(Boolean).join(' - ')).join(' | ');
    const cols = [['Identifiant',c=>c.id],['Titre',c=>c.titre],['Thématique',c=>c.thematique],['Nature',c=>c.nature],['État',c=>c.statut],['Justification de l\'état',c=>c.statut_justification.texte],['Source de l\'état',c=>liens(c.statut_justification.source)],
      ['Institutions',c=>c.institutions.join(', ')],['Résumé',c=>c.resume],['Date de dernière évolution',c=>c.derniere_evolution.date],['Dernière évolution',c=>c.derniere_evolution.texte],['Source de l\'évolution',c=>liens(c.derniere_evolution.source)],
      ['Décisions prises',bloc('decisions')],['Mesures en attente',bloc('en_attente')],['Échéances',bloc('echeances')],['Montants comparés (crédits de paiement, en euros)',c=>c.comparatif ? c.comparatif.lignes.map(x => x.programme+' - '+c.comparatif.etapes.map((e,i) => e.nom+' '+(x.cp[i]==null?'sans objet':x.cp[i])).join(', ')).join(' | ') : ''],
      ['Mesures et sort final',c=>(c.mesures||[]).map(m => ISSUES.find(x => x[0]===m.issue)[1]+' - '+m.texte+' '+m.debats).join(' | ')],['Conséquences',c=>(c.consequences||[]).map(e => e.domaine+' - '+e.texte).join(' | ')],
      ['Documents liés',c=>liens(Object.values(c.liens||{}).flat())],['Vérifiée le',c=>c.verifie_le]];
    return '\ufeff' + [cols.map(x => cellule(x[0])), ...l.map(c => cols.map(x => cellule(x[1](c))))].map(r => r.join(';')).join('\r\n') + '\r\n';
  }
  function exporter(){
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv(filtrer())], {type:'text/csv;charset=utf-8'}));
    a.download=`chantiers-institutionnels-${new Date().toISOString().slice(0,10)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  window.CHANTIERS = {
    // charge les données une fois ; cb est appelé quand elles sont prêtes
    render(el, cb){
      onChange = cb || onChange;
      if(PRET) return PRET;
      squelette(el);
      PRET = Promise.all([charger('chantiers.json'), charger('chantiers-liens.json')]).then(v => {
        [C, L] = v;
        if(!C){ $('chListe').innerHTML='<div class="vi-empty">Les fiches ne sont pas disponibles. Rechargez la page.</div>'; } else { remplir(); rendre(); }
        if(onChange) onChange();
      });
      return PRET;
    },
    filtrer(mots){ Q=(mots||[]).map(norm); rendre(); return this.compter(mots); },
    compter(mots){ return recherche((mots||[]).map(norm)).length; },
    ouvrir, csv, donnees: () => C
  };
})();
