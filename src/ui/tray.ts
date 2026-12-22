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
    /** `card` is the picture that was chosen; `byPointer` is false for a keyboard choice. */
    onPick: (scene: Scene, card: HTMLElement, byPointer: boolean) => void,
  ) {
    scenes.forEach((scene, i) => {
      const img = h('img', {
        class: 'card__img',
        src: assetUrl(scene.poster),
        alt: '',
        width: 192,
        height: 240,
        loading: 'lazy',
        decoding: 'async',
        // Keep the subject in view: the arch shows a narrow slice of a wide picture.
        style: scene.focus ? `object-position:${scene.focus}` : undefined,
      });
      const btn = h(
        'button',
        {
          class: 'card',
          type: 'button',
          'data-scene': scene.id,
          style: `--card-accent:${scene.accent}`,
        },
        img,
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
      btn.addEventListener('click', (e) => onPick(scene, img, e.detail > 0));
      this.buttons.set(scene.id, btn);
      list.append(h('li', {}, btn));
    });
  }

  setActive(id: string): void {
    for (const [sid, btn] of this.buttons) {
      btn.toggleAttribute('data-autofocus', sid === id); // the picker opens on it
      if (sid === id) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    }
  }

  /** Offline: says which places have never been played here, before anyone walks into one. */
  setAway(away: ReadonlySet<string>): void {
    for (const [id, btn] of this.buttons) {
      const sub = btn.querySelector<HTMLElement>('.card__sub')!;
      sub.dataset.tagline ??= sub.textContent ?? '';
      sub.textContent = away.has(id) ? 'Needs internet' : sub.dataset.tagline;
      btn.classList.toggle('is-away', away.has(id));
    }
  }
}
