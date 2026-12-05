# Ecou — plan de proiect

Documentul ăsta spune ce construim, de ce credem că merge, cum măsurăm și în ce ordine lucrăm. Secțiunea 2 e analiza ideii; restul e planul de execuție.

## 1. Pe scurt

**Jocul.** Juratul desenează aceeași formă de două ori, pe nevăzute, pornind din același punct. Jocul compară cele două trasee între ele și cu ale unor imitatori automați.

**Ipoteza.** Un om nu se poate repeta exact, iar felul în care greșește are o structură pe care o dă corpul. Un program poate adăuga imperfecțiune, dar trebuie să o calculeze după un model. Cât timp modelul e incomplet, rămâne o diferență măsurabilă.

**Ce livrăm la hackathon:**

1. Jocul, cu redarea suprapusă a celor două desene.
2. Un set de măsurători care arată *în ce fel* diferă cele două încercări, nu doar *cât*.
3. O scară de imitatori, de la copia perfectă până la un agent AI care primește feedback și se adaptează. Pentru fiecare treaptă arătăm la ce măsurătoare pică.

**Ce nu pretindem.** Ecou nu e un zid. E un semnal probabilistic care ridică costul imitării. Demo-ul arată cinstit până unde ține și unde se oprește.

## 2. Analiză: rămâne o diferență între om și AI?

### 2.1 Ideea voastră, precizată

Intuiția e: AI-ul copiază imperfecțiunea umană, dar o calculează, deci rămâne un factor de randomizare matematic care nu se potrivește cu tiparul uman.

E adevărată pentru randomizarea simplă și trebuie nuanțată pentru cea sofisticată:

- **Zgomot simplu.** Un program care ia un traseu și adaugă abateri aleatoare independente produce o imperfecțiune fără structură. Abaterile unui om au structură: sunt legate între ele de-a lungul traseului, de viteză, de curbură și de ce a făcut la prima încercare. Diferența asta se măsoară ușor.
- **Model bun.** Faptul că imperfecțiunea e „calculată” nu e o problemă în sine. Un model destul de bun al mișcării umane e tot un calcul. Diferența rămâne doar cât timp modelul imitatorului e incomplet.

Deci întrebarea corectă nu e „e aleator sau nu?”, ci „ce proprietăți ale variației umane a uitat imitatorul să modeleze?”. Fiecare proprietate pe care o testăm îl obligă să modeleze încă o parte dintr-un corp pe care nu îl are.

### 2.2 Cum arată variația umană

| # | Proprietate | Ce înseamnă | Ce face zgomotul matematic simplu | Stare |
|---|---|---|---|---|
| 1 | Deformare netedă | A doua inimă e prima, întinsă și strâmbată lin: o buclă mai mare, vârful mai jos | Tremură punct cu punct, fără să schimbe forma de ansamblu | De verificat pe datele noastre |
| 2 | Eroarea se adună pe traseu | Fără să vadă linia, omul nu se corectează, deci abaterea crește spre final și forma nu se închide exact | Abaterea e aceeași de la început până la sfârșit | De verificat |
| 3 | Viteza depinde de curbură | Omul încetinește în curbe și accelerează pe porțiunile drepte | Viteză constantă sau fără legătură cu forma | Stabilit în literatură |
| 4 | Impulsuri netede | Mișcarea e făcută din câteva „aruncări” cu viteză în formă de clopot | Segmente drepte, salturi sau curbe perfect uniforme | Stabilit în literatură |
| 5 | Zgomot legat de viteză | Porțiunile desenate repede ies mai imprecis | Aceeași imprecizie peste tot | Stabilit în literatură |
| 6 | Ritm păstrat, durată schimbată | A doua încercare e mai rapidă sau mai lentă, dar proporțiile de timp dintre părți rămân | Aceeași durată la milisecundă sau un ritm fără legătură | De verificat |
| 7 | Tremor fin | O oscilație slabă a mâinii, în jur de 8–12 ori pe secundă | Lipsește sau are altă frecvență | Stabilit, dar semnal slab |
| 8 | Derivă între repetări | La trei încercări, a treia se îndepărtează de prima mai mult decât a doua | Toate încercările stau la fel de departe de un șablon fix | Ipoteză, cere 3 încercări |

Proprietățile 1, 2, 6 și 8 țin de *relația dintre încercări*. Ele sunt miezul Ecou și partea cea mai nouă: aproape toate datele publice despre mișcarea mouse-ului sunt trasee singure, nu perechi ale aceluiași om care repetă același gest.

### 2.3 Scara imitatorilor

Construim imitatori din ce în ce mai buni și vedem unde pică fiecare.

| Treaptă | Ce face | Unde ne așteptăm să pice |
|---|---|---|
| 0. Copistul | Trimite de două ori aceleași coordonate | Distanța e zero (cazul din descrierea jocului) |
| 1. Zgomot alb | Copie plus abateri aleatoare la fiecare punct | Proprietatea 1: diferența e tremurat fin, nu deformare lină |
| 2. Zgomot neted | Copie plus o deformare lină, altă mărime, altă rotație, alt ritm | Proprietățile 2, 3 și 5: eroarea nu crește pe traseu, viteza nu ascultă de curbură |
| 3. Model motor | Mișcare generată din impulsuri netede, cu viteza legată de curbură și eroare care se adună | Aici aflăm ce a mai rămas. Poate nimic. |
| 4. Reluare umană | Redă o pereche de desene înregistrată de la un om | Trece toate testele de „pare om”. Îl prind doar forma aleasă pe loc și căutarea de trasee aproape identice. |
| A. Agent AI generic | Un agent de browser primește pagina și sarcina | Probabil la mișcare: puține puncte, linii drepte, salturi |
| B. Agent AI adaptiv | Un model primește lista măsurătorilor și, după fiecare încercare, ce a picat | Experimentul principal: urmărim scorul rundă cu rundă |

Treapta B răspunde direct la întrebarea voastră. Dacă scorul agentului urcă în banda umană după câteva runde, diferența nu ține în fața unui atacator care ne cunoaște testele. Dacă se oprește sub ea, vedem exact care măsurători au rezistat. Ambele rezultate sunt bune de prezentat.

### 2.4 Ce rămâne greu de imitat

- **Relația dintre cele două încercări.** Imitatorul are nevoie de un model al felului în care *același om* variază de la o repetare la alta. Pentru asta există foarte puține date.
- **Coerența.** Proprietățile sunt cuplate: viteza, curbura, eroarea și ritmul trebuie să se potrivească între ele în același desen. E mai ușor să nimerești o măsurătoare decât pe toate deodată.
- **Legătura cu proba.** Forma și punctul de start se aleg pe loc. O înregistrare veche nu se potrivește cu o probă nouă.

### 2.5 Limite

Notițele noastre de cercetare sunt clare aici (`fundamental_asymmetries.md`, secțiunea 2; `attacks_and_weaknesses.md`, secțiunea 5):

- Semnalele de mișcare sunt clasate „temporare, imitabile” atunci când atacatorul controlează clientul. Serverul vede doar un șir de coordonate scris de atacator.
- Generatoarele antrenate pe date umane scad deja precizia detectoarelor. DMTG o reduce cu 5–10 puncte.
- Reluarea unor înregistrări umane e ieftină. O oprește doar o probă aleasă pe loc.
- Vestea bună: agenții AI generici lasă urme neomenești. Într-un studiu, verificarea urmelor de interacțiune a coborât rata de trecere a celui mai bun model de la 88% la 24%.

Concluzia pentru pitch: diferența e mare față de agenții de azi și se îngustează pe măsură ce urcăm scara. Ecou e un strat care ridică costul, bun alături de alte semnale, nu singur.

## 3. Cum vedem diferențele: măsurătorile

### 3.1 Pregătirea datelor

- Fiecare încercare e o listă de puncte cu poziție și timp.
- **Pentru formă:** refacem traseul în 128 de puncte, la distanțe egale de-a lungul liniei.
- **Pentru mișcare:** refacem traseul la intervale egale de timp și îl netezim ușor înainte de a calcula viteza.
- **Pentru semnalul brut:** păstrăm punctele neatinse.
- Toate distanțele se exprimă în procente din mărimea desenului, ca să nu depindă de ecran sau de dispozitiv.

### 3.2 Forma: cele două încercări comparate

| Măsurătoare | Cum se calculează | Ce prinde |
|---|---|---|
| Distanța medie | Media distanțelor dintre punctele corespondente | Copistul (zero) și desenele fără legătură (prea mare) |
| Scară și rotație | Cât trebuie mărit și rotit al doilea desen ca să stea peste primul | Imitatori care păstrează exact mărimea și orientarea |
| Netezimea diferenței | După aliniere, cât din diferență e ondulație largă și cât e tremurat fin | Zgomotul alb |
| Creșterea erorii | Panta diferenței de-a lungul traseului, de la start la final | Copia cu zgomot uniform (pantă zero) |
| Eroarea de închidere | Cât de departe de start se termină fiecare desen | Imitatori care închid forma perfect |

### 3.3 Mișcarea: cum a fost desenat

| Măsurătoare | Cum se calculează | Ce prinde |
|---|---|---|
| Profilul de viteză | Câte vârfuri de viteză are și cât de rotunde sunt | Viteză constantă, salturi |
| Legea viteză–curbură | Panta dintre viteză și curbură, pe scară logaritmică. La oameni e negativă, în jur de −1/3. | Viteză fără legătură cu forma (pantă zero) |
| Bruschețea | Cât de brusc se schimbă accelerația, raportat la durată și lungime | Linii frânte, interpolare liniară |
| Ritmul între încercări | Raportul duratelor și cât de lin se „întinde” timpul de la prima la a doua | Durată identică sau ritm fără legătură |
| Viteză și eroare | Legătura dintre viteza locală și abaterea locală | Imprecizie uniformă |

### 3.4 Semnalul brut

| Măsurătoare | Cum se calculează | Ce prinde |
|---|---|---|
| Intervalele dintre evenimente | Distribuția timpului dintre două puncte consecutive | Evenimente la intervale perfect egale sau în rafale |
| Tremor | Cât semnal e în banda 8–12 Hz față de benzile vecine | Lipsa oscilației fine. Semnal slab, îl tratăm ca bonus. |
| Indicii de mediu | Eveniment real sau sintetic, tip de pointer, coordonate întregi sau fracționare | Agenții generici. Un atacator serios le falsifică ușor. |

### 3.5 Între sesiuni

| Măsurătoare | Cum se calculează | Ce prinde |
|---|---|---|
| Cel mai apropiat vecin | Distanța dintre desenul nou și toate cele vechi, după aliniere | Reluarea unei înregistrări |
| Derivă la trei încercări | Distanța dintre prima și a treia față de celelalte două distanțe | Imitatori care variază în jurul unui șablon fix |

## 4. Scorul

- **Banda umană.** Pentru fiecare măsurătoare, intervalul în care cad 90% dintre oamenii din datele noastre. Se calculează separat pe mouse, trackpad și deget.
- **Scor.** Câte măsurători cad în bandă, plus cât de departe sunt celelalte. Fiecare măsurătoare se vede separat pe ecran, deci scorul e explicabil.
- **Verdict în trei trepte:** „pare om”, „neclar”, „pare automat”. Nu blochează pe nimeni singur.
- **Calibrare.** Cel puțin 20 de oameni, câte 3 runde fiecare. Fără date reale nu avem benzi, deci colectarea începe devreme.
- **Verificare.** Benzile se calculează pe o parte dintre oameni și se testează pe ceilalți. Raportăm câți oameni reali ar fi respinși pe nedrept.

## 5. Jocul

### 5.1 Fluxul

1. Juratul vede punctul auriu și cerința, de exemplu „Desenează o inimă dintr-o singură mișcare”.
2. Apasă pe punct și desenează. Cursorul dispare și linia rămâne ascunsă.
3. Pornește din același punct și repetă forma din memorie.
4. Redare: în stânga, cele două desene ale lui suprapuse; în dreapta, un imitator.
5. Radiografia: fiecare măsurătoare, cu locul în care cade juratul față de banda umană și față de imitatori.

### 5.2 Reguli care contează

- **Pe nevăzute.** Fără linie și fără cursor, omul nu se poate corecta. De aici vin proprietățile 2 și 8.
- **Probă aleasă pe loc.** Forma vine dintr-o listă (inimă, stea, opt, spirală, literă), iar punctul de start are poziție aleatoare. Asta strică reluările.
- **Două încercări în jocul de bază, trei ca opțiune.** A treia permite testul de derivă.
- **Orice dispozitiv.** Mouse, trackpad sau deget pe telefon. Pe trackpad, ținutul apăsat în timp ce desenezi e incomod, deci acolo oferim și varianta „clic ca să pornești, clic ca să te oprești”.

### 5.3 Ecrane

| Ecran | Ce arată |
|---|---|
| Proba | Punctul, cerința, numărul încercării |
| Redarea | Desenele suprapuse, om și imitator, redate în timp real |
| Radiografia | Măsurătorile, banda umană, verdictul |
| Panoul juraților | Tabelul „cine pică la ce”: oameni și fiecare treaptă de imitator, pe fiecare măsurătoare |

## 6. Arhitectură și structura de proiect

Totul e JavaScript: pagină simplă cu canvas, server Node mic, Playwright pentru imitatori. Codul de analiză e comun, ca aceleași măsurători să ruleze și în pagină, și în scripturi.

```
captha-hack/
├── docs/
│   └── plan-ecou.md              acest document
└── ecou/
    ├── package.json
    ├── server/
    │   ├── index.js              servește pagina și primește sesiunile
    │   ├── store.js              salvează și citește sesiunile
    │   └── replay-check.js       caută trasee aproape identice cu cele vechi
    ├── web/
    │   ├── index.html            jocul
    │   ├── judges.html           panoul juraților
    │   ├── css/style.css
    │   └── js/
    │       ├── game.js           stările jocului
    │       ├── capture.js        înregistrarea pointerului
    │       ├── challenge.js      alegerea formei și a punctului de start
    │       ├── playback.js       redarea suprapusă
    │       └── xray.js           graficele radiografiei
    ├── shared/
    │   └── analysis/
    │       ├── prepare.js        reeșantionare, netezire, normalizare
    │       ├── align.js          aliniere în spațiu și în timp
    │       ├── shape.js          măsurătorile din 3.2
    │       ├── kinematics.js     măsurătorile din 3.3
    │       ├── raw-signal.js     măsurătorile din 3.4
    │       └── score.js          benzi, scor, verdict
    ├── bots/
    │   ├── generators/
    │   │   ├── copist.js         treapta 0
    │   │   ├── white-noise.js    treapta 1
    │   │   ├── smooth-noise.js   treapta 2
    │   │   ├── motor-model.js    treapta 3
    │   │   └── human-replay.js   treapta 4
    │   ├── play.js               joacă un imitator pe pagina reală
    │   └── llm-agent/
    │       ├── generic.js        treapta A
    │       └── adaptive.js       treapta B, cu feedback după fiecare rundă
    ├── data/
    │   ├── humans/               sesiuni reale, anonime
    │   ├── bots/                 sesiunile imitatorilor
    │   └── reference.json        benzile umane calculate
    ├── scripts/
    │   ├── build-reference.js    calculează benzile din data/humans
    │   └── evaluate.js           rulează toate măsurătorile și scoate tabelul final
    └── test/
        └── analysis.test.js      măsurătorile verificate pe trasee cu răspuns cunoscut
```

Dacă facem și proba haptică, ea stă într-un folder vecin și poate folosi același panou al juraților. Ecou testează ce iese din corp, hapticul testează ce intră.

## 7. Ce înregistrăm

O sesiune salvată arată așa:

```json
{
  "id": "s_8f3a",
  "kind": "human",
  "device": "mouse",
  "challenge": { "shape": "heart", "start": [0.42, 0.61] },
  "attempts": [
    {
      "points": [[412.5, 388.0, 0], [413.1, 386.2, 8], [414.9, 382.7, 16]],
      "pointerType": "mouse",
      "trusted": true
    }
  ],
  "createdAt": "2026-12-05T18:20:00Z"
}
```

Un punct e `[x, y, milisecunde de la apăsare]`. Câmpul `kind` e `human` sau numele treptei de imitator. Nu salvăm nume, adresă IP sau altceva despre persoană.

## 8. Ce avem nevoie

- **Oameni.** Trei roluri: joc și interfață, analiză și scor, imitatori și date.
- **Voluntari.** Cel puțin 20 de oameni care joacă 3 runde. Alte echipe și organizatorii sunt sursa cea mai la îndemână.
- **Hardware.** Un mouse sau două pentru jurați. Pe trackpad se desenează greu.
- **Unelte.** Node, Playwright și o cheie API pentru agentul AI.
- **Un text scurt de acord** pe prima pagină: înregistrăm mișcarea cursorului, anonim, pentru proiect.

## 9. Ordinea de lucru

| Etapă | Durată | Ce iese | Gata când |
|---|---|---|---|
| 0. Captură și redare | 1 h | Desenezi de două ori și vezi suprapunerea cu distanța medie | Trei colegi pot desena comod pe mouse și pe trackpad |
| 1. Salvare și colectare | 2 h | Sesiunile ajung pe server; începe strângerea de date | Avem primele 10 sesiuni umane |
| 2. Măsurătorile de formă și mișcare | 3 h | Secțiunile 3.2 și 3.3, plus treptele 0–2 | Fiecare treaptă pică la măsurătoarea așteptată |
| 3. Scor și radiografie | 3 h | Benzile umane, verdictul, ecranul cu măsurători | Un om nou e clasat corect în cel puțin 9 din 10 cazuri |
| 4. Imitatorii grei | 3 h | Treptele 3 și 4, agenții A și B, căutarea de reluări | Avem tabelul „cine pică la ce” |
| 5. Finisare | restul | Panoul juraților, video de rezervă, pitch | Demo-ul merge de trei ori la rând |

Colectarea de date merge în paralel cu etapele 2–4. Înghețăm funcționalitățile cu patru ore înainte de prezentare.

## 10. Riscuri

| Risc | Ce facem |
|---|---|
| Prea puține date umane | Începem colectarea la etapa 1 și arătăm pe ecran pe câți oameni se bazează benzile |
| Desenul pe trackpad e chinuit | Mouse pentru jurați și modul „clic ca să pornești” |
| Dispozitivele dau valori diferite | Benzi separate pe mouse, trackpad și deget |
| Oameni respinși pe nedrept, de exemplu cu tremor sau cu dizabilități motorii | Verdictul nu blochează, iar rata de respingere greșită apare în prezentare |
| Datele de mișcare sunt date biometrice | Acord explicit, date anonime, ștergere după hackathon |
| Imitatorul cel mai bun trece | E un rezultat, nu un eșec. Arătăm la ce treaptă se rupe și ce ar trebui adăugat. |

## 11. Pitch în patru propoziții

1. Un om nu se poate repeta exact, iar o mașină nu poate greși ca un om fără un model al corpului.
2. Ecou nu măsoară doar cât diferă două desene, ci în ce fel: lin, crescător și legat de viteză.
3. Am construit o scară de imitatori, până la un AI care ne cunoaște testele, și arătăm la ce treaptă pică fiecare.
4. E un strat care ridică costul imitării, iar granița lui o arătăm deschis, nu o ascundem.

## Surse

Din notițele noastre de cercetare:

- [HLL: verificarea urmelor de interacțiune scade rata de trecere a agenților](https://arxiv.org/html/2606.02449v1)
- [DMTG: generare de trasee de mouse prin difuzie](https://arxiv.org/abs/2410.18233)
- [BeCAPTCHA-Mouse: detecție de trasee sintetice](https://arxiv.org/abs/2005.00890)
- [Flash și Hogan, 1985: modelul de bruschețe minimă](https://pmc.ncbi.nlm.nih.gov/articles/PMC6565116)
- [Tremorul fiziologic, sinteză din 1998](https://pubmed.ncbi.nlm.nih.gov/9827594/)

Citate din memorie, de verificat înainte de pitch:

- Lacquaniti, Terzuolo și Viviani, 1983: legea dintre viteză și curbură.
- Harris și Wolpert, 1998: zgomotul motor crește cu mărimea comenzii.
- Brown, Rosenbaum și Sainburg, 2003: deriva poziției mâinii la mișcări repetate fără vedere.
