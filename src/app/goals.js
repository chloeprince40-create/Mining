export const GOAL_REWARD = 5;

const COLOR_NAMES = ['blue', 'red', 'yellow', 'green'];
const ITEMS = ['bomb', 'shield', 'magnet', 'doubler'];

function hash(str) {
  let h = 0;
  for (let i = 0; i < (str || '').length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function pickGoal(seed) {
  const base = [
    { type: 'row', target: 40, label: 'Reach row 40' },
    { type: 'gems', target: 20, label: 'Collect 20 gems' },
    { type: 'bomb', target: 5, label: 'Break 5 rocks with one bomb' },
    { type: 'energy', target: 10, label: 'Finish with 10 energy' },
  ];
  const h = hash(seed);
  const idx = h % (base.length + 2);
  let goal;
  if (idx === base.length) {
    const color = (h >>> 3) % 4;
    goal = { type: 'chain', target: 7, color, label: 'Chain 7 ' + COLOR_NAMES[color] };
  } else if (idx === base.length + 1) {
    const item = ITEMS[(h >>> 5) % ITEMS.length];
    const target = item === 'bomb' ? 3 : 2;
    goal = { type: 'item', item, target, label: 'Collect ' + target + ' ' + item + 's' };
  } else {
    goal = { ...base[idx] };
  }
  return { ...goal, progress: 0, done: false, ore: GOAL_REWARD };
}

export function goalLabel(goal) {
  if (!goal) return '';
  return 'Goal: ' + goal.label + ' (' + Math.min(goal.progress || 0, goal.target) + '/' + goal.target + ')';
}

export function updateGoalProgress(goal, game, events) {
  if (!goal || goal.done) return false;
  const evs = events || [];
  for (const e of evs) {
    if (goal.type === 'gems' && e.type === 'gem') goal.progress = (goal.progress || 0) + 1;
    if (goal.type === 'item' && e.type === goal.item) goal.progress = (goal.progress || 0) + 1;
    if (goal.type === 'bomb' && e.type === 'bombClear') {
      goal.progress = Math.max(goal.progress || 0, e.count || 0);
    }
    if (goal.type === 'chain' && e.type === 'chainBreak') {
      if (e.color === goal.color) goal.progress = Math.max(goal.progress || 0, e.len || 0);
    }
  }
  if (goal.type === 'row' && game && game.state) goal.progress = game.state.depth || 0;
  if (goal.type === 'energy' && game && game.state) goal.progress = game.state.energy || 0;
  if ((goal.progress || 0) >= goal.target) {
    goal.done = true;
    return true;
  }
  return false;
}