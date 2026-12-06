import { generateDeviceKey } from '/shared/device-channel.js';

// Cheile de dispozitiv ale browserului.

export const KEY_KEY = 'esti-uman.device-key';
const KEY_DB = 'esti-uman';

const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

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
    return generateDeviceKey();
  }
}
