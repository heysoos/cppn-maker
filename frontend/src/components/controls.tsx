// Small unstyled-by-default controls. All look comes from tokens in src/themes via styles/app.css.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { newGestureId } from "../state/store";

const SEND_EVERY_MS = 50;

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Shown and typed in these units; e.g. 100 turns 0..1 into a percentage. */
  displayScale?: number;
  digits?: number;
  suffix?: string;
  log?: boolean;
  onChange: (value: number, gesture: string) => void;
};

/** A labelled slider with an editable number. One drag is one undo step, sent at most every 50 ms. */
export function Slider({ label, value, min, max, step, displayScale = 1, digits = 2, suffix = "", log = false, onChange }: SliderProps) {
  const gesture = useRef("");
  const pending = useRef<number | null>(null);
  const timer = useRef(0);
  const lastSent = useRef(0);
  const [local, setLocal] = useState<number | null>(null);

  const toPos = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const fromPos = (p: number) => (log ? min * Math.pow(max / min, p) : min + p * (max - min));
  const snap = (v: number) => (step ? Math.round(v / step) * step : v);

  const flush = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (pending.current === null) return;
    lastSent.current = Date.now();
    onChange(pending.current, gesture.current);
    pending.current = null;
  };

  const queue = (v: number) => {
    setLocal(v);
    pending.current = v;
    const wait = SEND_EVERY_MS - (Date.now() - lastSent.current);
    if (wait <= 0) flush();
    else if (!timer.current) timer.current = window.setTimeout(flush, wait);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);
  const shown = local ?? value;

  return (
    <label className="field slider">
      <span className="field-label">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step="any"
        value={Math.min(1, Math.max(0, toPos(shown)))}
        onPointerDown={() => {
          gesture.current = newGestureId();
        }}
        onChange={(e) => queue(Math.min(max, Math.max(min, snap(fromPos(Number(e.target.value))))))}
        onPointerUp={() => {
          flush();
          setLocal(null);
        }}
        onBlur={() => {
          flush();
          setLocal(null);
        }}
      />
      <NumberField
        value={shown * displayScale}
        digits={digits}
        suffix={suffix}
        onCommit={(v) => onChange(Math.min(max, Math.max(min, v / displayScale)), newGestureId())}
      />
    </label>
  );
}

type NumberFieldProps = { value: number; digits?: number; suffix?: string; label?: string; onCommit: (value: number) => void };

/** A number you type; committed on Enter or when focus leaves, reverted on Escape or bad input. */
export function NumberField({ value, digits = 2, suffix = "", label, onCommit }: NumberFieldProps) {
  const format = (v: number) => String(Number(v.toFixed(digits)));
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const v = Number(text);
    setText(null);
    if (text.trim() !== "" && Number.isFinite(v) && format(v) !== format(value)) onCommit(v);
  };
  const input = (
    <span className="number">
      <input
        type="text"
        inputMode="decimal"
        value={text ?? format(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(null);
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
          }
          e.stopPropagation();
        }}
      />
      {suffix && <span className="number-suffix">{suffix}</span>}
    </span>
  );
  if (!label) return input;
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {input}
    </label>
  );
}

type TextFieldProps = { label?: string; value: string; placeholder?: string; onCommit: (value: string) => void };

export function TextField({ label, value, placeholder, onCommit }: TextFieldProps) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text !== null && text !== value) onCommit(text);
    setText(null);
  };
  const input = (
    <input
      className="text"
      type="text"
      value={text ?? value}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setText(null);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
        e.stopPropagation();
      }}
    />
  );
  if (!label) return input;
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {input}
    </label>
  );
}

type SelectProps<T extends string> = { label?: string; value: T; options: readonly (T | { value: T; label: string })[]; onChange: (value: T) => void };

export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  const select = (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => {
        const opt = typeof o === "string" ? { value: o, label: pretty(o) } : o;
        return (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        );
      })}
    </select>
  );
  if (!label) return select;
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {select}
    </label>
  );
}

export function pretty(name: string): string {
  const text = name.replace(/[_-]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type SegmentedProps<T extends string | number> = { label?: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void };

/** A row of mutually exclusive choices, all visible at once. */
export function Segmented<T extends string | number>({ label, value, options, onChange }: SegmentedProps<T>) {
  const control = (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button type="button" role="tab" key={String(o.value)} aria-selected={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
  if (!label) return control;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {control}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

type ButtonProps = { children: ReactNode; onClick: () => void; kind?: "plain" | "primary" | "danger"; disabled?: boolean; title?: string };

export function Button({ children, onClick, kind = "plain", disabled, title }: ButtonProps) {
  return (
    <button type="button" className={`button button-${kind}`} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function IconButton({ children, onClick, title, active, disabled }: { children: ReactNode; onClick: () => void; title: string; active?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className="icon-button" data-active={active || undefined} onClick={onClick} title={title} aria-label={title} disabled={disabled}>
      {children}
    </button>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <h3>{title}</h3>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function Dialog({ title, children, footer, onClose }: { title: string; children: ReactNode; footer: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <div className="dialog-body">{children}</div>
        <footer className="dialog-foot">{footer}</footer>
      </div>
    </div>
  );
}
