import { assetUrl } from '../scenes';
import type { Scene } from '../types';
import { h } from './dom';

/** The scene picker: one poster card per scene. */
export class SceneTray {
  private readonly buttons = new Map<string, HTMLButtonElement>();

  constructor(
    list: HTMLElement,
    scenes: Scene[],
    showKeys: boolean,
    onPick: (scene: Scene) => void,
  ) {
    scenes.forEach((scene, i) => {
      const btn = h(
        'button',
        {
          class: 'card',
          type: 'button',
          'data-scene': scene.id,
          style: `--card-accent:${scene.accent}`,
        },
        h('img', {
          class: 'card__img',
          src: assetUrl(scene.poster),
          alt: '',
          width: 192,
          height: 108,
          loading: 'lazy',
          decoding: 'async',
        }),
        h(
          'span',
          { class: 'card__label' },
          h(
            'span',
            { class: 'card__text' },
            h('span', { class: 'card__name' }, scene.name),
            h('span', { class: 'card__sub' }, scene.tagline),
          ),
          showKeys && i < 9
            ? h('span', { class: 'card__key', 'aria-hidden': 'true' }, String(i + 1))
            : null,
        ),
      );
      btn.addEventListener('click', () => onPick(scene));
      this.buttons.set(scene.id, btn);
      list.append(h('li', {}, btn));
    });
  }

  /** Fades the right edge while more cards are scrolled out of view. */
  static watchOverflow(list: HTMLElement): () => void {
    const check = () => {
      const more = list.scrollLeft + list.clientWidth < list.scrollWidth - 4;
      list.classList.toggle('is-clipped', more);
    };
    list.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return check;
  }

  setActive(id: string): void {
    for (const [sid, btn] of this.buttons) {
      if (sid === id) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    }
  }
}
