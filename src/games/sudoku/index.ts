import { L } from '../../core/i18n';
import { byLevel, type PuzzleDef } from '../../core/types';
import { entryGame } from '../../kits/sudoku/entry';
import { entryPlace, entryVals, lineHUnits, makeCheck, makeHint, type HintOpts } from '../../kits/sudoku/hint';
import { notesHelpStep } from '../../kits/sudoku/notes';
import { genSudoku, sudokuUnits } from './gen';
import './style.css';

export const sudoku: PuzzleDef = {
  id: 'sudoku',
  get name() {
    return L('Sudoku', 'Sudoku');
  },
  category: 'logic',
  undo: true,
  genVersion: { 4: 2, 5: 2 },
  get rules() {
    return L('Each number once per row, column and box.', 'Chaque chiffre une fois par rangée, colonne et bloc.');
  },
  help: () => ({
    goal: L(
      'Fill the grid so that every row, column and box contains each number exactly once.',
      'Remplissez la grille pour que chaque rangée, colonne et bloc contienne chaque chiffre une seule fois.',
    ),
    steps: [
      L('The grid grows with the level: 4×4, then 6×6, then 9×9.', 'La grille grandit avec le niveau : 4×4, puis 6×6, puis 9×9.'),
      L(
        'Tap an empty cell to select it. Its row, column and box are highlighted.',
        'Touchez une case vide pour la sélectionner. Sa rangée, sa colonne et son bloc sont surlignés.',
      ),
      L(
        'Tap a number on the pad (or type it) to fill the cell. Tap the same number again, or ✕, to clear it.',
        'Touchez un chiffre du pavé (ou tapez-le) pour remplir la case. Retouchez le même chiffre, ou ✕, pour l’effacer.',
      ),
      L(
        'Numbers that clash turn red and count as a mistake. Starting numbers can’t be changed.',
        'Les chiffres en conflit passent au rouge et comptent comme une erreur. Les chiffres de départ sont fixes.',
      ),
      L(
        'Keyboard: arrow keys move, number keys fill, Backspace or 0 clears. Clear wipes all your numbers.',
        'Clavier : flèches pour se déplacer, chiffres pour remplir, Retour arrière ou 0 pour effacer. Effacer retire tous vos chiffres.',
      ),
      notesHelpStep(),
    ],
    tips: [
      L('Look for a cell where only one number can fit.', 'Cherchez une case où un seul chiffre peut aller.'),
      L(
        'Pick a number and check where it can still go in each box.',
        'Prenez un chiffre et regardez où il peut encore aller dans chaque bloc.',
      ),
      L(
        'From Expert on, you also need pairs: two cells of a row, column or box that can only hold the same two numbers keep them from the others.',
        'Dès Expert, il faut aussi des paires : deux cases d’une rangée, d’une colonne ou d’un bloc limitées aux deux mêmes chiffres les retirent aux autres.',
      ),
    ],
  }),
  par: (d) => byLevel(d, [40, 90, 150, 360, 600]),
  create(ctx) {
    const { rng, difficulty: d } = ctx;
    const { shape: s, puzzle, sol } = genSudoku(d, rng);
    const { n } = s;
    const cells: Element[] = [];
    const units = sudokuUnits(s).map((cs) => ({ cells: cs }));
    const inst = entryGame({
      ctx,
      cols: n,
      rows: n,
      problem: { size: n * n, maxDigit: n, units },
      puzzle,
      boardClass: 'sudoku',
      cellClass: (i) => ((Math.floor(Math.floor(i / n) / s.br) + Math.floor((i % n) / s.bc)) % 2 === 1 ? 'alt' : ''),
      decorate: (el, i) => (cells[i] = el),
    });
    const assist: HintOpts = {
      n,
      givens: puzzle,
      sol,
      cells,
      units: [...lineHUnits(n), ...units.slice(2 * n).map((u) => ({ kind: 'box' as const, full: true, cells: u.cells }))],
      vals: entryVals(inst),
      place: entryPlace(inst, cells),
    };
    inst.hint = makeHint(assist);
    inst.check = makeCheck(assist);
    return inst;
  },
};
