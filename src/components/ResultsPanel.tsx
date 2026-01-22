import { CalculationResult, formatEngineering } from '../lib/buckCalculations';
import { Cpu } from 'lucide-react';

interface Props {
  result: CalculationResult;
}

export function ResultsPanel({ result }: Props) {
  const items = [
    { label: '占空比 D', value: `${(result.D * 100).toFixed(1)}%`, color: 'text-blue-400' },
    { label: '电感 L', value: formatEngineering(result.L, 'H'), color: 'text-green-400' },
    { label: '电容 C', value: formatEngineering(result.C, 'F'), color: 'text-yellow-400' },
    { label: '电流纹波', value: formatEngineering(result.IL_ripple, 'A'), color: 'text-purple-400' },
    { label: '输出功率', value: `${result.Pout.toFixed(2)} W`, color: 'text-cyan-400' },
    { label: '谐振频率', value: formatEngineering(result.f0, 'Hz'), color: 'text-orange-400' },
  ];

  return (
    <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
      <div className="flex items-center gap-2 mb-4">
        <Cpu className="w-5 h-5 text-green-400" />
        <h2 className="text-lg font-semibold">计算结果</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {items.map((item, i) => (
          <div key={i} className="bg-slate-700/50 rounded-xl p-3">
            <p className="text-xs text-slate-400">{item.label}</p>
            <p className={`text-lg font-mono font-semibold ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
