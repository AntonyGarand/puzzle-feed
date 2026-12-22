import { L } from '../core/i18n';
import { sessionGet, sessionSet } from '../core/session';
import { btn, h, s } from '../ui/dom';

/**
 * A phone held sideways: boards need height, and there isn't any. Touch screens only (no hover, coarse
 * pointer), so a short desktop window never sees it.
 */
const SIDEWAYS = '(orientation: landscape) and (max-height: 480px) and (pointer: coarse) and (hover: none)';

/**
 * "Rotate your phone", laid over the games while the phone is sideways. "Play anyway" puts it away for
 * the rest of the session (a phone on a stand, a locked screen). `onChange` runs when `wanted` changes.
 */
export class RotateCard {
  readonly el = h(
    'section',
    { class: 'rotate', role: 'alert', hidden: true },
    s(
      'svg',
      { viewBox: '0 0 48 48', class: 'rotate-icon', 'aria-hidden': 'true' },
      s('rect', { x: 15, y: 8, width: 18, height: 32, rx: 4 }),
      s('path', { d: 'M22 35h4' }),
      s('path', { d: 'M4 30a20 20 0 0 0 8 11M12 41l-6.5-.5M12 41l-.5-6.5' }),
      s('path', { d: 'M44 18a20 20 0 0 0-8-11M36 7l6.5.5M36 7l.5 6.5' }),
    ),
    h('strong', null, L('Rotate your phone', 'Tournez votre téléphone')),
    h('p', null, L('Puzzles need the height of an upright screen.', 'Les casse-têtes ont besoin d’un écran à la verticale.')),
    btn(L('Play anyway', 'Jouer quand même'), () => {
      sessionSet('sideways', true);
      this.onChange();
    }),
  );
  private readonly media = matchMedia(SIDEWAYS);

  constructor(private readonly onChange: () => void) {
    this.media.addEventListener('change', () => this.onChange());
  }

  /** The phone is sideways and the player hasn't chosen to play like that. */
  get wanted() {
    return this.media.matches && sessionGet('sideways') !== true;
  }
}
