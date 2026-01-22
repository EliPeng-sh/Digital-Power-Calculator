import { Shield, TrendingUp, TrendingDown, Radio } from 'lucide-react';

interface Props {
  stability: {
    phaseMargin: number;
    gainMargin: number;
    crossoverFreq: number;
    bandwidth?: number;
    isStable: boolean;
  };
  designScore: {
    score: number;
    suggestions: string[];
  };
}

export function StabilityPanel({ stability, designScore }: Props) {
  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-400';
    if (score >= 60) return 'text-yellow-400';
    return 'text-red-400';
  };

  const getMarginStatus = (value: number, threshold: number) => {
    if (value >= threshold) {
      return { icon: TrendingUp, color: 'text-green-400', bg: 'bg-green-500/20' };
    }
    return { icon: TrendingDown, color: 'text-red-400', bg: 'bg-red-500/20' };
  };

  const pmStatus = getMarginStatus(stability.phaseMargin, 45);
  const gmStatus = getMarginStatus(stability.gainMargin, 6);

  return (
    <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
      <div className="flex items-center gap-2 mb-4">
        <Shield className="w-5 h-5 text-cyan-400" />
        <h2 className="text-lg font-semibold">稳定性分析</h2>
      </div>

      <div className="mb-4 text-center">
        <div className={`text-4xl font-bold ${getScoreColor(designScore.score)}`}>
          {designScore.score}
        </div>
        <p className="text-xs text-slate-400">设计评分</p>
      </div>

      <div className="space-y-3">
        <div className={`flex items-center justify-between p-3 rounded-xl ${pmStatus.bg}`}>
          <div className="flex items-center gap-2">
            <pmStatus.icon className={`w-4 h-4 ${pmStatus.color}`} />
            <span className="text-sm text-slate-300">相位裕度</span>
          </div>
          <span className={`font-mono font-semibold ${pmStatus.color}`}>
            {stability.phaseMargin.toFixed(1)}°
          </span>
        </div>

        <div className={`flex items-center justify-between p-3 rounded-xl ${gmStatus.bg}`}>
          <div className="flex items-center gap-2">
            <gmStatus.icon className={`w-4 h-4 ${gmStatus.color}`} />
            <span className="text-sm text-slate-300">增益裕度</span>
          </div>
          <span className={`font-mono font-semibold ${gmStatus.color}`}>
            {stability.gainMargin.toFixed(1)} dB
          </span>
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-blue-400" />
            <span className="text-sm text-slate-300">交叉频率</span>
          </div>
          <span className="font-mono font-semibold text-blue-400">
            {(stability.crossoverFreq / 1000).toFixed(2)} kHz
          </span>
        </div>

        {stability.bandwidth && (
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
            <span className="text-sm text-slate-300">闭环带宽</span>
            <span className="font-mono font-semibold text-purple-400">
              {(stability.bandwidth / 1000).toFixed(2)} kHz
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
