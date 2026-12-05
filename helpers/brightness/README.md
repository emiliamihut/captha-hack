# Brightness — proba separată de trackpad și Ecou

Node 22+, serverul existent și socket.io-client. Nu adaugă dependențe npm.

1. Rulează `npm run dev` pe calculatorul pe care faci proba. Comanda pornește și helperul pe macOS, Windows, WSL și Linux.
2. Deschide `http://localhost:3000/brightness/` pe același calculator. Helperul local se asociază automat când apeși „Pornește verificarea”.
3. Numără scăderile de luminozitate (între 1 și 9) și introdu numărul după cele 7 secunde de observare. Verdictul vine de la server.

Pentru pornirea manuală a helperului, pornește serverul cu `npm start`, apoi rulează `npm run brightness` în alt terminal și deschide linkul afișat. Testul fizic independent se pornește cu `npm run brightness -- --test`.

Windows (inclusiv WSL) folosește Windows PowerShell prin `powershell.exe` și WMI. Necesită un ecran integrat compatibil și luminozitate inițială de cel puțin 40%. WSL necesită interop Windows activ.

macOS folosește DisplayServices pentru ecranul integrat activ. Necesită luminozitate inițială de cel puțin 40% și Xcode Command Line Tools pentru a compila helperul la pornire. Calculatorul trebuie să ruleze aplicația într-o sesiune cu ecranul integrat activ.

Linux nativ: `/sys/class/backlight/<device>/brightness` și `max_brightness`, cu permisiuni de scriere deja acordate utilizatorului; dacă există mai multe, `BRIGHTNESS_BACKLIGHT=<nume>` selectează unul. Nu rula tot helperul ca root și nu relaxa global permisiunile. Lipsa suportului produce eroare, nu simulare vizuală.

Helperul păstrează o pauză între scăderi și restaurează luminozitatea inițială la oprire. Dacă ești sensibil la schimbările de lumină sau ai epilepsie fotosensibilă, alege Ecou. Ctrl+C anulează redarea și lasă helperul să refacă luminozitatea înainte de a ieși.

## Model de securitate

- Codul se generează aleatoriu pe server (`randomInt`), nu în pagină.
- Refolosește canalul v2: ECDH P-256, HKDF-SHA256, AES-256-GCM, cadre autentificate, contor anti-replay, padding la multipli de 256 de octeți. Fiecare mesaj de redare are aceeași dimensiune în acest protocol.
- Helperul separat de browser se înscrie cu cheia serverului existentă. Identitatea persistentă este în `~/.esti-uman/brightness-key.json` (pe Windows, home-ul utilizatorului; în WSL, home-ul Linux), permisiuni 0600 pe POSIX. Nu o adăuga în Git. `BRIGHTNESS_STATE` schimbă folderul. `DEVICE_KEY` permite înscriere explicită; pentru server local se poate citi `data/device-key` ca în helperul trackpad.
- Folosește loopback pentru HTTP local, HTTPS pentru server la distanță (`npm run brightness -- https://...`). Pentru a evita un site care observă rețeaua locală, serverul poate fi pornit cu `HOST=127.0.0.1 npm run dev`.
- Serverul nu acceptă răspunsuri înainte de un interval fix și de confirmarea redării de către dispozitivul autentificat. Nu trimite cifrele, numărul de cifre corecte sau verdictul intermediar către browser. Confirmarea este o declarație a helperului, nu o atestare hardware.
- Protejează față de agentul din browser, presupunând că serverul și OS-ul/helperul sunt de încredere, cheia de înscriere rămâne privată și agentul nu primește răspunsul de la om. Decompilarea codului nu dezvăluie codul aleatoriu al sesiunii. Nu protejează față de un agent cu acces la OS, API-urile de luminozitate, memoria helperului, cheia locală, I/O sau tastarea omului. Probabilitatea de a ghici numărul este 1/9 pe încercare independentă. Timpii hardware reali pot varia.

Test automat: `node --test test/brightness.test.js` (dispozitiv simulat, verifică integrarea serverului și canalul criptat, nu hardware-ul). Test fizic: `npm run brightness -- --test` pe calculatorul țintă.
