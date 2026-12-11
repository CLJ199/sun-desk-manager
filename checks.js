// Fact checks that need no AI. Shared by the command line, the server and the browser.
(function (root) {
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
    'august', 'september', 'october', 'november', 'december'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function checkDraft(draft, ctx) {
    const { prices, leads, rules = [], runDate } = ctx;
    const body = String(draft.body || '');
    const text = `${draft.subject || ''}\n${body}`;
    const found = [];
    const block = (message, extra) => found.push({ level: 'block', message, ...extra });
    const warn = message => found.push({ level: 'warn', message });

    if (!body.trim()) block('The draft is empty.');

    // Recipient
    const lead = leads.find(l => l.id === draft.leadId);
    if (draft.type === 'email') {
      if (!lead) block('No matching lead for this email.');
      else {
        const sorted = (ctx.sorted || []).find(s => s.id === lead.id);
        if (sorted && sorted.priority === 'stop') block(`${lead.name} asked not to be contacted.`);
        if (sorted && sorted.priority === 'junk') block('This lead was marked as junk.');
        const first = lead.name.split(' ')[0];
        const greeting = body.match(/^\s*(?:hi|hello|dear)\s+([^\s,!:]+)/i);
        if (!greeting) warn('No greeting with the person\'s name.');
        else if (greeting[1].toLowerCase() !== first.toLowerCase()) {
          block(`Greets "${greeting[1]}" but this email goes to ${first}.`);
        }
      }
    }

    // Prices
    const listed = [];
    for (const id of draft.services || []) {
      const service = prices.services.find(s => s.id === id);
      if (service) listed.push(service);
      else block(`Unknown service "${id}".`);
    }
    const allowed = (listed.length ? listed : prices.services).map(s => s.price);
    // A price the owner agreed to for one person and one service only.
    const agreed = (ctx.exceptions || []).filter(e =>
      e.leadId === draft.leadId && (draft.services || []).includes(e.serviceId));
    for (const m of text.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)) {
      const amount = Number(m[1].replace(/,/g, ''));
      if (allowed.includes(amount)) continue;
      const exception = agreed.find(e => e.price === amount);
      if (exception) {
        warn(`Owner-approved price $${amount}: ${exception.reason}`);
        continue;
      }
      const old = prices.services.find(s => s.oldPrice === amount);
      // Which service an owner exception would apply to, if it is clear.
      const service = listed.find(s => s.oldPrice === amount) || (listed.length === 1 ? listed[0] : null);
      block(old
        ? `Wrong price: $${amount} is the old price for ${old.name}. It is now $${old.price}.`
        : `Wrong price: $${amount} is not on the current price list for this service.`,
      service ? { price: amount, serviceId: service.id } : {});
    }

    // Offers nobody approved
    const offer = text.match(/\d+\s?%\s?off|\bdiscount(?:s|ed)?\b|(?<!feel )\bfree\b(?!\s+estimate)|\bguarantee[ds]?\b/i);
    if (offer) block(`Offer not approved: "${offer[0]}".`);

    // Unfinished text
    const gap = text.match(/\[[^\]]*\]|\bTBD\b|\bXXX+\b/);
    if (gap) block(`Unfinished placeholder: "${gap[0]}".`);

    // Weekday that does not match the date
    const year = Number(runDate.slice(0, 4));
    const month = Number(runDate.slice(5, 7)) - 1;
    const dates = new RegExp(`\\b(${DAYS.join('|')}),?\\s+(${MONTHS.join('|')})\\s+(\\d{1,2})\\b`, 'gi');
    for (const m of text.matchAll(dates)) {
      const wanted = MONTHS.indexOf(m[2].toLowerCase());
      const real = DAYS[new Date(Date.UTC(wanted < month ? year + 1 : year, wanted, Number(m[3]))).getUTCDay()];
      if (real.toLowerCase() !== m[1].toLowerCase()) block(`${m[2]} ${m[3]} is a ${real}, not a ${m[1]}.`);
    }

    // Rules learned from earlier corrections
    for (const rule of rules) {
      if (!rule.off && rule.phrase && text.toLowerCase().includes(rule.phrase.toLowerCase())) {
        block(`Breaks a learned rule: ${rule.text}`);
      }
    }
    return found;
  }

  const blocked = found => found.some(f => f.level === 'block');
  const api = { checkDraft, blocked };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Checks = api;
})(this);
