import { DEFAULTS } from '../store';
import type { Scene, Settings, TypeFace } from '../types';
import { defaultUnit, type Place, searchPlaces } from '../weather/weather';
import { h, paintRange } from './dom';
import { icons, markSvg } from './icons';

export interface WeatherControls {
  place: () => Place | null;
  useMyLocation: () => Promise<boolean>;
  setPlace: (p: Place) => void;
  forget: () => void;
}

export interface SettingsViewOptions {
  scenes: Scene[];
  wakeLockSupported: boolean;
  finePointer: boolean;
  weather: WeatherControls;
  onChange: (patch: Partial<Settings>) => void;
  /** Turns "Outside now" on or off. */
  onFollow: (on: boolean) => void;
  onClose: () => void;
  /** Appearance is open: the app lifts the clock into view while it is being styled. */
  onPreview: (on: boolean) => void;
  /** The night floor for Dim, when following the time of day puts it in effect (else null). */
  nightFloor: () => number | null;
  /** Brings the text back from picture only (what was showing before). */
  onShowText: () => void;
}

type Option<V extends string> = { value: V; label: string };
type ViewId = 'main' | 'appearance' | 'weather' | 'picture' | 'about';

export const COLOR_PRESETS: { id: string; name: string; hex: string }[] = [
  { id: 'scene', name: 'Scene', hex: 'scene' },
  { id: 'linen', name: 'Linen', hex: '#f3ede4' },
  { id: 'ember', name: 'Ember', hex: '#f2b880' },
  { id: 'moonlight', name: 'Moonlight', hex: '#d3dfec' },
  { id: 'fern', name: 'Fern', hex: '#cad8b8' },
  { id: 'dusk', name: 'Dusk', hex: '#eac5bc' },
  { id: 'charcoal', name: 'Charcoal', hex: '#211d1a' },
];

const FACES: { value: TypeFace; label: string }[] = [
  { value: 'serif', label: 'Serif' },
  { value: 'modern', label: 'Modern' },
  { value: 'geometric', label: 'Geometric' },
  { value: 'mono', label: 'Mono' },
];

const POSITIONS: Option<Settings['clockPosition']>[] = [
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'top-left', label: 'Top left' },
  { value: 'center', label: 'Center' },
];

let uid = 0;

/**
 * The settings sheet: a short main view that fits one screen, and sub-views one tap away
 * (Appearance, Weather, Picture, About). Everything stays in sync with the settings object.
 */
export class SettingsView {
  private readonly sync: ((s: Settings) => void)[] = [];
  private readonly views = new Map<ViewId, HTMLElement>();
  private current: ViewId = 'main';
  private settings: Settings | null = null;
  private readonly outsideLine = h('span', { class: 'outside__sub' });

  constructor(
    private readonly dialog: HTMLElement,
    private readonly o: SettingsViewOptions,
  ) {
    this.views.set('main', this.buildMain());
    this.views.set('appearance', this.buildAppearance());
    this.views.set('weather', this.buildWeather());
    this.views.set('picture', this.buildPicture());
    this.views.set('about', this.buildAbout());
    for (const [id, v] of this.views) {
      v.hidden = id !== 'main';
      dialog.append(v);
    }
  }

  update(s: Settings): void {
    this.settings = s;
    for (const fn of this.sync) fn(s);
  }

  /** What "Outside now" is doing, in words (the picker shows the same line). */
  setOutsideLine(text: string): void {
    this.outsideLine.textContent = text;
  }

  /** Opens a sub-view directly (e.g. Weather, when it is turned on without a place). */
  open(id: ViewId): void {
    this.show(id);
  }

  /** One level up; false when already at the top (so Esc can close the sheet). */
  back(): boolean {
    if (this.current === 'main') return false;
    this.show('main');
    return true;
  }

  /** Back to the main view (called whenever the sheet closes). */
  reset(): void {
    this.show('main', false);
  }

  private show(id: ViewId, focus = true): void {
    const prev = this.current;
    this.current = id;
    for (const [vid, v] of this.views) {
      v.hidden = vid !== id;
      v.classList.toggle('is-entering', vid === id && id !== prev);
      if (vid === id) v.dataset.dir = id === 'main' ? 'back' : 'forward';
    }
    this.dialog.setAttribute('aria-labelledby', `${id}-title`);
    this.o.onPreview(id === 'appearance');
    if (!focus) return;
    const view = this.views.get(id)!;
    if (id === 'main') {
      view.querySelector<HTMLElement>(`[data-goto="${prev}"]`)?.focus();
    } else {
      view.querySelector<HTMLElement>('.btn--back')?.focus();
    }
  }

  // ---- shared building blocks ----------------------------------------------------------

  private header(id: ViewId, title: string): HTMLElement {
    const close = h('button', {
      class: 'btn btn--small',
      type: 'button',
      'aria-label': 'Close settings',
      html: icons.close,
    });
    close.addEventListener('click', () => this.o.onClose());
    let back: HTMLElement | null = null;
    if (id !== 'main') {
      back = h('button', {
        class: 'btn btn--small btn--back',
        type: 'button',
        'aria-label': 'Back to settings',
        html: icons.back,
      });
      back.addEventListener('click', () => this.show('main'));
    }
    return h(
      'header',
      { class: 'sheet__head' },
      h('div', { class: 'sheet__grip', 'aria-hidden': 'true' }),
      back,
      h('h2', { class: 'sheet__title', id: `${id}-title`, tabindex: -1 }, title),
      close,
    );
  }

  private view(id: ViewId, title: string, ...body: (HTMLElement | null)[]): HTMLElement {
    return h(
      'div',
      { class: `view view--${id}` },
      this.header(id, title),
      h('div', { class: 'sheet__body' }, ...body),
    );
  }

  private group(title: string | null, ...children: (HTMLElement | null)[]): HTMLElement {
    const id = `g-${++uid}`;
    return h(
      'section',
      { class: 'group', 'aria-labelledby': title ? id : undefined },
      title ? h('h3', { class: 'group__title', id }, title) : null,
      ...children,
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

  private link(target: ViewId, label: string, value?: (s: Settings) => string): HTMLElement {
    const val = h('span', { class: 'row__hint' });
    const btn = h(
      'button',
      { class: 'row row--link', type: 'button', 'data-goto': target },
      h('span', { class: 'row__label' }, label),
      h('span', { class: 'row__end' }, val, h('span', { class: 'row__chev', html: icons.chevron })),
    );
    btn.addEventListener('click', () => this.show(target));
    if (value) this.sync.push((s) => (val.textContent = value(s)));
    return btn;
  }

  private segmented<V extends string>(
    label: string,
    options: Option<V>[],
    get: (s: Settings) => string,
    set: (v: V) => Partial<Settings>,
  ): HTMLElement {
    const id = `l-${++uid}`;
    const name = `r-${uid}`;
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
    return h('label', { class: 'row' }, h('span', { class: 'row__label' }, label), input);
  }

  // ---- main ----------------------------------------------------------------------------

  private buildMain(): HTMLElement {
    const o = this.o;

    const chip = (
      label: string,
      get: (s: Settings) => boolean,
      set: (on: boolean) => Partial<Settings>,
    ) => {
      const input = h('input', { type: 'checkbox' });
      input.addEventListener('change', () => this.o.onChange(set(input.checked)));
      this.sync.push((s) => (input.checked = get(s)));
      return h(
        'label',
        { class: 'chip' },
        input,
        h('span', {}, h('span', { class: 'chip__check', html: icons.check }), label),
      );
    };
    const showAgain = h('button', { class: 'text-btn', type: 'button' }, 'Show them again');
    showAgain.addEventListener('click', () => o.onShowText());
    const pictureOnly = h(
      'div',
      { class: 'note note--action', hidden: true },
      h(
        'span',
        {},
        o.finePointer
          ? 'Picture only. Press H to bring the text back.'
          : 'Picture only. Press and hold the picture to bring the text back.',
      ),
      showAgain,
    );
    this.sync.push((s) => (pictureOnly.hidden = s.showClock || s.date || s.weather));

    const shortcuts = o.finePointer
      ? h(
          'p',
          { class: 'shortcuts' },
          ...(
            [
              [`1–${Math.min(9, o.scenes.length)}`, 'scenes'],
              ['P', 'pause'],
              ['S', 'sound'],
              ['F', 'full screen'],
              ['H', 'hide text'],
            ] as const
          ).map(([k, d]) => h('span', { class: 'shortcut' }, h('kbd', {}, k), ` ${d}`)),
        )
      : null;

    return this.view(
      'main',
      'Settings',
      this.group(
        'On screen',
        h(
          'div',
          { class: 'chips' },
          chip(
            'Clock',
            (s) => s.showClock,
            (on) => ({ showClock: on }),
          ),
          chip(
            'Date',
            (s) => s.date,
            (on) => ({ date: on }),
          ),
          chip(
            'Weather',
            (s) => s.weather && !!o.weather.place(),
            (on) => {
              // Nothing to show without a place: the way there is the next thing on the screen.
              if (on && !o.weather.place()) queueMicrotask(() => this.open('weather'));
              return { weather: on };
            },
          ),
        ),
        pictureOnly,
      ),
      this.group(
        'Outside',
        this.outsideRow(),
        this.link('weather', 'Weather', (s) => {
          if (!s.weather) return 'Off';
          const p = o.weather.place();
          const unit = (s.tempUnit === 'auto' ? defaultUnit() : s.tempUnit).toUpperCase();
          return p ? `${p.name?.split(',')[0] ?? 'Your location'} · °${unit}` : 'Not set';
        }),
      ),
      this.group(
        'Picture',
        this.dimRow(),
        this.nightNote(),
        this.link('appearance', 'Appearance', (s) => {
          const face = FACES.find((f) => f.value === s.typeface)?.label ?? '';
          return `${face} · ${colorName(s.textColor)}`;
        }),
        this.link('picture', 'Quality and motion', (s) =>
          s.still ? 'Still' : s.quality === 'auto' ? 'Auto quality' : `${s.quality}p`,
        ),
        this.link('about', 'About Hearth'),
      ),
      shortcuts,
    );
  }

  /** "Outside now", also here: the picker is not the only place someone will look for it. */
  private outsideRow(): HTMLElement {
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch' });
    input.addEventListener('change', () => this.o.onFollow(input.checked));
    this.sync.push((s) => (input.checked = s.follow));
    return h(
      'label',
      { class: 'row row--outside' },
      h(
        'span',
        { class: 'outside__text' },
        h('span', { class: 'row__label' }, 'Outside now'),
        this.outsideLine,
      ),
      input,
    );
  }

  /** At night the picture is held at least this dim; say so, or the slider seems not to work. */
  private nightNote(): HTMLElement {
    const btn = h(
      'button',
      { class: 'text-btn', type: 'button', 'aria-label': 'Change: Follow the time of day' },
      'Change',
    );
    btn.addEventListener('click', () => this.show('picture'));
    const text = h('span', {});
    const note = h('div', { class: 'note note--action', hidden: true }, text, btn);
    this.sync.push((s) => {
      const floor = this.o.nightFloor();
      note.hidden = floor === null || s.dim >= floor;
      text.textContent = `Dimmed to ${Math.round((floor ?? 0) * 100)}% for the night.`;
    });
    return note;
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

  // ---- appearance ------------------------------------------------------------------------

  private buildAppearance(): HTMLElement {
    const o = this.o;
    const posName = `pos-${++uid}`;
    const positions = h(
      'div',
      { class: 'tiles', role: 'radiogroup', 'aria-label': 'Position' },
      ...POSITIONS.map((p) => {
        const input = h('input', {
          type: 'radio',
          name: posName,
          value: p.value,
          class: 'tile__input',
        });
        input.addEventListener(
          'change',
          () => input.checked && o.onChange({ clockPosition: p.value }),
        );
        this.sync.push((s) => {
          input.checked = s.clockPosition === p.value;
          input.disabled = !s.showClock && !s.date && !s.weather;
        });
        return h(
          'label',
          { class: 'tile' },
          input,
          h(
            'span',
            { class: `tile__screen tile__screen--${p.value}`, 'aria-hidden': 'true' },
            h('span', { class: 'tile__text' }),
          ),
          h('span', { class: 'tile__label' }, p.label),
        );
      }),
    );

    const faceName = `face-${++uid}`;
    const faces = h(
      'div',
      { class: 'tiles tiles--faces', role: 'radiogroup', 'aria-label': 'Typeface' },
      ...FACES.map((f) => {
        const input = h('input', {
          type: 'radio',
          name: faceName,
          value: f.value,
          class: 'tile__input',
        });
        input.addEventListener('change', () => input.checked && o.onChange({ typeface: f.value }));
        this.sync.push((s) => (input.checked = s.typeface === f.value));
        return h(
          'label',
          { class: 'tile tile--face' },
          input,
          h('span', { class: `tile__sample face-${f.value}`, 'aria-hidden': 'true' }, '9:41'),
          h('span', { class: 'tile__label' }, f.label),
        );
      }),
    );

    // Colour: presets + a custom colour (the native picker).
    const colorTitle = h('span', { class: 'group__value' });
    const swName = `col-${++uid}`;
    const custom = h('input', {
      type: 'color',
      class: 'swatch__picker',
      tabindex: -1,
      'aria-hidden': 'true',
    });
    const customRadio = h('input', {
      type: 'radio',
      name: swName,
      value: 'custom',
      class: 'swatch__input',
      'aria-label': 'Custom color',
    });
    custom.addEventListener('input', () => o.onChange({ textColor: custom.value.toLowerCase() }));
    // Arrowing through the swatches only selects; the system picker opens on a click, Enter
    // or Space, never as a side effect of moving through the group.
    customRadio.addEventListener('change', () => {
      if (customRadio.checked) o.onChange({ textColor: custom.value.toLowerCase() });
    });
    customRadio.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        customRadio.checked = true;
        o.onChange({ textColor: custom.value.toLowerCase() });
        custom.click();
      }
    });
    const customDot = h('span', { class: 'swatch__dot', html: icons.plus });
    const customSwatch = h(
      'label',
      { class: 'swatch swatch--custom', title: 'Custom color' },
      customRadio,
      customDot,
      custom,
    );
    // A real pointer click (detail > 0) opens the picker; one label click can arrive twice.
    let pickerAt = -1e9;
    customSwatch.addEventListener('click', (e) => {
      if (e.detail === 0 || e.target === custom || e.timeStamp - pickerAt < 400) return;
      pickerAt = e.timeStamp;
      custom.click();
    });
    const swatches = h(
      'div',
      { class: 'swatches', role: 'radiogroup', 'aria-label': 'Text color' },
      ...COLOR_PRESETS.map((c) => {
        const input = h('input', {
          type: 'radio',
          name: swName,
          value: c.hex,
          class: 'swatch__input',
          'aria-label': c.name,
        });
        input.addEventListener('change', () => input.checked && o.onChange({ textColor: c.hex }));
        return h(
          'label',
          {
            class: `swatch${c.id === 'scene' ? ' swatch--scene' : ''}`,
            style: c.id === 'scene' ? undefined : `--c: ${c.hex}`,
            title: c.name,
          },
          input,
          h('span', { class: 'swatch__dot' }),
        );
      }),
      customSwatch,
    );
    this.sync.push((s) => {
      const preset = COLOR_PRESETS.find((c) => c.hex === s.textColor);
      for (const i of swatches.querySelectorAll<HTMLInputElement>('.swatch__input')) {
        i.checked = preset ? i.value === preset.hex : i.value === 'custom';
      }
      if (!preset && s.textColor !== 'scene') {
        custom.value = s.textColor;
        customDot.style.setProperty('--c', s.textColor); // the dot fills with the chosen colour
      }
      colorTitle.textContent = colorName(s.textColor);
    });

    const resetBtn = h('button', { class: 'text-btn', type: 'button' }, 'Reset appearance');
    resetBtn.addEventListener('click', () =>
      o.onChange({
        clockPosition: DEFAULTS.clockPosition,
        typeface: DEFAULTS.typeface,
        textColor: DEFAULTS.textColor,
        weight: DEFAULTS.weight,
        clockSize: DEFAULTS.clockSize,
        breathe: DEFAULTS.breathe,
      }),
    );

    return this.view(
      'appearance',
      'Appearance',
      this.group('Position', positions),
      this.group('Typeface', faces),
      h(
        'section',
        { class: 'group', 'aria-label': 'Color' },
        h('h3', { class: 'group__title group__title--split' }, h('span', {}, 'Color'), colorTitle),
        swatches,
      ),
      this.group(
        null,
        this.segmented(
          'Weight',
          [
            { value: 'thin', label: 'Thin' },
            { value: 'light', label: 'Light' },
            { value: 'regular', label: 'Regular' },
          ],
          (s) => s.weight,
          (v) => ({ weight: v as Settings['weight'] }),
        ),
        this.segmented(
          'Size',
          [
            { value: 's', label: 'S' },
            { value: 'm', label: 'M' },
            { value: 'l', label: 'L' },
          ],
          (s) => s.clockSize,
          (v) => ({ clockSize: v as Settings['clockSize'] }),
        ),
      ),
      this.group(
        'Time',
        this.segmented(
          'Time format',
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
          'Breathing colon',
          (s) => s.breathe,
          (on) => ({ breathe: on }),
        ),
      ),
      h('div', { class: 'group group--end' }, resetBtn),
    );
  }

  // ---- weather -------------------------------------------------------------------------

  private buildWeather(): HTMLElement {
    const o = this.o;
    const where = h('p', { class: 'place' });
    const status = h('p', { class: 'note', role: 'status' });
    const useBtn = h('button', { class: 'pill-btn', type: 'button' }, 'Use my location');
    const forgetBtn = h('button', { class: 'text-btn', type: 'button' }, 'Forget location');
    const search = h('input', {
      type: 'search',
      class: 'field',
      placeholder: 'Search for a city',
      'aria-label': 'Search for a city',
      autocomplete: 'off',
      enterkeyhint: 'search',
    });
    const results = h('ul', { class: 'results', role: 'list' });

    const renderPlace = () => {
      const p = o.weather.place();
      where.textContent = p ? (p.name ?? 'Your current location') : 'No location set';
      where.classList.toggle('is-empty', !p);
      forgetBtn.hidden = !p;
    };
    this.sync.push(renderPlace);

    useBtn.addEventListener('click', async () => {
      status.textContent = 'Asking for your location…';
      const ok = await o.weather.useMyLocation();
      status.textContent = ok
        ? ''
        : 'Location isn’t available. Search for a city instead, or allow location for this site in the browser.';
      if (ok) o.onChange({ weather: true });
      renderPlace();
    });
    forgetBtn.addEventListener('click', () => {
      o.weather.forget();
      renderPlace();
      if (this.settings) this.update(this.settings);
    });

    let seq = 0;
    let debounce = 0;
    search.addEventListener('input', () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(async () => {
        const mine = ++seq;
        const q = search.value;
        if (q.trim().length < 2) {
          results.replaceChildren();
          return;
        }
        try {
          const found = await searchPlaces(q);
          if (mine !== seq) return;
          results.replaceChildren(
            ...found.map((p) => {
              const b = h('button', { class: 'result', type: 'button' }, p.name ?? '');
              b.addEventListener('click', () => {
                o.weather.setPlace(p);
                o.onChange({ weather: true });
                search.value = '';
                results.replaceChildren();
                renderPlace();
              });
              return h('li', {}, b);
            }),
          );
          if (!found.length)
            results.replaceChildren(h('li', { class: 'note' }, 'No places found.'));
        } catch {
          if (mine === seq)
            results.replaceChildren(h('li', { class: 'note' }, 'Search needs a connection.'));
        }
      }, 300);
    });

    return this.view(
      'weather',
      'Weather',
      this.group(
        'Location',
        where,
        h('div', { class: 'stack' }, useBtn, search, results, forgetBtn),
        status,
      ),
      this.group(
        null,
        this.segmented(
          'Units',
          [
            { value: 'c', label: '°C' },
            { value: 'f', label: '°F' },
          ],
          (s) => (s.tempUnit === 'auto' ? defaultUnit() : s.tempUnit),
          (v) => ({ tempUnit: v as Settings['tempUnit'] }),
        ),
        this.toggle(
          'Show condition',
          (s) => s.weatherCondition,
          (on) => ({ weatherCondition: on }),
        ),
      ),
      h(
        'p',
        { class: 'note' },
        'Your location is rounded to about a kilometer, kept on this device, and sent only to Open-Meteo, where the weather comes from.',
      ),
    );
  }

  // ---- picture ------------------------------------------------------------------------

  private buildPicture(): HTMLElement {
    const o = this.o;
    const keys = o.finePointer
      ? this.group(
          'Keyboard',
          this.toggle(
            'Single-key shortcuts',
            (s) => s.shortcuts,
            (on) => ({ shortcuts: on }),
          ),
          h(
            'dl',
            { class: 'keys' },
            ...(
              [
                [`1–${Math.min(9, o.scenes.length)}`, 'Scenes'],
                ['← →', 'Next or previous scene'],
                ['P', 'Pause or play'],
                ['S', 'Sound on / off'],
                ['F', 'Full screen'],
                ['H', 'Hide or show the text'],
                ['Esc', 'Back or close'],
              ] as const
            ).flatMap(([k, d]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, d)]),
          ),
        )
      : null;
    return this.view(
      'picture',
      'Quality and motion',
      this.group(
        null,
        this.segmented(
          'Video quality',
          [
            { value: 'auto', label: 'Auto' },
            { value: '1080', label: '1080p' },
            { value: '720', label: '720p' },
          ],
          (s) => s.quality,
          (v) => ({ quality: v as Settings['quality'] }),
        ),
        h('p', { class: 'note' }, 'Auto uses 720p on small screens and with Data Saver on.'),
        this.toggle(
          'Follow the time of day',
          (s) => s.nightDim,
          (on) => ({ nightDim: on }),
        ),
        h(
          'p',
          { class: 'note' },
          'Warmer text in the evening, and a dimmer picture from 10 PM to 7 AM.',
        ),
        this.toggle(
          'Still picture',
          (s) => s.still,
          (on) => ({ still: on }),
        ),
        h('p', { class: 'note' }, 'Holds one frame, for less motion. The sound keeps playing.'),
        this.toggle(
          'Always show controls',
          (s) => s.keepControls,
          (on) => ({ keepControls: on }),
        ),
        o.wakeLockSupported
          ? null
          : h(
              'p',
              { class: 'note' },
              'This browser can’t keep the screen awake by itself. For long sessions, set a longer screen timeout in your device settings.',
            ),
      ),
      keys,
    );
  }

  // ---- about ---------------------------------------------------------------------------

  private buildAbout(): HTMLElement {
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

    const ofl = 'https://openfontlicense.org';
    const fontCredit = (name: string, url: string, by: string) =>
      h(
        'p',
        { class: 'credit__item' },
        h('span', { class: 'credit__kind' }, 'Font'),
        h('span', {}, link(url, name), ` by ${by} · `, link(ofl, 'SIL OFL 1.1')),
      );

    return this.view(
      'about',
      'About Hearth',
      h(
        'div',
        { class: 'lockup' },
        h('span', { class: 'lockup__mark', html: markSvg() }),
        h('span', { class: 'lockup__word' }, 'hearth'),
      ),
      h('p', { class: 'muted lockup__version' }, `Version ${__APP_VERSION__}`),
      h(
        'div',
        { class: 'prose' },
        h(
          'p',
          {},
          'A quiet window onto real places: filmed scenes, recorded sound and a calm clock. ',
          'No accounts, no ads, no tracking. Scenes you have watched keep working offline.',
        ),
      ),
      h('h3', { class: 'group__title' }, 'Credits'),
      ...credits,
      h(
        'section',
        { class: 'credit' },
        h('h4', { class: 'credit__scene' }, 'Type and data'),
        fontCredit('Inter', 'https://rsms.me/inter/', 'Rasmus Andersson'),
        fontCredit('Fraunces', 'https://github.com/undercasetype/Fraunces', 'Undercase Type'),
        fontCredit('Jost', 'https://indestructibletype.com/Jost.html', 'Owen Earl'),
        fontCredit('Geist Mono', 'https://vercel.com/font', 'Vercel'),
        h(
          'p',
          { class: 'credit__item' },
          h('span', { class: 'credit__kind' }, 'Weather'),
          h(
            'span',
            {},
            link('https://open-meteo.com/', 'Open-Meteo.com'),
            ' · ',
            link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
          ),
        ),
      ),
    );
  }
}

export function colorName(c: string): string {
  return COLOR_PRESETS.find((p) => p.hex === c)?.name ?? 'Custom';
}
