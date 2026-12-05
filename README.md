# Ești uman?

Verificare umană fără CAPTCHA clasic. Repo-ul are trei părți:

- **Serviciul de verificare** (`server/`, `web/`, `shared/`): ține sesiunile, rulează probele și dă verdictul. Tot ce contează se hotărăște pe server.
- **Două probe**: codul prin vibrații (`haptic`) și Ecou (`ecou`).
- **Un site de test** (`demo-site/`): alt server, cu API-ul lui, care folosește serviciul așa cum l-ar folosi orice site.

## Pornire

Ai nevoie de Node 22 sau mai nou.

```bash
npm install
npm run dev     # serviciul de verificare: http://localhost:3000
npm run site    # în alt terminal, site-ul de test: http://localhost:4000
npm test
```

Ca să vezi tot drumul:

1. Deschide `http://localhost:3000/device/?debug` într-o fereastră. E „dispozitivul” și își arată codul.
2. Deschide `http://localhost:3000`, tastează codul la „Dispozitiv” și apasă „Leagă”.
3. Pornește proba haptică. Codul apare doar în fereastra dispozitivului (din cauza `?debug`); tastează-l în pagină.
4. Deschide `http://localhost:4000`, scrie un mesaj și urmează verificarea. Site-ul publică doar dacă verdictul e „Pare om”.

### Pornire cu analiza Ecou

Cu Python 3.12 instalat, creează mediul virtual în `server/ecou_analysis/.venv` și instalează dependențele. Pe macOS și Linux, comenzile sunt

```bash
python3.12 -m venv server/ecou_analysis/.venv
server/ecou_analysis/.venv/bin/python -m pip install -r server/ecou_analysis/requirements.txt
```

Pe Windows, poți crea mediul cu `py -3.12 -m venv server/ecou_analysis/.venv` și instala dependențele cu `server\ecou_analysis\.venv\Scripts\python.exe -m pip install -r server/ecou_analysis/requirements.txt`.

`npm run dev` și `npm start` folosesc automat acest mediu virtual. Poți alege alt executabil prin `ECOU_PYTHON`. În lipsa mediului local, serverul caută `python` pe Windows sau `python3` pe macOS și Linux.

Deschide `http://localhost:3000/ecou/` și desenează forma de două ori. Sesiunea și analiza se salvează în `data/ecou/`. Verdictul fără referință rămâne „Neclar”, chiar când analiza produce metrici. Pentru o referință validată, setează `ECOU_REFERENCE` la calea fișierului privat.

### Demo Ecou cu agentul Claude

Agentul deschide proba Ecou într-o fereastră vizibilă și marchează comenzile cu chenare colorate. Tu apeși „Pornește proba” și desenezi forma de două ori. Claude citește rezultatul afișat și îl rezumă în română.

Instalează dependențele demo-ului în mediul lui virtual, din directorul proiectului.

```bash
python3.12 -m venv browser_demo/.venv
browser_demo/.venv/bin/python -m pip install -r browser_demo/requirements.txt
browser_demo/.venv/bin/python -m playwright install chromium
```

Adaugă în `.env` cheia ta API Anthropic (`ANTHROPIC_API_KEY=...`). Implicit, demo-ul folosește `claude-sonnet-5-5`. Poți seta `CLAUDE_MODEL` dacă ai nevoie de alt model Claude. [Chei API Anthropic](https://platform.claude.com/settings/keys)

Pornește aplicația cu `npm run dev`, apoi rulează demo-ul în alt terminal.

```bash
browser_demo/.venv/bin/python -m browser_demo.claude_demo
```

Dacă aplicația rulează pe alt port, adaugă `--port 3002` sau portul afișat de server. Pentru un Chrome deja instalat, adaugă `--chrome` urmat de calea către executabil. Cu `--smoke` poți verifica navigarea până la Ecou fără apeluri la Claude.

## Ce e gata și ce urmează

| Parte | Stare |
|---|---|
| Sesiuni, încercări, termen-limită, verdictul sesiunii | Gata, cu teste |
| Canalul către dispozitiv și legarea prin cod | Gata, cu teste |
| Token pentru site-uri și `siteverify` | Gata, cu teste |
| Proba haptică pe server | Schelet: generează codul, îl trimite dispozitivului întreg, compară răspunsul |
| Proba haptică în pagină și pe dispozitiv | Schelet: un câmp pentru cod; dispozitivul nu vibrează încă |
| Ecou pe server | Validează traseele, apelează Python și salvează analiza privat |
| Ecou în pagină | Capturează două desene pe nevăzute și trimite automat datele |

## Structură

```
server/
  index.js          pornește serviciul
  app.js            leagă toate părțile (folosit și de teste)
  config.js         setări și variabile de mediu
  routes.js         API-ul HTTP
  runner.js         regulile comune ale probelor
  sessions.js       sesiunile, în memorie
  devices.js        canalul în timp real: pagini și dispozitive
  tokens.js         tokenurile pentru site-uri
  store.js          scrierea în data/
  analyze-ecou.js    puntea dintre Node și Python
  ecou_analysis/   motorul Python și testele lui
  probes/
    index.js        lista probelor și contractul lor
    haptic.js
    ecou.js
web/
  index.html        pagina principală: probe, dispozitiv, verdict
  haptic/  ecou/    paginile probelor
  device/           pagina de dispozitiv (telefon)
  js/api.js         legătura cu serverul
  js/probe.js       partea comună a paginilor de probă
  js/ui.js          ajutoare de interfață
  css/base.css      stilul comun
shared/             cod folosit și de server, și de pagini (servit la /shared/)
demo-site/          site-ul de test: server.js și public/
test/               testele serviciului și ale site-ului de test
data/               ce salvează probele; nu intră în git
```

## Cum scrii o probă

O probă are două jumătăți cu același `id`.

**Pe server**, un fișier în `server/probes/`, trecut în `server/probes/index.js`. Contractul complet e descris acolo. Pe scurt:

```js
export default {
  id: 'ecou', title: 'Ecou', description: '…',
  needsDevice: false, maxAttempts: 5, ttlMs: 180_000,

  start(ctx) {
    ctx.secret.answer = …;        // rămâne pe server
    return { … };                 // ce are voie să vadă pagina
  },

  submit(ctx, payload) {
    return { result: { verdict: 'human', score: 0.9, details: { … } } };
    // sau { next: { … } } dacă mai urmează un pas
  },
};
```

**În pagină**, un folder `web/<id>/` cu `index.html` și un script:

```js
import { openProbe } from '/js/probe.js';

const probe = await openProbe('ecou');
const { challenge } = await probe.start();
// proba se joacă în probe.stage
const { result, attemptsLeft } = await probe.submit({ … });
probe.showResult(result, attemptsLeft);
```

Regulile pe care le ține serverul comun, indiferent de probă:

- O pornire costă o încercare, chiar dacă proba e abandonată.
- După termenul-limită răspunsul nu mai e primit.
- Un răspuns final închide proba și șterge secretul; al doilea răspuns e refuzat.
- Ce pune proba în `ctx.secret` nu ajunge în niciun răspuns către pagină.
- Verdictul sesiunii se calculează în `shared/verdict.js`. Regula de pornire: un „bot” decide, altfel ajunge un „human”.

## Dispozitivul

Proba haptică trimite codul unui al doilea dispozitiv, pe un canal pe care pagina nu îl vede. Dispozitivul se conectează singur la server și afișează un cod de patru caractere. Omul tastează codul în pagină și așa îl leagă de sesiune. O sesiune nouă din același browser păstrează dispozitivul.

Pagina `web/device/` e un dispozitiv gata făcut pentru telefon. Un helper nativ (de exemplu pentru trackpadul de MacBook) vorbește același protocol, cu `socket.io-client`:

```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  auth: { role: 'device', token: '<cel puțin 32 de caractere aleatoare>', name: 'MacBook' },
});
socket.on('device:state', ({ paired, code }) => console.log(paired ? 'legat' : `cod: ${code}`));
socket.on('probe', ({ probe, type, payload }) => { /* de exemplu haptic / play / { digits } */ });
// socket.emit('device:release') desface legătura
```

`token` e secretul dispozitivului: cu același token, un dispozitiv deconectat revine în aceeași sesiune.

## API

Toate rutele sunt sub `/api`. Erorile au forma `{ error, message }`.

| Rută | Ce face |
|---|---|
| `POST /sessions` | Sesiune nouă. Opțional `{ previous }`, ca să păstreze dispozitivul. |
| `GET /sessions/:sid` | Starea sesiunii: probe, dispozitiv, verdict. |
| `POST /sessions/:sid/device` | `{ code }` leagă dispozitivul care afișează codul. |
| `POST /sessions/:sid/probes/:probe/start` | Pornește proba → `{ challenge, deadline, attemptsLeft }`. |
| `POST /sessions/:sid/probes/:probe/submit` | Trimite răspunsul → `{ done, result }` sau `{ done: false, challenge }`. |
| `POST /sessions/:sid/token` | Un token pentru verdictul sesiunii, o singură dată. Opțional `{ returnUrl }`. |
| `POST /siteverify` | `{ secret, token }` → `{ success, verdict, probes }`. Pentru serverul unui site. |
| `GET /info` | Adresele serviciului în rețeaua locală. |

## Cum folosește un site verificarea

`demo-site/` arată drumul complet:

1. Site-ul trimite omul la `http://<serviciu>/?return=<adresa site-ului>`.
2. Omul trece probele. La „Înapoi la site”, serviciul îl întoarce cu `?token=…`.
3. Pagina site-ului trimite tokenul propriului server.
4. Serverul site-ului cheamă `POST /api/siteverify` cu secretul lui și cu tokenul, apoi hotărăște singur ce face cu verdictul.

Un token e valabil două minute și o singură dată. Serviciul întoarce omul doar la adresele din `RETURN_ORIGINS`.

## Setări

| Variabilă | Implicit | Ce face |
|---|---|---|
| `PORT` | `3000` | Portul serviciului. |
| `HOST` | `0.0.0.0` | Interfața pe care ascultă. Implicit e vizibil în rețeaua locală, ca telefonul să ajungă la `/device/`. |
| `DATA_DIR` | `data/` | Unde se salvează traseele și `results.jsonl`. |
| `SITE_SECRET` | secret de dezvoltare | Secretul comun cu site-urile care cheamă `siteverify`. |
| `RETURN_ORIGINS` | portul 4000 al acestui calculator | Lista de origini la care serviciul are voie să întoarcă omul, separate prin virgulă. |
| `DEVICE_KEY` | nesetată | Dacă e setată, se conectează doar dispozitivele care o știu. Telefonul o primește prin `/device/#key=…`. |
| `SESSION_TTL_MS` | 30 de minute | Cât trăiește o sesiune. |
| `SESSIONS_PER_MINUTE` | `300` | Limita de sesiuni noi pe adresă IP. |
| `SITE_PORT`, `VERIFY_URL`, `VERIFY_PUBLIC_URL` | `4000`, `http://localhost:3000`, aceeași gazdă | Doar pentru site-ul de test. |

## Limite cunoscute

- Fără `DEVICE_KEY`, oricine poate deschide `/device/` și se poate da drept dispozitiv, inclusiv un agent care controlează browserul. Pentru demo setați cheia.
- Sesiunile, dispozitivele și tokenurile stau în memorie. O repornire a serverului le șterge.
- Cu `/device/?debug`, pagina de dispozitiv afișează mesajele primite, deci și codul. E doar pentru dezvoltare.
