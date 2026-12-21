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
          h('span', { class: 'card__name' }, scene.name),
          showKeys && i < 9
            ? h('kbd', { class: 'card__key', 'aria-hidden': 'true' }, String(i + 1))
            : null,
        ),
      );
      btn.addEventListener('click', () => onPick(scene));
      this.buttons.set(scene.id, btn);
      list.append(h('li', {}, btn));
    });
  }

  setActive(id: string): void {
    for (const [sid, btn] of this.buttons) {
      if (sid === id) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    }
  }
}
