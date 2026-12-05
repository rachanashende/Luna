"use client";

import { useState } from "react";
import { SETTING_LIMITS, type NumericSetting } from "@/lib/pomodoro-limits";
import { sanitizeSettings } from "@/lib/pomodoro-time";
import type { TimerSettings } from "@/lib/pomodoro-types";

const FIELDS: { key: NumericSetting; label: string; unit: string }[] = [
  { key: "focusMin", label: "Focus", unit: "min" },
  { key: "shortMin", label: "Short break", unit: "min" },
  { key: "longMin", label: "Long break", unit: "min" },
  { key: "longEvery", label: "Long break after", unit: "sessions" },
];

type Props = {
  settings: TimerSettings;
  /** True while a session is running or paused: changes apply from the next one. */
  busy: boolean;
  onChange: (settings: TimerSettings) => void;
};

export function SettingsPanel({ settings, busy, onChange }: Props) {
  return (
    <section
      id="pomodoro-settings"
      aria-label="Timer settings"
      className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
    >
      <h2 className="font-display text-lg text-heading">Settings</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FIELDS.map((f) => (
          <NumberField
            // Remount when the saved value changes so the draft resets.
            key={`${f.key}-${settings[f.key]}`}
            id={`pomodoro-${f.key}`}
            label={f.label}
            unit={f.unit}
            value={settings[f.key]}
            min={SETTING_LIMITS[f.key].min}
            max={SETTING_LIMITS[f.key].max}
            onCommit={(n) => onChange(sanitizeSettings({ ...settings, [f.key]: n }))}
          />
        ))}
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={settings.sound}
          onChange={(e) => onChange({ ...settings, sound: e.target.checked })}
          className="h-4 w-4 accent-accent"
        />
        Play a chime when a session ends
      </label>
      <p className="mt-3 text-xs opacity-70">
        {busy
          ? "The session in progress keeps its length; changes apply from the next one."
          : "Changes apply right away."}{" "}
        Saved on this device.
      </p>
    </section>
  );
}

function NumberField({
  id,
  label,
  unit,
  value,
  min,
  max,
  onCommit,
}: {
  id: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  function commit() {
    const n = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(n)));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  }

  return (
    <div>
      <label htmlFor={id} className="block text-xs opacity-70">
        {label}
      </label>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
          aria-describedby={`${id}-hint`}
          className="w-full min-w-0 rounded-lg border border-border bg-background px-2 py-1.5 text-sm tabular-nums"
        />
        <span className="shrink-0 text-xs opacity-70">{unit}</span>
      </div>
      <p id={`${id}-hint`} className="sr-only">
        {min} to {max}
      </p>
    </div>
  );
}
