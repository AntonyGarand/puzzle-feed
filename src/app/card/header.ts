import { L, P } from '../../core/i18n';
import { cogIcon, fmtTime, h } from '../../ui/dom';
import { levelHex } from '../../ui/win';

/** The card's title row: name, level, hearts, mistakes, clock and the round buttons; and the rule line under it. */
export class CardHeader {
  readonly el: HTMLElement;
  /** The game's one-line rule. */
  readonly rule: HTMLElement;
  private timer = h('span', { class: 'timer', title: L('Time', 'Temps') }, '0:00');
  private wrong = h('span', { class: 'mistakes', title: L('Mistakes', 'Erreurs'), hidden: true });
  private hearts = h('span', { class: 'lives', title: L('Lives', 'Vies'), hidden: true });
  private levelEl = h('span', { class: 'level-label' });
  /** Lives shown, or null before the game has said (or when it has none). */
  private left: number | null = null;

  /** `onSettings` null: no settings button. */
  constructor(name: string, rule: string, buttons: HTMLElement[], onSettings: (() => void) | null) {
    const label = L('Game settings', 'Réglages du jeu');
    const settings =
      onSettings &&
      h(
        'button',
        { type: 'button', class: 'icon-btn', 'data-action': 'settings', title: label, 'aria-label': label, onclick: onSettings },
        cogIcon(),
      );
    this.rule = h('p', { class: 'card-rule' }, rule);
    this.el = h(
      'header',
      { class: 'card-head' },
      h('div', { class: 'title' }, h('h2', null, name), this.levelEl),
      h('div', { class: 'meta' }, this.hearts, this.wrong, this.timer, ...buttons, settings),
    );
  }

  /** A run starts (or comes back): its mistakes so far, no hearts until the game asks for some. */
  reset(mistakes: number, showRule: boolean) {
    this.left = null;
    this.hearts.hidden = true;
    this.rule.hidden = !showRule;
    this.mistakes(mistakes, false);
  }

  /** The difficulty (with "auto", "daily 3"…) and the game's experience level. */
  level(text: string, xpLevel: number) {
    // The hexagon needs its "XP": beside the difficulty, a bare "1 Master" reads as a contradiction.
    this.levelEl.replaceChildren(text, h('span', { class: 'xp-tag' }, 'XP', levelHex(xpLevel, 'sm')));
  }

  time(ms: number) {
    this.timer.textContent = fmtTime(ms);
  }

  mistakes(n: number, bounce = true) {
    this.wrong.hidden = n === 0;
    this.wrong.textContent = `✕ ${n}`;
    if (bounce) bump(this.wrong);
  }

  lives(count: number, max: number) {
    const left = Math.max(0, Math.min(max, count));
    const lost = this.left !== null && left < this.left;
    this.left = left;
    this.hearts.hidden = false;
    this.hearts.setAttribute('aria-label', P(left, ['life left', 'lives left'], ['vie restante', 'vies restantes']));
    this.hearts.replaceChildren(...Array.from({ length: max }, (_, i) => h('i', { class: i < left ? 'on' : '' })));
    if (lost) bump(this.hearts);
  }
}

/** Replay the little "bump" animation on a counter that just went up. */
function bump(el: HTMLElement) {
  el.classList.remove('bump');
  void el.offsetWidth; // restart the CSS animation
  el.classList.add('bump');
}
