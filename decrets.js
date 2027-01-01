// Module « Application des lois » de la Veille institutionnelle, chargé par institutionnel.js.
// Données : data/institutionnel/decrets.json (collecteur/decrets.mjs) ; lois suivies : data/institutionnel/application-lois.json.
(function(){
  'use strict';
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const dateFr = s => { const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s||''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'; };
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"'");
  const $ = id => document.getElementById(id), s = n => n>1 ? 's' : '';
  const ETATS = {pris:['Décret publié','dc-pris'], attente:['Décret attendu','dc-attente'], eventuel:['Décret éventuel','vi-pill-l'], sans_objet:['Sans objet','vi-pill-l']};
  let D=null, PRET=null, onChange=null, Q=[];

  function squelette(el){
    el.innerHTML = `
      <div class="glass rtools">
        <select id="dcSuivi" aria-label="Situation de la loi"><option value="">Toutes les lois suivies</option><option value="attente">Lois avec un décret attendu</option><option value="complet">Lois dont tous les décrets sont publiés</option><option value="sans">Lois sans échéancier publié</option></select>
        <select id="dcPortee" aria-label="Objet de la loi"><option value="">Lois entières et dispositions isolées</option><option value="entiere">Lois consacrées aux Français de l'étranger</option><option value="partielle">Autres lois contenant des dispositions</option></select>
      </div>
      <div class="vi-resume" id="dcRes" aria-live="polite"></div>
      <div class="vi-list" id="dcList"></div>
      <p class="hint" id="dcSrc"></p>`;
    ['dcSuivi','dcPortee'].forEach(id => $(id).addEventListener('change', rendre));
  }

  const textesDe = l => D.textes.filter(t => t.lois.includes(l.id));
  const plein = l => norm([l.titre, l.raison, (l.themes||[]).join(' '), ...l.mesures.flatMap(m => [m.article, m.objet, m.mention]), ...textesDe(l).flatMap(t => [t.titre, t.objet])].join(' '));
  const recherche = q => D ? D.lois.filter(l => !q.length || (t => q.every(m => t.includes(m)))(plein(l))) : [];
  const attend = l => l.mesures.some(m => m.etat==='attente');

  function rendre(){
    if(!D || !$('dcList')) return;
    const e=$('dcSuivi').value, p=$('dcPortee').value;
    const L=recherche(Q).filter(l => (!p || l.portee===p) && (!e || (e==='attente' ? attend(l) : e==='sans' ? !l.total_mesures : l.mesures.length && !attend(l))));
    const M=L.flatMap(l => l.mesures), n=k => M.filter(m => m.etat===k).length;
    $('dcRes').innerHTML = `<b>${L.length}</b> loi${s(L.length)} et ${M.length} mesure${s(M.length)} d'application visant les Français de l'étranger : ${n('pris')} décret${s(n('pris'))} publié${s(n('pris'))}, ${n('attente')} attendu${s(n('attente'))} selon le dernier échéancier.`;
    $('dcList').innerHTML = !L.length ? '<div class="vi-empty">Aucune loi ne correspond à ces critères.</div>' : L.map(l => { const T=textesDe(l);
      return `<article class="glass vi-item">
        <div class="vi-meta"><span class="vi-date">${dateFr(l.date)}</span>${Object.keys(ETATS).map(k => [k, l.mesures.filter(m => m.etat===k).length]).filter(x => x[1]).map(([k,v]) => `<span class="vi-pill ${ETATS[k][1]}">${ETATS[k][0]} : ${v}</span>`).join('') || '<span class="vi-pill vi-pill-l">Aucune mesure suivie</span>'}</div>
        <h4><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.titre)}</a></h4>
        <div class="vi-sub">${esc(l.raison||'')}</div>
        ${l.mesures.length ? `<details class="dc-mesures"><summary>Afficher ${l.mesures.length>1 ? `les ${l.mesures.length} mesures` : 'la mesure'}${l.total_mesures>l.mesures.length ? ` sur les ${l.total_mesures} de la loi` : ''}</summary><ul>${l.mesures.map(m => `<li><span class="vi-pill ${ETATS[m.etat][1]}">${ETATS[m.etat][0]}</span> <b>${esc(m.article)}</b>${m.base ? ` <span class="vi-sub">${esc(m.base)}</span>` : ''}<br>${esc(m.objet)}${m.mention ? `<br>${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.mention)}</a>` : `<span class="vi-sub">${esc(m.mention)}</span>`}` : ''}</li>`).join('')}</ul></details>` : ''}
        ${T.length ? `<details class="dc-mesures"><summary>Afficher ${T.length>1 ? `les ${T.length} textes du Journal officiel` : 'le texte du Journal officiel'} citant cette loi</summary><ul>${T.map(t => `<li>${dateFr(t.date)} · <a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.titre)}</a>${t.objet ? `<br><span class="vi-sub">${esc(t.objet)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
        <p class="vi-resume-doc">${l.total_mesures ? `Échéancier publié par Légifrance${l.echeancier_maj ? `, mis à jour le ${dateFr(l.echeancier_maj)}` : ', sans date de mise à jour'}.`
          : l.date>=`${+D.echeanciers.derniere_annee+1}` ? `Légifrance ne publie pas l'échéancier de cette loi dans ses données ouvertes. ${T.length ? '' : 'Aucun décret la citant et visant les Français de l\'étranger n\'a été repéré au Journal officiel.'}` : 'Aucune mesure d\'application n\'est inscrite dans l\'échéancier de cette loi.'}${l.rapport ? ` <a href="${esc(l.rapport.url)}" target="_blank" rel="noopener">Lire le rapport du Gouvernement sur son application (PDF)</a>` : ''}</p>
      </article>`; }).join('');
  }

  window.DECRETS = {
    render(el, cb){
      onChange = cb || onChange;
      if(PRET) return PRET;
      squelette(el);
      PRET = fetch('./data/institutionnel/decrets.json', {cache:'no-cache'}).then(r => { if(!r.ok) throw 0; return r.json(); }).then(j => {
        D=j; const S=D.sources||{}, panne=['dole','jo'].filter(k => S[k] && S[k].statut==='erreur');
        $('dcSrc').innerHTML = `Sources : <a href="https://echanges.dila.gouv.fr/OPENDATA/DOLE/" target="_blank" rel="noopener">dossiers législatifs de Légifrance</a> et Journal officiel (données ouvertes de la DILA)${S.dole && S.dole.derniere_verification ? `, lus le ${dateFr(S.dole.derniere_verification)}` : ''}. Les échéanciers détaillés s'arrêtent aux lois de ${esc(D.echeanciers.derniere_annee)} : ceux des lois plus récentes sont vides dans ces données. Un décret « attendu » l'était à la date du dernier échéancier ; il a pu paraître depuis.${panne.length ? ' <span class="vi-err">La dernière collecte a échoué : les données précédentes sont affichées.</span>' : ''}`;
        rendre(); if(onChange) onChange();
      }).catch(() => { PRET=null; el.innerHTML='<div class="vi-empty">Le suivi des décrets n\'a pas pu être chargé. Rechargez la page.</div>'; });
      return PRET;
    },
    filtrer(mots){ Q=(mots||[]).map(norm); rendre(); },
    compter(mots){ return recherche((mots||[]).map(norm)).length; }
  };
})();
