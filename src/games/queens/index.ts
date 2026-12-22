import { L, P } from '../../core/i18n';
import { byLevel, type Hint, type PuzzleDef } from '../../core/types';
import { tapOrHold } from '../../kits/grid/press';
import { board, clearBtn, h, ruleBreaks } from '../../ui/dom';
import { attacks, genQueens, openSquares, queensStep, type Line, type QueensLevel } from './gen';
import './style.css';

const LEVELS: readonly [QueensLevel, QueensLevel, QueensLevel, QueensLevel, QueensLevel] = [
  { n: 5, locked: 0, leaves: [0, 1] },
  { n: 7, locked: 1, leaves: [1, 3] },
  { n: 7, locked: 0, leaves: [3, 6] },
  { n: 8, locked: 1, leaves: [6, 10] },
  { n: 9, locked: 1, leaves: [10, 18] },
];

export const queens: PuzzleDef = {
  id: 'queens',
  get name() {
    return L('Queens', 'Dames');
  },
  category: 'logic',
  undo: true,
  offByDefault: true,
  genVersion: 2,
  get rules() {
    return L('One queen per row. No shared columns or diagonals.', 'Une dame par rangée, sans colonne ni diagonale commune.');
  },
  help: () => ({
    goal: L(
      'Place one queen in every row so that no two queens attack each other.',
      'Placez une dame dans chaque rangée sans que deux dames se menacent.',
    ),
    steps: [
      L('Two queens may not share a column or a diagonal.', 'Deux dames ne peuvent pas partager une colonne ni une diagonale.'),
      L(
        'Dark squares stay empty: no queen may go there. Some boards also start with a queen that can’t be moved.',
        'Les cases foncées restent vides : aucune dame n’y va. Certaines grilles commencent aussi avec une dame fixe.',
      ),
      L(
        'Tap a square to put that row’s queen there, tap again to mark it ✕ (no queen), and once more to clear it. Long-press (or right-click) to mark ✕ directly.',
        'Touchez une case pour y mettre la dame de la rangée, retouchez-la pour la marquer ✕ (pas de dame), puis encore pour l’effacer. Appuyez longuement (ou cliquez droit) pour marquer ✕ directement.',
      ),
      L(
        'Queens that attack each other turn red, and placing one there counts as a mistake. Clear wipes the board.',
        'Les dames qui se menacent passent au rouge, et un tel placement compte comme une erreur. Effacer vide la grille.',
      ),
    ],
    tips: [
      L(
        'Look for a row or column with a single safe square left: its queen goes there.',
        'Cherchez une rangée ou une colonne où il ne reste qu’une case sûre : sa dame va là.',
      ),
      L(
        'If a queen on a square would attack every free square of some row or column, mark that square ✕.',
        'Si une dame sur une case menaçait toutes les cases libres d’une rangée ou d’une colonne, marquez cette case ✕.',
      ),
    ],
  }),
  par: (d) => byLevel(d, [25, 50, 85, 150, 240]),
  create(ctx) {
    const { root, rng, difficulty: d } = ctx;
    const { n, sol, locked, blocked } = genQueens(byLevel(d, LEVELS), rng);
    const q: (number | null)[] = sol.map((c, r) => (locked[r] ? c : null));
    /** Squares marked ✕ by the player. */
    const marks = new Array<boolean>(n * n).fill(false);
    const rowOf = (i: number) => Math.floor(i / n);
    const isQueen = (i: number) => q[rowOf(i)] === i % n;

    const grid = board(n);
    const cells = blocked.map((off, i) => {
      const el = off
        ? h('div', { class: 'cell off', role: 'img', 'aria-label': L('blocked', 'bloquée') })
        : h('button', { type: 'button', class: `cell ${(rowOf(i) + (i % n)) % 2 ? 'alt' : ''}`, 'data-i': i });
      grid.append(el);
      return el;
    });
    /** Counts a mistake when a queen lands under attack. */
    const watch = ruleBreaks(grid, ctx.mistake);
    let done = false;

    const placed = () => q.flatMap((c, r) => (c == null ? [] : [r * n + c]));
    const render = () => {
      const on = placed();
      const bad = on.filter((a) => on.some((b) => attacks(n, a, b)));
      cells.forEach((el, i) => {
        el.classList.toggle('queen', isQueen(i));
        el.classList.toggle('given', isQueen(i) && locked[rowOf(i)]);
        el.classList.toggle('x', marks[i]);
        el.classList.toggle('err', bad.includes(i));
      });
      ctx.status(`${on.length} / ${P(n, ['queen', 'queens'], ['dame', 'dames'])}`);
      return !bad.length && on.length === n;
    };
    /** Put a queen, a ✕ or nothing on a square. */
    const set = (i: number, v: 'queen' | 'x' | '') => {
      if (done || blocked[i] || locked[rowOf(i)]) return;
      ctx.touch();
      if (v === 'queen') q[rowOf(i)] = i % n;
      else if (isQueen(i)) q[rowOf(i)] = null;
      marks[i] = v === 'x';
      const won = render();
      watch(v === 'queen');
      if (won) {
        done = true;
        ctx.solved();
      }
    };
    const cleanup = tapOrHold(
      grid,
      (i) => set(i, isQueen(i) ? 'x' : marks[i] ? '' : 'queen'),
      (i) => set(i, marks[i] ? '' : 'x'),
    );

    const sv = ctx.saved as { q?: unknown; x?: unknown } | undefined;
    if (Array.isArray(sv?.q) && sv.q.length === n)
      sv.q.forEach((c, r) => {
        if (!locked[r]) q[r] = typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < n && !blocked[r * n + c] ? c : null;
      });
    if (Array.isArray(sv?.x) && sv.x.length === n * n)
      sv.x.forEach((v, i) => (marks[i] = v === true && !blocked[i] && !locked[rowOf(i)] && !isQueen(i)));
    root.append(grid);
    render();
    watch(false);
    ctx.controls(
      clearBtn(() => {
        if (done || (q.every((x, r) => locked[r] || x == null) && !marks.includes(true))) return;
        ctx.touch();
        q.forEach((_, r) => !locked[r] && (q[r] = null));
        marks.fill(false);
        render();
        watch(false);
      }),
    );

    const els = (ix: number[]) => ix.map((i) => cells[i]);
    const lineName = ({ row, k }: Line) => (row ? L(`row ${k + 1}`, `la rangée ${k + 1}`) : L(`column ${k + 1}`, `la colonne ${k + 1}`));
    const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    const closed = () => marks.map((x, i) => x || blocked[i]);
    let last: boolean | undefined;
    /** The next deduction for the guide, from the queens and ✕ marks on the board. */
    const hint = (): Hint | null => {
      if (done) return null;
      const st = queensStep(n, q, closed(), last);
      if (!st) return null;
      const name = lineName(st.line);
      const { i } = st;
      if (st.kind === 'only') {
        last = st.line.row;
        const rest = cells.map((_, j) => j).filter((j) => (st.line.row ? rowOf(j) : j % n) === st.line.k && j !== i);
        return {
          text: L(
            `${cap(name)} has one square left: the others are blocked, marked ✕ or attacked by a queen. Its queen goes here.`,
            `Il ne reste qu’une case dans ${name} : les autres sont bloquées, marquées ✕ ou menacées par une dame. Sa dame va donc ici.`,
          ),
          why: els([...placed().filter((k) => rest.some((j) => attacks(n, k, j))), ...rest.filter((j) => blocked[j] || marks[j])]),
          at: els([i]),
          play: () => set(i, 'queen'),
        };
      }
      const many = st.left.length > 1;
      return {
        text: L(
          `A queen here would attack ${many ? `all ${st.left.length} free squares` : 'the last free square'} of ${name}, leaving no room for its queen. Mark this square ✕.`,
          `Une dame ici menacerait ${many ? `les ${st.left.length} cases libres` : 'la dernière case libre'} de ${name}, qui n’aurait plus de place pour sa dame. Marquez cette case ✕.`,
        ),
        why: els(st.left),
        at: els([i]),
        play: () => set(i, 'x'),
      };
    };
    /** A queen or ✕ to take back: a broken rule first, then one the solution can't keep. */
    const check = (): Hint | null => {
      if (done) return null;
      const right = (i: number) => sol[rowOf(i)] === i % n;
      const fix = (i: number, text: string, why: number[] = []): Hint => ({
        kind: 'fix',
        text,
        why: els(why),
        at: els([i]),
        action: marks[i] ? L('Remove the ✕', 'Enlever le ✕') : L('Remove it', 'L’enlever'),
        play: () => set(i, ''),
      });
      const on = placed();
      const mine = on.filter((i) => !locked[rowOf(i)]);
      for (const a of mine)
        for (const b of on) {
          if (!attacks(n, a, b)) continue;
          const i = right(a) && mine.includes(b) ? b : a;
          const [r1, r2] = [rowOf(a), rowOf(b)].sort((x, y) => x - y);
          const how = a % n === b % n ? L('the same column', 'la même colonne') : L('a diagonal', 'une diagonale');
          return fix(
            i,
            L(
              `The queens in rows ${r1 + 1} and ${r2 + 1} attack each other: they share ${how}. Remove the one in row ${rowOf(i) + 1}.`,
              `Les dames des rangées ${r1 + 1} et ${r2 + 1} se menacent : elles partagent ${how}. Enlevez celle de la rangée ${rowOf(i) + 1}.`,
            ),
            [i === a ? b : a],
          );
        }
      const lost = mine.find((i) => !right(i));
      if (lost != null)
        return fix(
          lost,
          L(
            `The queen in row ${rowOf(lost) + 1} attacks no one yet, but it leads to a dead end: the board can’t be finished with it there.`,
            `La dame de la rangée ${rowOf(lost) + 1} ne menace encore personne, mais elle mène à une impasse : la grille ne peut pas être finie avec elle.`,
          ),
        );
      const x = marks.findIndex((m, i) => m && right(i));
      if (x < 0) return null;
      return fix(
        x,
        openSquares(n, q, closed()).some((i) => rowOf(i) === rowOf(x))
          ? L('This ✕ leads to a dead end: a queen has to go here.', 'Ce ✕ mène à une impasse : une dame doit aller ici.')
          : L(
              `Row ${rowOf(x) + 1} has no free square left for its queen.`,
              `La rangée ${rowOf(x) + 1} n’a plus de case libre pour sa dame.`,
            ),
      );
    };
    return { snapshot: () => ({ q, x: marks }), hint, check, destroy: cleanup };
  },
};
