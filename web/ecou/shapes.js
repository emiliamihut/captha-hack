
export const SHAPE_NAMES = {
    circle: 'Cerc',
    heart: 'Inimă',
    star: 'Stea',
    eight: 'Cifra opt',
    spiral: 'Spirală',
  };
  
  // Genereaza punctele figurii de referinta.
  export function getShape(shape) {
    const points = [];
    const n = 160;
  
    switch (shape) {
  
      case 'circle':
        for (let i = 0; i <= n; i++) {
          const t = 2 * Math.PI * i / n;
  
          points.push([
            Math.sin(t),
            -Math.cos(t)
          ]);
        }
        break;
  
      case 'heart':
        for (let i = 0; i <= n; i++) {
          const t = 2 * Math.PI * i / n;
  
          const x = 16 * Math.pow(Math.sin(t), 3);
  
          const y = 13 * Math.cos(t)
                  - 5 * Math.cos(2 * t)
                  - 2 * Math.cos(3 * t)
                  - Math.cos(4 * t);
  
          points.push([x / 16, -y / 16]);
        }
        break;
  
      case 'star':
        for (let i = 0; i <= 10; i++) {
          const angle = i * Math.PI / 5 - Math.PI / 2;
  
          const radius = i % 2 === 0 ? 1 : 0.45;
  
          points.push([
            radius * Math.cos(angle),
            radius * Math.sin(angle)
          ]);
        }
        break;
  
      case 'eight':
        for (let i = 0; i <= n; i++) {
          const t = 2 * Math.PI * i / n;
  
          points.push([
            Math.sin(2 * t) / 2,
            Math.sin(t)
          ]);
        }
        break;
  
      case 'spiral':
        for (let i = 0; i <= n; i++) {
          const t = 6 * Math.PI * i / n;
          const radius = i / n;
  
          points.push([
            radius * Math.cos(t),
            radius * Math.sin(t)
          ]);
        }
        break;
  
      default:
        throw new Error('Figura primită nu este disponibilă.');
    }
  
    return points;
  }
  
  // Afiseaza figura astfel incat primul ei punct
  // sa coincida cu punctul primit de la server.
  export function drawGuide(svg, shape, start) {
    const width = svg.clientWidth;
    const height = svg.clientHeight;
  
    if (!width || !height) return;
  
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  
    const points = getShape(shape);
  
    const first = points[0];
  
    const relative = points.map(([x, y]) => [
      x - first[0],
      y - first[1]
    ]);
  
    const startX = start[0] * width;
    const startY = start[1] * height;
  
    const margin = 20;
    let scale = Math.min(width, height) * 0.4;
  
    // Pastram intreaga figura in interiorul panzei.
    for (const [x, y] of relative) {
  
      if (x > 0) {
        scale = Math.min(scale, (width - startX - margin) / x);
      }
  
      if (x < 0) {
        scale = Math.min(scale, (startX - margin) / -x);
      }
  
      if (y > 0) {
        scale = Math.min(scale, (height - startY - margin) / y);
      }
  
      if (y < 0) {
        scale = Math.min(scale, (startY - margin) / -y);
      }
    }
  
    scale = Math.max(0, scale);
  
    const coordinates = relative.map(([x, y]) =>
      `${startX + x * scale},${startY + y * scale}`
    ).join(' ');
  
    const line = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'polyline'
    );
  
    line.setAttribute('points', coordinates);
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', '#64748B');
    line.setAttribute('stroke-width', '2.5');
    line.setAttribute('stroke-dasharray', '6 6');
    line.setAttribute('stroke-linejoin', 'round');
  
    svg.replaceChildren(line);
  }

  