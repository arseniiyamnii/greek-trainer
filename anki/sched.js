import { fsrs, generatorParameters, Rating, State } from './vendor/ts-fsrs.mjs';

const DAY = 86400;
const stepsStr = (a) => a.map((m) => `${Math.max(1, Math.round(m))}m`);
const STATE = [State.New, State.Learning, State.Review, State.Relearning];
const reviewKind = (card) => (card.type === 2 ? 1 : card.type === 3 ? 2 : 0);

export function makeFsrs(conf) {
  const w = conf.w6.length === 21 ? conf.w6 : conf.w5.length === 19 ? conf.w5 : undefined;
  return fsrs(generatorParameters({
    w,
    request_retention: conf.desiredRetention || 0.9,
    maximum_interval: conf.maxIvl || 36500,
    enable_fuzz: true,
    enable_short_term: true,
    learning_steps: stepsStr(conf.learnSteps),
    relearning_steps: stepsStr(conf.relearnSteps),
  }));
}

export function answerFsrs(card, rating, ctx) {
  const { conf, today, nowMs, lastReviewSecs } = ctx;
  const f = makeFsrs(conf);
  const data = JSON.parse(card.data || '{}');
  const state = STATE[card.type];
  const steps = state === State.Relearning ? conf.relearnSteps : conf.learnSteps;
  const now = new Date(nowMs);
  let due = now;
  if (card.queue === 1) due = new Date(card.due * 1000);
  else if (card.queue === 2 || card.queue === 3) due = new Date(nowMs + (card.due - today) * DAY * 1000);
  const lrt = data.lrt || lastReviewSecs;
  const fc = {
    due,
    stability: data.s ?? (state === State.Review ? Math.max(card.ivl, 1) : 0),
    difficulty: data.d ?? (state === State.New ? 0 : 5),
    elapsed_days: 0,
    scheduled_days: card.ivl,
    learning_steps: state === State.Learning || state === State.Relearning ? Math.max(0, steps.length - (card.left % 1000)) : 0,
    reps: card.reps,
    lapses: card.lapses,
    state,
    last_review: lrt ? new Date(lrt * 1000) : undefined,
  };
  const { card: nc } = f.next(fc, now, rating);
  const out = { ...card };
  const secs = Math.round((nc.due.getTime() - nowMs) / 1000);
  out.reps = card.reps + 1;
  out.lapses = nc.lapses;
  if (nc.state === State.Review) {
    out.type = 2; out.queue = 2;
    out.ivl = Math.max(1, nc.scheduled_days);
    out.due = today + out.ivl;
    out.left = 0;
  } else {
    out.type = nc.state === State.Relearning ? 3 : 1;
    const st = nc.state === State.Relearning ? conf.relearnSteps : conf.learnSteps;
    out.left = Math.max(1, st.length - nc.learning_steps);
    if (secs >= DAY) { out.queue = 3; out.due = today + Math.round(secs / DAY); }
    else { out.queue = 1; out.due = Math.floor(nc.due.getTime() / 1000); }
  }
  if (!out.factor) out.factor = Math.round((conf.initialEase || 2.5) * 1000);
  out.data = JSON.stringify({ ...data, s: +nc.stability.toFixed(4), d: +nc.difficulty.toFixed(3), dr: +(conf.desiredRetention || 0.9).toFixed(2), lrt: Math.floor(nowMs / 1000) });
  return { card: out, revlog: { ivl: nc.state === State.Review ? out.ivl : -secs, factor: Math.round(nc.difficulty * 100), type: reviewKind(card) } };
}

export function answerSm2(card, rating, ctx) {
  const { conf, today, nowMs } = ctx;
  const nowS = Math.floor(nowMs / 1000);
  const out = { ...card, reps: card.reps + 1 };
  const place = (secs) => {
    if (secs >= DAY) { out.queue = 3; out.due = today + Math.round(secs / DAY); }
    else { out.queue = 1; out.due = nowS + secs; }
    return -secs;
  };
  const toStep = (steps, idx, type) => { out.type = type; out.left = steps.length - idx; return place(Math.round(steps[idx] * 60)); };
  const graduate = (ivl) => {
    out.type = 2; out.queue = 2; out.left = 0;
    out.ivl = Math.min(conf.maxIvl, Math.max(1, Math.round(ivl)));
    out.due = today + out.ivl;
    return out.ivl;
  };
  let ivlOut;
  if (card.type !== 2) {
    const relearn = card.type === 3;
    const steps = relearn ? conf.relearnSteps : conf.learnSteps;
    if (card.type === 0) out.factor = Math.round(conf.initialEase * 1000);
    const idx = card.type === 0 ? 0 : Math.max(0, steps.length - (card.left % 1000));
    const gradGood = relearn ? card.ivl : conf.gradGood;
    const gradEasy = relearn ? card.ivl + 1 : conf.gradEasy;
    if (!steps.length) ivlOut = graduate(rating === Rating.Easy ? gradEasy : gradGood);
    else if (rating === Rating.Again) ivlOut = toStep(steps, 0, relearn ? 3 : 1);
    else if (rating === Rating.Hard) {
      const cur = steps[idx] ?? steps[0];
      const next = steps[1] ?? cur * 1.5;
      out.type = relearn ? 3 : 1; out.left = steps.length - idx;
      ivlOut = place(Math.round((idx === 0 ? (cur + next) / 2 : cur) * 60));
    } else if (rating === Rating.Good) ivlOut = idx + 1 < steps.length ? toStep(steps, idx + 1, relearn ? 3 : 1) : graduate(gradGood);
    else ivlOut = graduate(gradEasy);
  } else {
    const ease = card.factor / 1000;
    const late = Math.max(0, today - card.due);
    const im = conf.ivlMult || 1;
    const ivl = card.ivl;
    if (rating === Rating.Again) {
      out.lapses = card.lapses + 1;
      out.factor = Math.max(1300, card.factor - 200);
      out.ivl = Math.max(conf.minLapseIvl || 1, Math.round(ivl * conf.lapseMult));
      ivlOut = conf.relearnSteps.length ? toStep(conf.relearnSteps, 0, 3) : graduate(out.ivl);
    } else {
      const hard = Math.max(ivl + 1, ivl * conf.hardMult * im);
      const good = Math.max(hard + 1, (ivl + late / 2) * ease * im);
      const easy = Math.max(good + 1, (ivl + late) * ease * conf.easyMult * im);
      if (rating === Rating.Hard) { out.factor = Math.max(1300, card.factor - 150); ivlOut = graduate(hard); }
      else if (rating === Rating.Good) ivlOut = graduate(good);
      else { out.factor = card.factor + 150; ivlOut = graduate(easy); }
    }
  }
  out.data = JSON.stringify({ ...JSON.parse(card.data || '{}'), lrt: nowS });
  return { card: out, revlog: { ivl: ivlOut, factor: out.factor, type: reviewKind(card) } };
}

export function previewIntervals(card, ctx, useFsrs) {
  return [1, 2, 3, 4].map((r) => {
    const { card: c } = (useFsrs ? answerFsrs : answerSm2)(card, r, ctx);
    if (c.queue === 1) return fmt(c.due - Math.floor(ctx.nowMs / 1000));
    return fmt((c.due - ctx.today) * DAY);
  });
}

export function fmt(secs) {
  if (secs < 60) return '<1 мин';
  if (secs < 3600) return Math.round(secs / 60) + ' мин';
  if (secs < DAY) return Math.round(secs / 3600) + ' ч';
  const d = Math.round(secs / DAY);
  if (d < 30) return d + ' дн';
  if (d < 365) return (d / 30).toFixed(1) + ' мес';
  return (d / 365).toFixed(1) + ' г';
}

export { Rating };
