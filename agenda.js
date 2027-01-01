// Rubrique « Veille » → sous-onglet « Agenda législatif » (route #agenda).
// Chargé à la demande par app.js. Données : data/legislatif/agenda.json (scripts/refresh_parlement.py) ;
// délais relevés à la main : data/legislatif/delais.json. Les échéances passées sont écartées à l'affichage, à l'heure de Paris.
(function(){
  'use strict';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const dateFr = s => { const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s||''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'; };
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"'");
  const $ = id => document.getElementById(id);
  const CHAMBRES = {AN:'Assemblée nationale', SN:'Sénat'};
  const ORDRE = {SN:'https://www.senat.fr/ordre-du-jour/ordre-du-jour.html', AN:'https://www.assemblee-nationale.fr/dyn/agendas-parlementaires'};
  const TYPES = {commission:'Amendements en commission', seance:'Amendements en séance publique'};
  // heure de Paris au format AAAA-MM-JJTHH:MM, comparable aux dates du fichier
  const maintenant = (d=new Date()) => new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Paris', dateStyle:'short', timeStyle:'short'}).format(d).replace(' ', 'T');
  const jour = s => new Date(s.slice(0,10)+'T12:00:00Z').toLocaleDateString('fr-FR', {timeZone:'UTC', weekday:'long', day:'numeric', month:'long'});
  const heure = s => s.length>10 ? ` à ${+s.slice(11,13)} h${s.slice(14,16)==='00' ? '' : ' '+s.slice(14,16)}` : '';
  const ecart = (a, b) => Math.round((Date.parse(b.slice(0,10)) - Date.parse(a.slice(0,10))) / 864e5);
  let D=null, ROOT=null, onData=null, ECHEC=false, T=maintenant();

  function squelette(el){
    el.insertAdjacentHTML('beforeend', `
    <section class="first vi">
      <div class="sec-head"><div><h3>Textes inscrits à l'ordre du jour</h3>
        <p class="hint">Dates d'examen en séance publique et délais limites de dépôt des amendements, à l'heure de Paris. Un délai non publié est signalé comme tel.</p></div></div>
      <div id="agPanne" role="status"></div>
      <div class="glass rtools">
        <label class="rsearch"><span class="sr">Rechercher un texte</span><input id="agQ" type="search" placeholder="Rechercher : logement, justice, commission…" autocomplete="off"></label>
        <select id="agFde" aria-label="Sélection"><option value="">Tous les textes inscrits</option><option value="fde">Textes concernant les Français de l'étranger</option></select>
        <select id="agCh" aria-label="Chambre"><option value="">Les deux chambres</option><option value="AN">Assemblée nationale</option><option value="SN">Sénat</option></select>
        <select id="agDe" aria-label="Délai de dépôt"><option value="">Tous les délais</option><option value="commission">Dépôt ouvert en commission</option><option value="seance">Dépôt ouvert en séance</option><option value="inconnu">Délai non publié</option></select>
        <select id="agTri" aria-label="Tri"><option value="delai">Délai le plus proche</option><option value="date">Examen le plus proche</option></select>
        <button type="button" class="lnk" id="agIcs">Ajouter ces dates à mon calendrier (.ics)</button>
      </div>
      <div class="vi-resume" id="agRes" aria-live="polite"></div>
      <div class="vi-list" id="agList"></div>
      <p class="hint" id="agSrc"></p>
      <div class="glass notes vi-notes"><ul>
        <li>À l'Assemblée nationale, le règlement fixe la règle générale : les amendements se déposent au plus tard le troisième jour ouvrable précédant le début de l'examen, à 17 h, sauf décision contraire de la Conférence des présidents (article 99 pour la séance, article 86 pour les commissions). Les données ouvertes de l'Assemblée n'indiquent pas le délai retenu pour chaque texte : la date précise se vérifie sur le dossier législatif.</li>
        <li>Au Sénat, les délais viennent de la base Ameli et de l'ordre du jour officiel, relevé par l'éditeur. La Conférence des présidents peut les modifier à tout moment.</li>
        <li>Les conclusions d'une commission mixte paritaire ne peuvent être amendées qu'avec l'accord du Gouvernement (article 45 de la Constitution). Aucun délai n'est alors affiché.</li>
        <li>Un texte est signalé comme concernant les Français de l'étranger si son titre les vise ou si un amendement déjà déposé les mentionne. Un texte non signalé peut aussi les concerner.</li>
        <li>Seul l'ordre du jour publié par chaque assemblée fait foi.</li>
      </ul></div>
    </section>`);
    ['agFde','agCh','agDe','agTri'].forEach(id => $(id).addEventListener('change', rendre));
    let t=0; $('agQ').addEventListener('input', () => { clearTimeout(t); t=setTimeout(rendre, 120); });
    $('agIcs').addEventListener('click', () => telecharger(selection(), 'agenda-legislatif'));
    $('agList').addEventListener('click', e => { const b=e.target.closest('[data-ics]'); if(b){ const x=D.agenda.find(a => a.id===b.dataset.ics); if(x) telecharger([x], x.id); } });
  }

  const ouverts = x => x.delais.filter(d => d.limite>=T).sort((a,b) => a.limite.localeCompare(b.limite));
  const aVenir = x => x.dates.filter(d => d.date>=T.slice(0,10));
  const actifs = () => D.agenda.filter(x => aVenir(x).length);

  function selection(){
    const mots=norm($('agQ').value.trim()).split(/\s+/).filter(Boolean), ch=$('agCh').value, de=$('agDe').value, fde=$('agFde').value;
    const L=actifs().filter(x => (!ch || x.ch===ch) && (!fde || x.fde) && (!de || (de==='inconnu' ? !x.delais.length && !x.cmp : ouverts(x).some(d => d.type===de)))
      && (!mots.length || (t => mots.every(m => t.includes(m)))(norm([x.titre, x.commission, x.lecture, CHAMBRES[x.ch]].join(' ')))));
    const examen = x => aVenir(x)[0].date, delai = x => (ouverts(x)[0]||{limite:'9999'}).limite;
    return L.sort((a,b) => $('agTri').value==='date' ? examen(a).localeCompare(examen(b)) : delai(a).localeCompare(delai(b)) || examen(a).localeCompare(examen(b)));
  }

  function reste(l){ const n=ecart(T, l); return n<=0 ? "aujourd'hui" : n===1 ? 'demain' : `dans ${n} jours`; }
  const origine = d => d.origine==='ameli' ? 'base Ameli du Sénat' : d.origine==='odj' ? `ordre du jour du Sénat, relevé le ${dateFr(d.releve_le)}` : "données ouvertes de l'Assemblée";

  function delais(x){
    if(x.cmp) return '<p class="ag-delai ag-neutre">Conclusions de commission mixte paritaire : pas de délai de dépôt ouvert aux parlementaires.</p>';
    if(!x.delais.length) return `<p class="ag-delai ag-neutre">Délai de dépôt non publié. ${x.ch==='AN' ? 'À défaut de décision particulière, la règle générale du règlement de l\'Assemblée s\'applique.' : ''} <a href="${ORDRE[x.ch]}" target="_blank" rel="noopener">Consulter l'ordre du jour officiel</a></p>`;
    return x.delais.slice().sort((a,b) => a.limite.localeCompare(b.limite)).map(d => { const o=d.limite>=T, n=ecart(T, d.limite);
      return `<p class="ag-delai ${!o ? 'ag-clos' : n<=3 ? 'ag-proche' : 'ag-ouvert'}"><b>${TYPES[d.type]}</b> ${o ? `jusqu'au ${jour(d.limite)}${heure(d.limite)} (${reste(d.limite)})` : `dépôt clos depuis le ${dateFr(d.limite)}${heure(d.limite)}`} <small>Source : ${esc(origine(d))}</small></p>`; }).join('');
  }

  function rendre(){
    if(!D){ $('agList').innerHTML=`<div class="vi-empty">${ECHEC ? "L'agenda n'a pas pu être chargé. Rechargez la page." : 'Chargement…'}</div>`; return; }
    T=maintenant();
    const L=selection(), n=L.filter(x => ouverts(x).length).length, s=k => k>1?'s':'';
    $('agRes').innerHTML = `<b>${L.length}</b> texte${s(L.length)}, dont ${n} avec un délai de dépôt encore ouvert.`;
    $('agIcs').hidden = !L.length;
    $('agList').innerHTML = !L.length ? `<div class="vi-empty">${$('agFde').value && !actifs().some(x => x.fde) ? "Aucun texte actuellement inscrit ne vise les Français de l'étranger par son titre ou par un amendement déjà déposé." : 'Aucun texte ne correspond à ces critères.'}</div>` : L.map(x => { const A=aVenir(x);
      return `<article class="glass vi-item">
        <div class="vi-meta"><span class="vi-date">${A.length>1 && A[A.length-1].date!==A[0].date ? `Du ${dateFr(A[0].date)} au ${dateFr(A[A.length-1].date)}` : dateFr(A[0].date)}</span><span class="vi-pill">${CHAMBRES[x.ch]}</span><span class="vi-pill vi-pill-l">${esc(x.lecture||x.nature)}</span>${x.fde ? '<span class="vi-pill ag-fde">Français de l\'étranger</span>' : ''}</div>
        <h4><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.titre)}</a></h4>
        <div class="vi-sub">${[x.commission ? `Commission : ${esc(x.commission)}` : '', A.some(d => d.eventuel) ? `examen éventuel le ${A.filter(d => d.eventuel).map(d => dateFr(d.date)).join(', le ')}` : '', esc(x.note)].filter(Boolean).join(' · ')}</div>
        ${delais(x)}
        ${x.fde ? `<p class="vi-resume-doc">${esc(x.fde)}</p>` : ''}
        <div class="ag-actions"><button type="button" class="lnk" data-ics="${esc(x.id)}">Ajouter à mon calendrier</button></div>
      </article>`; }).join('');
  }

  function remplir(){
    if(D){
      const S=D.sources||{}, noms={senat:'Sénat', an:'Assemblée nationale'};
      $('agPanne').innerHTML = Object.keys(noms).filter(c => S[c] && S[c].statut==='erreur').map(c => `<div class="vi-resume"><span class="vi-err">${noms[c]} : la dernière collecte a échoué.</span> ${S[c].derniere_verification ? `L'agenda affiché date du ${dateFr(S[c].derniere_verification)}.` : `Aucun texte de cette chambre n'a encore pu être lu. <a href="${ORDRE[c==='an'?'AN':'SN']}" target="_blank" rel="noopener">Consulter l'agenda officiel</a>`}</div>`).join('');
      const lus=Object.keys(noms).filter(c => S[c] && S[c].derniere_verification).map(c => `${noms[c]}, lu le ${dateFr(S[c].derniere_verification)}`);
      $('agSrc').innerHTML = `Sources : données ouvertes des assemblées${lus.length ? ` (${lus.join(' ; ')})` : ''} et <a href="${ORDRE.SN}" target="_blank" rel="noopener">ordre du jour du Sénat</a>.`;
    }
    rendre();
  }

  // ---------- Calendrier (format iCalendar, RFC 5545) ----------
  // instant UTC d'une heure de Paris : essai, puis correction par l'écart constaté
  function utc(local){ const v=Date.parse(local+':00Z'), lu=Date.parse(maintenant(new Date(v))+':00Z'); return new Date(v-(lu-v)); }
  const horo = d => d.toISOString().replace(/[-:]|\.\d{3}/g,'');
  const ech = s => String(s||'').replace(/\\/g,'\\\\').replace(/([;,])/g,'\\$1').replace(/\r?\n/g,'\\n');
  // une ligne ne dépasse pas 75 octets ; la suite commence par une espace
  function plier(l){ const E=new TextEncoder(), R=[]; let c='', n=0; for(const x of l){ const k=E.encode(x).length; if(n+k>74){ R.push(c); c=' '; n=1; } c+=x; n+=k; } R.push(c); return R.join('\r\n'); }
  function ics(L, quand=new Date()){
    const t=maintenant(quand), o=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Observatoire FDE//Agenda legislatif//FR','CALSCALE:GREGORIAN','X-WR-CALNAME:Agenda législatif FDE'];
    const evt=(uid, lignes, titre, x, desc, alarme) => o.push('BEGIN:VEVENT', `UID:${uid}@observatoirefde.github.io`, `DTSTAMP:${horo(quand)}`, ...lignes, `SUMMARY:${ech(titre)}`, `DESCRIPTION:${ech(desc)}`, `URL:${x.url}`, ...(alarme ? ['BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-P1D',`DESCRIPTION:${ech(titre)}`,'END:VALARM'] : []), 'END:VEVENT');
    L.forEach(x => {
      x.delais.filter(d => d.limite>=t).forEach(d => { const fin=utc(d.limite), debut=new Date(fin-36e5);
        evt(`${x.id}-${d.type}`, [`DTSTART:${horo(debut)}`, `DTEND:${horo(fin)}`], `Fin du dépôt des amendements (${d.type==='seance'?'séance':'commission'}), ${CHAMBRES[x.ch]} : ${x.titre}`, x, `Délai limite : ${dateFr(d.limite)}${heure(d.limite)}, heure de Paris. Source : ${origine(d)}. ${x.url}`, true); });
      x.dates.filter(d => d.date>=t.slice(0,10)).forEach(d => { const s=new Date(Date.parse(d.date)+864e5).toISOString().slice(0,10);
        evt(`${x.id}-${d.date}`, [`DTSTART;VALUE=DATE:${d.date.replace(/-/g,'')}`, `DTEND;VALUE=DATE:${s.replace(/-/g,'')}`], `${d.eventuel?'Examen éventuel':'Examen'}, ${CHAMBRES[x.ch]} : ${x.titre}`, x, `${x.lecture||''}. ${x.url}`, false); });
    });
    return [...o,'END:VCALENDAR'].map(plier).join('\r\n')+'\r\n';
  }
  function telecharger(L, nom){
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([ics(L)], {type:'text/calendar;charset=utf-8'}));
    a.download=nom+'.ics'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function kpis(){
    if(!D) return [];
    const A=actifs(), o=A.flatMap(ouverts).map(d => d.limite).sort();
    return [[String(A.length), "textes inscrits à l'ordre du jour"], [String(A.filter(x => ouverts(x).length).length), 'avec un délai de dépôt ouvert'],
      ...(o.length ? [[dateFr(o[0]).slice(0,5), `prochain délai${heure(o[0])}`]] : []), [String(A.filter(x => x.fde).length), "signalés pour les Français de l'étranger"]];
  }

  window.AGENDA = { kpis, ics, utc, maintenant, render(el, cb){
    if(cb) onData=cb;
    if(ROOT===el && D){ rendre(); return; }
    if(ROOT!==el){ ROOT=el; squelette(el); }
    ECHEC=false; remplir();
    fetch('./data/legislatif/agenda.json', {cache:'no-cache'}).then(r => { if(!r.ok) throw 0; return r.json(); }).then(j => { D=j; remplir(); if(onData) onData(); }).catch(() => { ECHEC=!D; remplir(); });
  } };
})();
