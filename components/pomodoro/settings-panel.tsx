"use client";

import { clampSetting, LIMITS, type Settings } from "@/lib/pomodoro";

const FIELDS: { key: keyof Settings; label: string }[] = [
  { key: "focus", label: "Focus (min)" },
  { key: "short", label: "Short break (min)" },
  { key: "long", label: "Long break (min)" },
  { key: "rounds", label: "Sessions per long break" },
];

export function SettingsPanel({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
}) {
  return (
    <details className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <summary className="cursor-pointer font-display text-lg text-heading">Timer lengths</summary>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="flex flex-col justify-between gap-1.5 text-sm">
            <span className="opacity-70">{f.label}</span>
            {/* Uncontrolled so a value can be retyped; clamped on blur. */}
            <input
              key={settings[f.key]}
              type="number"
              inputMode="numeric"
              min={LIMITS[f.key][0]}
              max={LIMITS[f.key][1]}
              defaultValue={settings[f.key]}
              onBlur={(e) => {
                const value = e.target.value
                  ? clampSetting(f.key, e.target.value)
                  : settings[f.key];
                e.target.value = String(value);
                if (value !== settings[f.key]) onChange({ ...settings, [f.key]: value });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5"
            />
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs opacity-60">
        A timer already in progress keeps its length. Saved on this device.
      </p>
    </details>
  );
}
