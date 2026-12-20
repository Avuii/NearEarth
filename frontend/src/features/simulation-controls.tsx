import { useId, type CSSProperties } from "react";
import { Info } from "lucide-react";

export function LabSlider({ label, value, min, max, step = 1, onChange, format = String, hint, disabled = false, limits = true }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void;
  format?: (value: number) => string; hint?: string; disabled?: boolean; limits?: boolean;
}) {
  const id = useId();
  return <div className="lab-slider-field">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="text-sm text-slate-200">{label}</label>
        {hint && <span tabIndex={0} className="lab-help" aria-label={hint}>
          <Info className="h-3 w-3" />
          <span id={id + "-hint"} role="tooltip">{hint}</span>
        </span>}
      </div>
      <output htmlFor={id} className="lab-value">{format(value)}</output>
    </div>
    <input id={id} className="lab-slider" type="range" min={min} max={max} step={step} value={value}
      disabled={disabled} onChange={event => onChange(Number(event.target.value))}
      style={{ "--slider-fill": `${100 * (value - min) / (max - min)}%` } as CSSProperties} aria-valuetext={format(value)}
      aria-describedby={hint ? id + "-hint" : undefined} />
    {limits && <div className="flex justify-between text-[10px] text-slate-400"><span>{format(min)}</span><span>{format(max)}</span></div>}
  </div>;
}

export function LabToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="lab-toggle flex cursor-pointer items-center justify-between gap-3 text-sm text-slate-200">
    <span>{label}</span>
    <span className="lab-toggle-control">
      <input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} />
      <span className="lab-toggle-track" aria-hidden="true"><span /></span>
    </span>
  </label>;
}
