// 软件计算页面 - 从器件参数计算kpki控制参数

import { useMemo, useState, useEffect } from 'react';
import { useDesignStore } from '../stores/designStore';
import { calculateBuckController, formatEngineering, calculateUnifiedController, BodeData, PCMBodeData, calculateTransientMetrics, calculateLowFreqMetrics, TransferFunctionDetails } from '../lib/topologies/buck';
import { calculateLLCController, formatLLCEngineering } from '../lib/topologies/llc';
import { CompensatorType, ControlMode, DualLoopResult, LLCSoftwareOutputParams } from '../lib/topologies/types';
import { BodePlot } from '../components/BodePlot';
import { NyquistPlot, StepResponsePlot, SensitivityPlot } from '../components/StabilityCharts';
import { UnitInput } from '../components/UnitInput';
import { TransientMetricsCard, LowFreqMetricsCard, KiImpactIndicator } from '../components/MetricsDisplay';
import { CAPACITANCE_UNITS, INDUCTANCE_UNITS, RESISTANCE_UNITS, VOLTAGE_UNITS, CURRENT_UNITS, FREQUENCY_UNITS } from '../lib/utils';
import { Activity, Settings, Cpu, Clock, RotateCcw, Sliders, Zap, Shield, Info, AlertTriangle, Waves } from 'lucide-react';

// 调试：添加一个全局变量来追踪计算次数
let calculationCount = 0;
let lastBodeDataHash = '';

function hashBodeData(data: BodeData): string {
  if (!data || !data.frequency) return '';
  const freqStr = data.frequency.slice(0, 5).join(',');
  const magStr = data.magnitude.slice(0, 5).join(',');
  const phaseStr = data.phase.slice(0, 5).join(',');
  return `${freqStr}|${magStr}|${phaseStr}`;
}

export function SoftwarePage() {
  const {
    topology,
    softwareParams,
    setSoftwareParams,
    controlMode,
    setControlMode,
    pcmParams,
    setPcmParams,
    acmParams,
    setAcmParams,
    scmParams,
    setScmParams,
    compensatorType,
    setCompensatorType,
    // 外环（电压环）手动参数
    manualKp,
    setManualKp,
    manualKi,
    setManualKi,
    manualKd,
    setManualKd,
    // 内环（电流环）手动参数
    innerManualKp,
    setInnerManualKp,
    innerManualKi,
    setInnerManualKi,
    innerManualKd,
    setInnerManualKd,
    resetController,
    // LLC参数
    llcSoftwareParams,
    setLlcSoftwareParams,
    llcCompensatorType,
    setLlcCompensatorType,
    llcManualKp,
    setLlcManualKp,
    llcManualKi,
    setLlcManualKi,
  } = useDesignStore();

  // 调试：记录props变化
  console.log('🎯 [SoftwarePage渲染] props变化:', {
    manualKi,
    manualKp,
    compensatorType,
    controlMode
  });

  const isMultiphase = topology === 'buck-multi';
  const isLLC = topology === 'llc';
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [adjustMode, setAdjustMode] = useState<'auto' | 'manual'>('auto');
  const [showDualLoopDetails, setShowDualLoopDetails] = useState(false);
  const [activeChart, setActiveChart] = useState<'bode' | 'nyquist' | 'step' | 'sensitivity'>('bode');
  const [showInnerLoopStability, setShowInnerLoopStability] = useState(false);

  // 标签页状态管理
  const [activeTab, setActiveTab] = useState<'device' | 'control' | 'compensator' | 'adjust' | 'digital'>('device');

  // LLC计算结果
  const llcResult = useMemo(() => {
    if (!isLLC) return null;
    return calculateLLCController(
      llcSoftwareParams,
      llcCompensatorType,
      llcManualKp ?? undefined,
      llcManualKi ?? undefined
    );
  }, [llcSoftwareParams, llcCompensatorType, llcManualKp, llcManualKi, isLLC]);

  // 计算结果（统一入口）
  const unifiedResult = useMemo(() => {
    calculationCount++;
    const currentManualKi = manualKi;
    const currentManualKp = manualKp;
    const currentManualKd = manualKd;

    console.log(`📊 [计算#${calculationCount}] 开始计算，控制模式: ${controlMode}`);
    console.log('  📥 输入参数变化:', {
      manualKp: currentManualKp,
      manualKi: currentManualKi,
      manualKd: currentManualKd,
      adjustMode,
      controlMode
    });

    const result = calculateUnifiedController(
      softwareParams,
      controlMode,
      pcmParams,
      acmParams,
      scmParams,
      compensatorType,
      // 外环（电压环）手动参数
      adjustMode === 'manual' ? currentManualKp ?? undefined : undefined,
      adjustMode === 'manual' ? currentManualKi ?? undefined : undefined,
      adjustMode === 'manual' && (compensatorType === 'PID' || compensatorType === 'TypeIII') ? currentManualKd ?? undefined : undefined,
      // 内环（电流环）手动参数 - PCM/ACM模式使用
      adjustMode === 'manual' ? innerManualKp ?? undefined : undefined,
      adjustMode === 'manual' ? innerManualKi ?? undefined : undefined,
      adjustMode === 'manual' ? innerManualKd ?? undefined : undefined
    );

    // 验证计算结果
    console.log('📤 计算结果验证:');
    if (result.singleLoop) {
      console.log('  ✅ 单环结果:', {
        Kp: result.singleLoop.Kp,
        Ki: result.singleLoop.Ki,
        phaseMargin: result.singleLoop.phaseMargin,
        gainMargin: result.singleLoop.gainMargin,
        crossoverFreq: result.singleLoop.crossoverFreq
      });
    }

    const newHash = hashBodeData(result.bodeData as BodeData);
    console.log(`📊 [计算#${calculationCount}] 完成:`, {
      controlMode: result.controlMode,
      isDualLoop: !!result.dualLoop,
      Ki: result.singleLoop?.Ki ?? result.dualLoop?.outerLoop.Ki ?? 0,
      phaseMargin: result.singleLoop?.phaseMargin ?? result.dualLoop?.outerLoop.phaseMargin ?? 0,
      gainMargin: result.singleLoop?.gainMargin ?? result.dualLoop?.outerLoop.gainMargin ?? 0,
      bodeDataChanged: newHash !== lastBodeDataHash,
      bodeDataFreqLength: result.bodeData?.frequency?.length ?? 0
    });
    lastBodeDataHash = newHash;

    return result;
  }, [softwareParams, compensatorType, manualKp, manualKi, manualKd, innerManualKp, innerManualKi, innerManualKd, adjustMode, controlMode, pcmParams, acmParams, scmParams]);

  // 兼容旧API的controller和bodeData
  const controller = unifiedResult.singleLoop || unifiedResult.dualLoop?.outerLoop;
  const bodeData = unifiedResult.bodeData as BodeData;
  const dualLoop = unifiedResult.dualLoop;

  // 根据showInnerLoopStability选择显示的波德图数据
  const displayBodeData = useMemo(() => {
    if (dualLoop && showInnerLoopStability) {
      // 显示内环波德图
      const pcmBodeData = bodeData as any;
      return {
        frequency: pcmBodeData.frequency,
        magnitude: pcmBodeData.currentLoopOpenMag || pcmBodeData.magnitude,
        phase: pcmBodeData.currentLoopOpenPhase || pcmBodeData.phase
      };
    }
    return bodeData;
  }, [dualLoop, showInnerLoopStability, bodeData]);

  // 根据showInnerLoopStability选择显示的稳定性指标
  const displayController = useMemo(() => {
    if (dualLoop && showInnerLoopStability) {
      return dualLoop.innerLoop;
    }
    return controller;
  }, [dualLoop, showInnerLoopStability, controller]);

  // 自动计算的kpki（用于显示对比）
  const autoController = useMemo(() => {
    return calculateBuckController(softwareParams, compensatorType).controller;
  }, [softwareParams, compensatorType]);

  // 格式转换辅助函数
  const formatForCode = (value: number, paramName: string) => {
    const floatValue = value.toFixed(6);
    const q15Value = Math.round(value * 32768);
    const q31Value = Math.round(value * 2147483648);

    return {
      q15: q15Value,
      q15Formula: `(${floatValue} * 32768)`,
      q31: q31Value,
      q31Formula: `(${floatValue} * 2147483648)`
    };
  };

  // 自动切换到用户正在调整的环
  useEffect(() => {
    if (dualLoop && adjustMode === 'manual') {
      // 检测用户是否正在调整内环参数
      const isAdjustingInnerLoop = 
        (innerManualKp !== null || innerManualKi !== null || innerManualKd !== null);
      
      // 检测用户是否正在调整外环参数
      const isAdjustingOuterLoop = 
        (manualKp !== null || manualKi !== null || manualKd !== null);

      if (isAdjustingInnerLoop) {
        setShowInnerLoopStability(true);
      } else if (isAdjustingOuterLoop) {
        setShowInnerLoopStability(false);
      }
    }
  }, [innerManualKp, innerManualKi, innerManualKd, manualKp, manualKi, manualKd, adjustMode, dualLoop]);

  // 调试：追踪计算结果的变化
  useEffect(() => {
    console.log('🔄 [useEffect] controller更新检测:');
    console.log('  控制模式:', controlMode);
    console.log('  当前Ki:', controller?.Ki?.toFixed(6) ?? 'N/A');
    const pm = controller?.phaseMargin ?? 'N/A';
    const gm = controller?.gainMargin ?? 'N/A';
    console.log('  相位裕度:', typeof pm === 'number' ? pm.toFixed(2) + '°' : pm);
    console.log('  增益裕度:', typeof gm === 'number' ? gm.toFixed(2) + ' dB' : gm);
    console.log('  交叉频率:', controller ? (controller.crossoverFreq / 1000).toFixed(2) + ' kHz' : 'N/A');
    if (bodeData?.frequency?.length) {
      console.log('  bodeData点数:', bodeData.frequency.length);
    }
  }, [controller, bodeData, controlMode]);

  const paramConfigs = [
    { key: 'Vin', label: '输入电压', units: VOLTAGE_UNITS, min: 1, max: 100, step: 0.1 },
    { key: 'Vout', label: '输出电压', units: VOLTAGE_UNITS, min: 0.1, max: 48, step: 0.01 },
    { key: 'Iout', label: '输出电流', units: CURRENT_UNITS, min: 0.01, max: 100, step: 0.01 },
    { key: 'fsw', label: '开关频率', units: FREQUENCY_UNITS, min: 1000, max: 5000000, step: 1000 }, // Hz单位
  ];

  // 器件参数配置（使用单位选择器）
  const componentParams = [
    { key: 'L', label: '电感值', units: INDUCTANCE_UNITS, min: 1e-7, max: 1e-3, step: 1e-7 },
    { key: 'C', label: '电容值', units: CAPACITANCE_UNITS, min: 1e-9, max: 1e-2, step: 1e-9 },
    { key: 'ESR', label: '电容ESR', units: RESISTANCE_UNITS, min: 1e-6, max: 0.1, step: 1e-6 },
    { key: 'R_DCR', label: '电感DCR', units: RESISTANCE_UNITS, min: 1e-6, max: 1, step: 1e-6 },
  ];

  // 标签页按钮组件
const TabButton = ({ 
  id, 
  label, 
  icon: Icon, 
  active 
}: { 
  id: string; 
  label: string; 
  icon?: React.ComponentType<{ className?: string }>; 
  active: boolean;
}) => (
  <button
    onClick={() => setActiveTab(id as any)}
    className={`flex-1 flex items-center justify-center gap-2 px-2 py-3 rounded-lg transition-all ${
      active 
        ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/30' 
        : 'bg-slate-700/50 text-slate-400 hover:bg-slate-700'
    }`}
  >
    {Icon && <Icon className="w-4 h-4" />}
    <span className="text-sm font-medium">{label}</span>
  </button>
);

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-pink-600 rounded-xl flex items-center justify-center">
          <Activity className="w-7 h-7 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">控制器设计</h1>
          <p className="text-slate-400">从器件参数计算kpki控制参数</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 左侧：参数输入 */}
        <div className="lg:col-span-1 space-y-4 sticky top-20 self-start">
          {/* 标签页导航 */}
          <div className="bg-slate-800/50 rounded-2xl p-2 border border-slate-700">
            <div className="grid grid-cols-5 gap-1">
              <TabButton id="device" label="器件" icon={Settings} active={activeTab === 'device'} />
              <TabButton id="control" label="控制" icon={Zap} active={activeTab === 'control'} />
              <TabButton id="compensator" label="补偿" icon={Sliders} active={activeTab === 'compensator'} />
              <TabButton id="adjust" label="调参" icon={Sliders} active={activeTab === 'adjust'} />
              <TabButton id="digital" label="数字" icon={Cpu} active={activeTab === 'digital'} />
            </div>
          </div>

          {/* 器件标签页 */}
          {activeTab === 'device' && (
            <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
              <div className="flex items-center gap-2 mb-4">
                <Settings className="w-5 h-5 text-blue-400" />
                <h2 className="text-lg font-semibold">器件参数</h2>
              </div>
              {/* 多相选择 */}
              {isMultiphase && (
                <div className="mb-4 p-3 bg-blue-500/10 rounded-xl border border-blue-500/30">
                  <label className="text-sm text-slate-400 block mb-2">相数</label>
                  <div className="flex gap-2">
                    {[2, 3, 4].map((p) => (
                      <button
                        key={p}
                        onClick={() => setSoftwareParams({ phases: p })}
                        className={`flex-1 py-2 rounded-lg font-semibold transition-colors ${
                          softwareParams.phases === p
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
            
            <div className="space-y-3">
              {paramConfigs.map(({ key, label, units, min, max, step }) => {
                const rawValue = softwareParams[key as keyof typeof softwareParams] as number;
                return (
                  <UnitInput
                    key={key}
                    label={label}
                    value={rawValue}
                    onChange={(v) => setSoftwareParams({ [key]: v })}
                    units={units}
                    min={min}
                    max={max}
                    step={step}
                    color="blue"
                  />
                );
              })}
              
              <div className="border-t border-slate-700 my-3" />
              
              {componentParams.map(({ key, label, units, min, max, step }) => {
                const rawValue = softwareParams[key as keyof typeof softwareParams] as number;
                return (
                  <UnitInput
                    key={key}
                    label={label}
                    value={rawValue}
                    onChange={(v) => setSoftwareParams({ [key]: v })}
                    units={units}
                    min={min}
                    max={max}
                    step={step}
                    color="green"
                  />
                );
              })}
            </div>
            </div>
          )}

          {/* 控制标签页 */}
          {activeTab === 'control' && (
            <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
              <div className="flex items-center gap-2 mb-4">
                <Zap className="w-5 h-5 text-yellow-400" />
                <h2 className="text-lg font-semibold">控制模式</h2>
              </div>
              <div className="grid grid-cols-4 gap-2 mb-4">
                {(['VCM', 'SCM', 'PCM', 'ACM'] as ControlMode[]).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => {
                      setControlMode(mode);
                      resetController();
                      setAdjustMode('auto');
                      // 自动启用对应模式的参数
                      if (mode === 'SCM') setScmParams({ enable: true });
                      if (mode === 'PCM') setPcmParams({ enable: true });
                      if (mode === 'ACM') setAcmParams({ enable: true });
                    }}
                    className={`px-3 py-2 text-sm rounded-lg transition-colors ${
                      controlMode === mode
                        ? mode === 'VCM' ? 'bg-blue-500' : mode === 'SCM' ? 'bg-cyan-500' : mode === 'PCM' ? 'bg-orange-500' : 'bg-green-500'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {mode === 'VCM' ? '电压模式' : mode === 'SCM' ? '单环电流' : mode === 'PCM' ? '峰值电流' : '平均电流'}
                  </button>
                ))}
            </div>

            {/* 控制模式说明 */}
            <div className="p-3 bg-slate-700/30 rounded-lg text-xs text-slate-400">
              {controlMode === 'VCM' && (
                <p>单环电压模式控制，通过检测输出电压进行闭环控制。</p>
              )}
              {controlMode === 'SCM' && (
                <p>单环电流模式控制，直接控制电感电流平均值，适用于需要精确限流的应用。</p>
              )}
              {controlMode === 'PCM' && (
                <p>双环峰值电流模式，内环检测电感电流峰值，外环调节电压。</p>
              )}
              {controlMode === 'ACM' && (
                <p>双环平均电流模式，内环精确控制电感电流平均值。</p>
              )}
            </div>

            {/* PCM参数（仅PCM模式显示） */}
            {controlMode === 'PCM' && (
              <div className="mt-4 p-4 bg-orange-500/10 border border-orange-500/30 rounded-xl">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-orange-400" />
                    <h3 className="text-sm font-semibold text-orange-400">PCM参数</h3>
                  </div>
                  <button
                    onClick={() => setPcmParams({ enable: !pcmParams.enable })}
                    className={`px-2 py-1 text-xs rounded-lg transition-colors ${
                      pcmParams.enable ? 'bg-green-500 text-white' : 'bg-slate-600 text-slate-300'
                    }`}
                  >
                    {pcmParams.enable ? '启用' : '禁用'}
                  </button>
                </div>

                {pcmParams.enable && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs text-slate-400">电流采样电阻 (R_sense)</label>
                      <input
                        type="number"
                        value={pcmParams.R_sense}
                        onChange={(e) => setPcmParams({ R_sense: parseFloat(e.target.value) })}
                        step="0.001"
                        min="0.001"
                        className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">电流环参考电压 (V_ref)</label>
                      <input
                        type="number"
                      value={pcmParams.V_ref}
                      onChange={(e) => setPcmParams({ V_ref: parseFloat(e.target.value) })}
                      step="0.1"
                      min="0.1"
                      max="3.3"
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">斜坡补偿系数 (A/s)</label>
                    <input
                      type="number"
                      value={pcmParams.slopeCompensation}
                      onChange={(e) => setPcmParams({ slopeCompensation: parseFloat(e.target.value) })}
                      step="100"
                      min="0"
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">电流环带宽 (Hz)</label>
                    <input
                      type="number"
                      value={pcmParams.currentLoopBw}
                      onChange={(e) => setPcmParams({ currentLoopBw: parseFloat(e.target.value) })}
                      step="100"
                      min="100"
                      max="50000"
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                </div>
              )}
            </div>
            )}

            {/* SCM参数（仅SCM模式显示） */}
            {controlMode === 'SCM' && (
              <div className="mt-4 p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-xl">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-cyan-400" />
                    <h3 className="text-sm font-semibold text-cyan-400">SCM参数</h3>
                  </div>
                  <button
                    onClick={() => setScmParams({ enable: !scmParams.enable })}
                    className={`px-2 py-1 text-xs rounded-lg transition-colors ${
                      scmParams.enable ? 'bg-cyan-500 text-white' : 'bg-slate-600 text-slate-300'
                    }`}
                  >
                    {scmParams.enable ? '启用' : '禁用'}
                  </button>
                </div>

                {scmParams.enable && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs text-slate-400">电流采样电阻 (R_sense)</label>
                      <input
                        type="number"
                        value={scmParams.R_sense}
                        onChange={(e) => setScmParams({ R_sense: parseFloat(e.target.value) })}
                        step="0.001"
                        min="0.001"
                        className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">电流环参考电压 (V_ref)</label>
                      <input
                        type="number"
                      value={scmParams.V_ref}
                      onChange={(e) => setScmParams({ V_ref: parseFloat(e.target.value) })}
                      step="0.1"
                      min="0.1"
                      max="3.3"
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">电流环带宽 (Hz)</label>
                    <input
                      type="number"
                      value={scmParams.currentLoopBw}
                      onChange={(e) => setScmParams({ currentLoopBw: parseFloat(e.target.value) })}
                      step="100"
                      min="100"
                      max="50000"
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                </div>
              )}
            </div>
            )}

            {/* ACM参数（仅ACM模式显示） */}
            {controlMode === 'ACM' && (
              <div className="mt-4 p-4 bg-green-500/10 border border-green-500/30 rounded-xl">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-green-400" />
                    <h3 className="text-sm font-semibold text-green-400">ACM参数</h3>
                  </div>
                  <button
                    onClick={() => setAcmParams({ enable: !acmParams.enable })}
                    className={`px-2 py-1 text-xs rounded-lg transition-colors ${
                      acmParams.enable ? 'bg-green-500 text-white' : 'bg-slate-600 text-slate-300'
                    }`}
                  >
                    {acmParams.enable ? '启用' : '禁用'}
                  </button>
                </div>

                {acmParams.enable && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs text-slate-400">电流采样电阻 (R_sense)</label>
                      <input
                        type="number"
                        value={acmParams.R_sense}
                        onChange={(e) => setAcmParams({ R_sense: parseFloat(e.target.value) })}
                        step="0.001"
                        min="0.001"
                        className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">电流环参考电压 (V_ref)</label>
                      <input
                        type="number"
                        value={acmParams.V_ref}
                        onChange={(e) => setAcmParams({ V_ref: parseFloat(e.target.value) })}
                        step="0.1"
                        min="0.1"
                        max="3.3"
                        className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">电流环带宽 (Hz)</label>
                    <input
                      type="number"
                      value={acmParams.currentLoopBw}
                      onChange={(e) => setAcmParams({ currentLoopBw: parseFloat(e.target.value) })}
                      step="100"
                      min="100"
                      max="50000"
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                </div>
              )}
            </div>
            )}
          </div>
          )}

          {/* 补偿标签页 */}
          {activeTab === 'compensator' && (
            <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
              <div className="flex items-center gap-2 mb-4">
                <Sliders className="w-5 h-5 text-purple-400" />
                <h2 className="text-lg font-semibold">补偿器类型</h2>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['PI', 'TypeII', 'TypeIII', 'PID'] as CompensatorType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => { setCompensatorType(type); resetController(); setAdjustMode('auto'); }}
                    className={`px-3 py-2 text-sm rounded-lg transition-colors ${
                      compensatorType === type
                        ? 'bg-purple-500 text-white'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
              
              {/* 零极点显示 */}
              {(compensatorType === 'TypeII' || compensatorType === 'TypeIII') && controller && (
              <div className="mt-4 p-3 bg-slate-700/50 rounded-lg text-xs">
                <p className="text-slate-400 mb-2">零极点配置:</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-green-400">零点1:</span> {(controller.fz1/1000).toFixed(2)} kHz
                  </div>
                  {compensatorType === 'TypeIII' && (
                    <div>
                      <span className="text-green-400">零点2:</span> {(controller.fz2/1000).toFixed(2)} kHz
                    </div>
                  )}
                  <div>
                    <span className="text-red-400">极点1:</span> {(controller.fp1/1000).toFixed(2)} kHz
                  </div>
                  {compensatorType === 'TypeIII' && (
                    <div>
                      <span className="text-red-400">极点2:</span> {(controller.fp2/1000).toFixed(2)} kHz
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          )}

          {/* 数字标签页 */}
          {activeTab === 'digital' && (
            <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
              <div className="flex items-center gap-2 mb-4">
                <Cpu className="w-5 h-5 text-cyan-400" />
                <h2 className="text-lg font-semibold">数字控制参数</h2>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-sm text-slate-400">启用延迟建模</label>
                  <button
                    onClick={() => setSoftwareParams({ enableDelay: !softwareParams.enableDelay })}
                    className={`w-12 h-6 rounded-full transition-colors ${
                      softwareParams.enableDelay ? 'bg-blue-500' : 'bg-slate-600'
                    }`}
                  >
                    <div className={`w-5 h-5 bg-white rounded-full transition-transform ${
                      softwareParams.enableDelay ? 'translate-x-6' : 'translate-x-0.5'
                    }`} />
                </button>
              </div>
              
              <div>
                <label className="text-sm text-slate-400">ADC位数</label>
                <select
                  value={softwareParams.adcBits}
                  onChange={(e) => setSoftwareParams({ adcBits: parseInt(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                >
                  {[8, 10, 12, 14, 16].map((bits) => (
                    <option key={bits} value={bits}>{bits} bit</option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="text-sm text-slate-400">计算延迟周期</label>
                <input
                  type="number"
                  value={softwareParams.computeDelay}
                  onChange={(e) => setSoftwareParams({ computeDelay: parseInt(e.target.value) })}
                  min={0}
                  max={5}
                  className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                />
              </div>
              
              <div>
                <label className="text-sm text-slate-400 flex items-center gap-2">
                  手动指定交叉频率 (fc_override)
                  <span className="text-xs text-slate-500">(留空则自动计算)</span>
                </label>
                <input
                  type="number"
                  value={softwareParams.fc_override ?? ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    setSoftwareParams({ fc_override: value ? parseFloat(value) : undefined });
                  }}
                  placeholder="自动计算"
                  min={100}
                  max={softwareParams.fsw / 2}
                  step={1000}
                  className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                />
                {softwareParams.fc_override && (
                  <p className="text-xs text-slate-500 mt-1">
                    当前值: {formatEngineering(softwareParams.fc_override, 'Hz')} ({(softwareParams.fc_override / softwareParams.fsw * 100).toFixed(1)}% of fsw)
                  </p>
                )}
              </div>
              
              <div>
                <label className="text-sm text-slate-400">延迟模型</label>
                <select
                  value={softwareParams.delayModel ?? 'basic'}
                  onChange={(e) => setSoftwareParams({ delayModel: e.target.value as 'basic' | 'advanced' })}
                  className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                >
                  <option value="basic">基础模型（推荐）</option>
                  <option value="advanced">进阶模型（高精度）</option>
                </select>
              </div>
              
              {softwareParams.delayModel === 'advanced' && (
                <>
                  <div>
                    <label className="text-sm text-slate-400">PWM更新延迟周期</label>
                    <input
                      type="number"
                      value={softwareParams.pwmUpdateDelay ?? 1}
                      onChange={(e) => setSoftwareParams({ pwmUpdateDelay: parseInt(e.target.value) })}
                      min={0}
                      max={2}
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                  
                  <div>
                    <label className="text-sm text-slate-400">死区时间 (μs)</label>
                    <input
                      type="number"
                      value={softwareParams.deadtime ? (softwareParams.deadtime * 1e6).toFixed(2) : ''}
                      onChange={(e) => setSoftwareParams({ deadtime: (parseFloat(e.target.value) || 0) * 1e-6 })}
                      min={0}
                      max={1}
                      step={0.01}
                      className="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg border border-slate-600"
                    />
                  </div>
                </>
              )}
            </div>
            </div>
          )}

          {/* 调参标签页 */}
          {activeTab === 'adjust' && (
            <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
              <div className="flex items-center gap-2 mb-4">
                <Sliders className="w-5 h-5 text-orange-400" />
                <h2 className="text-lg font-semibold">手动调整</h2>
              </div>
              {/* 自动/手动切换 */}
              <div className="flex gap-1 mb-4">
                <button
                  onClick={() => { setAdjustMode('auto'); resetController(); }}
                  className={`flex-1 px-3 py-1 text-xs rounded-lg transition-colors ${
                    adjustMode === 'auto' ? 'bg-green-500 text-white' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  自动
                </button>
                <button
                  onClick={() => {
                    setAdjustMode('manual');
                    // 初始化单环模式（VCM/SCM）的控制器参数
                    if ((controlMode === 'VCM' || controlMode === 'SCM') && controller) {
                      if (manualKp === null) setManualKp(controller?.Kp ?? 0.1);
                    if (manualKi === null) setManualKi(controller?.Ki ?? 10);
                    if (manualKd === null) setManualKd(controller?.Kd ?? 0);
                  }
                  // 初始化双环模式（PCM/ACM）的参数
                  if ((controlMode === 'PCM' || controlMode === 'ACM') && dualLoop) {
                    // 初始化外环（电压环）手动参数
                    if (manualKp === null) setManualKp(dualLoop.outerLoop?.Kp ?? 0.05);
                    if (manualKi === null) setManualKi(dualLoop.outerLoop?.Ki ?? 10);
                    // 初始化内环（电流环）手动参数
                    if (innerManualKp === null) setInnerManualKp(dualLoop.innerLoop?.Kp ?? 0.1);
                    if (innerManualKi === null) setInnerManualKi(dualLoop.innerLoop?.Ki ?? 10);
                    if (innerManualKd === null) setInnerManualKd(dualLoop.innerLoop?.Kd ?? 0);
                  }
                }}
                className={`flex-1 px-3 py-1 text-xs rounded-lg transition-colors ${
                  adjustMode === 'manual' ? 'bg-orange-500 text-white' : 'bg-slate-700 text-slate-300'
                }`}
              >
                手动
              </button>
            </div>

            {/* 手动调参 */}
            {adjustMode === 'manual' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-orange-400">参数调整</p>
                  <button
                    onClick={() => {
                      // 重置单环模式（VCM/SCM）的控制器参数
                      if ((controlMode === 'VCM' || controlMode === 'SCM') && controller) {
                        setManualKp(controller?.Kp ?? 0.1);
                        setManualKi(controller?.Ki ?? 10);
                        setManualKd(controller?.Kd ?? 0);
                      }
                      // 重置双环模式（PCM/ACM）的参数
                      if ((controlMode === 'PCM' || controlMode === 'ACM') && dualLoop) {
                        setManualKp(dualLoop.outerLoop?.Kp ?? 0.05);
                        setManualKi(dualLoop.outerLoop?.Ki ?? 10);
                        setManualKd(dualLoop.outerLoop?.Kd ?? 0);
                      }
                      // 重置内环参数
                      setInnerManualKp(null);
                      setInnerManualKi(null);
                      setInnerManualKd(null);
                    }}
                    className="flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" />
                    重置
                  </button>
                </div>

                {/* PCM/ACM模式：显示内环（电流环）参数 */}
                {(controlMode === 'PCM' || controlMode === 'ACM') && dualLoop && (
                  <div className="p-3 bg-purple-500/10 border border-purple-500/30 rounded-lg">
                    <div className="flex items-center gap-2 mb-3">
                      <Zap className="w-4 h-4 text-purple-400" />
                      <p className="text-sm font-semibold text-purple-400">内环（电流环）参数</p>
                    </div>

                    <div className="space-y-3">
                      {/* 计算内环当前显示的值 */}
                      {(() => {
                        const currentInnerKp = innerManualKp ?? dualLoop.innerLoop.Kp;
                        const currentInnerKi = innerManualKi ?? dualLoop.innerLoop.Ki;
                        const currentInnerKd = innerManualKd ?? dualLoop.innerLoop.Kd;
                        return (
                          <>
                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="text-xs text-slate-400">Kp (电流环)</label>
                                <input
                                  type="number"
                                  value={currentInnerKp}
                                  onChange={(e) => setInnerManualKp(parseFloat(e.target.value))}
                                  step="0.0001"
                                  className="w-24 px-2 py-1 text-right text-sm bg-slate-700 rounded border border-slate-600"
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={20}
                                step={0.001}
                                value={currentInnerKp}
                                onChange={(e) => setInnerManualKp(parseFloat(e.target.value))}
                                className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                              />
                              {/* Kp范围提示 */}
                              <div className="mt-1 text-xs text-slate-500">
                                <div className="flex items-center gap-1">
                                  <span>合理范围：</span>
                                  <span className="text-green-400">0.1~2</span>
                                  <span className="mx-1">|</span>
                                  <span>注意：</span>
                                  <span className="text-yellow-400">2~5</span>
                                  <span className="mx-1">|</span>
                                  <span>警告：</span>
                                  <span className="text-red-400">&gt;5</span>
                                </div>
                                <div className="mt-1 text-slate-600 italic">
                                  • 过大可能导致 PWM 饱和、噪声放大
                                </div>
                              </div>
                            </div>

                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="text-xs text-slate-400">Ki (电流环)</label>
                                <input
                                  type="number"
                                  value={currentInnerKi}
                                  onChange={(e) => setInnerManualKi(parseFloat(e.target.value))}
                                  step="0.0001"
                                  className="w-24 px-2 py-1 text-right text-sm bg-slate-700 rounded border border-slate-600"
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={20}
                                step={0.00001}
                                value={currentInnerKi}
                                onChange={(e) => setInnerManualKi(parseFloat(e.target.value))}
                                className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                              />
                              {/* Ki范围提示 */}
                              <div className="mt-1 text-xs text-slate-500">
                                <div className="flex items-center gap-1">
                                  <span>推荐：</span>
                                  <span className="text-green-400">Ki &lt; Kp</span>
                                </div>
                                <div className="mt-1 text-slate-600 italic">
                                  • Ki 过大会导致积分饱和
                                </div>
                              </div>
                            </div>

                            {/* Kd控件（仅TypeIII显示） */}
                            {(compensatorType === 'TypeIII') && (
                              <div>
                                <div className="flex justify-between items-center mb-1">
                                  <label className="text-xs text-slate-400">Kd (电流环)</label>
                                  <input
                                    type="number"
                                    value={currentInnerKd}
                                    onChange={(e) => setInnerManualKd(parseFloat(e.target.value))}
                                    step="0.0001"
                                    className="w-24 px-2 py-1 text-right text-sm bg-slate-700 rounded border border-slate-600"
                                  />
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={20}
                                  step={0.00001}
                                  value={currentInnerKd}
                                  onChange={(e) => setInnerManualKd(parseFloat(e.target.value))}
                                  className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                                />
                                {/* Kd范围提示 */}
                                <div className="mt-1 text-xs text-slate-500">
                                  <div className="flex items-center gap-1">
                                    <span>推荐：</span>
                                    <span className="text-green-400">Kd &lt; Kp</span>
                                  </div>
                                  <div className="mt-1 text-slate-600 italic">
                                    • Kd 过大会放大高频噪声
                                  </div>
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* 外环（电压环）参数 - 所有模式都显示 */}
                <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                  <div className="flex items-center gap-2 mb-3">
                    <Activity className="w-4 h-4 text-blue-400" />
                    <p className="text-sm font-semibold text-blue-400">
                      {(controlMode === 'VCM' || controlMode === 'SCM') ? '控制器参数' : '外环（电压环）参数'}
                    </p>
                  </div>

                  <div className="space-y-3">
                    {/* 计算当前显示的值，用于滑动条范围 */}
                    {(() => {
                      const currentKp = manualKp ?? controller?.Kp ?? autoController.Kp;
                      const currentKi = manualKi ?? controller?.Ki ?? autoController.Ki;
                      const currentKd = manualKd ?? controller?.Kd ?? autoController.Kd;
                      return (
                        <>
                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="text-xs text-slate-400">Kp {(controlMode === 'PCM' || controlMode === 'ACM') && '(电压环)'}</label>
                              <input
                                type="number"
                                value={currentKp}
                                onChange={(e) => setManualKp(parseFloat(e.target.value))}
                                step="0.0001"
                                className="w-24 px-2 py-1 text-right text-sm bg-slate-700 rounded border border-slate-600"
                              />
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={20}
                              step={0.001}
                              value={currentKp}
                              onChange={(e) => setManualKp(parseFloat(e.target.value))}
                              className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                            />
                            {/* Kp范围提示 */}
                            <div className="mt-1 text-xs text-slate-500">
                              <div className="flex items-center gap-1">
                                <span>合理范围：</span>
                                <span className="text-green-400">0.1~2</span>
                                <span className="mx-1">|</span>
                                <span>注意：</span>
                                <span className="text-yellow-400">2~5</span>
                                <span className="mx-1">|</span>
                                <span>警告：</span>
                                <span className="text-red-400">&gt;5</span>
                              </div>
                              <div className="mt-1 text-slate-600 italic">
                                • 过大可能导致 PWM 饱和、噪声放大
                              </div>
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="text-xs text-slate-400">Ki {(controlMode === 'PCM' || controlMode === 'ACM') && '(电压环)'}</label>
                              <input
                                type="number"
                                value={currentKi}
                                onChange={(e) => setManualKi(parseFloat(e.target.value))}
                                step="0.0001"
                                className="w-24 px-2 py-1 text-right text-sm bg-slate-700 rounded border border-slate-600"
                              />
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={20}
                              step={0.00001}
                              value={currentKi}
                              onChange={(e) => setManualKi(parseFloat(e.target.value))}
                              className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                            />
                            {/* Ki范围提示 */}
                            <div className="mt-1 text-xs text-slate-500">
                              <div className="flex items-center gap-1">
                                <span>推荐：</span>
                                <span className="text-green-400">Ki &lt; Kp</span>
                              </div>
                              <div className="mt-1 text-slate-600 italic">
                                • Ki 过大会导致积分饱和
                              </div>
                            </div>
                          </div>

                          {/* Kd控件（仅PID和TypeIII显示） */}
                          {(compensatorType === 'PID' || compensatorType === 'TypeIII') && (
                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="text-xs text-slate-400">Kd {(controlMode === 'PCM' || controlMode === 'ACM') && '(电压环)'}</label>
                                <input
                                  type="number"
                                  value={currentKd}
                                  onChange={(e) => setManualKd(parseFloat(e.target.value))}
                                  step="0.0001"
                                  className="w-24 px-2 py-1 text-right text-sm bg-slate-700 rounded border border-slate-600"
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={20}
                                step={0.00001}
                                value={currentKd}
                                onChange={(e) => setManualKd(parseFloat(e.target.value))}
                                className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                              />
                              {/* Kd范围提示 */}
                              <div className="mt-1 text-xs text-slate-500">
                                <div className="flex items-center gap-1">
                                  <span>推荐：</span>
                                  <span className="text-green-400">Kd &lt; Kp</span>
                                </div>
                                <div className="mt-1 text-slate-600 italic">
                                  • Kd 过大会放大高频噪声
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
            )}
            </div>
          )}
        </div>

        {/* 中间：kpki计算与调参 */}
        <div className="space-y-6">
          {/* kpki智能计算 */}
          <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Kp/Ki 参数</h2>
            </div>
            
            {/* 自动计算值 */}
            <div className="mb-4 p-4 bg-green-500/10 border border-green-500/30 rounded-xl">
              <p className="text-xs text-slate-400 mb-2">自动计算值</p>
              {(controlMode === 'PCM' || controlMode === 'ACM') && dualLoop ? (
                // 双环模式：显示内环和外环的自动计算值
                <div className="space-y-2">
                  <div className="p-2 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                    <p className="text-xs text-purple-400 mb-1">内环（电流环）</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-xs text-slate-500">Kp</p>
                        <p className="text-lg font-mono font-bold text-purple-400">{dualLoop.innerLoop.Kp.toFixed(4)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q31Formula}</p>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Ki</p>
                        <p className="text-lg font-mono font-bold text-purple-400">{dualLoop.innerLoop.Ki.toFixed(6)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q31Formula}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                    <p className="text-xs text-blue-400 mb-1">外环（电压环）</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-xs text-slate-500">Kp</p>
                        <p className="text-lg font-mono font-bold text-blue-400">{dualLoop.outerLoop.Kp.toFixed(4)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q31Formula}</p>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Ki</p>
                        <p className="text-lg font-mono font-bold text-blue-400">{dualLoop.outerLoop.Ki.toFixed(6)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q31Formula}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                // 单环模式（VCM/SCM）：显示单一结果
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-slate-500">Kp</p>
                    <p className="text-lg font-mono font-bold text-green-400">{autoController?.Kp?.toFixed(4) ?? 'N/A'}</p>
                    {autoController?.Kp && (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(autoController.Kp, 'Kp').q15}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(autoController.Kp, 'Kp').q15Formula}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(autoController.Kp, 'Kp').q31}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(autoController.Kp, 'Kp').q31Formula}</p>
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Ki</p>
                    <p className="text-lg font-mono font-bold text-green-400">{autoController?.Ki?.toFixed(6) ?? 'N/A'}</p>
                    {autoController?.Ki && (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(autoController.Ki, 'Ki').q15}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(autoController.Ki, 'Ki').q15Formula}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(autoController.Ki, 'Ki').q31}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(autoController.Ki, 'Ki').q31Formula}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Kp范围提示 */}
            <div className="mt-3 p-3 bg-slate-700/30 rounded-lg border border-slate-600/50">
              <div className="flex items-center gap-2 mb-2">
                <Info className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-semibold text-blue-400">Kp 合理范围</span>
              </div>
              <div className="text-xs text-slate-400 space-y-1">
                <p>• 推荐：0.1 ~ 2（典型应用）</p>
                <p>• 可接受：2 ~ 5（需验证噪声和饱和）</p>
                <p>• 警告：&gt; 5（可能存在实际应用问题）</p>
              </div>
              {/* 动态显示当前 Kp 的状态 */}
              {(() => {
                const getKpValue = () => {
                  if ((controlMode === 'PCM' || controlMode === 'ACM') && dualLoop) {
                    return Math.max(dualLoop.innerLoop.Kp, dualLoop.outerLoop.Kp);
                  }
                  return autoController?.Kp ?? 0;
                };
                const kp = getKpValue();
                let status = '正常';
                let color = 'text-green-400';
                if (kp > 5) { status = '警告'; color = 'text-red-400'; }
                else if (kp > 2) { status = '注意'; color = 'text-yellow-400'; }
                return (
                  <div className="mt-2 pt-2 border-t border-slate-600/50">
                    <span className="text-xs text-slate-500">当前状态：</span>
                    <span className={`text-xs font-semibold ${color}`}>{status}</span>
                    <span className="text-xs text-slate-500 ml-2">（Kp = {kp.toFixed(2)}）</span>
                    {/* Kp超出范围时的详细警告 */}
                    {kp > 5 && (
                      <div className="mt-2 p-2 bg-red-500/10 border border-red-500/30 rounded">
                        <div className="flex items-center gap-1 text-xs text-red-400 font-semibold mb-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Kp 过大风险</span>
                        </div>
                        <div className="text-xs text-slate-400 space-y-1">
                          <p>• PWM 饱和风险：大误差时占空比可能超出范围</p>
                          <p>• 噪声放大：高频测量噪声会被放大</p>
                          <p>• 瞬态过冲：负载突变时输出电压波动较大</p>
                          <p>• 建议降低交叉频率 fc 或增加阻尼</p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
            
                        {/* 当前使用值 */}
            <div className="mt-4 p-4 bg-slate-700/50 rounded-xl">
              <p className="text-xs text-slate-400 mb-2">当前使用值</p>

              {/* PCM/ACM模式：显示内环和外环参数 */}
              {(controlMode === 'PCM' || controlMode === 'ACM') && dualLoop ? (
                <div className="space-y-3">
                  {/* 内环（电流环）参数 */}
                  <div className="p-2 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                    <p className="text-xs text-purple-400 mb-1">内环（电流环）</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-xs text-slate-500">Kp</p>
                        <p className="text-lg font-mono font-bold text-purple-400">{dualLoop.innerLoop.Kp.toFixed(4)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Kp, 'Kp').q31Formula}</p>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Ki</p>
                        <p className="text-lg font-mono font-bold text-purple-400">{dualLoop.innerLoop.Ki.toFixed(6)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.innerLoop.Ki, 'Ki').q31Formula}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 外环（电压环）参数 */}
                  <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                    <p className="text-xs text-blue-400 mb-1">外环（电压环）</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-xs text-slate-500">Kp</p>
                        <p className="text-lg font-mono font-bold text-blue-400">{dualLoop.outerLoop.Kp.toFixed(4)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Kp, 'Kp').q31Formula}</p>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Ki</p>
                        <p className="text-lg font-mono font-bold text-blue-400">{dualLoop.outerLoop.Ki.toFixed(6)}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q15}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q15Formula}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q31}</p>
                          <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(dualLoop.outerLoop.Ki, 'Ki').q31Formula}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                // 单环模式（VCM/SCM）：显示单环参数
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-slate-500">Kp</p>
                    <p className="text-xl font-mono font-bold text-blue-400">{controller?.Kp?.toFixed(4) ?? 'N/A'}</p>
                    {controller?.Kp && (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(controller.Kp, 'Kp').q15}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(controller.Kp, 'Kp').q15Formula}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(controller.Kp, 'Kp').q31}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(controller.Kp, 'Kp').q31Formula}</p>
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Ki</p>
                    <p className="text-xl font-mono font-bold text-blue-400">{controller?.Ki?.toFixed(6) ?? 'N/A'}</p>
                    {controller?.Ki && (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q15格式：{formatForCode(controller.Ki, 'Ki').q15}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(controller.Ki, 'Ki').q15Formula}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">Q31格式：{formatForCode(controller.Ki, 'Ki').q31}</p>
                        <p className="text-[10px] text-slate-600 font-mono truncate">{formatForCode(controller.Ki, 'Ki').q31Formula}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 验证建议 */}
            <div className="mt-4 p-3 bg-slate-700/30 rounded-lg border border-slate-600/50">
              <div className="flex items-center gap-2 mb-2">
                <Shield className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-semibold text-cyan-400">验证建议</span>
              </div>
              <div className="text-xs text-slate-400 space-y-1">
                <p>✓ 检查 PWM 占空比范围：0 &lt; duty &lt; 1</p>
                <p>✓ 验证输出纹波是否可接受</p>
                <p>✓ 测试负载突变时的瞬态响应</p>
                <p>✓ 确认高频段增益 &lt; 0dB（避免噪声放大）</p>
              </div>
            </div>
          </div>

          {/* 稳定性指标 */}
          <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700">
            <h2 className="text-lg font-semibold mb-4">稳定性分析</h2>

            {/* 双环控制显示 */}
            {dualLoop && (
              <div className="mb-4">
                <div className="flex gap-2 mb-3">
                  <button
                    onClick={() => setShowInnerLoopStability(true)}
                    className={`text-xs px-3 py-1 rounded-lg transition-colors flex items-center gap-1 ${
                      showInnerLoopStability
                        ? 'bg-purple-500 text-white'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    内环（电流环）
                  </button>
                  <button
                    onClick={() => setShowInnerLoopStability(false)}
                    className={`text-xs px-3 py-1 rounded-lg transition-colors flex items-center gap-1 ${
                      !showInnerLoopStability
                        ? 'bg-green-500 text-white'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    <Activity className="w-3 h-3" />
                    外环（电压环）
                  </button>
                </div>

                {showDualLoopDetails && (
                  <div className="mt-3 space-y-3">
                    {/* 内环（电流环）分析 */}
                    <div className={`p-3 rounded-xl border ${showInnerLoopStability ? 'bg-purple-500/10 border-purple-500/30' : 'bg-orange-500/10 border-orange-500/30'}`}>
                      <h3 className={`text-sm font-semibold mb-2 ${showInnerLoopStability ? 'text-purple-400' : 'text-orange-400'}`}>
                        电流环 (内环)
                      </h3>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-400">相位裕度:</span>
                          <span className={dualLoop.innerLoop.phaseMargin >= 45 ? 'text-green-400' : 'text-red-400'}>
                            {dualLoop.innerLoop.phaseMargin.toFixed(1)}°
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">增益裕度:</span>
                          <span className={dualLoop.innerLoop.gainMargin >= 6 ? 'text-green-400' : 'text-red-400'}>
                            {dualLoop.innerLoop.gainMargin.toFixed(1)} dB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">交叉频率:</span>
                          <span className="text-blue-400">{(dualLoop.innerLoop.crossoverFreq / 1000).toFixed(2)} kHz</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">状态:</span>
                          <span className={dualLoop.innerLoop.isStable ? 'text-green-400' : 'text-red-400'}>
                            {dualLoop.innerLoop.isStable ? '稳定' : '不稳定'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 外环（电压环）分析 */}
                    <div className="p-3 bg-green-500/10 border border-green-500/30 rounded-xl">
                      <h3 className="text-sm font-semibold text-green-400 mb-2">电压环 (外环)</h3>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-400">相位裕度:</span>
                          <span className={dualLoop.outerLoop.phaseMargin >= 45 ? 'text-green-400' : 'text-red-400'}>
                            {dualLoop.outerLoop.phaseMargin.toFixed(1)}°
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">增益裕度:</span>
                          <span className={dualLoop.outerLoop.gainMargin >= 6 ? 'text-green-400' : 'text-red-400'}>
                            {dualLoop.outerLoop.gainMargin.toFixed(1)} dB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">交叉频率:</span>
                          <span className="text-blue-400">{(dualLoop.outerLoop.crossoverFreq / 1000).toFixed(2)} kHz</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">状态:</span>
                          <span className={dualLoop.outerLoop.isStable ? 'text-green-400' : 'text-red-400'}>
                            {dualLoop.outerLoop.isStable ? '稳定' : '不稳定'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mb-4 text-center">
              <span className={`inline-block px-4 py-2 rounded-full text-lg font-bold ${
                displayController?.isStable 
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-red-500/20 text-red-400 border border-red-500/30'
              }`}>
                {displayController?.isStable ? '稳定' : '不稳定'}
              </span>
            </div>
            
            <div className="space-y-3">
              <div className={`flex items-center justify-between p-3 rounded-xl ${
                (displayController?.phaseMargin ?? 0) >= 45 ? 'bg-green-500/20' : 'bg-red-500/20'
              }`}>
                <span className="text-sm">相位裕度</span>
                <span className={`font-mono font-semibold ${
                  (displayController?.phaseMargin ?? 0) >= 45 ? 'text-green-400' : 'text-red-400'
                }`}>
                  {(displayController?.phaseMargin?.toFixed(1) ?? 'N/A')}° {(displayController?.phaseMargin ?? 0) >= 45 ? '' : '(需>45°)'}
                </span>
              </div>
              
              <div className={`flex items-center justify-between p-3 rounded-xl ${
                (displayController?.gainMargin ?? 0) >= 6 ? 'bg-green-500/20' : 'bg-red-500/20'
              }`}>
                <span className="text-sm">增益裕度</span>
                <span className={`font-mono font-semibold ${
                  (displayController?.gainMargin ?? 0) >= 6 ? 'text-green-400' : 'text-red-400'
                }`}>
                  {(displayController?.gainMargin ?? 0) > 100 ? '>100 dB' : `${(displayController?.gainMargin?.toFixed(1) ?? 'N/A')} dB`} {(displayController?.gainMargin ?? 0) >= 6 ? '' : '(需>6dB)'}
                </span>
              </div>
              
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                <span className="text-sm">交叉频率</span>
                <span className="font-mono font-semibold text-blue-400">
                  {displayController ? (displayController.crossoverFreq / 1000).toFixed(2) : 'N/A'} kHz
                </span>
              </div>
              
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/50">
                <span className="text-sm">闭环带宽</span>
                <span className="font-mono font-semibold text-purple-400">
                  {controller ? (controller.bandwidth / 1000).toFixed(2) : 'N/A'} kHz
                </span>
              </div>
            </div>
          </div>

          {/* Ki影响分析 - 新增 */}
          {controller && (controlMode === 'VCM' || controlMode === 'SCM') && (
            <KiImpactIndicator 
              Ki={controller.Ki}
              Kp={controller.Kp}
            />
          )}

          {/* 瞬态响应指标 - 新增 */}
          {controller && bodeData.stepResponse && bodeData.stepTime && (
            <TransientMetricsCard
              overshoot={(() => {
                const maxResponse = Math.max(...bodeData.stepResponse!);
                const vRef = softwareParams.Vout;
                return Math.max(0, (maxResponse - vRef) / vRef * 100);
              })()}
              settlingTime={(() => {
                const response = bodeData.stepResponse!;
                const time = bodeData.stepTime!;
                const vRef = softwareParams.Vout;
                const tolerance = vRef * 0.02;
                for (let i = 0; i < response.length; i++) {
                  if (Math.abs(response[i] - vRef) <= tolerance) {
                    return time[i];
                  }
                }
                return time[time.length - 1];
              })()}
              riseTime={(() => {
                const response = bodeData.stepResponse!;
                const time = bodeData.stepTime!;
                const vRef = softwareParams.Vout;
                const target10 = vRef * 0.1;
                const target90 = vRef * 0.9;
                let t10 = 0, t90 = 0;
                for (let i = 0; i < response.length; i++) {
                  if (t10 === 0 && response[i] >= target10) t10 = time[i];
                  if (response[i] >= target90) {
                    t90 = time[i];
                    break;
                  }
                }
                return t90 - t10;
              })()}
              steadyStateError={(() => {
                const response = bodeData.stepResponse!;
                const vRef = softwareParams.Vout;
                const steadyStateValue = response.slice(-10).reduce((a, b) => a + b, 0) / 10;
                return Math.abs(vRef - steadyStateValue) / vRef * 100;
              })()}
            />
          )}

          {/* 低频性能指标 - 新增 */}
          {controller && bodeData.frequency && bodeData.magnitude && (
            <LowFreqMetricsCard
              gainAt10Hz={(() => {
                const idx = bodeData.frequency.findIndex(f => Math.abs(f - 10) < 10 * 0.1);
                return idx >= 0 ? bodeData.magnitude[idx] : 0;
              })()}
              gainAt100Hz={(() => {
                const idx = bodeData.frequency.findIndex(f => Math.abs(f - 100) < 100 * 0.1);
                return idx >= 0 ? bodeData.magnitude[idx] : 0;
              })()}
              gainAt1kHz={(() => {
                const idx = bodeData.frequency.findIndex(f => Math.abs(f - 1000) < 1000 * 0.1);
                return idx >= 0 ? bodeData.magnitude[idx] : 0;
              })()}
              audioSusceptibilityAt10Hz={bodeData.sensitivityMag ? (() => {
                const idx = bodeData.frequency.findIndex(f => Math.abs(f - 10) < 10 * 0.1);
                return idx >= 0 && bodeData.sensitivityMag ? bodeData.sensitivityMag[idx] : undefined;
              })() : undefined}
            />
          )}
        </div>

        {/* 右侧：波德图与分析图表 */}
        <div className="lg:col-span-1">
          <div className="bg-slate-800/50 rounded-2xl p-5 border border-slate-700 sticky top-20">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">稳定性分析图表</h2>
              <div className="flex gap-1">
                {(['bode', 'nyquist', 'step', 'sensitivity'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveChart(tab)}
                    className={`px-2 py-1 text-[10px] rounded-md transition-colors ${
                      activeChart === tab ? 'bg-blue-500 text-white' : 'bg-slate-700 text-slate-400'
                    }`}
                  >
                    {tab === 'bode' ? 'Bode' : tab === 'nyquist' ? 'Nyquist' : tab === 'step' ? 'Step' : 'Sens'}
                  </button>
                ))}
              </div>
            </div>

            {activeChart === 'bode' && (
              <BodePlot 
                data={displayBodeData} 
                stability={{
                  phaseMargin: displayController?.phaseMargin ?? 0,
                  gainMargin: displayController?.gainMargin ?? 0,
                  crossoverFreq: displayController?.crossoverFreq ?? 0,
                  isStable: displayController?.isStable ?? false,
                }} 
              />
            )}
            {activeChart === 'nyquist' && <NyquistPlot data={bodeData} />}
            {activeChart === 'step' && <StepResponsePlot data={bodeData} />}
            {activeChart === 'sensitivity' && <SensitivityPlot data={bodeData} />}
            
            <div className="mt-4 p-3 bg-slate-900/50 rounded-xl border border-slate-700/50">
              <p className="text-[10px] text-slate-500 italic">
                {activeChart === 'bode' && "Bode图用于分析频域增益和相位裕度。"}
                {activeChart === 'nyquist' && "Nyquist图通过包围(-1,0)点判断绝对稳定性。"}
                {activeChart === 'step' && "阶跃响应展示时域动态性能（超调量、调节时间）。"}
                {activeChart === 'sensitivity' && "灵敏度函数展示系统对参数变化和扰动的抑制能力。"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 底部补充栏位：完整计算推导过程与稳定性分析参数 */}
      <div className="mt-8 space-y-6">
        {/* 完整Kp/Ki计算推导过程 */}
        <div className="bg-slate-800/50 rounded-2xl p-6 border border-slate-700">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-cyan-600 rounded-xl flex items-center justify-center">
              <Cpu className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Kp/Ki 计算推导过程</h2>
              <p className="text-sm text-slate-400">完整的参数计算公式与结果</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 功率级参数计算 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-blue-400 border-b border-slate-700 pb-2">功率级特性参数</h3>
              
              <div className="space-y-3">
                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">LC谐振频率 (f₀)</span>
                    <span className="text-lg font-mono font-bold text-green-400">
                      {formatEngineering(1 / (2 * Math.PI * Math.sqrt(softwareParams.L * softwareParams.C)), 'Hz')}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    f₀ = 1 / (2π × √(L × C)) = 1 / (2π × √({(softwareParams.L * 1e6).toFixed(2)}μH × {(softwareParams.C * 1e6).toFixed(1)}μF))
                  </div>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">品质因数 (Q)</span>
                    <span className="text-lg font-mono font-bold text-yellow-400">
                      {((softwareParams.Vout / (softwareParams.Iout / (softwareParams.phases || 1))) * Math.sqrt(softwareParams.C / softwareParams.L)).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    Q = R_load × √(C/L) = {(softwareParams.Vout / (softwareParams.Iout / (softwareParams.phases || 1))).toFixed(2)}Ω × √({(softwareParams.C * 1e6).toFixed(1)}μF / {(softwareParams.L * 1e6).toFixed(2)}μH)
                  </div>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">ESR零点频率 (f_z_esr)</span>
                    <span className="text-lg font-mono font-bold text-orange-400">
                      {formatEngineering(softwareParams.ESR > 0 ? 1 / (2 * Math.PI * softwareParams.ESR * softwareParams.C) : softwareParams.fsw * 10, 'Hz')}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    f_z_esr = 1 / (2π × ESR × C) = 1 / (2π × {(softwareParams.ESR * 1000).toFixed(1)}mΩ × {(softwareParams.C * 1e6).toFixed(1)}μF)
                  </div>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">DC增益 (G₀)</span>
                    <span className="text-lg font-mono font-bold text-purple-400">
                      {softwareParams.Vin.toFixed(1)} ({(20 * Math.log10(softwareParams.Vin)).toFixed(1)} dB)
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    G₀ = Vin = {softwareParams.Vin.toFixed(1)}V → {(20 * Math.log10(softwareParams.Vin)).toFixed(1)} dB
                  </div>
                </div>
              </div>
            </div>

            {/* 补偿器参数计算 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-purple-400 border-b border-slate-700 pb-2">补偿器设计参数</h3>
              
              <div className="space-y-3">
                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">目标交叉频率 (fc)</span>
                    <span className="text-lg font-mono font-bold text-cyan-400">
                      {formatEngineering(controller?.crossoverFreq ?? 0, 'Hz')}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    fc = min(fsw/10, f₀×1.5) ≈ {((controller?.crossoverFreq ?? 0) / 1000).toFixed(2)} kHz
                  </div>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">比例增益 (Kp)</span>
                    <span className="text-lg font-mono font-bold text-blue-400">
                      {controller?.Kp?.toFixed(6) ?? 'N/A'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    Kp = (1/|Gvd(fc)|) × (ωc/k) — K-Factor补偿方法
                  </div>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-slate-300">积分增益 (Ki)</span>
                    <span className="text-lg font-mono font-bold text-blue-400">
                      {controller?.Ki?.toFixed(6) ?? 'N/A'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                    Ki = Kp × (fz1/fc) — 归一化积分增益，保持 Ki {'<'} Kp
                  </div>
                </div>

                {(compensatorType === 'TypeII' || compensatorType === 'TypeIII') && controller && (
                  <>
                    <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-medium text-slate-300">补偿器零点 (fz1)</span>
                        <span className="text-lg font-mono font-bold text-green-400">
                          {formatEngineering(controller.fz1, 'Hz')}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                        fz1 = fc / k — 用于抵消功率级谐振
                      </div>
                    </div>

                    <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-medium text-slate-300">补偿器极点 (fp1)</span>
                        <span className="text-lg font-mono font-bold text-red-400">
                          {formatEngineering(controller.fp1, 'Hz')}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-2 rounded">
                        fp1 = fc × k — 高频衰减极点
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 转移函数公式 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-cyan-400 border-b border-slate-700 pb-2">转移函数公式</h3>
              
              <div className="space-y-3">
                {/* 1. 根据拓扑和控制模式显示不同的传递函数 */}
                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-medium text-slate-300">
                      {isLLC && '1. LLC功率级传递函数 GLLC(fn)'}
                      {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'VCM' && '1. 功率级传递函数 Gvd(s)'}
                      {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'SCM' && '1. 电流环传递函数 Gci(s)'}
                      {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'PCM' && '1. 电流环传递函数 Gci(s)'}
                      {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'ACM' && '1. 电流环传递函数 Gci(s)'}
                    </span>
                    {isMultiphase && !isLLC && (
                      <span className="text-xs px-2 py-0.5 rounded bg-purple-500/30 text-purple-300">
                        多相 ({softwareParams.phases}相)
                      </span>
                    )}
                  </div>
                  
                  {/* 根据拓扑和控制模式显示不同的公式 */}
                  {isLLC && (
                    <div className="text-xs font-mono text-cyan-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      GLLC(fn) = 1 / √[(1 + k - k/fn²)² + Q²(fn - 1/fn)²]
                    </div>
                  )}
                  
                  {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'VCM' && (
                    <div className="text-xs font-mono text-cyan-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gvd(s) = Vin × (1 + s×ESR×C) / (1 + s×(L/R + ESR×C) + s²×L×C)
                    </div>
                  )}
                  
                  {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'SCM' && (
                    <div className="text-xs font-mono text-cyan-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gci(s) = 1 / (1 + s×L/R_sense + s²×L×C) × Fm / (1 + Fm×R_sense)
                    </div>
                  )}
                  
                  {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'PCM' && (
                    <div className="text-xs font-mono text-cyan-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gci(s) = 1 / (1 + s×L/R_sense + s²×L×C) × Fm / (1 + Fm×R_sense)
                    </div>
                  )}
                  
                  {!isLLC && unifiedResult.transferFunctionDetails?.mode === 'ACM' && (
                    <div className="text-xs font-mono text-cyan-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gci(s) = R_sense / (1 + s×L/R + s²×L×C)
                    </div>
                  )}
                  
                  {/* 根据拓扑显示不同的参数 */}
                  {isLLC && llcResult && (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="text-slate-400">fr = {formatLLCEngineering(llcResult?.controller?.fsw_operating ? llcResult?.controller?.fsw_operating / 15 : 0, 'Hz')}</div>
                      <div className="text-slate-400">k = {llcSoftwareParams?.Lm && llcSoftwareParams?.Lr ? (llcSoftwareParams.Lm / llcSoftwareParams.Lr).toFixed(2) : 'N/A'}</div>
                      <div className="text-slate-400">Q = {llcSoftwareParams?.Lr && llcSoftwareParams?.Cr ? (llcSoftwareParams.Vout / llcSoftwareParams.Iout / (2 * Math.PI * (1 / (2 * Math.PI * Math.sqrt(llcSoftwareParams.Lr * llcSoftwareParams.Cr))) * llcSoftwareParams.Lr)).toFixed(2) : 'N/A'}</div>
                      <div className="text-slate-400">fn_nom = {llcResult?.controller?.fsw_operating && llcSoftwareParams?.Lr && llcSoftwareParams?.Cr ? (llcResult.controller.fsw_operating / (1 / (2 * Math.PI * Math.sqrt(llcSoftwareParams.Lr * llcSoftwareParams.Cr)))).toFixed(3) : 'N/A'}</div>
                    </div>
                  )}
                  
                  {!isLLC && (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="text-slate-400">f₀ = {formatEngineering(unifiedResult.transferFunctionDetails?.plant.f0 ?? 0, 'Hz')}</div>
                      <div className="text-slate-400">Q = {(unifiedResult.transferFunctionDetails?.plant.Q ?? 0).toFixed(2)}</div>
                      <div className="text-slate-400">G₀ = {unifiedResult.transferFunctionDetails?.plant.G0?.toFixed(1) ?? softwareParams.Vin.toFixed(1)} V</div>
                      <div className="text-slate-400">fz_esr = {formatEngineering(unifiedResult.transferFunctionDetails?.plant.fz_esr ?? 0, 'Hz')}</div>
                    </div>
                  )}
                </div>

                {/* 2. 控制器传递函数 */}
                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-medium text-slate-300">2. 控制器传递函数 Gc(s)</span>
                  </div>
                  {compensatorType === 'TypeII' && (
                    <div className="text-xs font-mono text-purple-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gc(s) = Kp × (1 + s/ωz1) / (s × (1 + s/ωp1))
                    </div>
                  )}
                  {compensatorType === 'TypeIII' && (
                    <div className="text-xs font-mono text-purple-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gc(s) = Kp × (1 + s/ωz1)(1 + s/ωz2) / (s × (1 + s/ωp1)(1 + s/ωp2))
                    </div>
                  )}
                  {(compensatorType === 'PI' || compensatorType === 'PID') && (
                    <div className="text-xs font-mono text-purple-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      Gc(s) = Kp + Ki/s + Kd×s
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="text-slate-400">Kp = {controller?.Kp?.toFixed(4) ?? 'N/A'}</div>
                    <div className="text-slate-400">Ki = {controller?.Ki?.toFixed(6) ?? 'N/A'}</div>
                    <div className="text-slate-400">Kd = {controller?.Kd?.toFixed(6) ?? 'N/A'}</div>
                  </div>
                </div>

                {/* 3. 延迟传递函数 */}
                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-medium text-slate-300">3. 延迟传递函数 Hdelay(s)</span>
                    <span className={`text-xs px-2 py-0.5 rounded ${softwareParams.delayModel === 'advanced' ? 'bg-cyan-500/30 text-cyan-300' : 'bg-orange-500/30 text-orange-300'}`}>
                      {softwareParams.delayModel === 'advanced' ? '进阶模型' : '基础模型'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-orange-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                    Hdelay(s) = e^(-s × Tdelay)
                  </div>
                  
                  {/* 延迟分解显示 */}
                  {softwareParams.delayModel === 'basic' ? (
                    // 基础模型显示
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400">Tdelay = Tsw × (0.5 + Ncompute)</span>
                        <span className="text-orange-400 font-mono">{formatEngineering(unifiedResult.transferFunctionDetails?.delay.Tdelay ?? 0, 's')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="text-slate-500">Tsw = {formatEngineering(unifiedResult.transferFunctionDetails?.delay.Tsw ?? 0, 's')}</div>
                        <div className="text-slate-500">Ncompute = {softwareParams.computeDelay}</div>
                      </div>
                    </div>
                  ) : (
                    // 进阶模型显示
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400">Ttotal = Tadc + Tcompute + Tpwm + Tdead</span>
                        <span className="text-orange-400 font-mono">{formatEngineering(unifiedResult.transferFunctionDetails?.delay.Tdelay ?? 0, 's')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tadc = Tsw × 0.5</span>
                          <span className="text-cyan-400 font-mono">{formatEngineering(unifiedResult.transferFunctionDetails?.delay.T_adc ?? 0, 's')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tpwm = Tsw × {softwareParams.pwmUpdateDelay ?? 1}</span>
                          <span className="text-purple-400 font-mono">{formatEngineering(unifiedResult.transferFunctionDetails?.delay.T_pwm ?? 0, 's')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tcompute = Tsw × {softwareParams.computeDelay}</span>
                          <span className="text-green-400 font-mono">{formatEngineering(unifiedResult.transferFunctionDetails?.delay.T_compute ?? 0, 's')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tdead</span>
                          <span className="text-red-400 font-mono">{formatEngineering(unifiedResult.transferFunctionDetails?.delay.T_deadtime ?? 0, 's')}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3.5. 零阶保持器传递函数 HZOH(s) */}
                <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-medium text-slate-300">3.5. 零阶保持器传递函数 HZOH(s)</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-blue-500/30 text-blue-300">
                      数字控制
                    </span>
                  </div>
                  <div className="text-xs font-mono text-blue-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                    HZOH(s) = (1 - e^(-s×Tsw)) / (s×Tsw)
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">|HZOH(jω)| = |sin(ωTsw/2)| / (ωTsw/2)</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">φ_ZOH = -ωTsw/2</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs mt-2">
                      <div className="text-slate-500">Tsw = {formatEngineering(softwareParams.fsw ? 1 / softwareParams.fsw : 0, 's')}</div>
                      <div className="text-slate-500">fc = {formatEngineering(controller?.crossoverFreq ?? 0, 'Hz')}</div>
                    </div>
                  </div>
                </div>

                {/* 4. 环路总传递函数 */}
                <div className="p-4 bg-gradient-to-br from-green-500/10 to-emerald-500/10 rounded-xl border border-green-500/30">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-medium text-green-400">4. 环路总传递函数 T(s)</span>
                  </div>
                  
                  {/* 根据控制模式显示不同的环路传递函数 */}
                  {unifiedResult.transferFunctionDetails?.mode === 'VCM' && (
                    <div className="text-xs font-mono text-green-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      T(s) = Gvd(s) × Gc(s) × HZOH(s) × Hdelay(s)
                    </div>
                  )}
                  
                  {unifiedResult.transferFunctionDetails?.mode === 'SCM' && (
                    <div className="text-xs font-mono text-green-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                      T(s) = Gci(s) × Gc(s) × HZOH(s) × Hdelay(s)
                    </div>
                  )}
                  
                  {unifiedResult.transferFunctionDetails?.mode === 'PCM' && (
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-green-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                        电流环: Tci(s) = Gci(s) × Gc_i(s) × HZOH(s) × Hdelay(s)
                      </div>
                      <div className="text-xs font-mono text-green-300 bg-slate-800/80 px-3 py-2 rounded">
                        电压环: Tcv(s) = Gcv(s) × Gc_v(s) × HZOH(s) × Hdelay(s)
                      </div>
                    </div>
                  )}
                  
                  {unifiedResult.transferFunctionDetails?.mode === 'ACM' && (
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-green-300 bg-slate-800/80 px-3 py-2 rounded mb-2">
                        电流环: Tci(s) = Gci(s) × Gc_i(s) × HZOH(s) × Hdelay(s)
                      </div>
                      <div className="text-xs font-mono text-green-300 bg-slate-800/80 px-3 py-2 rounded">
                        电压环: Tcv(s) = Gcv(s) × Gc_v(s) × HZOH(s) × Hdelay(s)
                      </div>
                    </div>
                  )}
                  
                  <div className="grid grid-cols-3 gap-2 text-xs mt-2">
                    <div className="text-slate-400">fc = {formatEngineering(controller?.crossoverFreq ?? 0, 'Hz')}</div>
                    <div className="text-slate-400">PM = {controller?.phaseMargin?.toFixed(1) ?? 'N/A'}°</div>
                    <div className="text-slate-400">GM = {controller?.gainMargin?.toFixed(1) ?? 'N/A'} dB</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 综合稳定性分析参数 */}
        <div className="bg-slate-800/50 rounded-2xl p-6 border border-slate-700">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl flex items-center justify-center">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">综合稳定性分析</h2>
              <p className="text-sm text-slate-400">所有稳定性相关参数与指标</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 相位裕度 */}
            <div className={`p-4 rounded-xl border ${(controller?.phaseMargin ?? 0) >= 45 ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
              <div className="flex items-center gap-2 mb-2">
                <div className={`w-3 h-3 rounded-full ${(controller?.phaseMargin ?? 0) >= 45 ? 'bg-green-500' : 'bg-red-500'}`}></div>
                <span className="text-sm font-medium text-slate-300">相位裕度 (PM)</span>
              </div>
              <p className={`text-2xl font-mono font-bold ${(controller?.phaseMargin ?? 0) >= 45 ? 'text-green-400' : 'text-red-400'}`}>
                {controller?.phaseMargin?.toFixed(1) ?? 'N/A'}°
              </p>
              <p className="text-xs text-slate-500 mt-1">推荐 ≥ 45°（理想 60°）</p>
            </div>

            {/* 增益裕度 */}
            <div className={`p-4 rounded-xl border ${(controller?.gainMargin ?? 0) >= 6 ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
              <div className="flex items-center gap-2 mb-2">
                <div className={`w-3 h-3 rounded-full ${(controller?.gainMargin ?? 0) >= 6 ? 'bg-green-500' : 'bg-red-500'}`}></div>
                <span className="text-sm font-medium text-slate-300">增益裕度 (GM)</span>
              </div>
              <p className={`text-2xl font-mono font-bold ${(controller?.gainMargin ?? 0) >= 6 ? 'text-green-400' : 'text-red-400'}`}>
                {(controller?.gainMargin ?? 0) > 100 ? '>100' : controller?.gainMargin?.toFixed(1) ?? 'N/A'} dB
              </p>
              <p className="text-xs text-slate-500 mt-1">推荐 ≥ 6 dB（理想 10 dB）</p>
            </div>

            {/* 交叉频率 */}
            <div className="p-4 rounded-xl border bg-blue-500/10 border-blue-500/30">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                <span className="text-sm font-medium text-slate-300">交叉频率 (fc)</span>
              </div>
              <p className="text-2xl font-mono font-bold text-blue-400">
                {controller ? (controller.crossoverFreq / 1000).toFixed(2) : 'N/A'} kHz
              </p>
              <p className="text-xs text-slate-500 mt-1">推荐 fsw/10 ~ fsw/5</p>
            </div>

            {/* 闭环带宽 */}
            <div className="p-4 rounded-xl border bg-purple-500/10 border-purple-500/30">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 rounded-full bg-purple-500"></div>
                <span className="text-sm font-medium text-slate-300">闭环带宽 (BW)</span>
              </div>
              <p className="text-2xl font-mono font-bold text-purple-400">
                {controller ? (controller.bandwidth / 1000).toFixed(2) : 'N/A'} kHz
              </p>
              <p className="text-xs text-slate-500 mt-1">-3dB 截止频率</p>
            </div>
          </div>

          {/* 额外稳定性参数 */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
              <span className="text-sm font-medium text-slate-400">开关频率 (fsw)</span>
              <p className="text-xl font-mono font-bold text-cyan-400 mt-1">
                {formatEngineering(softwareParams.fsw, 'Hz')}
              </p>
              <p className="text-xs text-slate-500 mt-1">fc/fsw = {((controller?.crossoverFreq ?? 0) / softwareParams.fsw * 100).toFixed(1)}%</p>
            </div>

            <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
              <span className="text-sm font-medium text-slate-400">延迟影响</span>
              <p className="text-xl font-mono font-bold text-orange-400 mt-1">
                {softwareParams.enableDelay ? `${(softwareParams.computeDelay + 0.5).toFixed(1)} Tsw` : '禁用'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {softwareParams.enableDelay ? `≈ ${((softwareParams.computeDelay + 0.5) / softwareParams.fsw * 1e6).toFixed(2)} μs` : '无延迟建模'}
              </p>
            </div>

            <div className="p-4 bg-slate-900/50 rounded-xl border border-slate-700/50">
              <span className="text-sm font-medium text-slate-400">稳定性状态</span>
              <p className={`text-xl font-bold mt-1 ${controller?.isStable ? 'text-green-400' : 'text-red-400'}`}>
                {controller?.isStable ? '✓ 系统稳定' : '✗ 系统不稳定'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {controller?.isStable ? 'PM≥45° & GM≥6dB' : '需要调整参数'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
