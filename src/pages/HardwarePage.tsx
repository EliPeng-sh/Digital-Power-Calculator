// 硬件计算页面 - 从输入规格推导器件参数

import { useMemo } from 'react';
import { useDesignStore } from '../stores/designStore';
import { calculateBuckHardware, formatEngineering } from '../lib/topologies/buck';
import { calculateLLCHardware, formatLLCEngineering } from '../lib/topologies/llc';
import { Cpu, Zap, Box, ThermometerSun, ArrowRight, Waves } from 'lucide-react';
import { LLCHardwareOutputParams } from '../lib/topologies/types';

export function HardwarePage() {
  const { 
    topology, 
    hardwareParams, 
    setHardwareParams,
    phases,
    setPhases,
    llcHardwareParams,
    setLlcHardwareParams
  } = useDesignStore();
  
  const isMultiphase = topology === 'buck-multi';
  const isLLC = topology === 'llc';
  
  const result = useMemo(() => {
    if (isLLC) {
      return calculateLLCHardware(llcHardwareParams);
    }
    const params = isMultiphase ? { ...hardwareParams, phases } : hardwareParams;
    return calculateBuckHardware(params, isMultiphase);
  }, [hardwareParams, isMultiphase, phases, isLLC, llcHardwareParams]);
  
  const buckParamConfigs = [
    { key: 'Vin', label: '输入电压', unit: 'V', min: 3, max: 60, step: 0.5 },
    { key: 'Vout', label: '输出电压', unit: 'V', min: 0.5, max: 24, step: 0.1 },
    { key: 'Iout', label: '输出电流', unit: 'A', min: 0.1, max: 50, step: 0.1 },
    { key: 'fsw', label: '开关频率', unit: 'kHz', min: 50, max: 2000, step: 10, scale: 1000 },
    { key: 'deltaIL_percent', label: '电流纹波', unit: '%', min: 10, max: 60, step: 1 },
    { key: 'deltaVout_percent', label: '电压纹波', unit: '%', min: 0.1, max: 5, step: 0.1 },
  ];

  const llcParamConfigs = [
    { key: 'Vin_min', label: '最小输入电压', unit: 'V', min: 100, max: 600, step: 10 },
    { key: 'Vin_nom', label: '额定输入电压', unit: 'V', min: 100, max: 600, step: 10 },
    { key: 'Vin_max', label: '最大输入电压', unit: 'V', min: 100, max: 600, step: 10 },
    { key: 'Vout', label: '输出电压', unit: 'V', min: 5, max: 48, step: 0.1 },
    { key: 'Iout', label: '输出电流', unit: 'A', min: 1, max: 50, step: 0.5 },
    { key: 'fsw_min', label: '最小开关频率', unit: 'kHz', min: 50, max: 500, step: 10, scale: 1000 },
    { key: 'fsw_nom', label: '额定开关频率', unit: 'kHz', min: 50, max: 500, step: 10, scale: 1000 },
    { key: 'fsw_max', label: '最大开关频率', unit: 'kHz', min: 50, max: 500, step: 10, scale: 1000 },
    { key: 'efficiency', label: '目标效率', unit: '%', min: 80, max: 98, step: 0.5, scale: 0.01 },
    { key: 'Vf_rect', label: '整流管压降', unit: 'V', min: 0.3, max: 2, step: 0.1 },
    { key: 'Vf_mos', label: 'MOSFET压降', unit: 'V', min: 0.05, max: 0.5, step: 0.01 },
  ];

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl flex items-center justify-center">
          <Cpu className="w-7 h-7 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">硬件设计计算</h1>
          <p className="text-slate-400">从设计规格推导器件参数</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 左侧：输入参数 */}
        <div className="space-y-6">
          <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-yellow-400" />
              设计规格输入
            </h2>
            
            {/* 多相相数选择 */}
            {isMultiphase && (
              <div className="mb-4 p-3 bg-blue-500/10 rounded-xl border border-blue-500/30">
                <label className="text-sm text-slate-400 block mb-2">相数选择</label>
                <div className="flex gap-2">
                  {[2, 3, 4].map((p) => (
                    <button
                      key={p}
                      onClick={() => setPhases(p)}
                      className={`flex-1 py-2 rounded-lg font-semibold transition-colors ${
                        phases === p
                          ? 'bg-blue-500 text-white'
                          : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                      }`}
                    >
                      {p}相
                    </button>
                  ))}
                </div>
              </div>
            )}
            
            <div className="space-y-4">
              {isLLC ? (
                llcParamConfigs.map(({ key, label, unit, min, max, step, scale = 1 }) => {
                  const rawValue = llcHardwareParams[key as keyof typeof llcHardwareParams] as number;
                  const displayValue = key === 'efficiency' ? rawValue * 100 : rawValue / scale;
                  return (
                    <div key={key}>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-sm text-slate-400">{label}</label>
                        <span className="text-sm font-mono text-blue-400">
                          {displayValue.toFixed(step < 1 ? 1 : 0)} {unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={displayValue}
                        onChange={(e) => setLlcHardwareParams({ 
                          [key]: key === 'efficiency' ? parseFloat(e.target.value) / 100 : parseFloat(e.target.value) * scale 
                        })}
                        className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                      />
                      <div className="flex justify-between text-xs text-slate-500 mt-1">
                        <span>{min}</span>
                        <span>{max}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                buckParamConfigs.map(({ key, label, unit, min, max, step, scale = 1 }) => {
                  const rawValue = hardwareParams[key as keyof typeof hardwareParams] as number;
                  const displayValue = rawValue / scale;
                  return (
                    <div key={key}>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-sm text-slate-400">{label}</label>
                        <span className="text-sm font-mono text-blue-400">
                          {displayValue.toFixed(step < 1 ? 1 : 0)} {unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={displayValue}
                        onChange={(e) => setHardwareParams({ [key]: parseFloat(e.target.value) * scale })}
                        className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                      />
                      <div className="flex justify-between text-xs text-slate-500 mt-1">
                        <span>{min}</span>
                        <span>{max}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          
          {/* 设计状态 */}
          <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
            <h2 className="text-lg font-semibold mb-4">设计状态</h2>
            <div className="space-y-3">
              {isLLC ? (
                <>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                    <span className="text-sm">输出功率</span>
                    <span className="font-mono font-semibold text-cyan-400">
                      {(result as LLCHardwareOutputParams).Pout.toFixed(1)} W
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                    <span className="text-sm">输入功率</span>
                    <span className="font-mono font-semibold text-cyan-400">
                      {(result as LLCHardwareOutputParams).Pin.toFixed(1)} W
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                    <span className="text-sm">谐振频率</span>
                    <span className="font-mono font-semibold text-purple-400">
                      {formatLLCEngineering((result as LLCHardwareOutputParams).fr, 'Hz')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                    <span className="text-sm">增益范围</span>
                    <span className="font-mono font-semibold text-blue-400">
                      {(result as LLCHardwareOutputParams).gain_min.toFixed(3)} ~ {(result as LLCHardwareOutputParams).gain_max.toFixed(3)}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className={`flex items-center justify-between p-3 rounded-xl ${
                    result.D > 0.1 && result.D < 0.9 ? 'bg-green-500/20' : 'bg-yellow-500/20'
                  }`}>
                    <span className="text-sm">占空比 D</span>
                    <span className={`font-mono font-semibold ${
                      result.D > 0.1 && result.D < 0.9 ? 'text-green-400' : 'text-yellow-400'
                    }`}>
                      {(result.D * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                    <span className="text-sm">输出功率</span>
                    <span className="font-mono font-semibold text-cyan-400">
                      {result.Pout.toFixed(1)} W
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                    <span className="text-sm">效率估算</span>
                    <span className="font-mono font-semibold text-purple-400">
                      {(result.efficiency_est * 100).toFixed(1)}%
                    </span>
                  </div>
                  {isMultiphase && result.ripple_reduction && (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-blue-500/20">
                      <span className="text-sm">纹波抵消</span>
                      <span className="font-mono font-semibold text-blue-400">
                        {((1 - result.ripple_reduction) * 100).toFixed(0)}% 减少
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* 右侧：计算结果 */}
        <div className="space-y-6">
          {isLLC ? (
            <>
              {/* 变压器设计 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Waves className="w-5 h-5 text-purple-400" />
                  变压器设计
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-purple-500/10 border border-purple-500/30 rounded-xl p-4">
                    <p className="text-xs text-slate-400">匝数比 (Np/Ns)</p>
                    <p className="text-xl font-mono font-bold text-purple-400">
                      {(result as LLCHardwareOutputParams).n.toFixed(3)}
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">最大占空比</p>
                    <p className="text-xl font-mono font-bold text-cyan-400">
                      {((result as LLCHardwareOutputParams).D_max * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>
              </div>

              {/* LC谐振网络设计 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Box className="w-5 h-5 text-green-400" />
                  LC谐振网络设计
                </h2>
                <div className="space-y-4">
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400 mb-2">谐振电感 Lr</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[10px] text-slate-500">计算值</p>
                        <p className="text-lg font-mono font-bold text-green-400">
                          {formatLLCEngineering((result as LLCHardwareOutputParams).Lr, 'H')}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">推荐值</p>
                        <p className="text-lg font-mono font-bold text-green-400">
                          {formatLLCEngineering((result as LLCHardwareOutputParams).Lr_recommended, 'H')}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400 mb-2">励磁电感 Lm</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[10px] text-slate-500">计算值</p>
                        <p className="text-lg font-mono font-bold text-blue-400">
                          {formatLLCEngineering((result as LLCHardwareOutputParams).Lm, 'H')}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">推荐值</p>
                        <p className="text-lg font-mono font-bold text-blue-400">
                          {formatLLCEngineering((result as LLCHardwareOutputParams).Lm_recommended, 'H')}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400 mb-2">谐振电容 Cr</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[10px] text-slate-500">计算值</p>
                        <p className="text-lg font-mono font-bold text-yellow-400">
                          {formatLLCEngineering((result as LLCHardwareOutputParams).Cr, 'F')}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">推荐值</p>
                        <p className="text-lg font-mono font-bold text-yellow-400">
                          {formatLLCEngineering((result as LLCHardwareOutputParams).Cr_recommended, 'F')}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 电流参数 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Zap className="w-5 h-5 text-yellow-400" />
                  电流参数
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">谐振电感RMS电流</p>
                    <p className="text-lg font-mono font-semibold text-yellow-400">
                      {(result as LLCHardwareOutputParams).Ir_rms.toFixed(2)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">励磁电感峰值电流</p>
                    <p className="text-lg font-mono font-semibold text-orange-400">
                      {(result as LLCHardwareOutputParams).Im_peak.toFixed(2)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">初级侧RMS电流</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {(result as LLCHardwareOutputParams).Iprimary_rms.toFixed(2)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">次级侧RMS电流</p>
                    <p className="text-lg font-mono font-semibold text-pink-400">
                      {(result as LLCHardwareOutputParams).Isecondary_rms.toFixed(2)} A
                    </p>
                  </div>
                </div>
              </div>

              {/* MOSFET选型建议 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <ThermometerSun className="w-5 h-5 text-red-400" />
                  MOSFET选型建议
                </h2>
                <div className="grid grid-cols-4 gap-3">
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Vds ≥</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {(result as LLCHardwareOutputParams).mosfet_Vds_min.toFixed(0)} V
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Id ≥</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {(result as LLCHardwareOutputParams).mosfet_Id_min.toFixed(1)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Rdson ≤</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {((result as LLCHardwareOutputParams).mosfet_Rdson_max * 1000).toFixed(1)} mΩ
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Qg ≤</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {(result as LLCHardwareOutputParams).mosfet_Qg_max.toFixed(0)} nC
                    </p>
                  </div>
                </div>
              </div>

              {/* 二极管选型建议 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <ThermometerSun className="w-5 h-5 text-orange-400" />
                  二极管选型建议
                </h2>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Vrrm ≥</p>
                    <p className="text-lg font-mono font-semibold text-orange-400">
                      {(result as LLCHardwareOutputParams).diode_Vrrm_min.toFixed(0)} V
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Iavg ≥</p>
                    <p className="text-lg font-mono font-semibold text-orange-400">
                      {(result as LLCHardwareOutputParams).diode_Iavg_min.toFixed(1)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Irr ≤</p>
                    <p className="text-lg font-mono font-semibold text-orange-400">
                      {(result as LLCHardwareOutputParams).diode_Irr_max.toFixed(1)} A
                    </p>
                  </div>
                </div>
              </div>

              {/* 传递到软件计算 */}
              <div className="bg-gradient-to-r from-blue-500/20 to-purple-500/20 rounded-2xl p-5 border border-blue-500/30">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">继续控制器设计</h3>
                    <p className="text-sm text-slate-400">使用计算出的器件参数进行控制器设计</p>
                  </div>
                  <a
                    href="#/software"
                    onClick={() => {
                      const llcResult = result as LLCHardwareOutputParams;
                      useDesignStore.getState().setLlcSoftwareParams({
                        Vin_min: llcHardwareParams.Vin_min,
                        Vin_nom: llcHardwareParams.Vin_nom,
                        Vin_max: llcHardwareParams.Vin_max,
                        Vout: llcHardwareParams.Vout,
                        Iout: llcHardwareParams.Iout,
                        fsw_min: llcHardwareParams.fsw_min,
                        fsw_nom: llcHardwareParams.fsw_nom,
                        fsw_max: llcHardwareParams.fsw_max,
                        Lr: llcResult.Lr_recommended,
                        Lm: llcResult.Lm_recommended,
                        Cr: llcResult.Cr_recommended,
                        efficiency: llcHardwareParams.efficiency,
                        Vf_rect: llcHardwareParams.Vf_rect,
                      });
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-500 hover:bg-blue-600 rounded-lg transition-colors"
                  >
                    前往软件计算
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* 电感设计 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Box className="w-5 h-5 text-green-400" />
                  电感设计 {isMultiphase ? `(每相)` : ''}
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">计算值</p>
                    <p className="text-xl font-mono font-bold text-green-400">
                      {formatEngineering(result.L, 'H')}
                    </p>
                  </div>
                  <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
                    <p className="text-xs text-slate-400">推荐标准值</p>
                    <p className="text-xl font-mono font-bold text-green-400">
                      {formatEngineering(result.L_recommended, 'H')}
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">峰值电流</p>
                    <p className="text-lg font-mono font-semibold text-yellow-400">
                      {result.IL_peak.toFixed(2)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">RMS电流</p>
                    <p className="text-lg font-mono font-semibold text-orange-400">
                      {result.IL_rms.toFixed(2)} A
                    </p>
                  </div>
                </div>
              </div>

              {/* 电容设计 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Box className="w-5 h-5 text-yellow-400" />
                  电容设计
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-slate-400">计算值</p>
                    <p className="text-xl font-mono font-bold text-yellow-400">
                      {formatEngineering(result.C, 'F')}
                    </p>
                  </div>
                  <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4">
                    <p className="text-xs text-slate-400">推荐标准值</p>
                    <p className="text-xl font-mono font-bold text-yellow-400">
                      {formatEngineering(result.C_recommended, 'F')}
                    </p>
                  </div>
                </div>
              </div>

              {/* MOSFET选型建议 */}
              <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <ThermometerSun className="w-5 h-5 text-red-400" />
                  MOSFET选型建议 {isMultiphase ? `(每相)` : ''}
                </h2>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Vds ≥</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {result.mosfet_Vds_min.toFixed(0)} V
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Id ≥</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {result.mosfet_Id_min.toFixed(1)} A
                    </p>
                  </div>
                  <div className="bg-slate-700/50 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-400">Rdson ≤</p>
                    <p className="text-lg font-mono font-semibold text-red-400">
                      {(result.mosfet_Rdson_max * 1000).toFixed(1)} mΩ
                    </p>
                  </div>
                </div>
              </div>

              {/* 传递到软件计算 */}
              <div className="bg-gradient-to-r from-blue-500/20 to-purple-500/20 rounded-2xl p-5 border border-blue-500/30">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">继续控制器设计</h3>
                    <p className="text-sm text-slate-400">使用计算出的器件参数进行kpki设计</p>
                  </div>
                  <a
                    href="#/software"
                    onClick={() => {
                      useDesignStore.getState().setSoftwareParams({
                        Vin: hardwareParams.Vin,
                        Vout: hardwareParams.Vout,
                        Iout: hardwareParams.Iout,
                        fsw: hardwareParams.fsw,
                        L: result.L_recommended,
                        C: result.C_recommended,
                        phases: isMultiphase ? phases : 1,
                      });
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-500 hover:bg-blue-600 rounded-lg transition-colors"
                  >
                    前往软件计算
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
