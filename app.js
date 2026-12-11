// All text is added with textContent, so draft or customer text is never run as HTML.
const desk = window.DESK;
const { checkDraft, blocked } = window.Checks;
const { apply, context, needsReason, nameFor } = window.Actions;
const { statusOf, scorecard, health, ownerUpdate } = window.Report;
const KEY = `morning-desk:${desk.name}`;
const MUTABLE = ['decisions', 'rules', 'exceptions', 'history'];

if (!desk.live) {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const key of MUTABLE) if (saved[key]) desk[key] = saved[key];
}

// What has been typed but not saved, so one decision does not wipe work on another draft.
const pending = {};
let filter = 'all';

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
const $ = id => document.getElementById(id);

// Simple line icons, drawn on a 24 by 24 grid.
const ICONS = {
  overview: 'M3 11l9-8 9 8M5 10v10h14V10', update: 'M4 5h16v11H9l-5 4z',
  review: 'M4 20h4L20 8l-4-4L4 16zM14 6l4 4', outbox: 'M21 3L3 10l7 3 3 7zM10 13l11-10',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  'lead-list': 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6',
  'call-list': 'M5 4h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c0 1-1 1-2 1C10 21 3 14 3 6c0-1 1-2 2-2z',
  contacts: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 010 7M19 15c2 1 3 3 3 6',
  jobs: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18', marketing: 'M3 10v4h4l9 5V5L7 10zM19 9a4 4 0 010 6',
  agents: 'M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v5M16.5 18.5h5', rules: 'M5 4h13v16H5zM9 8h6M9 12h6M9 16h3',
  health: 'M3 12h4l2-6 4 12 2-6h6', 'history-list': 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  reports: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6', 'price-list': 'M3 12V4h8l10 10-8 8zM8 8h.01',
  integrations: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4', team: 'M12 3l8 3v6c0 5-3 8-8 9-5-1-8-4-8-9V6z',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 015 0c0 2-2.5 2-2.5 4M12 17h.01',
  check: 'M4 12l5 5L20 6',
  bell: 'M6 10a6 6 0 0112 0c0 5 2 7 2 7H4s2-2 2-7zM10 20.5a2 2 0 004 0'
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
const chip = (name, tone) => {
  const node = el('span', { className: 'chip' }, icon(name));
  if (tone) node.dataset.tone = tone;
  return node;
};

// The same person keeps the same colour everywhere.
function avatar(draft) {
  const lead = desk.leads.find(l => l.id === draft.leadId);
  const initials = lead ? lead.name.split(' ').map(w => w[0]).join('').slice(0, 2) : '#';
  const node = el('span', { className: 'avatar', textContent: initials, ariaHidden: 'true' });
  node.dataset.tone = ['sky', 'peach', 'rose', 'mint', ''][Math.max(0, desk.drafts.indexOf(draft)) % 5];
  return node;
}

function renderOverview() {
  const status = d => statusOf(desk, d);
  const needs = desk.drafts.filter(d => status(d) === 'held' || status(d) === 'ready');
  const held = desk.drafts.filter(d => status(d) === 'held').length;
  $('headline').textContent = needs.length
    ? `${needs.length} draft${needs.length > 1 ? 's' : ''} waiting on you${held ? `, ${held} held by the checks` : ''}.`
    : 'Every draft has been dealt with.';

  const score = scorecard(desk);
  const ring = el('div', { className: 'ring' }, el('div', {},
    el('strong', { textContent: `${score.reviewed}/${score.total}` }), el('span', { textContent: 'reviewed' })));
  ring.style.setProperty('--done', score.total ? (100 * score.reviewed) / score.total : 0);
  $('progress').replaceChildren(ring);

  $('attention').replaceChildren(...(needs.length ? needs.map(draft => {
    const found = checkDraft(draft, context(desk)).find(f => f.level === 'block');
    const why = status(draft) === 'held' && found ? found.message : draft.aiNote || draft.note || draft.subject;
    const badge = el('span', { className: 'badge', textContent: status(draft) === 'held' ? 'Held' : 'Waiting' });
    badge.dataset.status = status(draft);
    return el('a', { className: 'need', href: '#review' }, avatar(draft),
      el('div', {}, el('strong', { textContent: nameFor(desk, draft) }),
        el('span', { className: 'why', textContent: why })), badge);
  }) : [el('p', { textContent: 'Nothing is waiting.' })]));

  const step = (name, tone, title, detail) => el('li', {}, chip(name, tone),
    el('div', {}, el('strong', { textContent: title }), el('span', { className: 'why', textContent: detail })));
  $('flow').replaceChildren(
    step('lead-list', 'sky', 'Lead sorter', `${desk.sorted.length} messages ranked`),
    step('call-list', 'peach', 'Call summariser', `${desk.calls.length} calls summarised`),
    step('review', '', 'Follow-up drafter', `${desk.drafts.length} drafts written`),
    step('check', 'mint', 'Fact checks', `${held} held right now`),
    step('team', 'rose', 'You', `${score.reviewed} of ${score.total} reviewed`));
}
const leadName = id => (desk.leads.find(l => l.id === id) || {}).name || 'Everyone';
const time = iso => new Date(iso).toLocaleTimeString();

async function act(action) {
  if (desk.live) {
    const res = await fetch('/api/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ run: desk.name, action })
    });
    const value = await res.json();
    if (!res.ok) throw new Error(value.error);
    Object.assign(desk, value);
  } else {
    // Work on a copy so a refused action changes nothing.
    const next = JSON.parse(JSON.stringify(desk));
    apply(next, action);
    for (const key of MUTABLE) desk[key] = next[key];
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(MUTABLE.map(k => [k, desk[k]]))));
  }
}

async function copy(text, button) {
  const label = button.textContent;
  let done = true;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    done = false;
    button.textContent = 'Copy blocked: select the text instead';
  }
  setTimeout(() => { button.textContent = label; }, 2000);
  return done;
}

// Approved messages already copied out, remembered in this browser only.
const COPIED = `${KEY}:copied`;
const copied = new Set(JSON.parse(localStorage.getItem(COPIED) || '[]'));
const copyKey = draft => `${draft.id}:${desk.decisions[draft.id].at}`;
const toCopy = () => desk.drafts.filter(d => statusOf(desk, d) === 'approved' && !copied.has(copyKey(d)));

const alertBadge = (count, title) =>
  el('span', { className: 'alert', title }, icon('bell'), el('span', { textContent: count }));

// The bell at the top lists everything waiting on the person.
function setBell(open) {
  const unsent = toCopy();
  const problems = health(desk).filter(c => !c.ok);
  const items = [
    ...open.map(d => ['#review', nameFor(desk, d),
      statusOf(desk, d) === 'held' ? 'Held: needs a fix' : 'Waiting for your review']),
    ...unsent.map(d => ['#outbox', nameFor(desk, d), 'Approved: still to copy and send']),
    ...problems.map(c => ['#health', 'Run health', c.text])
  ];
  const bell = $('bell');
  const summary = bell.querySelector('summary');
  summary.replaceChildren(icon('bell'),
    ...(items.length ? [el('span', { className: 'count', textContent: items.length })] : []));
  summary.setAttribute('aria-label', `${items.length} notifications`);
  bell.classList.toggle('ringing', items.length > 0);
  bell.querySelector('.bell-list').replaceChildren(
    el('strong', { textContent: items.length ? 'Needs your action' : 'Nothing needs you' }),
    ...items.map(([href, who, what]) => {
      const link = el('a', { href }, el('b', { textContent: who }), el('span', { textContent: what }));
      link.addEventListener('click', () => { bell.open = false; });
      return link;
    }));
}

// A red count wherever something is waiting on the person.
function setAlerts() {
  const waiting = desk.drafts.filter(d => ['held', 'ready'].includes(statusOf(desk, d)));
  const open = waiting.length;
  const counts = {
    review: [open, 'drafts need your review'],
    outbox: [toCopy().length, 'approved messages still to copy and send'],
    health: [health(desk).filter(c => !c.ok).length, 'run health problems']
  };
  setBell(waiting);
  for (const [id, [count, meaning]] of Object.entries(counts)) {
    for (const target of document.querySelectorAll(`nav a[href="#${id}"], #${id} > h2`)) {
      target.querySelector('.alert')?.remove();
      if (count) {
        target.append(alertBadge(count, `${count} ${meaning}`));
      }
    }
  }
  document.title = `${open ? `(${open}) ` : ''}Sun Desk Manager (demo)`;
}

const LABELS = { held: 'Held', ready: 'Waiting for you', approved: 'Approved, not sent', rejected: 'Rejected' };

function draftCard(draft) {
  const decision = desk.decisions[draft.id];
  const typed = pending[draft.id] || {};
  const savedBody = decision ? decision.body : draft.body;
  const text = typed.body ?? savedBody;
  const body = el('textarea', { rows: Math.max(4, text.split('\n').length + 1), value: text });
  const reason = el('input', { type: 'text', maxLength: 300, value: typed.reason || '' });
  const rule = el('input', { type: 'text', maxLength: 300, value: typed.rule || '' });
  const phrase = el('input', { type: 'text', maxLength: 100, value: typed.phrase || '' });
  const badge = el('span', { className: 'badge' });
  const problems = el('ul', { className: 'problems' });
  const approve = el('button', { type: 'button', textContent: 'Approve', className: 'primary' });
  const reject = el('button', { type: 'button', textContent: 'Reject' });
  const error = el('p', { className: 'error', role: 'alert' });
  const savedNote = el('p', { className: 'note' });
  const hint = el('p', { className: 'hint' });
  const field = (label, input) => el('label', {}, label, input);
  const teach = el('details', { open: Boolean(typed.open || draft.note || draft.aiNote) },
    el('summary', { textContent: 'Reason and teaching' }),
    hint,
    field('Reason: what was wrong, or how you resolved it', reason),
    field('Rule for next time', rule),
    field('Exact words to block from now on (optional, needs a rule)', phrase));

  const run = async action => {
    error.textContent = '';
    try {
      await act(action);
      if (action.type === 'decide') delete pending[draft.id];
      render();
    } catch (err) {
      teach.open = true;
      error.textContent = err.message;
    }
  };
  const values = () => ({ body: body.value, reason: reason.value, rule: rule.value, phrase: phrase.value });

  function problem(finding) {
    const item = el('li', { className: finding.level, textContent: finding.message });
    if (finding.serviceId && draft.leadId) {
      const button = el('button', { type: 'button', className: 'small',
        textContent: `Owner approves $${finding.price} for ${leadName(draft.leadId)} only` });
      button.addEventListener('click', () =>
        run({ type: 'exception', id: draft.id, price: finding.price, ...values() }));
      item.append(button);
    }
    return item;
  }

  function recheck() {
    const found = checkDraft({ ...draft, body: body.value }, context(desk));
    const changed = body.value !== savedBody;
    const status = changed ? (blocked(found) ? 'held' : 'ready') : statusOf(desk, draft);
    badge.textContent = LABELS[status];
    badge.dataset.status = status;
    problems.replaceChildren(...(found.length ? found : [{ level: 'ok', message: 'Passed the fact checks' }])
      .map(problem));
    approve.disabled = blocked(found);
    hint.textContent = needsReason(draft, body.value) ? 'A reason is required to approve this draft.' : '';
    const dirty = changed || [reason, rule, phrase].some(i => i.value.trim());
    savedNote.classList.toggle('unsaved', Boolean(dirty));
    savedNote.textContent = dirty ? 'Not saved yet. Press Approve or Reject to save.'
      : decision ? `Saved: ${decision.status} at ${time(decision.at)}` : '';
  }

  for (const input of [body, reason, rule, phrase]) {
    input.addEventListener('input', () => {
      pending[draft.id] = { ...values(), open: teach.open };
      recheck();
    });
  }
  approve.addEventListener('click', () => run({ type: 'decide', id: draft.id, status: 'approved', ...values() }));
  reject.addEventListener('click', () => run({ type: 'decide', id: draft.id, status: 'rejected', ...values() }));
  recheck();

  const lead = desk.leads.find(l => l.id === draft.leadId);
  const sorted = lead && desk.sorted.find(s => s.id === lead.id);
  const card = el('article', {},
    el('div', { className: 'draft-head' },
      avatar(draft),
      el('div', {}, el('h3', {}, lead ? `Email to ${lead.name}` : 'Social post',
        el('span', { textContent: lead ? `${draft.subject} · ${lead.email}` : draft.subject }))),
      badge),
    lead && el('details', { className: 'source' },
      el('summary', { textContent: 'What they wrote' }),
      el('blockquote', { textContent: lead.message }),
      sorted && el('p', { textContent: `Sorted as ${sorted.priority}: ${sorted.reason}` })),
    problems,
    draft.note && el('p', { className: 'ai', textContent: `Drafter's note: ${draft.note}` }),
    draft.aiNote && el('p', { className: 'ai', textContent: `AI second opinion: ${draft.aiNote}` }),
    field('Draft (edit to correct it)', body),
    teach,
    el('div', { className: 'actions' }, approve, reject), savedNote, error);
  card.dataset.id = draft.id;
  return card;
}

// A cell is plain text, or an element built with el().
function table(headings, rows) {
  return el('div', { className: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, ...headings.map(h => el('th', { textContent: h })))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map(c => el('td', {}, c)))))));
}

function callCard(call) {
  const line = (label, items, className) => items && items.length
    && el('p', { className: className || '' }, el('strong', { textContent: `${label}: ` }), items.join('; '));
  return el('div', { className: 'call' },
    el('h3', { textContent: leadName(call.leadId) }),
    el('p', { textContent: call.summary }),
    line('Promised', call.promised),
    line('Watch out', call.watchOut, 'watch'));
}

function longDate(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const FILTERS = {
  all: ['All', () => true],
  attention: ['Needs attention', d => statusOf(desk, d) === 'held'
    || (!desk.decisions[d.id] && Boolean(d.note || d.aiNote))],
  ready: ['Waiting', d => statusOf(desk, d) === 'ready'],
  approved: ['Approved', d => statusOf(desk, d) === 'approved'],
  rejected: ['Rejected', d => statusOf(desk, d) === 'rejected']
};

// Hides cards instead of rebuilding them, so typed text stays put.
function showFiltered() {
  for (const card of $('drafts').querySelectorAll('article')) {
    card.hidden = !FILTERS[filter][1](desk.drafts.find(d => d.id === card.dataset.id));
  }
  for (const button of $('filters').children) button.ariaPressed = String(button.dataset.filter === filter);
}

function render() {
  const count = status => desk.drafts.filter(d => statusOf(desk, d) === status).length;
  $('run').textContent = `${longDate(desk.run.date)} · ${desk.run.label}`;
  $('summary').replaceChildren(...[
    [desk.sorted.length, 'leads sorted', 'lead-list', 'sky'], [desk.calls.length, 'calls summarised', 'call-list', 'peach'],
    [count('ready'), 'drafts waiting', 'review', ''], [count('held'), 'held back', 'team', 'rose'],
    [count('approved'), 'approved', 'check', 'mint']
  ].map(([n, label, name, tone]) => {
    const tile = el('li', {}, chip(name), el('strong', { textContent: n }),
      el('span', { className: 'label', textContent: label }));
    if (tone) tile.dataset.tone = tone;
    return tile;
  }));
  renderOverview();

  const score = scorecard(desk);
  $('score').textContent = `Reviewed ${score.reviewed} of ${score.total}. Approved unchanged: ${score.unchanged}. `
    + `Approved after editing: ${score.edited}. Rejected: ${score.rejected}. Active rules: ${score.rules}.`;
  $('owner-update').textContent = ownerUpdate(desk);

  $('filters').replaceChildren(...Object.entries(FILTERS).map(([key, [label, match]]) => {
    const button = el('button', { type: 'button', className: 'small',
      textContent: `${label} (${desk.drafts.filter(match).length})` });
    button.dataset.filter = key;
    button.addEventListener('click', () => { filter = key; showFiltered(); });
    return button;
  }));
  $('drafts').replaceChildren(...desk.drafts.map(draftCard));
  showFiltered();

  const ready = desk.drafts.filter(d => statusOf(desk, d) === 'approved');
  $('approved').replaceChildren(...(ready.length ? ready.map(draft => {
    const lead = desk.leads.find(l => l.id === draft.leadId);
    const message = (lead ? `To: ${lead.email}\nSubject: ${draft.subject}\n\n` : '') + desk.decisions[draft.id].body;
    const button = el('button', { type: 'button', className: 'small', textContent: 'Copy' });
    const waiting = !copied.has(copyKey(draft));
    const flag = waiting && el('span', { className: 'flag', textContent: 'Still to send' });
    button.addEventListener('click', async () => {
      if (!(await copy(message, button))) return;
      copied.add(copyKey(draft));
      localStorage.setItem(COPIED, JSON.stringify([...copied]));
      flag?.remove();
      setAlerts();
    });
    return el('div', { className: 'row' },
      el('span', { textContent: `${lead ? lead.name : 'Social post'}: ${draft.subject}` }),
      el('div', { className: 'row-end' }, flag, button));
  }) : [el('p', { textContent: 'Nothing approved yet.' })]));

  $('leads').replaceChildren(table(['Priority', 'Who', 'Their message', 'Why', 'Next step'], desk.sorted.map(s => {
    const lead = desk.leads.find(l => l.id === s.id);
    const tag = el('span', { className: 'tag', textContent: s.priority });
    tag.dataset.level = s.priority;
    return [tag, lead.name, lead.message, s.reason, s.nextStep];
  })));
  $('calls').replaceChildren(...desk.calls.map(callCard));

  const corrections = Object.entries(desk.decisions).filter(([, d]) => d.reason || d.status === 'rejected');
  const whoFor = id => { const draft = desk.drafts.find(d => d.id === id); return draft ? nameFor(desk, draft) : id; };
  $('log').replaceChildren(
    el('h3', { textContent: 'Corrections' }),
    corrections.length
      ? table(['Draft', 'Decision', 'Reason'], corrections.map(([id, d]) => [whoFor(id), d.status, d.reason]))
      : el('p', { textContent: 'None yet.' }),
    el('h3', { textContent: 'Rules the drafter follows next time' }),
    ...(desk.rules.length ? desk.rules.map((r, index) => {
      const button = el('button', { type: 'button', className: 'small', textContent: r.off ? 'Switch on' : 'Switch off' });
      button.addEventListener('click', async () => { await act({ type: 'rule', index }); render(); });
      return el('div', { className: r.off ? 'row off' : 'row' },
        el('span', { textContent: r.phrase ? `${r.text} (blocks "${r.phrase}")` : r.text }), button);
    }) : [el('p', { textContent: 'None yet.' })]),
    el('h3', { textContent: 'Owner-approved exceptions' }),
    ...(desk.exceptions.length ? desk.exceptions.map(e =>
      el('p', { textContent: `$${e.price} for ${leadName(e.leadId)}: ${e.reason}` }))
      : [el('p', { textContent: 'None.' })]));

  $('checks').replaceChildren(el('ul', { className: 'health' }, ...health(desk).map(c =>
    el('li', { className: c.ok ? 'good' : 'bad', textContent: c.text }))));
  $('history').replaceChildren(desk.history.length
    ? table(['Time', 'What happened'], [...desk.history].reverse().map(h =>
      [new Date(h.at).toLocaleString('en-GB'), h.text]))
    : el('p', { textContent: 'Nothing recorded yet.' }));
  setAlerts();
}

const AGENTS = [
  ['Lead sorter', 'Ranks new messages by urgency and flags junk and opt-outs.'],
  ['Call summariser', 'Turns call notes into facts, promises and things to watch.'],
  ['Follow-up drafter', 'Writes replies using the price list and learned rules.'],
  ['Quality checker', 'Gives a second opinion on meaning and tone.']
];

// Tabs that show what a full product would have. None of these do anything yet.
const NOT_BUILT = {
  inbox: ['Inbox', ['Read new email, texts and web forms as they arrive', 'Pass each one to the lead sorter']],
  calendar: ['Calendar', ['Show technician availability', 'Offer only visit times that are really free']],
  contacts: ['Contacts', ['One record per customer with every message and call', 'Keep the do-not-contact list in one place']],
  jobs: ['Jobs and quotes', ['Track quotes sent, accepted and expired', 'Remember a price promised on the phone']],
  marketing: ['Marketing', ['Plan social posts and newsletters', 'Check each offer against what the owner approved']],
  reports: ['Reports', ['Response time to urgent leads', 'How often drafts need fixing, week by week']],
  integrations: ['Integrations', ['Connect email, calendar and customer software', 'Show when a connection stops working']],
  team: ['Team and access', ['Separate logins for owner and reviewer', 'Control who can approve prices']],
  settings: ['Settings', ['Business hours, tone of voice and sign-off', 'Time of the morning run']],
  help: ['Help', ['How to review a draft', 'What to do when a run fails']]
};

for (const [id, [title, features]] of Object.entries(NOT_BUILT)) {
  document.querySelector('main').append(el('section', { id },
    el('h2', { textContent: title }),
    el('div', { className: 'panel preview' },
      chip(id),
      el('span', { className: 'pill', textContent: 'Not built yet' }),
      el('p', { textContent: 'A preview of what this tab would do:' }),
      el('ul', {}, ...features.map(f => el('li', { textContent: f }))))));
}

$('team-list').replaceChildren(...AGENTS.map(([name, role]) =>
  el('div', { className: 'row' }, el('strong', { textContent: name }), el('span', { textContent: role }))),
  el('p', { textContent: 'The agents run from Claude Code with /morning, not from this page.' }));
$('prices').replaceChildren(table(['Service', 'Price now', 'Previous price'], desk.prices.services.map(s =>
  [s.name, `$${s.price}`, s.oldPrice ? `$${s.oldPrice}` : ''])));

for (const link of document.querySelectorAll('nav a')) link.prepend(icon(link.hash.slice(1)));

// One tab at a time, chosen by the address after "#".
function showTab() {
  const sections = [...document.querySelectorAll('main > section')];
  const current = sections.some(s => `#${s.id}` === location.hash) ? location.hash : '#overview';
  for (const section of sections) section.hidden = `#${section.id}` !== current;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.getAttribute('href') === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
}
addEventListener('hashchange', showTab);

$('reset').addEventListener('click', async () => {
  await act({ type: 'reset' });
  for (const id of Object.keys(pending)) delete pending[id];
  render();
});
// Clicking elsewhere, or pressing Escape, closes the notification list.
document.addEventListener('click', e => { if (!$('bell').contains(e.target)) $('bell').open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('bell').open = false; });
$('copy-update').addEventListener('click', e => copy($('owner-update').textContent, e.target));
if (desk.live && desk.runs.length > 1) {
  const select = $('runs');
  select.hidden = false;
  select.append(...desk.runs.map(name => el('option', {
    value: name, textContent: name === 'sample' ? 'Sample run' : name, selected: name === desk.name
  })));
  select.addEventListener('change', () => { location.href = `/?run=${select.value}${location.hash}`; });
}
render();
showTab();
