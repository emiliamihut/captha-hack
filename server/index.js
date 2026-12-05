import { createApp } from './app.js';
import { DEV_SITE_SECRET, lanAddresses } from './config.js';

const { server, config } = createApp();

server.listen(config.port, config.host, () => {
  const lan = lanAddresses().map((address) => `http://${address}:${config.port}`);
  console.log('Serviciul de verificare a pornit.');
  console.log(`  pe acest calculator:  http://localhost:${config.port}`);
  for (const url of lan) console.log(`  în rețeaua locală:    ${url}`);
  console.log(`  pagina de dispozitiv: ${lan[0] ?? `http://localhost:${config.port}`}/device/`);
  if (config.siteSecret === DEV_SITE_SECRET) {
    console.log('  SITE_SECRET nu e setat: se folosește secretul de dezvoltare.');
  }
});
