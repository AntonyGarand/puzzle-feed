import { L } from '../../core/i18n';

/** Units, clues and wording shared by the number-entry hints. */

type Kind = 'row' | 'col' | 'box' | 'shape' | 'cage' | 'run';

export interface HUnit {
  kind: Kind;
  cells: number[];
  /** Row / column number (0-based). */
  idx?: number;
  sum?: number | undefined;
  /** Holds every digit 1..n exactly once. */
  full?: boolean;
  /** For runs. */
  across?: boolean;
  /** Clue elements to outline (sum label…). */
  clue?: Element[];
}

const join = (xs: (string | number)[], w: string) =>
  xs.length <= 1 ? String(xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} ${w} ${xs[xs.length - 1]}`;
/** "1, 2 and 3" / "1, 2 et 3". */
export const and = (xs: (string | number)[]) => join(xs, L('and', 'et'));
/** "1 + 4 or 2 + 3" / "… ou …". */
export const or = (xs: (string | number)[]) => join(xs, L('or', 'ou'));
export const isAre = (xs: unknown[]) => (xs.length === 1 ? L('is', 'est') : L('are', 'sont'));
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "row 3" / "la rangée 3", "this box" / "ce bloc"… */
export const unitName = (u: HUnit) => {
  const k = (u.idx ?? 0) + 1;
  switch (u.kind) {
    case 'row':
      return L(`row ${k}`, `la rangée ${k}`);
    case 'col':
      return L(`column ${k}`, `la colonne ${k}`);
    case 'box':
      return L('this box', 'ce bloc');
    case 'shape':
      return L('this shape', 'cette forme');
    case 'cage':
      return L('this cage', 'cette cage');
    case 'run':
      return L('this run', 'ce segment');
  }
};

const ORDER: Kind[] = ['row', 'col', 'box', 'shape', 'cage', 'run'];
const own = (u: HUnit): [string, string] => {
  switch (u.kind) {
    case 'row':
      return ['row', 'sa rangée'];
    case 'col':
      return ['column', 'sa colonne'];
    case 'box':
      return ['box', 'son bloc'];
    case 'shape':
      return ['shape', 'sa forme'];
    case 'cage':
      return ['cage', 'sa cage'];
    case 'run':
      return u.across ? ['across run', 'son segment horizontal'] : ['down run', 'son segment vertical'];
  }
};
/** "its row and column" / "sa rangée et sa colonne". */
export const where = (us: HUnit[]) => {
  const sorted = [...new Set(us)].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const names = [...new Set(sorted.map((u) => own(u).join('|')))].map((s) => s.split('|'));
  return L(
    `its ${join(
      names.map((x) => x[0]),
      'and',
    )}`,
    join(
      names.map((x) => x[1]),
      'et',
    ),
  );
};
