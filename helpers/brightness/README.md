# Brightness — proba separată de trackpad și Ecou

Node 22+, serverul existent și socket.io-client. Nu adaugă dependențe npm.

1. `npm run dev` (server).
2. În alt terminal, din același repo, `npm run brightness -- --test` (opțional, o scădere moderată și revenire; durează aproximativ 11 secunde plus accesul hardware).
3. `npm run brightness`. Deschide linkul `/brightness/#code=...` afișat. Dacă ai deja un dispozitiv legat, linkul îl înlocuiește.
4. Confirmă că ești de acord cu modificarea luminozității, apoi numără scăderile. Există cinci intervale fixe, dintre care 1–5 conțin o scădere urmată de revenire. Introdu un singur număr după intervalul de observare. Verdictul final vine de la server.

Windows (inclusiv WSL): Windows PowerShell prin `powershell.exe` + WMI, `root/WMI`, `WmiMonitorBrightness` și `WmiMonitorBrightnessMethods`. Necesită un ecran intern compatibil, luminozitate inițială >=40%, și o treaptă hardware între 10 și 20 puncte procentuale sub nivelul curent. WSL necesită interop Windows activ. Nu folosește CSS, gamma sau overlay. Monitoarele externe DDC/CI nu sunt implementate.

Linux nativ: `/sys/class/backlight/<device>/brightness` și `max_brightness`, cu permisiuni de scriere deja acordate utilizatorului; dacă există mai multe, `BRIGHTNESS_BACKLIGHT=<nume>` selectează unul. Nu rula tot helperul ca root și nu relaxa global permisiunile. Lipsa suportului produce eroare, nu simulare vizuală.

Schimbările sunt moderate, cel mult o scădere pe 2 secunde. Nu utiliza dacă ești sensibil la schimbări de lumină sau ai epilepsie fotosensibilă; alege Ecou. Luminozitatea inițială este restaurată în finally, inclusiv după erori normale. Ctrl+C oprește helperul după secvența curentă; oprirea forțată a procesului/OS nu garantează restaurarea, caz în care folosește controlul normal al luminozității. Renunțarea în pagină nu întrerupe instantaneu secvența deja livrată.

## Model de securitate

- Codul se generează aleatoriu pe server (`randomInt`), nu în pagină.
- Refolosește canalul v2: ECDH P-256, HKDF-SHA256, AES-256-GCM, cadre autentificate, contor anti-replay, padding la multipli de 256 de octeți. Fiecare mesaj de redare are aceeași dimensiune în acest protocol.
- Helperul separat de browser se înscrie cu cheia serverului existentă. Identitatea persistentă este în `~/.esti-uman/brightness-key.json` (pe Windows, home-ul utilizatorului; în WSL, home-ul Linux), permisiuni 0600 pe POSIX. Nu o adăuga în Git. `BRIGHTNESS_STATE` schimbă folderul. `DEVICE_KEY` permite înscriere explicită; pentru server local se poate citi `data/device-key` ca în helperul trackpad.
- Folosește loopback pentru HTTP local, HTTPS pentru server la distanță (`npm run brightness -- https://...`). Pentru a evita un site care observă rețeaua locală, serverul poate fi pornit cu `HOST=127.0.0.1 npm run dev`.
- Serverul nu acceptă răspunsuri înainte de un interval fix și de confirmarea redării de către dispozitivul autentificat. Nu trimite cifrele, numărul de cifre corecte sau verdictul intermediar către browser. Confirmarea este o declarație a helperului, nu o atestare hardware.
- Protejează față de agentul din browser, presupunând că serverul și OS-ul/helperul sunt de încredere, cheia de înscriere rămâne privată și agentul nu primește răspunsul de la om. Decompilarea codului nu dezvăluie codul aleatoriu al sesiunii. Nu protejează față de un agent cu acces la OS, API-urile de luminozitate, memoria helperului, cheia locală, I/O sau tastarea omului. Nu este dovadă infailibilă de umanitate; ghicirea numărului din 5 valori are probabilitatea 1/5 pe încercare independentă. Timpii hardware reali pot varia.

Test automat: `node --test test/brightness.test.js` (dispozitiv simulat, verifică integrarea serverului și canalul criptat, nu hardware-ul). Test fizic: `npm run brightness -- --test` pe calculatorul țintă.
