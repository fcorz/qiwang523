import type { GameDefinition } from './core/types';
import { Table } from './core/table';
import { choose } from './ai';
import { advance, deal, validate, view, type State, type View, type Action } from './rules';
export const game: GameDefinition<State, Action, View, { first?: number }> = {
  meta: {
    id: 'qw523',
    category: 'poker',
    name: '七王五二三',
    nameEn: 'QW523',
    minPlayers: 2,
    maxPlayers: 2,
    defaultPlayers: 2,
    tagline: '双人抢分',
    rules: [],
    botDelayMs: [900, 1300],
  },
  defaultOptions: {},
  optionFields: [],
  setup: ({ seed, options }) => deal(seed, options.first),
  activeSeats: (s) => (s.over ? [] : [s.turn]),
  isOver: (s) => s.over,
  view,
  validate: (s, i, a) => validate(view(s, i), a),
  apply: advance,
  bot: (v, _, rng) => choose(v, rng),
};
export function makeTable(names: string[], online: boolean, first?: number, initialState?: State) {
  return new Table(
    game,
    names.map((name, i) => ({ name, isBot: !online && i === 1 })),
    { first },
    {
      initialState,
      manual: online,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    },
  );
}
