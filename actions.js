// Everything a reviewer can do, with its rules. Used by the server and by the static page,
// so both enforce the same things.
(function (root) {
  const Checks = typeof require === 'function' ? require('./checks') : root.Checks;

  const context = desk => ({
    prices: desk.prices, leads: desk.leads, sorted: desk.sorted, rules: desk.rules,
    exceptions: desk.exceptions, runDate: desk.run.date
  });
  const clip = (value, max) => String(value || '').trim().slice(0, max);
  const nameFor = (desk, draft) =>
    (desk.leads.find(l => l.id === draft.leadId) || {}).name || draft.subject;

  // A draft that was flagged or changed cannot be approved with one click.
  const needsReason = (draft, body) => Boolean(draft.note || draft.aiNote || body !== draft.body);

  // Changes desk.decisions, desk.rules, desk.exceptions and desk.history. Throws if not allowed.
  function apply(desk, action) {
    const at = new Date().toISOString();
    const log = text => desk.history.push({ at, text });

    if (action.type === 'reset') {
      desk.decisions = {};
      log('Review started again. Learned rules and owner exceptions were kept.');
      return;
    }
    if (action.type === 'rule') {
      const rule = desk.rules[action.index];
      if (!rule) throw new Error('Unknown rule.');
      rule.off = !rule.off;
      log(`Rule switched ${rule.off ? 'off' : 'on'}: ${rule.text}`);
      return;
    }

    const draft = desk.drafts.find(d => d.id === action.id);
    if (!draft) throw new Error('Unknown draft.');
    const who = nameFor(desk, draft);
    const body = clip(action.body, 5000);
    const reason = clip(action.reason, 300);

    if (action.type === 'exception') {
      if (!draft.leadId) throw new Error('An exception needs a named customer.');
      if (!reason) throw new Error('Type the reason first, then approve the price.');
      const found = Checks.checkDraft({ ...draft, body }, context(desk))
        .find(f => f.serviceId && f.price === action.price);
      if (!found) throw new Error('There is no held price to approve.');
      desk.exceptions.push({
        leadId: draft.leadId, serviceId: found.serviceId, price: found.price, reason, date: desk.run.date
      });
      log(`Owner approved $${found.price} for ${who} only: ${reason}`);
      return;
    }

    if (action.type !== 'decide' || !['approved', 'rejected'].includes(action.status)) {
      throw new Error('Unknown action.');
    }
    if (action.status === 'rejected' && !reason) throw new Error('Say what was wrong before rejecting.');
    if (action.status === 'approved') {
      if (Checks.blocked(Checks.checkDraft({ ...draft, body }, context(desk)))) {
        throw new Error('Still held by the fact checks.');
      }
      if (needsReason(draft, body) && !reason) {
        throw new Error('This draft has a note or was changed. Say how you resolved it.');
      }
    }
    const rule = clip(action.rule, 300);
    if (rule) desk.rules.push({ at, from: draft.id, text: rule, phrase: clip(action.phrase, 100) });
    desk.decisions[draft.id] = { at, status: action.status, body, original: draft.body, reason, rule };
    const edited = body !== draft.body ? ' after editing' : '';
    log(`${action.status === 'approved' ? 'Approved' : 'Rejected'} ${who}${edited}${reason ? `: ${reason}` : ''}`);
  }

  const api = { apply, context, needsReason, nameFor };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Actions = api;
})(this);
