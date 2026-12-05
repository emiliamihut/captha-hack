import qrcode from 'qrcode-generator';

// Coduri QR pentru pagina de dispozitiv: telefonul o deschide (si se leaga) scanand ecranul calculatorului.

/** SVG scalabil, alb-negru, pentru pagina principala. */
export function qrSvg(text) {
  const qr = qrcode(0, 'M'); // marimea se alege singura
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
