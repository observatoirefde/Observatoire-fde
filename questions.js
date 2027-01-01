// Rubrique « Veille » → sous-onglet « Questions parlementaires » (route #questions).
// Chargé à la demande par app.js. Données : data/questions/questions.json (collecteur/questions.mjs, workflow « Veille institutionnelle »).
(function(){
  'use strict';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const dateFr = s => { const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s||''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'; };
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"'");
  const $ = id => document.getElementById(id);
  const PAS = 30;
  const CHAMBRES = {an:'Assemblée nationale', senat:'Sénat'};
  const TYPES = {QE:'Question écrite', QOSD:'Question orale', QG:'Question au Gouvernement'};
  const ETATS = {en_attente:'En attente de réponse', repondue:'Réponse publiée', retiree:'Retirée', caduque:'Caduque'};
  const NIVEAUX = {forte:"Questions visant les Français de l'étranger", moyenne:'Questions citant les consulats, la nationalité ou les non-résidents', elu:"Autres questions des élus des Français de l'étranger"};
  const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  let D=null, ROOT=null, onData=null, VUS=PAS, ECHEC=false;

  function squelette(el){
    el.insertAdjacentHTML('beforeend', `
    <section class="first vi">
      <div class="sec-head"><div><h3>Questions et réponses</h3>
        <p class="hint">Questions écrites, orales et au Gouvernement déposées depuis juillet 2024, quel que soit leur auteur. Le texte intégral et la réponse se lisent sur le site de l'assemblée concernée.</p></div></div>
      <div id="qpPanne" role="status"></div>
      <div class="glass rtools">
        <label class="rsearch"><span class="sr">Rechercher une question</span><input id="qpQ" type="search" placeholder="Rechercher : retraite, AEFE, nom d'un auteur, numéro…" autocomplete="off"></label>
        <select id="qpNiv" aria-label="Sélection"><option value="forte">${esc(NIVEAUX.forte)}</option><option value="moyenne">${esc(NIVEAUX.moyenne)}</option><option value="elu">${esc(NIVEAUX.elu)}</option><option value="">Toutes les questions retenues</option></select>
        <select id="qpCh" aria-label="Chambre"><option value="">Les deux chambres</option><option value="an">Assemblée nationale</option><option value="senat">Sénat</option></select>
        <select id="qpTy" aria-label="Type de question"><option value="">Tous les types</option></select>
        <select id="qpEt" aria-label="État"><option value="">Tous les états</option></select>
        <select id="qpTh" aria-label="Thème"><option value="">Tous les thèmes</option></select>
        <select id="qpAu" aria-label="Auteur"></select>
        <select id="qpTri" aria-label="Tri"><option value="depot">Dépôt le plus récent</option><option value="reponse">Réponse la plus récente</option><option value="attente">Attente la plus longue</option></select>
        <button type="button" class="lnk" id="qpRaz">Réinitialiser</button>
        <button type="button" class="lnk" id="qpCsv">Exporter en CSV</button>
      </div>
      <div class="vi-resume" id="qpRes" aria-live="polite"></div>
      <div class="vi-list" id="qpList"></div>
      <div class="more-row"><button type="button" class="lnk" id="qpMore" hidden></button></div>
      <p class="hint" id="qpSrc"></p>
      <div class="glass notes vi-notes"><ul>
        <li>Une question est retenue quand son titre ou son texte vise les Français de l'étranger, l'enseignement français à l'étranger, la Caisse des Français de l'étranger ou les élections consulaires. Le passage qui l'a fait retenir est affiché sous la question. Les intitulés de ministres et de circonscriptions ne comptent pas.</li>
        <li>La sélection est automatique : une question hors sujet peut apparaître et une question formulée autrement peut manquer. Les questions des députés et sénateurs élus par les Français de l'étranger sur d'autres sujets sont accessibles par le premier menu.</li>
        <li>L'état, les dates, le groupe et le ministère sont ceux qu'indique chaque assemblée. L'état « Caduque » regroupe les questions closes par la fin du mandat de leur auteur et celles que le Sénat déclare caduques. Le délai affiché est le nombre de jours entre la publication de la question et celle de la réponse.</li>
      </ul></div>
    </section>`);
    const maj = () => { VUS=PAS; rendre(); };
    ['qpNiv','qpCh'].forEach(id => $(id).addEventListener('change', () => { auteurs(); maj(); }));
    ['qpTy','qpEt','qpTh','qpAu','qpTri'].forEach(id => $(id).addEventListener('change', maj));
    let t=0; $('qpQ').addEventListener('input', () => { clearTimeout(t); t=setTimeout(maj, 120); });
    $('qpMore').addEventListener('click', () => { VUS+=PAS; rendre(); });
    $('qpRaz').addEventListener('click', () => { $('qpQ').value=''; ['qpCh','qpTy','qpEt','qpTh','qpAu'].forEach(id => { $(id).value=''; }); $('qpNiv').value='forte'; $('qpTri').value='depot'; auteurs(); maj(); });
    $('qpCsv').addEventListener('click', exporter);
  }

  const option = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
  // auteurs proposés : ceux de la sélection et de la chambre choisies ; le choix en cours est conservé s'il reste possible
  function auteurs(){
    const niv=$('qpNiv').value, ch=$('qpCh').value, avant=$('qpAu').value, n=new Map();
    D.questions.forEach(q => { if((!niv || q.niveau===niv) && (!ch || q.chambre===ch) && q.auteur) n.set(q.auteur, {nb:(n.get(q.auteur)?.nb||0)+1, fde:q.fde}); });
    const cle = a => norm(a.split(' ').slice(1).join(' ')), L=[...n].sort((a,b) => cle(a[0]).localeCompare(cle(b[0]),'fr'));
    const groupe = (lib, l) => l.length ? `<optgroup label="${esc(lib)}">${l.map(([a,x]) => option(a, `${a} (${x.nb})`)).join('')}</optgroup>` : '';
    $('qpAu').innerHTML = option('', 'Tous les auteurs') + option('@fde', "Élus des Français de l'étranger") + option('@autres', 'Autres parlementaires')
      + groupe("Élus des Français de l'étranger", L.filter(x => x[1].fde)) + groupe('Autres parlementaires', L.filter(x => !x[1].fde));
    $('qpAu').value = avant; if($('qpAu').selectedIndex<0) $('qpAu').value='';
  }

  function remplir(){
    if(!D){ $('qpList').innerHTML=`<div class="vi-empty">${ECHEC ? 'Les questions n\'ont pas pu être chargées. Rechargez la page.' : 'Chargement…'}</div>`; return; }
    const present = (k, lib) => Object.keys(lib).filter(v => D.questions.some(q => q[k]===v)).map(v => option(v, lib[v])).join('');
    $('qpTy').insertAdjacentHTML('beforeend', present('type', TYPES));
    $('qpEt').insertAdjacentHTML('beforeend', present('etat', ETATS));
    $('qpTh').insertAdjacentHTML('beforeend', [...new Set(D.questions.flatMap(q => q.themes))].sort((a,b) => (a==='Autres')-(b==='Autres') || a.localeCompare(b,'fr')).map(t => option(t, t)).join(''));
    auteurs();
    const S=D.sources||{}, pannes=Object.keys(CHAMBRES).filter(c => S[c] && S[c].statut==='erreur');
    $('qpPanne').innerHTML = pannes.map(c => `<div class="vi-resume"><span class="vi-err">${CHAMBRES[c]} : la dernière collecte a échoué.</span> ${S[c].derniere_verification ? `Les questions affichées datent du ${dateFr(S[c].derniere_verification)} ; les réponses publiées depuis n'y figurent pas.` : 'Aucune question n\'a encore pu être lue.'}</div>`).join('');
    $('qpSrc').innerHTML = `Sources : <a href="https://data.assemblee-nationale.fr/" target="_blank" rel="noopener">données ouvertes de l'Assemblée nationale</a>${S.an ? `, lues le ${dateFr(S.an.derniere_verification)}` : ''} ; <a href="https://data.senat.fr/" target="_blank" rel="noopener">données ouvertes du Sénat</a>${S.senat ? `, lues le ${dateFr(S.senat.derniere_verification)}` : ''}. Une lecture par jour.`;
    rendre();
  }

  function selection(){
    const mots=norm($('qpQ').value.trim()).split(/\s+/).filter(Boolean), v=id => $(id).value;
    const niv=v('qpNiv'), ch=v('qpCh'), ty=v('qpTy'), et=v('qpEt'), th=v('qpTh'), au=v('qpAu'), tri=v('qpTri');
    const L=D.questions.filter(q => (!niv || q.niveau===niv) && (!ch || q.chambre===ch) && (!ty || q.type===ty) && (!et || q.etat===et) && (!th || q.themes.includes(th))
      && (!au || (au==='@fde' ? q.fde : au==='@autres' ? !q.fde : q.auteur===au))
      && (tri!=='attente' || q.etat==='en_attente') && (tri!=='reponse' || q.reponse)
      && (!mots.length || (t => mots.every(m => t.includes(m)))(norm([q.titre, q.auteur, q.groupe, q.ministere, q.numero, q.themes.join(' '), q.extrait, CHAMBRES[q.chambre], TYPES[q.type]].join(' ')))));
    if(tri==='reponse') L.sort((a,b) => b.reponse.localeCompare(a.reponse)); else if(tri==='attente') L.sort((a,b) => a.depot.localeCompare(b.depot));
    return L;
  }

  // le délai n'a de sens que pour les questions écrites : les autres reçoivent leur réponse en séance
  // l'attente est comptée jusqu'à la dernière lecture de la source, pas jusqu'à la date du jour
  function delai(q){
    if(q.type!=='QE') return '';
    if(q.etat==='repondue' && q.reponse){ const n=jours(q.depot, q.reponse); return n>0 ? `réponse en ${n} jour${n>1?'s':''}` : ''; }
    const lu=D.sources[q.chambre] && D.sources[q.chambre].derniere_verification;
    if(q.etat==='en_attente' && lu){ const n=jours(q.depot, lu); return n>0 ? `en attente depuis ${n} jour${n>1?'s':''} au ${dateFr(lu)}` : ''; }
    return '';
  }
  const motif = q => q.ou==='auteur' ? "Question d'un élu des Français de l'étranger sur un autre sujet"
    : q.ou==='editeur' ? `Ajoutée par l'éditeur : ${esc(q.motif)}`
    : `Passage retenu : « ${esc(q.motif)} »${q.extrait ? ` dans « ${esc(q.extrait)} »` : ', dans le titre ou la rubrique'}`;

  function rendre(){
    if(!D) return;
    const L=selection(), att=L.filter(q => q.etat==='en_attente').length, rep=L.filter(q => q.etat==='repondue').length, s=n => n>1?'s':'';
    $('qpRes').innerHTML = `<b>${L.length}</b> question${s(L.length)}, dont ${rep} avec réponse et ${att} en attente.`;
    $('qpList').innerHTML = !L.length ? '<div class="vi-empty">Aucune question ne correspond à ces critères.</div>' : L.slice(0, VUS).map(q => `<article class="glass vi-item">
        <div class="vi-meta"><span class="vi-date">${dateFr(q.depot)}</span><span class="vi-pill">${CHAMBRES[q.chambre]}</span><span class="vi-pill vi-pill-l">${esc(TYPES[q.type]||'Question')}</span><span class="vi-pill vi-pill-l qp-${esc(q.etat)}">${esc(ETATS[q.etat]||q.etat)}${q.etat==='repondue' && q.reponse ? ' le '+dateFr(q.reponse) : ''}</span></div>
        <h4><a href="${esc(q.url)}" target="_blank" rel="noopener">${esc(q.titre)}</a></h4>
        <div class="vi-sub">${[`N° ${esc(q.numero)}`, `<b>${esc(q.auteur||'Auteur non identifié')}</b>${q.groupe ? ` (${esc(q.groupe)})` : ''}${q.fde ? ", représente les Français de l'étranger" : ''}`, esc(q.ministere), delai(q)].filter(Boolean).join(' · ')}</div>
        <p class="vi-resume-doc">${motif(q)}</p>
        <div class="vi-chips">${q.themes.filter(t => t!=='Autres').map(t => `<span class="vi-chip">${esc(t)}</span>`).join('')}</div>
      </article>`).join('');
    const b=$('qpMore'), r=L.length-VUS; b.hidden = r<=0; b.textContent = `Afficher plus (${r} restante${s(r)})`;
  }

  // une cellule commençant par = + - @ serait lue comme une formule par un tableur : elle est précédée d'une apostrophe
  const cellule = v => { let t=String(v==null?'':v); if(/^[=+\-@\t\r]/.test(t)) t="'"+t; return '"'+t.replace(/"/g,'""')+'"'; };
  function exporter(){
    if(!D) return;
    const L=[['Chambre','Type','Numéro','Titre','Auteur','Groupe',"Élu des Français de l'étranger",'Ministère','Dépôt','État','Réponse','Thèmes','Passage retenu','Adresse officielle'],
      ...selection().map(q => [CHAMBRES[q.chambre], TYPES[q.type]||q.type, q.numero, q.titre, q.auteur, q.groupe, q.fde?'oui':'non', q.ministere, q.depot, ETATS[q.etat], q.reponse, q.themes.join(', '), q.motif, q.url])];
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+L.map(l => l.map(cellule).join(';')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
    a.download='questions-parlementaires-fde.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function kpis(){
    if(!D) return [];
    const F=D.questions.filter(q => q.niveau==='forte'), d=F.filter(q => q.type==='QE' && q.etat==='repondue' && q.reponse).map(q => jours(q.depot, q.reponse)).sort((a,b) => a-b), m=d.length>>1;
    return [[String(F.length), "questions visant les Français de l'étranger"], [String(F.filter(q => q.etat==='en_attente').length), 'en attente de réponse'],
      ...(d.length ? [[`${d.length%2 ? d[m] : Math.round((d[m-1]+d[m])/2)} j`, 'délai médian de réponse aux questions écrites']] : []),
      [String(new Set(F.filter(q => !q.fde && q.auteur).map(q => q.auteur)).size), "auteurs élus hors des circonscriptions de l'étranger"]];
  }

  window.QUESTIONS = { kpis, render(el, cb){
    if(cb) onData=cb;
    if(ROOT===el && !ECHEC) return;
    if(ROOT!==el){ ROOT=el; squelette(el); }
    ECHEC=false; remplir();
    fetch('./data/questions/questions.json', {cache:'no-cache'}).then(r => { if(!r.ok) throw 0; return r.json(); }).then(j => { D=j; remplir(); if(onData) onData(); }).catch(() => { ECHEC=!D; remplir(); });
  } };
})();
