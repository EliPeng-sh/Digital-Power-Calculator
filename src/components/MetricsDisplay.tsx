import { Zap, Clock, TrendingUp, Activity, Volume2 } from 'lucide-react';

interface TransientMetricsProps {
  overshoot: number;      // 超调量 (%)
  settlingTime: number;   // 调节时间 (ms)
  riseTime: number;       // 上升时间 (ms)
  steadyStateError: number; // 稳态误差 (%)
}

interface LowFreqMetricsProps {
  gainAt10Hz: number;
  gainAt100Hz: number;
  gainAt1kHz: number;
  outputImpedanceAt10Hz?: number; // dB
  audioSusceptibilityAt10Hz?: number; // dB
}

export function TransientMetricsCard({ 
  overshoot, 
  settlingTime, 
  riseTime, 
  steadyStateError 
}: TransientMetricsProps) {
  const getStatusColor = (value: number, target: number, tolerance: number = 0.2) => {
    const ratio = value / target;
    if (ratio <= 1 + tolerance) return 'text-green-400';
    if (ratio <= 1 + tolerance * 2) return 'text-yellow-400';
    return 'text-red-400';
  };

  return (
    <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
      <div className="flex items-center gap-2 mb-4">
        <Activity className="w-5 h-5 text-blue-400" />
        <h2 className="text-lg font-semibold">瞬态响应指标</h2>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-slate-700/50 rounded-xl p-3">
          <div className="text-xs text-slate-400 mb-1">超调量</div>
          <div className={`text-xl font-bold ${getStatusColor(overshoot, 5)}`}>
            {overshoot.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500">目标: &lt;5%</div>
        </div>

        <div className="bg-slate-700/50 rounded-xl p-3">
          <div className="text-xs text-slate-400 mb-1">调节时间</div>
          <div className={`text-xl font-bold ${getStatusColor(settlingTime, 0.5)}`}>
            {settlingTime.toFixed(3)}ms
          </div>
          <div className="text-xs text-slate-500">目标: &lt;0.5ms</div>
        </div>

        <div className="bg-slate-700/50 rounded-xl p-3">
          <div className="text-xs text-slate-400 mb-1">上升时间</div>
          <div className={`text-xl font-bold ${getStatusColor(riseTime, 0.2)}`}>
            {riseTime.toFixed(3)}ms
          </div>
          <div className="text-xs text-slate-500">目标: &lt;0.2ms</div>
        </div>

        <div className="bg-slate-700/50 rounded-xl p-3">
          <div className="text-xs text-slate-400 mb-1">稳态误差</div>
          <div className={`text-xl font-bold ${getStatusColor(steadyStateError, 1)}`}>
            {steadyStateError.toFixed(3)}%
          </div>
          <div className="text-xs text-slate-500">目标: &lt;1%</div>
        </div>
      </div>

      <div className="mt-4 p-3 bg-blue-900/20 rounded-lg border border-blue-700/30">
        <div className="text-xs text-blue-300">
          <span className="font-semibold">💡 Ki影响：</span>
          Ki增加 → 稳态误差↓，但超调量可能↑
        </div>
      </div>
    </div>
  );
}

export function LowFreqMetricsCard({ 
  gainAt10Hz, 
  gainAt100Hz, 
  gainAt1kHz,
  outputImpedanceAt10Hz,
  audioSusceptibilityAt10Hz
}: LowFreqMetricsProps) {
  const getGainStatusColor = (gain: number, target: number) => {
    if (gain >= target) return 'text-green-400';
    if (gain >= target - 10) return 'text-yellow-400';
    return 'text-red-400';
  };

  const getImpedanceStatusColor = (impedance: number, target: number) => {
    if (impedance <= target) return 'text-green-400';
    if (impedance <= target + 5) return 'text-yellow-400';
    return 'text-red-400';
  };

  return (
    <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
      <div className="flex items-center gap-2 mb-4">
        <Volume2 className="w-5 h-5 text-purple-400" />
        <h2 className="text-lg font-semibold">低频性能指标</h2>
      </div>

      <div className="space-y-3">
        <div className="bg-slate-700/50 rounded-xl p-3">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm text-slate-400">低频增益</span>
            <Zap className="w-4 h-4 text-yellow-400" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <div className="text-xs text-slate-500">10Hz</div>
              <div className={`text-lg font-bold ${getGainStatusColor(gainAt10Hz, 60)}`}>
                {gainAt10Hz.toFixed(1)}dB
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">100Hz</div>
              <div className={`text-lg font-bold ${getGainStatusColor(gainAt100Hz, 40)}`}>
                {gainAt100Hz.toFixed(1)}dB
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">1kHz</div>
              <div className={`text-lg font-bold ${getGainStatusColor(gainAt1kHz, 20)}`}>
                {gainAt1kHz.toFixed(1)}dB
              </div>
            </div>
          </div>
        </div>

        {outputImpedanceAt10Hz !== undefined && (
          <div className="bg-slate-700/50 rounded-xl p-3">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-slate-400">输出阻抗 (10Hz)</span>
              <TrendingUp className="w-4 h-4 text-green-400" />
            </div>
            <div className={`text-xl font-bold ${getImpedanceStatusColor(outputImpedanceAt10Hz, 10)}`}>
              {outputImpedanceAt10Hz.toFixed(1)}dB
            </div>
            <div className="text-xs text-slate-500">目标: &lt;10dB</div>
          </div>
        )}

        {audioSusceptibilityAt10Hz !== undefined && (
          <div className="bg-slate-700/50 rounded-xl p-3">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-slate-400">音频敏感性 (10Hz)</span>
              <Clock className="w-4 h-4 text-blue-400" />
            </div>
            <div className={`text-xl font-bold ${getGainStatusColor(-audioSusceptibilityAt10Hz, 60)}`}>
              {audioSusceptibilityAt10Hz.toFixed(1)}dB
            </div>
            <div className="text-xs text-slate-500">目标: &lt;-60dB</div>
          </div>
        )}
      </div>

      <div className="mt-4 p-3 bg-purple-900/20 rounded-lg border border-purple-700/30">
        <div className="text-xs text-purple-300">
          <span className="font-semibold">💡 Ki影响：</span>
          Ki增加 → 低频增益↑，输出阻抗↓，音频敏感性↓
        </div>
      </div>
    </div>
  );
}

export function KiImpactIndicator({ Ki, Kp }: { Ki: number; Kp: number }) {
  const ratio = Ki / Kp;
  
  let status: 'low' | 'medium' | 'high' | 'very-high';
  let statusColor: string;
  let statusText: string;
  let description: string;

  if (ratio < 0.3) {
    status = 'low';
    statusColor = 'text-blue-400';
    statusText = '快速响应';
    description = 'Ki较小，响应快但稳态误差较大';
  } else if (ratio < 0.5) {
    status = 'medium';
    statusColor = 'text-green-400';
    statusText = '平衡性能';
    description = 'Ki适中，平衡响应速度和精度';
  } else if (ratio < 0.8) {
    status = 'high';
    statusColor = 'text-yellow-400';
    statusText = '高精度';
    description = 'Ki较大，高精度但响应较慢';
  } else {
    status = 'very-high';
    statusColor = 'text-red-400';
    statusText = '超高精度';
    description = 'Ki很大，注意稳定性问题';
  }

  return (
    <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Zap className="w-5 h-5 text-orange-400" />
          <h2 className="text-lg font-semibold">Ki影响分析</h2>
        </div>
        <div className={`px-3 py-1 rounded-full text-xs font-semibold ${statusColor} bg-slate-700/50`}>
          {statusText}
        </div>
      </div>

      <div className="space-y-3">
        <div className="bg-slate-700/50 rounded-xl p-3">
          <div className="text-xs text-slate-400 mb-1">Ki/Kp 比值</div>
          <div className="text-2xl font-bold text-white">
            {ratio.toFixed(3)}
          </div>
          <div className="w-full bg-slate-600 rounded-full h-2 mt-2">
            <div 
              className={`h-2 rounded-full transition-all ${
                status === 'low' ? 'bg-blue-500' :
                status === 'medium' ? 'bg-green-500' :
                status === 'high' ? 'bg-yellow-500' : 'bg-red-500'
              }`}
              style={{ width: `${Math.min(ratio * 100, 100)}%` }}
            />
          </div>
        </div>

        <div className="text-sm text-slate-300">
          {description}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="bg-slate-700/30 rounded-lg p-2">
            <div className="text-slate-400">Ki</div>
            <div className="font-mono">{Ki.toFixed(2)}</div>
          </div>
          <div className="bg-slate-700/30 rounded-lg p-2">
            <div className="text-slate-400">Kp</div>
            <div className="font-mono">{Kp.toFixed(2)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}