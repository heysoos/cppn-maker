// The Effects tab's line icons (out/ui-mockups/effects/chain.html), drawn in the current text
// colour. Training is a dumbbell; "through" is the dumbbell with the Effects tab's fx tag on it.

const DUMBBELL = '<path d="M5 8h6"/><rect x="2.6" y="4.5" width="2.4" height="7" rx=".6"/><rect x="11" y="4.5" width="2.4" height="7" rx=".6"/><path d="M1.2 6.5v3M14.8 6.5v3"/>';
// the fx tag: an accent badge with the fx mark cut out of it (colours come from the theme, via CSS)
const FX_TAG =
  '<g transform="translate(10.2 10.4) scale(.32)"><rect class="icon-tag" x="-1" y="-1" width="18" height="16" rx="3"/><g class="icon-tag-mark" stroke-width="2"><path d="M6.5 2.5C4.5 2.5 5 5 4.7 7.5S4 12 2.5 12"/><path d="M2.8 6h4"/><path d="M9 6l5 6M14 6l-5 6"/></g></g>';

const PATHS = {
  network: '<circle cx="3" cy="4" r="1.6"/><circle cx="3" cy="12" r="1.6"/><circle cx="13" cy="8" r="1.6"/><path d="M4.5 4.6l7 2.8M4.5 11.4l7-2.8"/>',
  train: DUMBBELL,
  untrained: `<g opacity=".6">${DUMBBELL}</g><path d="M2.5 13.5l11-11"/>`,
  layer: '<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8.5l6 3 6-3"/>',
  fx: '<path d="M6 3.5C4 3.5 4.5 6 4.2 8.5S3.5 13 2 13"/><path d="M2.5 7h4"/><path d="M8.5 7l5 6M13.5 7l-5 6"/>',
  through: DUMBBELL + FX_TAG,
  apply: '<rect x="3.5" y="9" width="9" height="4" rx="1"/><path d="M6 9V6.5a2 2 0 1 1 4 0V9"/><path d="M2 15h12"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  eye: '<path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z"/><circle cx="8" cy="8" r="2" fill="currentColor"/>',
  eyeoff: '<path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" opacity=".6"/><path d="M2.5 13.5l11-11"/>',
  dup: '<rect x="5" y="5" width="8" height="8" rx="1.2"/><path d="M3 10.5V4a1 1 0 0 1 1-1h6.5"/>',
  del: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5"/>',
  flask: '<path d="M6 2h4M7 2v4L3 12.6c-.4.7.1 1.4.9 1.4h8.2c.8 0 1.3-.7.9-1.4L9 6V2"/><path d="M4.6 10h6.8"/>',
  angle: '<path d="M3 13h10"/><path d="M3 13l8-7"/><path d="M8 13a5 5 0 0 0-1.4-3.5"/>',
  radius: '<circle cx="8" cy="8" r="6"/><path d="M8 8h6"/><circle cx="8" cy="8" r=".9" fill="currentColor"/>',
  centre: '<rect x="2" y="2" width="12" height="12" rx="1.5"/><path d="M8 5.5v5M5.5 8h5"/>',
  // the icon on a setting's row, by its kind or (Param.icon in the engine's spec) by what it does
  swatch: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><rect x="5.5" y="5.5" width="5" height="5" rx="1" fill="currentColor"/>',
  choice: '<circle cx="4" cy="5" r="1.6"/><circle cx="4" cy="11" r="1.6" fill="currentColor"/><path d="M8 5h6M8 11h6"/>',
  flag: '<rect x="1.5" y="4.5" width="13" height="7" rx="3.5"/><circle cx="11" cy="8" r="2" fill="currentColor"/>',
  amount: '<path d="M2 12.5L14 4v8.5z"/>',
  soft: '<circle cx="8" cy="8" r="2.4" fill="currentColor"/><circle cx="8" cy="8" r="5.8" stroke-dasharray="1.4 1.8"/>',
  levels: '<path d="M2 13.5h12"/><path d="M4 13.5v-3M6.7 13.5V5M9.3 13.5V7.5M12 13.5v-5"/>',
  opacity: '<circle cx="8" cy="8" r="5.8"/><path d="M8 2.2a5.8 5.8 0 0 1 0 11.6z" fill="currentColor" opacity=".45"/>',
  threshold: '<path d="M2 12.5h6v-9h6"/>',
  shift: '<circle cx="3.5" cy="8" r="1.6"/><path d="M6.5 8H14M11 5l3 3-3 3"/>',
  contrast: '<circle cx="8" cy="8" r="5.8"/><path d="M8 2.2a5.8 5.8 0 0 1 0 11.6z" fill="currentColor"/>',
  brightness: '<circle cx="8" cy="8" r="2.6"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  wave: '<path d="M1.5 8c1.6-4.5 3.4-4.5 4.4 0s2.9 4.5 4.3 0 2.8-4.5 4.3 0"/>',
  grid: '<rect x="2" y="2" width="12" height="12" rx="1"/><path d="M2 8h12M8 2v12"/>',
  wedges: '<circle cx="8" cy="8" r="6"/><path d="M8 2v12M2.8 5l10.4 6M2.8 11l10.4-6"/>',
  arrow: '<path d="M3 8h10M10 5l3 3-3 3"/>',
  hand: '<path d="M5.5 8V3.5a1 1 0 0 1 2 0V7"/><path d="M7.5 7V2.8a1 1 0 0 1 2 0V7"/><path d="M9.5 7V3.6a1 1 0 0 1 2 0V9c0 3-1.5 5-4 5S4 13 3 11l-1-2a1 1 0 0 1 1.7-1L5.5 10"/>',
  keep: '<circle cx="8" cy="8" r="6"/><path d="M5 8h6"/>',
  swirl: '<path d="M8 8a1.4 1.4 0 0 1 1.4 1.4A2.8 2.8 0 0 1 6.6 12.2 4.2 4.2 0 0 1 2.4 8 5.6 5.6 0 0 1 8 2.4 7 7 0 0 1 15 9.4"/>',
  turn: '<path d="M13 2v4a2 2 0 0 1-2 2H3"/><path d="M5.5 5.5L3 8l2.5 2.5"/>',
  pin: '<path d="M6 2h4l-.6 4 2.6 2.5H4L6.6 6z"/><path d="M8 8.5V14"/>',
  all: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><path d="M11.5 9v5M9 11.5h5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.3 10.3l3.7 3.7"/>',
  // a layer's place, turn and size: the canvas tools' own shapes
  posX: '<path d="M1.5 8h13M1.5 8l2.5-2.5M1.5 8l2.5 2.5M14.5 8L12 5.5M14.5 8L12 10.5"/>',
  posY: '<path d="M8 1.5v13M8 1.5L5.5 4M8 1.5L10.5 4M8 14.5L5.5 12M8 14.5l2.5-2.5"/>',
  rotate: '<path d="M13.5 8a5.5 5.5 0 1 1-1.8-4.1M13.5 2v3h-3"/>',
  scale: '<path d="M2.5 13.5v-4M2.5 13.5h4M2.5 13.5l11-11M13.5 2.5v4M13.5 2.5h-4"/>',
  layerSrc: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><circle cx="6" cy="6.5" r="1.2"/><path d="M3 12l3.5-3.5 2.5 2.5 1.8-1.8L13 11.5"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="ui-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}

/** An effect's own icon, from the SVG text the engine sends with its catalogue entry. */
export function EffectIcon({ svg }: { svg: string }) {
  return <span className="effect-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Whether a name (from the engine's spec) is one of these icons. */
export function isIconName(name: unknown): name is IconName {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(PATHS, name);
}
