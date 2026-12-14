// Small shared pictures: the anchor icon and the legend of loss colours.
import { ANCHOR_HELP, CATEGORIES } from "../settings/objectives";
import { helpAttrs } from "./help";

export function AnchorIcon({ title }: { title?: string }) {
  return (
    <svg className="kit-anchor" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-label={title ?? "Anchored to the start"} {...helpAttrs("Anchor", ANCHOR_HELP)}>
      <circle cx="8" cy="3.2" r="1.6" />
      <path d="M8 4.8V14.5M5 7.5h6M2.8 10.2a5.2 5.2 0 0 0 10.4 0" />
    </svg>
  );
}

/** The loss colours, each with its help; pass the categories in use to show only those. */
export function CategoryLegend({ only }: { only?: readonly string[] }) {
  return (
    <div className="kit-legend">
      {Object.entries(CATEGORIES)
        .filter(([k]) => !only || only.includes(k))
        .map(([k, c]) => (
          <span key={k} data-link={`cat:${k}`} {...helpAttrs(c.label, c.help)}>
            <b style={{ background: c.colour }} />
            {c.label}
          </span>
        ))}
      <span {...helpAttrs("Anchors", ANCHOR_HELP)}>
        <AnchorIcon />
        anchored to the start
      </span>
    </div>
  );
}
