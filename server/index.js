import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { DEV_SITE_SECRET, lanAddresses } from './config.js';

const { server, config, enrollment } = createApp();

server.listen(config.port, config.host, () => {
  const lan = lanAddresses().map((address) => `http://${address}:${config.port}`);
  console.log('Serviciul de verificare a pornit.');
  console.log(`  pe acest calculator:  http://localhost:${config.port}`);
  for (const url of lan) console.log(`  în rețeaua locală:    ${url}`);
  // Doar dispozitivele inscrise primesc cifrele. Cheia de inscriere apare numai aici, in terminal.
  console.log(`  dispozitive înscrise: ${enrollment.count()}`);
  console.log('  trackpad:             npm run trackpad (pe acest calculator se înscrie singur)');
  const built = existsSync(config.helperAppFile);
  console.log(`  aplicația helper:     ${built ? 'pagina o dă la descărcare' : 'npm run app o construiește, apoi pagina o dă la descărcare'}`);
  // cheia venita din mediu nu se scrie in terminal: jurnalele pot ajunge la altii
  const shownKey = process.env.DEVICE_KEY ? '<DEVICE_KEY>' : config.deviceKey;
  console.log(`  telefon, o dată:      <adresa https a serviciului>/device/#key=${shownKey}`);
  console.log('                        apoi scanează codul QR din pagina deschisă prin https.');
  if (!enrollment.strongKey) {
    console.log('  DEVICE_KEY e prea scurtă: folosește cel puțin 16 caractere aleatoare.');
  }
  if (config.siteSecret === DEV_SITE_SECRET) {
    console.log('  SITE_SECRET nu e setat: se folosește secretul de dezvoltare.');
  }
});
