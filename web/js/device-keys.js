import { generateDeviceKey } from '/shared/device-channel.js';

// Identitatea de dispozitiv a acestui browser. E aceeasi pentru pagina de dispozitiv (/device/)
// si pentru telefonul care isi e singur dispozitiv (own-device.js): se inscrie o singura data.

/** Unde sta cheia de inscriere a serverului, pana cand serverul primeste dispozitivul. */
export const KEY_KEY = 'esti-uman.device-key';
const KEY_DB = 'esti-uman';

/** O cerere IndexedDB ca promisiune. */
const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/**
 * Cheile dispozitivului. Cea privata sta in IndexedDB si nu poate fi scoasa din browser.
 * null = browserul nu are WebCrypto aici (http in afara localhost).
 */
export async function deviceKeys() {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const opening = indexedDB.open(KEY_DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
    const db = await settled(opening);
    const saved = await settled(db.transaction('keys').objectStore('keys').get('device'));
    if (saved) return saved;
    const made = await generateDeviceKey();
    await settled(db.transaction('keys', 'readwrite').objectStore('keys').put(made, 'device'));
    return made;
  } catch {
    return generateDeviceKey(); // fara IndexedDB (navigare privata): chei doar pentru vizita asta
  }
}
