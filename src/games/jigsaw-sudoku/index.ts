import './style.css';
import { L } from '../../core/i18n';
import { byLevel, type PuzzleDef } from '../../core/types';
import { edgeClasses, entryGame, entryHelpSteps } from '../../kits/sudoku/entry';
import { regionTints } from '../../kits/sudoku/regions';
import { entryPlace, entryVals, lineHUnits, makeCheck, makeHint, type HintOpts } from '../../kits/sudoku/hint';
import { genJigsaw } from './gen';

export const jigsawSudoku: PuzzleDef = {
  id: 'jigsaw-sudoku',
  get name() {
    return L('Jigsaw Sudoku', 'Sudoku irrégulier');
  },
  category: 'logic',
  undo: true,
  genVersion: { 4: 2, 5: 2 },
  get rules() {
    return L('Each number once per row, column and outlined shape.', 'Chaque chiffre une fois par rangée, colonne et forme.');
  },
  help: () => ({
    goal: L(
      'Fill the grid so every row, column and outlined shape holds each number exactly once.',
      'Remplissez la grille pour que chaque rangée, chaque colonne et chaque forme encadrée contienne chaque chiffre une seule fois.',
    ),
    steps: [
      L(
        'Use the numbers 1 up to the grid size (1 to 5 on a 5×5 grid).',
        'Utilisez les chiffres de 1 jusqu’à la taille de la grille (1 à 5 sur une grille 5 × 5).',
      ),
      L(
        'No number repeats in a row, a column or a shape with a thick outline. Shapes are irregular, not boxes.',
        'Aucun chiffre ne se répète dans une rangée, une colonne ou une forme au contour épais. Les formes sont irrégulières.',
      ),
      ...entryHelpSteps(),
    ],
    tips: [
      L(
        'Look for a row, column or shape missing just one or two numbers.',
        'Cherchez une rangée, une colonne ou une forme où il ne manque qu’un ou deux chiffres.',
      ),
      L(
        'When a shape’s only spots for a number sit in one row, that number can’t go elsewhere in that row.',
        'Si une forme ne peut placer un chiffre que dans une seule rangée, ce chiffre est exclu du reste de cette rangée.',
      ),
    ],
  }),
  par: (d) => byLevel(d, [45, 100, 170, 340, 600]),
  create(ctx) {
    const { rng, difficulty: d } = ctx;
    const { n, region, problem, sol, puzzle } = genJigsaw(d, rng);
    const tint = regionTints(n, region);
    const cells: Element[] = [];
    const inst = entryGame({
      ctx,
      cols: n,
      rows: n,
      problem,
      puzzle,
      boardClass: 'slab jigsaw',
      cellClass: (i) => `${edgeClasses(region, n, n, i)} t${tint[region[i]] % 4}`,
      decorate: (el, i) => (cells[i] = el),
    });
    const assist: HintOpts = {
      n,
      givens: puzzle,
      sol,
      cells,
      units: [
        ...Array.from({ length: n }, (_, k) => ({
          kind: 'shape' as const,
          full: true,
          cells: region.flatMap((r, i) => (r === k ? [i] : [])),
        })),
        ...lineHUnits(n),
      ],
      vals: entryVals(inst),
      place: entryPlace(inst, cells),
    };
    inst.hint = makeHint(assist);
    inst.check = makeCheck(assist);
    return inst;
  },
};
