import ecou from './ecou.js';
import haptic from './haptic.js';
import brightness from './brightness.js';

// Contractul unei probe. Serverul comun se ocupă de sesiuni, încercări, termen-limită,
// dispozitiv și verdictul sesiunii; proba spune doar ce cere și cum judecă răspunsul.
//
//   id            numele din URL: /api/sessions/:sid/probes/<id>/… și pagina /<id>/
//   title         titlul afișat
//   description   o propoziție pentru cardul din pagina principală
//   needsDevice   true dacă proba nu poate porni fără un dispozitiv legat
//   maxAttempts   câte porniri are voie o sesiune
//   ttlMs         cât timp are omul de la pornire până la ultimul răspuns
//
//   start(ctx)            → ce are voie să vadă pagina (un obiect simplu)
//   submit(ctx, payload)  → { result: { verdict, score, details } }  proba s-a terminat
//                         → { next: { … } }                          mai urmează un pas
//
// `verdict` e „human”, „unclear” sau „bot”. `score` e între 0 și 1 sau null.
// `details` ajunge la pagină: nu puneți în el răspunsul corect.
// Ambele funcții pot fi async. Pentru un răspuns greșit ca formă:
//   throw new HttpError(400, 'bad_payload', 'mesaj')   // proba rămâne pornită
//
// ctx:
//   secret                       obiect gol la pornire; rămâne pe server până la final
//   attempt                      a câta pornire e (de la 1)
//   now()                        ceasul serverului in ms (in teste poate fi fals)
//   sendToDevice(type, payload)  mesaj către dispozitivul legat; întoarce false dacă lipsește
//   sendToPage(type, payload)    mesaj către pagină
//   save(record)                 scrie un fișier în data/<id>/ și îi întoarce calea
//   memory                       obiect al probei, gol la pornirea serverului; ramane intre sesiuni

export const probes = new Map([haptic, ecou, brightness].map((probe) => [probe.id, probe]));
