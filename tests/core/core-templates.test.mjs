// The Core rule-set templates: Core Threshold XP (the XP cost of each level, what is left after it, nothing carried over,
// Quick Study, the picks of levels 11-12) and Core Point-Buy (what each thing costs, the rest zone gate, carry over).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_XP_TEMPLATE, CORE_POINT_BUY_TEMPLATE, BUILTIN_TEMPLATES, validateRules } from '../../src/rules/ruleset.js';
import { defaultProgressionState, evaluateReadiness } from '../../src/engine/state.js';
import { createDraft, evaluateDraft, buildCommitPayload, describeWaitingAdvancement } from '../../src/engine/advance.js';
import { applyTrackerAwards } from '../../src/engine/tracker.js';

const SKILL_PTS = { 2: 20, 3: 20, 4: 20, 5: 50, 6: 30, 7: 30, 8: 50, 9: 40, 10: 50 };
const at = (lvl, xp) => { const st = defaultProgressionState(CORE_XP_TEMPLATE); st.level = lvl; st.resources.xp = xp; return st; };

test('both Core templates are built in and valid', () => {
  assert.equal(BUILTIN_TEMPLATES['core-xp'], CORE_XP_TEMPLATE);
  assert.equal(BUILTIN_TEMPLATES['core-point-buy'], CORE_POINT_BUY_TEMPLATE);
  assert.deepEqual(validateRules(CORE_XP_TEMPLATE), []);
  assert.deepEqual(validateRules(CORE_POINT_BUY_TEMPLATE), []);
});

test('Core XP: level N → N+1 needs N × 1000 XP, and costs it; what is over stays', () => {
  for (let lvl = 1; lvl <= 9; lvl++) {
    assert.equal(evaluateReadiness(at(lvl, lvl * 1000 - 1), CORE_XP_TEMPLATE).ready, false, `${lvl}: one XP short`);
    assert.equal(evaluateReadiness(at(lvl, lvl * 1000), CORE_XP_TEMPLATE).ready, true, `${lvl}: exactly enough`);
  }
  const st = at(1, 1350);
  const d = createDraft();
  d.skills.Lore = { name: 'Lore', isNew: false, delta: SKILL_PTS[2] };
  const c = buildCommitPayload(st, d, CORE_XP_TEMPLATE);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.equal(c.nextState.level, 2);
  assert.equal(c.nextState.resources.xp, 350, '1000 spent, 350 left');
  assert.equal(c.nextState.advancements, 1);
  assert.deepEqual(c.nextState.history.map(h => [h.fromLevel, h.toLevel]), [[1, 2]]);
});

test('Core XP: the tracker awards "xp" only, and its total is kept', () => {
  const r = applyTrackerAwards(defaultProgressionState(CORE_XP_TEMPLATE), { xp: 250, points: 9 }, CORE_XP_TEMPLATE);
  assert.deepEqual(r.state.resources, { xp: 250 });
  assert.equal(r.state.totals.xp, 250);
  assert.match(CORE_XP_TEMPLATE.promptInstructions, /"xp": <number>/);
});

test('Core XP: nothing carries over: every skill point must be spent; spending fewer or more is refused', () => {
  const st = at(4, 4000);
  for (const [n, ok] of [[49, false], [50, true], [51, false]]) {
    const d = createDraft();
    d.skills.Lore = { name: 'Lore', isNew: false, delta: n };
    d.attrs = { Vigor: 1 };
    assert.equal(evaluateDraft(st, d, CORE_XP_TEMPLATE).valid, ok, `${n} points at level 5`);
  }
  assert.equal(CORE_XP_TEMPLATE.carryOver, false);
});

test('Core XP: Quick Study adds 10 skill points at every level-up', () => {
  const st = at(5, 5000);
  const computed = { level: 5, attrs: {}, values: {}, traitNames: ['Quick Study'] };
  const lines = describeWaitingAdvancement(st, CORE_XP_TEMPLATE, computed).lines;
  assert.ok(lines.includes('+40 Skill Points'), lines.join(' | '));
});

test('Core XP: the waiting advance says what each level gives: the CORE-RULES.md level table, levels 2-10', () => {
  const table = {
    2: ['+20 Skill Points'],
    3: ['+1 Attribute or Ability', '+20 Skill Points'],
    4: ['+20 Skill Points', '+1 Trait'],
    5: ['+1 Attribute', '+50 Skill Points'],
    6: ['+30 Skill Points'],
    7: ['+30 Skill Points', '+1 Trait or Ability'],
    8: ['+2 Attributes', '+50 Skill Points'],
    9: ['+1 Attribute or Ability', '+40 Skill Points'],
    10: ['+2 Attributes', '+50 Skill Points', '+1 Trait or Ability'],
  };
  for (const [next, lines] of Object.entries(table)) {
    const from = Number(next) - 1;
    assert.deepEqual(describeWaitingAdvancement(at(from, from * 1000), CORE_XP_TEMPLATE).lines, lines, `to level ${next}`);
  }
});

test('Core Point-Buy: attributes 10, secondary 2, skills 1, traits 5, abilities 5 points each', () => {
  const st = defaultProgressionState(CORE_POINT_BUY_TEMPLATE);
  st.resources.points = 100;
  const cost = (fill) => { const d = createDraft(); fill(d); const ev = evaluateDraft(st, d, CORE_POINT_BUY_TEMPLATE); assert.equal(ev.valid, true, ev.errors.join('; ')); return ev.spent.points; };
  assert.equal(cost(d => { d.attrs = { Vigor: 1 }; }), 10);
  assert.equal(cost(d => { d.attrs = { Vigor: 2 }; }), 20);
  assert.equal(cost(d => { d.traits = ['Alert']; }), 5);
  assert.equal(cost(d => { d.abilities = ['Heal']; }), 5);
  assert.equal(cost(d => { d.skills.Lore = { name: 'Lore', isNew: false, delta: 3 }; }), 3);
  const cats = Object.fromEntries(CORE_POINT_BUY_TEMPLATE.categories.map(c => [c.id, c.cost.points ?? 0]));
  assert.deepEqual(cats, { attrs: 10, sec: 2, skills: 1, traits: 5, learned: 0, abilities: 5 });
});

test('Core Point-Buy: needs points and the rest zone; what is not spent carries over', () => {
  let st = defaultProgressionState(CORE_POINT_BUY_TEMPLATE);
  assert.equal(st.gates.rest_zone, true, 'the gate starts open');
  assert.equal(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE).ready, false, 'no points');
  st = applyTrackerAwards(st, { points: 12, rest_zone: false }, CORE_POINT_BUY_TEMPLATE).state;
  assert.deepEqual(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE), { ready: false, atMaxLevel: false, blockedByGate: 'Safe / Rest Zone' });
  st = applyTrackerAwards(st, { rest_zone: true }, CORE_POINT_BUY_TEMPLATE).state;
  assert.equal(evaluateReadiness(st, CORE_POINT_BUY_TEMPLATE).ready, true);
  const d = createDraft();
  d.attrs = { Acuity: 1 };
  const c = buildCommitPayload(st, d, CORE_POINT_BUY_TEMPLATE);
  assert.equal(c.ok, true, (c.errors || []).join('; '));
  assert.equal(c.nextState.resources.points, 2, '12 − 10');
  assert.equal(CORE_POINT_BUY_TEMPLATE.carryOver, true);
  const over = createDraft();
  over.attrs = { Acuity: 2 };
  assert.equal(evaluateDraft(st, over, CORE_POINT_BUY_TEMPLATE).valid, false, '20 points with 12');
});
