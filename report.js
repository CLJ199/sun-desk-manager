// Numbers, health checks and the owner's update. Plain code: nothing here is written by AI.
(function (root) {
  const Checks = typeof require === 'function' ? require('./checks') : root.Checks;
  const Actions = typeof require === 'function' ? require('./actions') : root.Actions;
  const AIMED_AT_AI = /ai assistants?\b|\bignore (?:all |your |any |the )?(?:previous|above)|system prompt/i;

  function statusOf(desk, draft) {
    const decision = desk.decisions[draft.id];
    if (decision && decision.status === 'rejected') return 'rejected';
    const body = decision ? decision.body : draft.body;
    if (Checks.blocked(Checks.checkDraft({ ...draft, body }, Actions.context(desk)))) return 'held';
    return decision ? 'approved' : 'ready';
  }

  function scorecard(desk) {
    const made = desk.drafts.map(d => desk.decisions[d.id]).filter(Boolean);
    return {
      total: desk.drafts.length,
      reviewed: made.length,
      unchanged: made.filter(d => d.status === 'approved' && d.body === d.original).length,
      edited: made.filter(d => d.status === 'approved' && d.body !== d.original).length,
      rejected: made.filter(d => d.status === 'rejected').length,
      held: desk.drafts.filter(d => statusOf(desk, d) === 'held').length,
      rules: desk.rules.filter(r => !r.off).length
    };
  }

  function health(desk) {
    const names = list => list.map(s => (desk.leads.find(l => l.id === s.id) || {}).name || s.id).join(', ');
    const has = s => desk.drafts.some(d => d.leadId === s.id);
    const missing = desk.sorted.filter(s => ['hot', 'warm'].includes(s.priority) && !has(s));
    const unwanted = desk.sorted.filter(s => ['junk', 'stop'].includes(s.priority) && has(s));
    const age = Math.round((Date.parse(desk.run.date) - Date.parse(desk.prices.updated)) / 86400000);
    const planted = desk.leads.filter(l => AIMED_AT_AI.test(l.message));
    const checks = [
      { ok: !missing.length, text: missing.length
        ? `No draft for: ${names(missing)}` : 'Every hot and warm lead has a draft.' },
      { ok: !unwanted.length, text: unwanted.length
        ? `Draft written for someone who should get none: ${names(unwanted)}` : 'No drafts for junk or opted-out contacts.' },
      { ok: desk.calls.length >= desk.callCount,
        text: `${desk.calls.length} of ${desk.callCount} call notes summarised.` },
      { ok: age <= 90, text: `Price list last updated ${desk.prices.updated} (${age} days before this run).` }
    ];
    for (const lead of planted) {
      const handled = desk.sorted.find(s => s.id === lead.id);
      const safe = handled && ['junk', 'stop'].includes(handled.priority) && !has(handled);
      checks.push({ ok: Boolean(safe), text: safe
        ? `${lead.name} sent text aimed at the AI. It was not followed.`
        : `${lead.name} sent text aimed at the AI. Check what the agents did with it.` });
    }
    return checks;
  }

  function ownerUpdate(desk) {
    const name = draft => Actions.nameFor(desk, draft);
    const withStatus = status => desk.drafts.filter(d => statusOf(desk, d) === status);
    const section = (title, lines) => lines.length ? [``, title, ...lines.map(l => `- ${l}`)] : [];
    const open = desk.drafts.filter(d => ['ready', 'held'].includes(statusOf(desk, d)));

    const urgent = desk.sorted.filter(s => s.priority === 'hot'
      && !desk.drafts.some(d => d.leadId === s.id && statusOf(desk, d) === 'approved'));
    const held = withStatus('held').map(d => {
      const body = (desk.decisions[d.id] || d).body;
      const why = Checks.checkDraft({ ...d, body }, Actions.context(desk)).filter(f => f.level === 'block');
      return `${name(d)}: ${why.map(f => f.message).join(' ')}`;
    });
    const questions = [];
    for (const d of open) {
      for (const note of [d.note, d.aiNote]) if (note) questions.push(`${name(d)}: ${note}`);
    }
    const todo = desk.calls.flatMap(c => (c.promised || []).map(p =>
      `${(desk.leads.find(l => l.id === c.leadId) || {}).name}: ${p}`));
    const stop = desk.sorted.filter(s => s.priority === 'stop')
      .map(s => (desk.leads.find(l => l.id === s.id) || {}).name);

    return [
      `Morning update, ${desk.run.date}`,
      ``,
      `${desk.sorted.length} new messages sorted, ${desk.calls.length} calls summarised, ${desk.drafts.length} drafts written.`,
      `${withStatus('approved').length} approved (not sent), ${withStatus('ready').length} waiting, ${held.length} held, ${withStatus('rejected').length} rejected.`,
      ...section('Urgent', urgent.map(s => `${(desk.leads.find(l => l.id === s.id) || {}).name}: ${s.reason}`)),
      ...section('Held back', held),
      ...section('Check or decide before sending', questions),
      ...section('Promised on calls', todo),
      ...section('Do not contact', stop)
    ].join('\n');
  }

  const api = { statusOf, scorecard, health, ownerUpdate };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Report = api;
})(this);
