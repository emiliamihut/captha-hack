// Helperul de trackpad asculta pe Mac-ul pe care ruleaza (doar 127.0.0.1), ca pagina de
// verificare deschisa pe acelasi Mac sa-l poata lega fara cod: "Pe acest laptop".
// Sunt doua helpere, cu acelasi protocol: cel din terminal (helpers/trackpad/trackpad.js) si
// aplicatia din bara de meniu (helpers/trackpad/app), pe care pagina o da la descarcare.
//
//   GET  /       → { app, connected, paired } si, la aplicatie, { known }
//   POST /pair   { token } → { ok } sau { ok: false, error }
//
// Tokenul e cel de legare al sesiunii (POST /api/sessions/:sid/pair-link), de o singura
// folosire: helperul il duce serverului pe canalul lui, ca telefonul care scaneaza QR-ul.
// Pe aici nu trece nicio cifra.
//
// Cui raspunde: helperul din terminal, doar paginilor serverului la care a fost pornit.
// Aplicatia nu stie dinainte niciun server: unei pagini necunoscute ii spune doar ca exista
// (known: false), iar la POST /pair intreaba omul, intr-o fereastra a ei, daca pagina aceea
// are voie. Cu voia lui se conecteaza la serverul paginii si il tine minte.

export const HELPER_PORT = 3217;
export const HELPER_APP = 'esti-uman/trackpad';
