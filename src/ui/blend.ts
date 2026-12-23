import type { Scene, Settings } from '../types';
import { h, paintRange } from './dom';
import { icons } from './icons';

const LONGEST = 90;
const SLEEP_MINUTES = [0, 30, 60, LONGEST];

export interface BlendOptions {
  scenes: Scene[];
  onChange: (patch: Partial<Settings>) => void;
  onSleep: (minutes: number) => void;
}

/**
 * Under the scenes in the picker: add a second sound to the place, and choose when it all
 * fades out. The two things people come back for, one tap from the picture.
 */
export class BlendBar {
  private readonly chips = new Map<string, HTMLButtonElement>();
  private readonly sounds: Map<string, string>;
  private readonly level: HTMLInputElement;
  private readonly levelBox: HTMLElement;
  private readonly sleep: HTMLInputElement[] = [];
  private blend = '';
  private sleepMinutes = 0;

  constructor(root: HTMLElement, o: BlendOptions) {
    // Two places can sound alike (both seas are "Waves"): one of them stands for that sound.
    this.sounds = new Map(o.scenes.map((s) => [s.id, s.sound]));
    const kinds = o.scenes.filter((s, i, all) => all.findIndex((x) => x.sound === s.sound) === i);
    const chips = kinds.map((s) => {
      const b = h(
        'button',
        { class: 'chip-btn', type: 'button', 'aria-pressed': 'false' },
        h('span', { class: 'chip__check', html: icons.check }),
        s.sound,
      );
      b.addEventListener('click', () => o.onChange({ blend: this.blend === s.id ? '' : s.id }));
      this.chips.set(s.id, b);
      return b;
    });
    this.level = h('input', {
      type: 'range',
      class: 'range',
      min: 10,
      max: 100,
      step: 5,
      'aria-label': 'Level of the added sound',
    });
    this.level.addEventListener('input', () =>
      o.onChange({ blendLevel: Number(this.level.value) / 100 }),
    );
    this.levelBox = h('div', { class: 'blend__level' }, this.level);

    const sleep = h(
      'div',
      { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'sleep-label' },
      ...SLEEP_MINUTES.map((m) => {
        const input = h('input', {
          type: 'radio',
          name: 'sleep',
          value: m,
          class: 'seg__input',
          'aria-label': m ? `${m} minutes` : 'Off',
        });
        input.addEventListener('change', () => input.checked && o.onSleep(m));
        // Choosing the same length again starts it over.
        input.addEventListener('click', () => {
          if (m && m === this.sleepMinutes) o.onSleep(m);
        });
        this.sleep.push(input);
        return h(
          'label',
          { class: 'seg__opt' },
          input,
          h('span', {}, m ? `${m}${m === LONGEST ? ' min' : ''}` : 'Off'),
        );
      }),
    );
    root.append(
      h(
        'div',
        {
          class: 'blend__group blend__group--sound',
          role: 'group',
          'aria-labelledby': 'mix-label',
        },
        h('span', { class: 'blend__label', id: 'mix-label' }, 'Add a sound'),
        this.levelBox,
        h('div', { class: 'blend__chips' }, ...chips),
      ),
      h(
        'div',
        { class: 'blend__group' },
        h('span', { class: 'blend__label', id: 'sleep-label' }, 'Fade out after'),
        sleep,
      ),
    );
  }

  /** `sleepMinutes`: the length the timer was set to, 0 when it is off. */
  update(s: Settings, sceneId: string, sleepMinutes: number): void {
    // The place's own sound is already playing, so it isn't offered. A sound saved for the
    // scene on screen stays saved and comes back with the next scene.
    this.blend = s.blend !== sceneId && this.chips.has(s.blend) ? s.blend : '';
    for (const [id, b] of this.chips) {
      b.hidden = this.sounds.get(id) === this.sounds.get(sceneId);
      b.setAttribute('aria-pressed', String(id === this.blend));
    }
    this.levelBox.hidden = !this.blend;
    const pct = Math.round(s.blendLevel * 100);
    this.level.value = String(pct);
    this.level.setAttribute('aria-valuetext', `${pct} percent`);
    paintRange(this.level);
    this.sleepMinutes = sleepMinutes;
    for (const i of this.sleep) i.checked = Number(i.value) === sleepMinutes;
  }
}
