// Créneaux de la collecte Instagram, à l'heure de Paris : « matin » de 8 h à 19 h,
// « soir » de 19 h à 8 h le lendemain. GitHub lance parfois les tâches planifiées avec
// plusieurs heures de retard : toute heure appartient donc à un créneau, et un seul
// passage est collecté par créneau (deux par jour au maximum, pour ne pas alerter Meta).
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

const PARIS = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23'});

// Exemple : « 2026-12-22 soir ». Avant 8 h, le créneau est celui du soir de la veille.
export function creneau(date){
  const p = Object.fromEntries(PARIS.formatToParts(date).map(x=>[x.type, x.value]));
  const h = +p.hour, jour = new Date(Date.UTC(+p.year, +p.month-1, +p.day - (h<8 ? 1 : 0)));
  return jour.toISOString().slice(0, 10)+' '+(h>=8 && h<19 ? 'matin' : 'soir');
}

// Collecte à faire si le dernier passage enregistré (journal, le plus récent en tête) relève d'un autre créneau
export function aCollecter(etat, maintenant){
  const d = etat?.journal?.[0]?.date;
  return !d || creneau(new Date(d)) !== creneau(maintenant);
}

if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  const f = new URL('../data/veille/instagram/etat.json', import.meta.url);
  const etat = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
  const maintenant = new Date(), manuel = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
  const oui = manuel || aCollecter(etat, maintenant);
  console.log(`Créneau : ${creneau(maintenant)}. `+(manuel ? 'Lancement manuel : collecte.' : oui ? 'Collecte.' : 'Déjà collecté.'));
  if(process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `collecte=${+oui}\nrecap=${+oui}\n`);
}
