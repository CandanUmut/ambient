// Writes CREDITS.md from src/scenes.json (the single source of truth for credits).
//   node scripts/credits.mjs          → write CREDITS.md
//   node scripts/credits.mjs --check  → fail if CREDITS.md is out of date (used in CI)
import { readFileSync, writeFileSync } from 'node:fs';

const { scenes } = JSON.parse(readFileSync('src/scenes.json', 'utf8'));
const lines = [
  '# Credits',
  '',
  'Hearth uses only footage and recordings whose licenses allow free use in an app, with',
  'modification. The files in `public/media/` are trimmed, looped, graded, loudness-normalized',
  're-encodings of the originals listed here (see the media license note below). This file is generated from `src/scenes.json`',
  '(`node scripts/credits.mjs`); the same list appears in the app under Settings → About & credits.',
  '',
];
for (const s of scenes) {
  lines.push(`## ${s.name}`, '');
  for (const c of s.credits) {
    const author = c.authorUrl ? `[${c.author}](${c.authorUrl})` : c.author;
    lines.push(
      `- **${c.kind}:** [${c.title}](${c.sourceUrl}) by ${author}, ${c.source}, ` +
        `[${c.license}](${c.licenseUrl})${c.changes ? `. ${c.changes}.` : ''}`,
    );
  }
  lines.push('');
}
lines.push(
  '## Media license note',
  '',
  'The MIT License covers the source code only. The video clips, poster images and sound files in',
  '`public/media/` are **not** MIT-licensed and are **not** offered for reuse from this repository.',
  'The videos are third-party footage used under the [Pexels License](https://www.pexels.com/license/),',
  'trimmed, looped, graded and re-encoded for use as backgrounds inside Hearth. Get the originals from',
  'the source pages above. Please do not redistribute these files on their own, as wallpapers, or on',
  'stock or wallpaper platforms; all rights remain with their creators. The sounds are CC0 (public',
  'domain) recordings from Freesound, credited here anyway.',
  '',
  '## Typeface',
  '',
  '- [Inter](https://rsms.me/inter/) by Rasmus Andersson, [SIL Open Font License 1.1](https://openfontlicense.org), self-hosted via [Fontsource](https://fontsource.org/fonts/inter).',
  '',
  '## Code',
  '',
  'MIT, see [LICENSE](LICENSE).',
  '',
);
const out = lines.join('\n');
if (process.argv.includes('--check')) {
  if (readFileSync('CREDITS.md', 'utf8') !== out) {
    console.error('CREDITS.md is out of date: run node scripts/credits.mjs');
    process.exit(1);
  }
} else {
  writeFileSync('CREDITS.md', out);
  console.log('CREDITS.md written');
}
