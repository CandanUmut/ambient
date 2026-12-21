import type { Scene, Settings } from '../types';
import { h, paintRange } from './dom';
import { icons } from './icons';

export interface SettingsViewOptions {
  scenes: Scene[];
  wakeLockSupported: boolean;
  finePointer: boolean;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

type Option<V extends string> = { value: V; label: string };

/** Builds the settings sheet (main view + About view) and keeps it in sync with settings. */
export class SettingsView {
  private readonly sync: ((s: Settings) => void)[] = [];
  private readonly main: HTMLElement;
  private readonly about: HTMLElement;

  constructor(
    private readonly dialog: HTMLElement,
    private readonly o: SettingsViewOptions,
  ) {
    this.main = this.buildMain();
    this.about = this.buildAbout();
    this.about.hidden = true;
    dialog.append(this.main, this.about);
  }

  update(s: Settings): void {
    for (const fn of this.sync) fn(s);
  }

  /** Back to the main view (called whenever the sheet closes). */
  reset(): void {
    this.about.hidden = true;
    this.main.hidden = false;
    this.dialog.setAttribute('aria-labelledby', 'settings-title');
  }

  private header(title: string, id: string | null, lead: HTMLElement | null): HTMLElement {
    const close = h('button', {
      class: 'btn btn--small',
      type: 'button',
      'aria-label': 'Close settings',
      html: icons.close,
    });
    close.addEventListener('click', () => this.o.onClose());
    return h(
      'header',
      { class: 'sheet__head' },
      h('div', { class: 'sheet__grip', 'aria-hidden': 'true' }),
      lead,
      h('h2', { class: 'sheet__title', id: id ?? undefined, tabindex: -1 }, title),
      close,
    );
  }

  private buildMain(): HTMLElement {
    const o = this.o;
    const clock = h(
      'section',
      { class: 'group', 'aria-labelledby': 'g-clock' },
      h('h3', { class: 'group__title', id: 'g-clock' }, 'Clock'),
      this.segmented(
        'Time format',
        'hour12',
        [
          { value: '12', label: '12h' },
          { value: '24', label: '24h' },
        ],
        (s) => (s.hour12 ? '12' : '24'),
        (v) => ({ hour12: v === '12' }),
      ),
      this.toggle(
        'Show seconds',
        (s) => s.seconds,
        (on) => ({ seconds: on }),
      ),
      this.toggle(
        'Show date',
        (s) => s.date,
        (on) => ({ date: on }),
      ),
      this.segmented(
        'Size',
        'clockSize',
        [
          { value: 's', label: 'S' },
          { value: 'm', label: 'M' },
          { value: 'l', label: 'L' },
        ],
        (s) => s.clockSize,
        (v) => ({ clockSize: v as Settings['clockSize'] }),
      ),
      this.segmented(
        'Position',
        'clockPosition',
        [
          { value: 'center', label: 'Center' },
          { value: 'bottom-left', label: 'Bottom left' },
          { value: 'top-right', label: 'Top right' },
        ],
        (s) => s.clockPosition,
        (v) => ({ clockPosition: v as Settings['clockPosition'] }),
      ),
    );

    const display = h(
      'section',
      { class: 'group', 'aria-labelledby': 'g-display' },
      h('h3', { class: 'group__title', id: 'g-display' }, 'Display'),
      this.dimRow(),
      this.segmented(
        'Video quality',
        'quality',
        [
          { value: 'auto', label: 'Auto' },
          { value: '1080', label: '1080p' },
          { value: '720', label: '720p' },
        ],
        (s) => s.quality,
        (v) => ({ quality: v as Settings['quality'] }),
      ),
      o.wakeLockSupported
        ? null
        : h(
            'p',
            { class: 'note' },
            'This browser can’t keep the screen awake by itself. For long sessions, set a longer screen timeout in your device settings.',
          ),
    );

    const keys = o.finePointer
      ? h(
          'section',
          { class: 'group', 'aria-labelledby': 'g-keys' },
          h('h3', { class: 'group__title', id: 'g-keys' }, 'Keyboard'),
          h(
            'dl',
            { class: 'keys' },
            ...(
              [
                [`1–${Math.min(9, o.scenes.length)}`, 'Scenes'],
                ['S', 'Sound on / off'],
                ['F', 'Full screen'],
                ['Esc', 'Close'],
              ] as const
            ).flatMap(([k, d]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, d)]),
          ),
        )
      : null;

    const aboutBtn = h(
      'button',
      { class: 'row row--link', type: 'button' },
      h('span', {}, 'About & credits'),
      h('span', { class: 'row__chev', html: icons.chevron }),
    );
    aboutBtn.addEventListener('click', () => {
      this.main.hidden = true;
      this.about.hidden = false;
      this.dialog.setAttribute('aria-labelledby', 'about-title');
      this.about.querySelector<HTMLElement>('.btn--back')?.focus();
    });

    return h(
      'div',
      { class: 'view' },
      this.header('Settings', 'settings-title', null),
      h(
        'div',
        { class: 'sheet__body' },
        clock,
        display,
        keys,
        h('section', { class: 'group' }, aboutBtn),
      ),
    );
  }

  private buildAbout(): HTMLElement {
    const back = h('button', {
      class: 'btn btn--small btn--back',
      type: 'button',
      'aria-label': 'Back to settings',
      html: icons.back,
    });
    back.addEventListener('click', () => {
      this.reset();
      this.main.querySelector<HTMLElement>('.row--link')?.focus();
    });

    const link = (href: string, text: string) =>
      h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

    const credits = this.o.scenes.map((scene) =>
      h(
        'section',
        { class: 'credit' },
        h('h4', { class: 'credit__scene' }, scene.name),
        ...scene.credits.map((c) =>
          h(
            'p',
            { class: 'credit__item' },
            h('span', { class: 'credit__kind' }, c.kind),
            h(
              'span',
              {},
              link(c.sourceUrl, c.title),
              ' by ',
              c.authorUrl ? link(c.authorUrl, c.author) : c.author,
              ' · ',
              c.source,
              ' · ',
              link(c.licenseUrl, c.license),
              c.changes ? h('span', { class: 'credit__changes' }, ` · ${c.changes}`) : null,
            ),
          ),
        ),
      ),
    );

    return h(
      'div',
      { class: 'view' },
      this.header('About', 'about-title', back),
      h(
        'div',
        { class: 'sheet__body prose' },
        h(
          'p',
          {},
          'Hearth is a quiet living wallpaper: real filmed scenes, real recorded sound and a calm clock. ',
          'No accounts, no ads, no tracking. Scenes you have watched keep working offline.',
        ),
        h('h3', { class: 'group__title' }, 'Credits'),
        ...credits,
        h(
          'section',
          { class: 'credit' },
          h('h4', { class: 'credit__scene' }, 'Typeface'),
          h(
            'p',
            { class: 'credit__item' },
            h('span', { class: 'credit__kind' }, 'Font'),
            h(
              'span',
              {},
              link('https://rsms.me/inter/', 'Inter'),
              ' by Rasmus Andersson · ',
              link('https://openfontlicense.org', 'SIL Open Font License 1.1'),
            ),
          ),
        ),
        h('p', { class: 'muted' }, `Version ${__APP_VERSION__}`),
      ),
    );
  }

  private row(label: string, control: HTMLElement, labelId?: string): HTMLElement {
    return h(
      'div',
      { class: 'row' },
      h('span', { class: 'row__label', id: labelId }, label),
      control,
    );
  }

  private segmented<V extends string>(
    label: string,
    name: string,
    options: Option<V>[],
    get: (s: Settings) => string,
    set: (v: V) => Partial<Settings>,
  ): HTMLElement {
    const id = `l-${name}`;
    const inputs: HTMLInputElement[] = [];
    const group = h(
      'div',
      { class: 'seg', role: 'radiogroup', 'aria-labelledby': id },
      ...options.map((opt) => {
        const input = h('input', { type: 'radio', name, value: opt.value, class: 'seg__input' });
        input.addEventListener('change', () => input.checked && this.o.onChange(set(opt.value)));
        inputs.push(input);
        return h('label', { class: 'seg__opt' }, input, h('span', {}, opt.label));
      }),
    );
    this.sync.push((s) => {
      const v = get(s);
      for (const i of inputs) i.checked = i.value === v;
    });
    return this.row(label, group, id);
  }

  private toggle(
    label: string,
    get: (s: Settings) => boolean,
    set: (on: boolean) => Partial<Settings>,
  ): HTMLElement {
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch' });
    input.addEventListener('change', () => this.o.onChange(set(input.checked)));
    this.sync.push((s) => (input.checked = get(s)));
    const wrap = h('label', { class: 'row' }, h('span', { class: 'row__label' }, label), input);
    return wrap;
  }

  private dimRow(): HTMLElement {
    const out = h('output', { class: 'row__value', 'aria-hidden': 'true' });
    const input = h('input', {
      type: 'range',
      class: 'range',
      min: 0,
      max: 70,
      step: 5,
      'aria-label': 'Dim',
    });
    input.addEventListener('input', () => {
      out.textContent = `${input.value}%`;
      this.o.onChange({ dim: Number(input.value) / 100 });
    });
    this.sync.push((s) => {
      const pct = Math.round(s.dim * 100);
      input.value = String(pct);
      input.setAttribute('aria-valuetext', `${pct} percent`);
      out.textContent = `${pct}%`;
      paintRange(input);
    });
    return this.row('Dim', h('div', { class: 'row__range' }, input, out));
  }
}
