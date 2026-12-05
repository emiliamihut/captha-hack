// Pagina site-ului de test. Drumul unui mesaj:
//   1. omul scrie mesajul; pagina îl ține minte și îl trimite la serviciul de verificare
//   2. după probe, serviciul îl aduce înapoi aici cu ?token=…
//   3. pagina trimite mesajul și tokenul serverului acestui site, care întreabă serviciul

const DRAFT_KEY = 'carte.draft';

const form = document.querySelector('#form');
const status = document.querySelector('#status');
const list = document.querySelector('#messages');

function say(text, kind = '') {
  status.textContent = text;
  status.dataset.kind = kind;
}

async function api(method, route, body) {
  const response = await fetch(route, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { ok: response.ok, data: await response.json() };
}

function render(messages) {
  if (messages.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'Niciun mesaj încă.';
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(
    ...messages.map((message) => {
      const item = document.createElement('li');
      const text = document.createElement('p');
      text.textContent = message.text;
      const who = document.createElement('p');
      who.className = 'who';
      who.textContent = `${message.name} · ${new Date(message.at).toLocaleString('ro-RO')}`;
      item.append(text, who);
      return item;
    }),
  );
}

function fill(draft) {
  form.elements.name.value = draft.name;
  form.elements.text.value = draft.text;
}

async function publish(draft, token) {
  say('Se verifică…');
  const { ok, data } = await api('POST', '/api/messages', { ...draft, token });
  if (ok) {
    sessionStorage.removeItem(DRAFT_KEY);
    form.reset();
    render(data.messages);
    say('Mesaj publicat. Verificarea a confirmat un om.', 'ok');
  } else {
    fill(draft);
    say(`Nepublicat: ${data.message}`, 'bad');
  }
}

const { data: config } = await api('GET', '/api/config');

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const draft = { name: form.elements.name.value, text: form.elements.text.value };
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  const back = `${location.origin}/`;
  location.assign(`${config.verifyUrl}/?return=${encodeURIComponent(back)}`);
});

render((await api('GET', '/api/messages')).data.messages);

const token = new URLSearchParams(location.search).get('token');
const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null');
if (token) history.replaceState(null, '', '/');
if (token && draft) await publish(draft, token);
else if (draft) fill(draft);
