# Ești uman?

Verificare umană fără CAPTCHA clasic. Repo-ul are trei părți:

- **Serviciul de verificare** (`server/`, `web/`, `shared/`): ține sesiunile, rulează probele și dă verdictul. Tot ce contează se hotărăște pe server.
- **Trei probe**: codul prin vibrații (`haptic`), Ecou (`ecou`) și verificarea prin lumină (`brightness`).
- **Un site de test** (`demo-site/`): alt server, cu API-ul lui, care folosește serviciul așa cum l-ar folosi orice site.

## Pornire

Serviciul, site-ul de test și testele sunt scrise în Python (aiohttp, python-socketio). Paginile din `web/` și `shared/` sunt JavaScript, fiindcă rulează în browser. Helperul de trackpad e în Swift, cu un curier în Node; helperul de luminozitate e în Node.

Ai nevoie de Python 3.9 sau mai nou și de Node 22 sau mai nou. Comenzile npm pornesc Python-ul din `.venv` (`scripts/python.js`), la fel pe macOS, Linux și Windows; helperele de trackpad și de luminozitate rulează în Node.

```bash
npm install     # o dată
npm run setup   # o dată: mediul Python din .venv, cu tot ce e în requirements.txt
npm run dev     # serviciul de verificare, http://localhost:3000, împreună cu helperul de luminozitate
npm run site    # în alt terminal, site-ul de test: http://localhost:4000
npm test
```

`npm run dev` deschide singur pagina în browser; `NO_OPEN=1 npm run dev` nu o mai deschide. Doar serviciul, repornit singur când se schimbă codul din `server/`: `npm run dev:server`. Doar serviciul, fără repornire: `npm start`.

Fără npm, aceleași comenzi (pe Windows, `.venv\Scripts\python` în loc de `.venv/bin/python`):

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m server --watch
.venv/bin/python demo-site/server.py
.venv/bin/python -m pytest
```

Ca să vezi tot drumul:

1. Deschide `http://localhost:3000/device/?debug#key=<cheia de înscriere>` într-o fereastră. E „dispozitivul” și își arată codul. Cheia de înscriere apare în terminalul serverului; e nevoie de ea o singură dată pe browser (vezi [Securitate](#securitate)).
2. Deschide `http://localhost:3000`, tastează codul la „Dispozitiv” și apasă „Leagă”.
3. În fereastra dispozitivului apasă „Pregătește vibrațiile”. În pagina principală dispozitivul apare „pregătit”.
4. Pornește proba haptică. La fiecare cifră, fereastra dispozitivului scrie câte vibrații are (doar din cauza `?debug`). Așteaptă 3 secunde, apoi apasă cifra în pagină. Un răspuns corect dat mai repede decât ar fi durat vibrația primește „Pare automat”.
5. Deschide `http://localhost:4000`, scrie un mesaj și urmează verificarea. Site-ul publică doar dacă verdictul e „Pare om”.

Pentru vibrații adevărate, vezi [Proba haptică](#proba-haptică).

### Pornire cu analiza Ecou

Motorul de analiză (`server/ecou_analysis`) rulează cu același Python ca serverul, din `.venv`, deci nu e nimic de instalat separat: NumPy și SciPy sunt în `requirements.txt`. Dacă motorul are un mediu al lui în `server/ecou_analysis/.venv`, serverul îl folosește pe acela. Ca să-l rulezi cu alt interpretor, setează `ECOU_PYTHON` la calea lui înainte de a porni serverul.

Deschide `http://localhost:3000/ecou/`. Proba cere două figuri diferite, fiecare desenată de două ori (întâi liber, apoi din memorie), fiecare figură din alt punct de pornire: patru desene. Sesiunea, verificările și analiza se salvează în `data/ecou/`; `challenge.rounds` spune ce s-a cerut, iar desenele 1–2 și 3–4 sunt cele două runde. Motorul Python primește câte o rundă, în forma de dinainte (`challenge.shape` și două desene), iar rezultatele lui stau în `analyses`. Pentru o referință validată a motorului Python, setează `ECOU_REFERENCE` la calea fișierului privat.

Ce înregistrează pagina e descris la începutul fișierului `web/ecou/capture.js`.

#### Verdictul Ecou

Verdictul îl dă `server/ecou_verdict.py`, pe toate cele patru desene la un loc, din ce a înregistrat pagina, și merge și fără motorul de analiză. Nu întreabă dacă desenul e imperfect, fiindcă un program își poate adăuga greșeli. Întreabă dacă greșelile arată ca ale unei mâini și dacă semnalele se potrivesc între ele. Fiecare verificare spune „firesc”, „indiciu de program” sau „nu se poate spune”; ce lipsește (apăsare, drumul cursorului la deget) nu e pedepsit.

- **Imposibilități**, care dau singure „Pare automat”: evenimente create de un script, browser condus de un program, deget pe un calculator fără ecran tactil, desene mai lungi decât a trecut pe ceasul serverului, un desen văzut deja în altă sesiune (`server/ecou_replay.py` îl recunoaște și mutat, mărit, rotit sau întors în oglindă; memoria ține cât merge serverul), două desene cu aceleași momente de timp, chiar la figuri diferite.
- **Perechea**, la fiecare figură: desenul repetat nu e copia primului, nici ca formă, nici ca ritm. Dacă nu prea seamănă, nu se spune nimic: sunt oameni care repetă prost.
- **Toate desenele**: pornesc din punctele alese de server, pauzele și duratele nu se repetă la fel de patru ori, iar dispozitivul are același ritm în toate.
- **Mișcarea**: viteza variază, desenul pornește și se oprește lin, mâna încetinește la colțuri, linia nu tremură ca un zgomot adăugat, nicio porțiune nu e trasă cu rigla.
- **Figura** (`server/ecou_ideal.py`): cât de departe e fiecare desen de cercul, inima sau steaua „din manual”, oricum ar fi rotit, mărit sau întors. O mână nu nimerește figura ideală; un program care o calculează, da. Desenele reale măsurate stau la cel puțin 0,06 (cerc) și 0,10 (inimă, stea) din mărimea figurii; sub 0,04, respectiv 0,08, desenul e prea exact. Se judecă și media pe toate desenele: unul reușit i se poate întâmpla oricui, patru la rând nu. Prinde doar figura din manual: un program care desenează intenționat strâmb trece de verificarea asta.
- **Figura cerută** (tot `server/ecou_ideal.py`): desenul trebuie să fie cercul, inima sau steaua cerută, nu o linie, o mâzgăleală sau altă figură. Aici linia e urmărită de la un capăt la altul, în ordine, și comparată cu fiecare dintre cele trei figuri, pornite din orice punct, în orice sens, oricât de turtite, închise complet sau nu. Figura cerută trebuie să fie cea cu care desenul seamănă cel mai bine, cu un avans de cel puțin 1,15 față de celelalte (desenele reale au cel puțin 1,27; altceva decât s-a cerut, sub 1,1), și să aibă colțurile ei: niciunul la cerc, cel puțin unul la inimă, cel puțin trei la stea. Un desen care nu e figura cerută nu e semn de program, dar proba nu e trecută: verdictul rămâne `unclear`, iar omul află că „cel puțin un desen nu seamănă cu figura cerută”. E îngăduitoare cu figurile apropiate: un pătrat cu colțuri rotunjite trece drept cerc.
- **Obiceiurile**: timp de reacție (mai lung la o figură nouă decât la repetare), drumul cursorului până la punct, clipa de răgaz dintre apăsare și pornire.
- **Dispozitivul**: punctele sosesc în ritmul unui dispozitiv real, ajung în pagină după ce s-au întâmplat, apar doar când cursorul se mișcă, iar datele de mouse sunt ale unui mouse.

Indiciile de program se adună: de la trei puncte în sus verdictul e „Pare automat”. Aceeași verificare picată la mai multe desene se numără o dată, ca o ciudățenie a dispozitivului să nu ajungă singură acolo. Picată la un singur desen din patru e doar un indiciu slab: un program greșește la fel de fiecare dată, o mână nu. „Pare om” cere o înregistrare completă, cel mult un indiciu slab și cel puțin 60% din verificări trecute. Restul e „Neclar”. Motorul Python, când are o referință validată, poate doar să retragă un „Pare om”.

Pragurile vin din opt sesiuni reale făcute de o singură persoană pe un trackpad de MacBook și din imitatorii din `test/test_ecou_verdict.py`. Pe deget, creion și mouse obișnuit nu au fost încă măsurate: strânge desene cu `ECOU_COLLECT=1` și verifică-le. Un program care cunoaște toate regulile și le respectă pe toate trece; verificările ridică prețul, nu îl fac infinit.

Lista verificărilor („Radiografie”) și scorurile ajung doar la o pagină deschisă de pe același calculator cu serverul; celelalte primesc numai verdictul.

Pentru strâns date etichetate, pornește serverul cu `ECOU_COLLECT=1` și deschide `http://localhost:3000/ecou/?kind=human&participant=p07&device=trackpad`. Fără `ECOU_COLLECT=1`, `kind` și `participant` din adresă sunt ignorate.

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
| Dispozitive înscrise, cu cheie proprie, și cifre criptate până la dispozitiv | Gata, cu teste de atac (`test/test_security.py`) |
| Token pentru site-uri și `siteverify` | Gata, cu teste |
| Proba haptică pe server | Gata, cu teste: cifră cu cifră, fereastră fixă, verdict doar la final |
| Proba haptică în pagină și pe telefon | Gata: tastele 1–5 și bara de timp; telefonul Android vibrează din Chrome |
| Helperul de trackpad (MacBook) | Gata: `npm run trackpad` |
| Aplicația helper pentru Mac (fără terminal) | Gata: `npm run app` o construiește, pagina o dă la descărcare. Nesemnată cu cont Apple: prima deschidere trebuie permisă din Configurări sistem |
| Proba de luminozitate pe server | Gata, cu teste (`test/test_brightness.py`): numărul pleacă doar spre helper, răspunsul se primește abia după intervalul de observare și doar cu redarea confirmată |
| Helperul de luminozitate (macOS, Windows, Linux) | Gata: `npm run dev` îl pornește și îl leagă singur de pagina locală; vezi `helpers/brightness/README.md` |
| Ecou pe server | Validează traseele și dă verdictul om / automat din verificările de mai sus, cu teste pe desene reale și pe imitatori; apelează motorul de analiză și salvează totul privat. De măsurat pe deget, creion și mouse |
| Ecou în pagină | Capturează patru desene pe nevăzute (două figuri, fiecare de două ori), cu mouse, trackpad (ținut apăsat sau clic–clic), deget sau creion, și trimite automat datele |

## Structură

```
server/             serviciul de verificare (Python)
  __main__.py       pornește serviciul: python -m server
  app.py            leagă toate părțile (folosit și de teste)
  config.py         setări și variabile de mediu
  routes.py         API-ul HTTP
  runner.py         regulile comune ale probelor
  sessions.py       sesiunile, în memorie
  devices.py        canalul în timp real: pagini și dispozitive
  channel.py        salutul și criptarea către dispozitiv
  enrollment.py     dispozitivele înscrise și cheia de înscriere
  tokens.py         tokenurile pentru site-uri
  store.py          scrierea în data/
  qr.py             codul QR al paginii de dispozitiv
  shared.py         valorile comune cu paginile (aceleași ca în shared/*.js)
  analyze_ecou.py   pornește motorul de analiză într-un proces separat
  ecou_replay.py    memoria desenelor: recunoaște un desen trimis din nou
  ecou_verdict.py   verdictul Ecou: verificările și regula de decizie
  ecou_ideal.py     desenul față de figura ideală: cât de exact e și dacă e figura cerută
  ecou_analysis/    motorul de analiză și testele lui
  probes/
    __init__.py     lista probelor și contractul lor
    haptic.py
    ecou.py
    brightness.py
web/
  index.html        pagina principală: probe, dispozitiv, verdict
  haptic/  ecou/  brightness/   paginile probelor
  device/           pagina de dispozitiv (telefon)
  js/api.js         legătura cu serverul
  js/probe.js       partea comună a paginilor de probă
  js/ui.js          ajutoare de interfață
  css/base.css      stilul comun
  vendor/           clientul socket.io al paginilor
shared/             cod al paginilor și al helperului (servit la /shared/); serverul are aceleași valori în server/shared.py
  haptic.js         timpii și tiparul vibrațiilor (telefon, trackpad)
  brightness.js     timpii probei de luminozitate (pagină, helper)
  local-helper.js   portul pe care pagina găsește helperul de trackpad de pe același Mac
  device-channel.js protocolul criptat al dispozitivului (pagina de telefon, helper)
helpers/trackpad/   helperul care vibrează trackpadul MacBook-ului (trackpad.js, player.swift)
  app/              același helper ca aplicație de Mac, din bara de meniu: `npm run app`
helpers/brightness/ helperul care scade luminozitatea ecranului (Node): `npm run dev` îl pornește
scripts/
  python.js         pornește Python-ul din .venv pentru comenzile npm (și pe Windows)
  dev-with-brightness.js   `npm run dev`: serviciul și helperul de luminozitate, împreună
demo-site/          site-ul de test: server.py și public/
test/               testele serviciului, ale helperului și ale site-ului de test (pytest)
requirements.txt    pachetele Python
data/               ce salvează probele; nu intră în git
```

## Cum scrii o probă

O probă are două jumătăți cu același `id`.

**Pe server**, un fișier în `server/probes/`, trecut în `server/probes/__init__.py`. Contractul complet e descris acolo. Pe scurt:

```python
class EcouProbe:
    id, title, description = 'ecou', 'Ecou', '…'
    needs_device, max_attempts, ttl_ms = False, 5, 180_000

    def start(self, ctx):
        ctx.secret['answer'] = …       # rămâne pe server
        return {…}                     # ce are voie să vadă pagina

    def submit(self, ctx, payload):    # poate fi și async
        return {'result': {'verdict': 'human', 'score': 0.9, 'details': {…}}}
        # sau {'next': {…}} dacă mai urmează un pas


probe = EcouProbe()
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
- Verdictul sesiunii se calculează în `server/shared.py` (`combine_verdicts`). Regula de pornire: un „bot” decide, altfel ajunge un „human”.

## Dispozitivul

Proba haptică trimite codul unui al doilea dispozitiv, pe un canal pe care pagina nu îl vede. Pe un Mac, panoul „Dispozitiv” din pagina principală (și din pagina probei) dă de ales între „Pe acest laptop” (trackpadul) și „Pe alt dispozitiv” (telefonul). Dispozitivul se leagă de sesiune în unul din trei feluri:

- **Pe acest laptop.** Un clic pe „Folosește trackpadul”. Pagina cere un token de legare și îl dă helperului de trackpad pornit pe același Mac, care ascultă doar pe `127.0.0.1` (`shared/local-helper.js`). Helperul îl duce serverului pe canalul lui, ca telefonul care scanează QR-ul. Butonul se aprinde singur când helperul e pornit. Cine nu are helperul îl ia de acolo, cu „Descarcă helperul (Mac)”: o aplicație mică, fără terminal (vezi [Aplicația helper](#aplicația-helper-fără-terminal)).
- **QR.** Pagina principală și pagina probei haptice arată un cod QR cu un link de legare, `/device/#pair=<token>`. Telefonul care îl deschide se leagă singur. Tokenul merge o singură dată, expiră în 10 minute și pagina îl reînnoiește cât timp QR-ul e pe ecran.
- **Cod.** Dispozitivul afișează un cod de patru caractere, iar omul îl tastează în pagină. Helperul de trackpad se leagă așa; linkul pe care îl afișează (`/haptic/#code=ABCD`) doar tastează codul în locul omului.

O sesiune nouă din același browser păstrează dispozitivul. „Leagă alt dispozitiv” din pagină îl eliberează.

Pagina `web/device/` e un dispozitiv gata făcut pentru telefon. Helperul de trackpad (`helpers/trackpad/`) vorbește același protocol, cu `socket.io-client`. Partea de dispozitiv a protocolului e în `shared/device-channel.js` (aceeași, în Python, pentru teste: `test/device_channel.py`):

```js
import { io } from 'socket.io-client';
import { VERSION, answerChallenge, generateDeviceKey, publicKeyOf } from './shared/device-channel.js';

const keys = await generateDeviceKey(); // perechea de chei a dispozitivului; se păstrează între porniri
let channel = null;

const socket = io('http://127.0.0.1:3000', {
  auth: { role: 'device', v: VERSION, publicKey: await publicKeyOf(keys), name: 'MacBook' },
  // haptics: false = nu poate vibra deloc (așa se anunță un iPhone)
});
// serverul cere dovada cheii private; la prima conectare, și cheia de înscriere
socket.on('device:challenge', async (challenge, ack) => {
  channel = await answerChallenge(keys, challenge, process.env.DEVICE_KEY);
  ack(channel.reply);
});
socket.on('device:refused', ({ error }) => console.error(error)); // not_enrolled, bad_enroll_key, bad_proof
// tot ce trimite serverul după salut vine criptat și se deschide cu numele evenimentului
socket.on('device:state', async (frame) => {
  const { paired, code } = await channel.open('device:state', frame);
  console.log(paired ? 'legat' : `cod: ${code}`);
  socket.emit('device:ready', {}); // poate reda probele; după fiecare conectare
});
socket.on('probe', async (frame) => {
  const { probe, type, payload } = await channel.open('probe', frame);
  // haptic / play / { step, of, pattern, windowMs }, cu pattern = [vibrație, pauză, vibrație, …] în ms
  // haptic / end / {}
});
// socket.emit('device:release') desface legătura
// await socket.emitWithAck('device:pair', token) leagă cu tokenul din QR → { ok } sau { ok: false, error }
```

Identitatea dispozitivului e cheia lui publică: cu aceeași pereche de chei, un dispozitiv deconectat revine în aceeași sesiune.

Un dispozitiv conectat devine „pregătit” când trimite `device:ready`. Proba haptică pornește doar cu un dispozitiv pregătit (altfel răspunde `device_not_ready`). Telefonul trimite semnalul abia după ce omul atinge „Pregătește vibrațiile”, pentru că browserul nu vibrează fără o atingere. Starea se pierde la deconectare, așa că dispozitivul o trimite din nou la fiecare conectare. Un dispozitiv conectat cu `haptics: false` nu e niciodată pregătit: proba răspunde `device_cannot_vibrate`, iar pagina arată „nu poate vibra”.

## Proba haptică

- Serverul alege un cod de 4 cifre, fiecare între 1 și 5. Dispozitivul primește câte o cifră, ca tipar de vibrații: o pauză de 1,5 s, apoi atâtea pulsuri cât e cifra (130 ms vibrație, 250 ms pauză).
- Omul apasă în pagină cifra simțită. Abia atunci vine cifra următoare.
- Fiecare cifră are aceeași fereastră de timp (aproape 13 s), oricare ar fi ea, ca durata să nu trădeze codul.
- Pe parcurs pagina nu află nimic: nici cifra, nici dacă a nimerit-o. Verdictul vine după ultima cifră: toate corecte înseamnă „Pare om”, altfel „Neclar”, cu numărul de cifre corecte.
- O cifră corectă care sosește înainte să se termine vibrația ei nu putea fi simțită. Verdictul e atunci „Pare automat”: așa e prins un program care citește canalul dispozitivului și răspunde pe loc.
- Timpii stau în `shared/haptic.js` (telefon, helper) și în `server/shared.py` (server); `test/test_shared.py` verifică să fie aceiași.

### Pe telefon (Android, Chrome)

Telefonul are nevoie de https: browserul își poate ține cheia dispozitivului doar acolo. Pe `http://` din rețeaua locală pagina de dispozitiv spune asta și nu se conectează.

1. Pornește serviciul (`npm run dev`) și un tunel https: `cloudflared tunnel --url http://localhost:3000` (`brew install cloudflared`). Tunelul afișează o adresă de forma `https://….trycloudflare.com`.
2. O singură dată pe telefon, înscrie-l: deschide în Chrome `https://….trycloudflare.com/device/#key=<cheia de înscriere>`. Cheia apare în terminalul serverului.
3. Deschide pe calculator pagina principală prin aceeași adresă https și scanează cu telefonul codul QR de la „Dispozitiv” (sau din pagina probei). Telefonul se leagă singur. Fără QR: tastează în pagină codul afișat pe telefon.
4. Atinge pe telefon „Pregătește vibrațiile”. Trebuie să simți o vibrație scurtă. „Simte un exemplu” redă cifra 2.
5. Pornește proba. Pe telefon apare doar „Cifra 2 din 4”. Fiecare cifră se poate relua o dată, cu „Simte din nou”.

Pe https telefonul ține și ecranul aprins în timpul probei.

### Pe trackpadul MacBook-ului

```bash
npm run trackpad                              # serviciul de pe acest calculator
npm run trackpad -- --open                    # deschide singur pagina probei, cu trackpadul legat
npm run trackpad -- http://192.168.1.20:3000  # alt server (merge și cu VERIFY_URL)
HZ=170 LEVEL=100 npm run trackpad             # altă frecvență și altă tărie
```

1. Pornește serviciul (`npm run dev`), apoi, în alt terminal, helperul.
2. Deschide pagina principală (`http://localhost:3000/`) și, la „Dispozitiv”, alege „Pe acest laptop” → „Folosește trackpadul”. Merge când pagina e deschisă de la adresa la care e conectat helperul (pentru serverul local: `localhost` sau `127.0.0.1`).
   Helperul afișează și un link către pagina probei, de forma `http://localhost:3000/haptic/#code=ABCD`: cine îl deschide leagă trackpadul de pagina aceea (și înlocuiește dispozitivul legat înainte, dacă era unul). Fără link: tastează codul de patru caractere în pagină, la „Dispozitiv”.
3. Ține un deget pe trackpad și pornește proba. Cifrele se pot apăsa și de la tastatură, cu tastele 1–5.

La prima pornire, helperul compilează playerul (`helpers/trackpad/player.swift`, are nevoie de `swiftc`). Dacă pornești al doilea helper, primul se oprește singur. Implicit vibrația are 150 Hz, la 80%, valorile care s-au simțit bine la teste. Merge doar pe un MacBook cu trackpad Force Touch, pentru că folosește funcții private din macOS.

Cheia trackpadului o ține playerul: în Secure Enclave, când Mac-ul are unul (atunci nu poate fi copiată de pe Mac), altfel într-un fișier. Cu aceeași cheie, helperul repornit revine în aceeași sesiune. Cifrele ajung la helper criptate și doar playerul le deschide, chiar înainte să le redea: partea de Node a helperului nu le vede și nu are ce scrie în terminal.

Prima conectare înscrie trackpadul la server. Când serverul rulează din același folder, helperul găsește singur cheia de înscriere (`data/device-key`). Pentru alt server: `DEVICE_KEY=<cheia> npm run trackpad -- http://…`.

#### Aplicația helper (fără terminal)

Același helper, ca aplicație de Mac care stă în bara de meniu. Pe Mac-ul omului nu trebuie nici Node, nici `swiftc`, nici codul proiectului.

```bash
npm run app     # o construiește (are nevoie de macOS cu swiftc), pentru Apple Silicon și Intel
```

Arhiva ajunge în `node_modules/.cache/esti-uman/app/`, iar serverul o dă la `/download/helper-mac.zip`. Cât timp arhiva există, pagina arată „Descarcă helperul (Mac)” la „Pe acest laptop”, atunci când nu găsește un helper pornit. După ce schimbi codul aplicației, construiește-o din nou.

Cum merge pentru om:

1. Descarcă arhiva din pagină, dezarhiveaz-o (dublu clic) și deschide „Esti uman Helper”.
2. Aplicația nu e semnată cu un cont de dezvoltator Apple, așa că prima dată macOS o oprește. Se permite din Configurări sistem → Intimitate și securitate → „Deschide oricum”. Se face o singură dată.
3. Aplicația apare în bara de meniu (o mână care atinge). În pagină: „Folosește trackpadul”.
4. Aplicația întreabă dacă pagina aceea are voie să folosească trackpadul. Butonul implicit e „Refuză”; „Permite” se apasă cu mouse-ul.
5. Dacă serverul nu cunoaște încă Mac-ul, aplicația cere cheia de înscriere, o singură dată. Apoi trackpadul e legat.

Aplicația ține minte un singur server, cel al ultimei pagini permise („Uită serverul” din meniu îl șterge), și la următoarea pornire se conectează singură la el. Cheia trackpadului și serverul stau în `~/Library/Application Support/EstiUmanHelper/`. Cheia de înscriere nu se salvează nicăieri. Nu pot merge două helpere deodată pe același Mac: aplicația și `npm run trackpad` folosesc același port.

#### Pe Mac-ul altcuiva

Serverul rămâne pe un calculator, iar colegul simte vibrațiile pe trackpadul lui.

1. Pe calculatorul cu serverul: `npm run app` (o dată), `npm run dev` și tunelul https, `cloudflared tunnel --url http://127.0.0.1:3000` (`brew install cloudflared`). Adresa `https://….trycloudflare.com` e publică atât timp cât merge tunelul și se schimbă la fiecare pornire.
2. Colegul deschide în Chrome `https://….trycloudflare.com/`, la „Pe acest laptop” apasă „Descarcă helperul (Mac)” și deschide aplicația, ca mai sus.
3. Apoi apasă „Folosește trackpadul”. Chrome întreabă o dată dacă pagina are voie să ajungă la aplicațiile de pe acel Mac: „Permite”. Aplicația întreabă și ea dacă pagina are voie, apoi cere cheia de înscriere.
4. Cheia de înscriere e în `data/device-key` pe calculatorul cu serverul; trimite-o doar colegului. E nevoie de ea o singură dată pe Mac.

Fără aplicație, din codul proiectului (Node 22 sau mai nou, `swiftc` din `xcode-select --install`, `npm install`): `DEVICE_KEY=<cheia de înscriere> npm run trackpad -- https://….trycloudflare.com`, apoi același clic în pagină sau linkul afișat de helper (`…/haptic/#code=ABCD`).

## API

Toate rutele sunt sub `/api`. Erorile au forma `{ error, message }`.

| Rută | Ce face |
|---|---|
| `POST /sessions` | Sesiune nouă. Opțional `{ previous }`, ca să păstreze dispozitivul. |
| `GET /sessions/:sid` | Starea sesiunii: probe, dispozitiv, verdict. |
| `POST /sessions/:sid/device` | `{ code }` leagă dispozitivul care afișează codul. |
| `DELETE /sessions/:sid/device` | Eliberează dispozitivul legat. |
| `POST /sessions/:sid/pair-link` | Token pentru linkul de legare din QR → `{ token, ttlMs }`. |
| `POST /sessions/:sid/probes/:probe/start` | Pornește proba → `{ challenge, deadline, attemptsLeft }`. |
| `POST /sessions/:sid/probes/:probe/submit` | Trimite răspunsul → `{ done, result }` sau `{ done: false, challenge }`. |
| `POST /sessions/:sid/token` | Un token pentru verdictul sesiunii, o singură dată. Opțional `{ returnUrl }`. |
| `POST /siteverify` | `{ secret, token }` → `{ success, verdict, probes }`. Pentru serverul unui site. |
| `GET /info` | Adresele serviciului în rețeaua locală și dacă are aplicația helper de dat (`helperApp`). |
| `GET /qr?url=…` | QR (SVG) doar pentru pagina de dispozitiv a acestui server, eventual cu `#pair=<token>`. |

În afara `/api`: `GET /download/helper-mac.zip` dă aplicația helper, dacă a fost construită cu `npm run app` (altfel 404).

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
| `DEVICE_KEY` | făcută de server | Cheia de înscriere a dispozitivelor. Nesetată: serverul își face una la prima pornire, o ține în `data/device-key` și o afișează în terminal. Setată: cel puțin 16 caractere aleatoare. |
| `DEVICE_FREE_RUNS` | `5` | Câte probe pot porni la rând pe un dispozitiv fără un „Pare om” până începe pauza (30 s, apoi dublu de fiecare dată, cel mult o oră). Pentru un demo cu multe încercări ratate intenționat, puneți o valoare mare. |
| `SESSION_TTL_MS` | 30 de minute | Cât trăiește o sesiune. |
| `SESSIONS_PER_MINUTE` | `300` | Limita de sesiuni noi pe adresă IP. |
| `SITE_PORT`, `VERIFY_URL`, `VERIFY_PUBLIC_URL` | `4000`, `http://localhost:3000`, aceeași gazdă | Doar pentru site-ul de test. |

## Securitate

Proba haptică ține doar dacă cifrele ajung la un om care le simte și la nimeni altcineva. Pagina nu le primește niciodată, deci nu are ce ascunde: codul ei poate fi citit de oricine. Tot ce contează e drumul de la server la dispozitiv.

- **Cine e dispozitiv.** Fiecare dispozitiv are o pereche de chei P-256 și dovedește la fiecare conectare că are cheia privată. Serverul primește doar chei înscrise (`data/devices.json`). Înscrierea cere cheia de înscriere, care apare numai în terminalul serverului și în `data/device-key`. Un program care doar vorbește cu serverul, sau un agent care controlează browserul, nu o are, deci nu poate primi cifre.
- **Ce se vede pe rețea.** Cifrele pleacă criptate pentru cheia dispozitivului (ECDH, HKDF, AES-256-GCM), cu chei noi la fiecare conectare. Toate cadrele au aceeași lungime, oricare ar fi cifra. Codul de legare al dispozitivului pleacă la fel, criptat, deci cine ascultă nu poate lega dispozitivul altcuiva de sesiunea lui. Cheia de înscriere nu circulă: dispozitivul trimite doar o dovadă legată de conexiunea lui.
- **Trackpadul.** Cadrul e deschis în playerul nativ, lângă motor. Cheia privată stă în Secure Enclave.
- **Legarea din pagină („Pe acest laptop”).** Helperul ascultă doar pe `127.0.0.1` și răspunde doar paginilor serverului la care e conectat; alt site deschis în același browser nu primește nimic. Tot ce poate cere o pagină e legarea cu un token de o singură folosire, pe care îl verifică serverul. Pe acolo nu trece nicio cifră.
- **Aplicația helper.** Nu știe dinainte niciun server: prima pagină care îi cere trackpadul trebuie permisă de om, într-o fereastră a aplicației care arată adresa paginii. „Refuză” e butonul implicit, iar o pagină refuzată nu mai primește răspuns până la repornirea aplicației. Cheia de înscriere scrisă în aplicație nu pleacă de pe Mac: serverul primește doar dovada legată de conexiunea aceea. Răspunsurile omului nu se pot da din variabile de mediu decât în binarul de test (`-D TESTHOOKS`), nu în aplicația împachetată.
- **Ghicitul.** Patru cifre între 1 și 5 înseamnă o șansă din 625. Fiecare sesiune are trei încercări, iar după cinci probe la rând fără un „Pare om” dispozitivul intră în pauze tot mai lungi, oricâte sesiuni noi ar porni programul.
- **Scoaterea unui dispozitiv.** Șterge intrarea lui din `data/devices.json`. La următoarea conectare e refuzat, fără repornire.

Atacurile acestea sunt jucate în `test/test_security.py`, `test/test_trackpad.py` și `test/test_helper_app.py`.

## Limite cunoscute

- Un program care rulează pe Mac-ul cu helperul, cu drepturile utilizatorului (de exemplu un agent cu acces la terminal), poate citi cheia de înscriere din `data/`, poate folosi cheia trackpadului prin Secure Enclave sau poate asculta trackpadul cu microfonul. Criptarea apără drumul până la dispozitiv, nu dispozitivul de propriul lui stăpân.
- Un browser înscris ca dispozitiv (pentru dezvoltare, cu `#key=…`) primește cifrele ca orice dispozitiv, iar cu `?debug` le și afișează. Un agent care conduce acel browser le poate citi. Scoateți-l din `data/devices.json` înainte de un demo.
- Un om care simte vibrațiile și dictează cifrele unui program trece proba. Nicio verificare de acest fel nu oprește asta.
- Momentele mesajelor rămân vizibile pe rețea. Omul răspunde după ce se termină vibrația, iar vibrația durează cât cifra, deci cine cronometrează mesajele poate deduce fiecare cifră după ce a fost deja răspunsă. Codul nu mai folosește atunci la nimic: fiecare probă are altul.
- Dispozitivul nu verifică serverul cu care vorbește. Cine se dă drept server, sau stă între dispozitiv și server pe `http://`, îl poate face să vibreze ce vrea el, dar nu poate citi cifrele serverului adevărat.
- Aplicația helper nu e semnată cu un cont de dezvoltator Apple și nu e notarizată. macOS o oprește la prima deschidere, iar cine o descarcă nu are cum verifica de unde vine, în afară de adresa de la care a luat-o.
- Orice pagină care ajunge la `127.0.0.1` poate afla că aplicația helper e pornită pe acel Mac (atât; în Chrome, un site de pe internet are nevoie întâi de voia omului). Dacă omul permite în aplicație o pagină greșită, serverul acelei pagini îi poate face trackpadul să vibreze, dar nu primește cifrele altui server și nici cheia de înscriere.
- Sesiunile și tokenurile stau în memorie. O repornire a serverului le șterge. Dispozitivele înscrise rămân.
- iPhone nu poate vibra din browser. Niciun browser de pe iPhone (Safari, Chrome) nu are `navigator.vibrate`, iar trucul cu checkbox-ul din iOS 18 a fost închis în iOS 26.5. Pagina de dispozitiv o spune de la început, iar pagina principală arată „nu poate vibra”. Folosiți un telefon Android sau trackpadul.
- Pe `http://` din rețeaua locală, telefonul nu poate ține ecranul aprins. Dacă ecranul se stinge, vibrația se oprește. Folosiți tunelul (https) sau măriți timpul de stingere a ecranului.
- Un microfon aflat lângă telefon poate auzi vibrațiile. Telefonul se ține în mână, nu pe masă.
