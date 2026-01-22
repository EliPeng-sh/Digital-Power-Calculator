import { BuckParams } from '../lib/buckCalculations';

interface Props {
  params: BuckParams;
  onChange: (key: keyof BuckParams, value: number) => void;
}

const paramConfig: { key: keyof BuckParams; label: string; unit: string; min: number; max: number; step: number }[] = [
  { key: 'Vin', label: '输入电压', unit: 'V', min: 1, max: 100, step: 0.1 },
  { key: 'Vout', label: '输出电压', unit: 'V', min: 0.5, max: 50, step: 0.1 },
  { key: 'Iout', label: '输出电流', unit: 'A', min: 0.1, max: 50, step: 0.1 },
  { key: 'fsw', label: '开关频率', unit: 'kHz', min: 10, max: 2000, step: 10 },
  { key: 'deltaIL', label: '电流纹波比', unit: '%', min: 5, max: 80, step: 1 },
  { key: 'deltaVout', label: '输出纹波', unit: 'mV', min: 1, max: 500, step: 1 },
  { key: 'ESR', label: '电容ESR', unit: 'mΩ', min: 1, max: 500, step: 1 },
];

export function ParameterInput({ params, onChange }: Props) {
  const getValue = (key: keyof BuckParams): number => {
    const value = params[key];
    switch (key) {
      case 'fsw': return value / 1000; // Hz -> kHz
      case 'deltaIL': return value * 100; // ratio -> %
      case 'deltaVout': return value * 1000; // V -> mV
      case 'ESR': return value * 1000; // Ω -> mΩ
      default: return value;
    }
  };

  const setValue = (key: keyof BuckParams, displayValue: number) => {
    let value = displayValue;
    switch (key) {
      case 'fsw': value = displayValue * 1000; break; // kHz -> Hz
      case 'deltaIL': value = displayValue / 100; break; // % -> ratio
      case 'deltaVout': value = displayValue / 1000; break; // mV -> V
      case 'ESR': value = displayValue / 1000; break; // mΩ -> Ω
    }
    onChange(key, value);
  };

  return (
    <div className="space-y-4">
      {paramConfig.map(({ key, label, unit, min, max, step }) => {
        const displayValue = getValue(key);
        return (
          <div key={key}>
            <div className="flex justify-between items-center mb-1">
              <label className="text-sm text-slate-400">{label}</label>
              <span className="text-sm font-mono text-blue-400">
                {displayValue.toFixed(key === 'deltaIL' ? 0 : 1)} {unit}
              </span>
            </div>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={displayValue}
              onChange={(e) => setValue(key, parseFloat(e.target.value))}
              className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
            <div className="flex justify-between text-xs text-slate-500 mt-1">
              <span>{min}</span>
              <span>{max}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
