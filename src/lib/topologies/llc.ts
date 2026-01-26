// LLC谐振转换器计算模块

import {
  LLCHardwareInputParams,
  LLCHardwareOutputParams,
  LLCSoftwareInputParams,
  LLCControllerResult,
  LLCBodeData,
  LLCStabilityAnalysis,
  CalculationStep,
  CompensatorType,
} from './types';

// 标准电感值 (uH)
const STANDARD_INDUCTORS = [0.1, 0.22, 0.47, 1, 2.2, 4.7, 10, 22, 47, 100, 220, 470, 1000];
// 标准电容值 (nF)
const STANDARD_CAPACITORS_NF = [0.1, 0.22, 0.47, 1, 2.2, 4.7, 10, 22, 47, 100, 220, 470, 1000, 2200, 4700, 10000];

function findNearestStandard(value: number, standards: number[], unit: number): number {
  const scaled = value / unit;
  let nearest = standards[0];
  let minDiff = Math.abs(standards[0] - scaled);
  for (const std of standards) {
    const diff = Math.abs(std - scaled);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = std;
    }
  }
  // 优先选择大于等于计算值的标准值
  for (const std of standards) {
    if (std >= scaled * 0.9) {
      return std * unit;
    }
  }
  return nearest * unit;
}

// ============== LLC硬件计算 ==============

export function calculateLLCHardware(params: LLCHardwareInputParams): LLCHardwareOutputParams {
  const {
    Vin_min,
    Vin_nom,
    Vin_max,
    Vout,
    Iout,
    fsw_min,
    fsw_nom,
    fsw_max,
    efficiency,
    Vf_rect,
    Vf_mos
  } = params;

  const steps: CalculationStep[] = [];

  // 1. 计算变压器匝数比
  // LLC通常在谐振点工作，此时增益为1
  // n = (Vin_min / 2) / (Vout + Vf_rect) * (1 / D_max)
  // 通常选择D_max = 0.5（半桥）
  const D_max = 0.5;
  const n = (Vin_min / 2) / (Vout + Vf_rect) * (1 / D_max);
  steps.push({
    label: '变压器匝数比',
    formula: 'n = (Vin_min / 2) / (Vout + Vf_rect) / D_max',
    value: n.toFixed(3),
    description: '基于最小输入电压和最大占空比计算'
  });

  // 2. 计算谐振频率
  // 通常选择谐振频率略高于额定开关频率
  // fr = fsw_nom * 1.1 ~ 1.2
  const fr = fsw_nom * 1.15;
  steps.push({
    label: '谐振频率',
    formula: 'fr = fsw_nom * 1.15',
    value: `${(fr / 1000).toFixed(2)} kHz`,
    description: '选择谐振频率略高于额定开关频率'
  });

  // 3. 计算反射负载电阻
  // Re = 8 * n^2 * (Vout + Vf_rect) / (π^2 * Iout)
  const Re = 8 * n * n * (Vout + Vf_rect) / (Math.PI * Math.PI * Iout);
  steps.push({
    label: '反射负载电阻',
    formula: 'Re = 8 * n² * (Vout + Vf_rect) / (π² * Iout)',
    value: `${Re.toFixed(3)} Ω`,
    description: '次级侧电阻反射到初级侧的等效电阻'
  });

  // 4. 计算品质因数Q
  // Q = (fr / fsw_min) * sqrt(Re / (2 * Lr * fr) - 1)
  // 通常选择Q = 0.4 ~ 0.6
  const Q = 0.5;
  steps.push({
    label: '品质因数',
    formula: 'Q = 0.5 (典型值)',
    value: Q.toFixed(2),
    description: '品质因数影响增益曲线的形状'
  });

  // 5. 计算谐振电感Lr
  // Lr = Re / (2 * π * fr * Q)
  const Lr = Re / (2 * Math.PI * fr * Q);
  const Lr_recommended = findNearestStandard(Lr, STANDARD_INDUCTORS, 1e-6);
  steps.push({
    label: '谐振电感',
    formula: 'Lr = Re / (2 * π * fr * Q)',
    value: `${(Lr * 1e6).toFixed(2)} μH`,
    description: `推荐值: ${(Lr_recommended * 1e6).toFixed(2)} μH`
  });

  // 6. 计算励磁电感Lm
  // Lm = k * Lr，其中k = 3 ~ 8
  // k越大，励磁电流越小，但增益范围越窄
  const k = 5;
  const Lm = k * Lr;
  const Lm_recommended = findNearestStandard(Lm, STANDARD_INDUCTORS, 1e-6);
  steps.push({
    label: '励磁电感',
    formula: 'Lm = k * Lr (k = 5)',
    value: `${(Lm * 1e6).toFixed(2)} μH`,
    description: `推荐值: ${(Lm_recommended * 1e6).toFixed(2)} μH`
  });

  // 7. 计算谐振电容Cr
  // Cr = 1 / (4 * π² * fr² * Lr)
  const Cr = 1 / (4 * Math.PI * Math.PI * fr * fr * Lr);
  const Cr_recommended = findNearestStandard(Cr, STANDARD_CAPACITORS_NF, 1e-9);
  steps.push({
    label: '谐振电容',
    formula: 'Cr = 1 / (4 * π² * fr² * Lr)',
    value: `${(Cr * 1e9).toFixed(2)} nF`,
    description: `推荐值: ${(Cr_recommended * 1e9).toFixed(2)} nF`
  });

  // 8. 计算增益范围
  // 最小增益（在最大输入电压、最大频率时）
  const fn_max = fsw_max / fr;
  const gain_min = 1 / Math.sqrt((1 + k - k / (fn_max * fn_max)) * (1 + k - k / (fn_max * fn_max)) + Q * Q * (fn_max - 1 / fn_max) * (fn_max - 1 / fn_max));
  
  // 最大增益（在最小输入电压、最小频率时）
  const fn_min = fsw_min / fr;
  const gain_max = 1 / Math.sqrt((1 + k - k / (fn_min * fn_min)) * (1 + k - k / (fn_min * fn_min)) + Q * Q * (fn_min - 1 / fn_min) * (fn_min - 1 / fn_min));

  steps.push({
    label: '增益范围',
    formula: 'G(fn) = 1 / √[(1+k-k/fn²)² + Q²(fn-1/fn)²]',
    value: `${gain_min.toFixed(3)} ~ ${gain_max.toFixed(3)}`,
    description: `在fsw_min和fsw_max之间的增益变化范围`
  });

  // 9. 计算电流参数
  // 谐振电感RMS电流
  const Ir_rms = (Vout + Vf_rect) / (n * D_max) * Math.sqrt(1 + (Q * Q) / 3);
  
  // 励磁电感峰值电流
  const Im_peak = (Vin_nom / 2) / (2 * Math.PI * fr * Lm);
  
  // 初级侧RMS电流
  const Iprimary_rms = Math.sqrt(Ir_rms * Ir_rms + Im_peak * Im_peak / 2);
  
  // 次级侧RMS电流
  const Isecondary_rms = Iout * Math.PI / (2 * Math.sqrt(2));

  steps.push({
    label: '电流参数',
    formula: 'Ir_rms, Im_peak, Iprimary_rms, Isecondary_rms',
    value: `Ir_rms: ${Ir_rms.toFixed(2)}A, Im_peak: ${Im_peak.toFixed(2)}A`,
    description: '谐振电感、励磁电感和初级/次级侧电流'
  });

  // 10. 计算功率参数
  const Pout = Vout * Iout;
  const Pin = Pout / efficiency;

  // 11. MOSFET选型建议
  const mosfet_Vds_min = Vin_max * 1.5;
  const mosfet_Id_min = Iprimary_rms * 1.5;
  const mosfet_Rdson_max = (1 - efficiency) * Vin_nom * Vin_nom / (2 * Pin);
  const mosfet_Qg_max = Iprimary_rms * 100; // 简化估算

  // 12. 二极管选型建议
  const diode_Vrrm_min = (Vout + Vf_rect) * 2 * n * 1.5;
  const diode_Iavg_min = Iout / 2;
  const diode_Irr_max = Iout * 0.3; // 简化估算

  return {
    n,
    Lr,
    Lm,
    Cr,
    fr,
    Q,
    Lr_recommended,
    Lm_recommended,
    Cr_recommended,
    D_max,
    gain_max,
    gain_min,
    Ir_rms,
    Im_peak,
    Iprimary_rms,
    Isecondary_rms,
    Pout,
    Pin,
    mosfet_Vds_min,
    mosfet_Id_min,
    mosfet_Rdson_max,
    mosfet_Qg_max,
    diode_Vrrm_min,
    diode_Iavg_min,
    diode_Irr_max,
  };
}

// ============== LLC软件计算 ==============

export function calculateLLCController(
  params: LLCSoftwareInputParams,
  compensatorType: CompensatorType = 'TypeII',
  manualKp?: number,
  manualKi?: number,
  manualKd?: number
): { controller: LLCControllerResult; bodeData: LLCBodeData } {
  const {
    Vin_min,
    Vin_nom,
    Vin_max,
    Vout,
    Iout,
    fsw_min,
    fsw_nom,
    fsw_max,
    Lr,
    Lm,
    Cr,
    efficiency,
    Vf_rect,
    adcBits,
    pwmBits,
    computeDelay,
    enableDelay,
    fc_override,
    delayModel,
    pwmUpdateDelay,
    deadtime
  } = params;

  const steps: CalculationStep[] = [];

  // 1. 计算谐振频率
  const fr = 1 / (2 * Math.PI * Math.sqrt(Lr * Cr));
  steps.push({
    label: '谐振频率',
    formula: 'fr = 1 / (2π√(Lr*Cr))',
    value: `${(fr / 1000).toFixed(2)} kHz`,
    description: '基于实际器件参数计算'
  });

  // 2. 计算变压器匝数比
  const D_max = 0.5;
  const n = (Vin_min / 2) / (Vout + Vf_rect) * (1 / D_max);

  // 3. 计算反射负载电阻
  const Re = 8 * n * n * (Vout + Vf_rect) / (Math.PI * Math.PI * Iout);

  // 4. 计算品质因数
  const Q = Re / (2 * Math.PI * fr * Lr);

  // 5. 计算电感比k
  const k = Lm / Lr;

  // 6. 计算工作频率和增益
  // 在额定输入电压下，选择工作频率使得增益接近1
  const fn_nom = fsw_nom / fr;
  const gain_nom = 1 / Math.sqrt((1 + k - k / (fn_nom * fn_nom)) * (1 + k - k / (fn_nom * fn_nom)) + Q * Q * (fn_nom - 1 / fn_nom) * (fn_nom - 1 / fn_nom));

  steps.push({
    label: '工作点',
    formula: 'fn = fsw / fr, G(fn)',
    value: `fn: ${fn_nom.toFixed(3)}, G: ${gain_nom.toFixed(3)}`,
    description: '额定工作频率和增益'
  });

  // 7. 计算功率级传递函数
  // LLC的功率级传递函数比较复杂，这里使用简化模型
  // 在工作点附近线性化
  const R_load = Vout / Iout;
  const Tsw = 1 / fsw_nom;

  // 延迟计算
  let Tdelay: number;
  if (!enableDelay) {
    Tdelay = 0;
  } else if (delayModel === 'basic') {
    Tdelay = Tsw * (0.5 + computeDelay);
  } else {
    const T_adc = Tsw * 0.5;
    const T_compute = Tsw * computeDelay;
    const T_pwm = Tsw * (pwmUpdateDelay ?? 1);
    const T_deadtime_val = deadtime ?? 100e-9;
    Tdelay = Tdelay = T_adc + T_compute + T_pwm + T_deadtime_val;
  }

  // 8. 计算期望的交叉频率
  // LLC的带宽通常较低，约为fsw的1/10 ~ 1/20
  const fc_desired = fc_override || fsw_nom / 15;

  steps.push({
    label: '期望交叉频率',
    formula: 'fc = fsw / 15',
    value: `${(fc_desired / 1000).toFixed(2)} kHz`,
    description: 'LLC控制器带宽通常较低'
  });

  // 9. 使用K-Factor方法计算补偿器参数
  // 在交叉频率处，功率级相位
  const phase_power = -90; // LLC在工作点附近约为-90度
  const phase_delay = -Tdelay * fc_desired * 360; // 延迟引起的相位滞后
  const phase_total = phase_power + phase_delay;

  // 目标相位裕度45度
  const pm_target = 45;
  const boost_required = pm_target - (180 + phase_total);

  // 计算零极点频率
  const f_p1 = fc_desired * Math.tan((Math.PI / 180) * (boost_required / 2));
  const f_z1 = fc_desired / Math.tan((Math.PI / 180) * (boost_required / 2));

  // 计算Kp, Ki, Kd
  const Kp = 1;
  const Ki = 2 * Math.PI * f_z1 * Kp * 0.1;
  const Kd = Kp / (2 * Math.PI * f_p1) * 0.01;

  steps.push({
    label: '控制器参数',
    formula: 'Kp, Ki, Kd',
    value: `Kp: ${Kp.toFixed(4)}, Ki: ${Ki.toFixed(6)}, Kd: ${Kd.toFixed(6)}`,
    description: '使用K-Factor方法计算'
  });

  // 10. 生成波德图数据
  const bodeData = generateLLCBodeData(params, Kp, Ki, Kd, Tdelay);

  // 11. 计算稳定性指标
  const stability = analyzeLLCStability(bodeData);

  return {
    controller: {
      Kp,
      Ki,
      Kd,
      crossoverFreq: stability.crossoverFreq,
      phaseMargin: stability.phaseMargin,
      gainMargin: stability.gainMargin,
      bandwidth: stability.bandwidth,
      isStable: stability.isStable,
      fsw_operating: fsw_nom,
      gain_operating: gain_nom,
      steps,
    },
    bodeData,
  };
}

// 生成LLC波德图数据
function generateLLCBodeData(
  params: LLCSoftwareInputParams,
  Kp: number,
  Ki: number,
  Kd: number,
  Tdelay: number
): LLCBodeData {
  const frequency: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];
  const openLoopMag: number[] = [];
  const openLoopPhase: number[] = [];
  const closedLoopMag: number[] = [];
  const closedLoopPhase: number[] = [];
  const gainCurve: number[] = [];
  const phaseCurve: number[] = [];

  const { Lr, Lm, Cr, Vout, Iout, fsw_min, fsw_max, fsw_nom, Vin_min, Vin_max } = params;
  const fr = 1 / (2 * Math.PI * Math.sqrt(Lr * Cr));
  const k = Lm / Lr;
  const Re = Vout / Iout;
  const Q = Re / (2 * Math.PI * fr * Lr);

  // 生成300个频率点
  for (let i = 0; i < 300; i++) {
    // 频率范围：从fsw_min/10到fsw_max*2
    const f = fsw_min / 10 * Math.pow(fsw_max * 20 / (fsw_min / 10), i / 299);
    const omega = 2 * Math.PI * f;
    
    // 归一化频率
    const fn = f / fr;

    // LLC增益
    const G_llc = 1 / Math.sqrt(
      (1 + k - k / (fn * fn)) * (1 + k - k / (fn * fn)) +
      Q * Q * (fn - 1 / fn) * (fn - 1 / fn)
    );

    // LLC相位
    let phi_llc = 0;
    const numerator = 1 + k - k / (fn * fn);
    const denominator = Q * (fn - 1 / fn);
    phi_llc = -Math.atan2(denominator, numerator);

    // 控制器传递函数（简化TypeII）
    const f_z1 = 1000; // 零点频率
    const f_p1 = 10000; // 极点频率
    const G_ctrl = Kp * Math.sqrt(1 + (f / f_z1) * (f / f_z1)) / Math.sqrt(1 + (f / f_p1) * (f / f_p1));
    const phi_ctrl = Math.atan(f / f_z1) - Math.atan(f / f_p1);

    // 延迟相位
    const phi_delay = -omega * Tdelay * 180 / Math.PI;

    // 零阶保持器（ZOH）
    // H_ZOH(s) = (1 - e^(-s*Tsw)) / (s*Tsw)
    // |H_ZOH(jω)| = |sin(ωTsw/2)| / (ωTsw/2)
    // φ_ZOH = -ωTsw/2
    const Tw_zoh = omega / fsw_nom; // ωTsw
    let G_zoh = 1;
    let phi_zoh = 0;
    if (Tw_zoh > 0) {
      G_zoh = Math.abs(Math.sin(Tw_zoh / 2)) / (Tw_zoh / 2);
      phi_zoh = -Tw_zoh / 2 * 180 / Math.PI;
    }

    // 开环传递函数：T(s) = G_llc × G_ctrl × H_ZOH × H_delay
    const G_open = G_llc * G_ctrl * G_zoh;
    const phi_open = phi_llc + phi_ctrl + phi_zoh + phi_delay;

    // 闭环传递函数
    const G_closed = G_open / (1 + G_open);
    const phi_closed = phi_open; // 简化

    frequency.push(f);
    magnitude.push(20 * Math.log10(G_llc));
    phase.push(phi_llc);
    openLoopMag.push(20 * Math.log10(G_open));
    openLoopPhase.push(phi_open);
    closedLoopMag.push(20 * Math.log10(Math.abs(G_closed)));
    closedLoopPhase.push(phi_closed);
    gainCurve.push(G_llc);
    phaseCurve.push(phi_llc);
  }

  return {
    frequency,
    magnitude,
    phase,
    openLoopMag,
    openLoopPhase,
    closedLoopMag,
    closedLoopPhase,
    gainCurve,
    phaseCurve,
  };
}

// 分析LLC稳定性
function analyzeLLCStability(bodeData: LLCBodeData): LLCStabilityAnalysis {
  const { openLoopMag, openLoopPhase, closedLoopMag, frequency } = bodeData;

  // 找到交叉频率（增益为0dB的点）
  let crossoverFreq = 0;
  let phaseMargin = 0;
  let gainMargin = 0;

  for (let i = 0; i < openLoopMag.length - 1; i++) {
    if ((openLoopMag[i] >= 0 && openLoopMag[i + 1] < 0) ||
        (openLoopMag[i] <= 0 && openLoopMag[i + 1] > 0)) {
      // 线性插值找到精确交叉点
      const ratio = Math.abs(openLoopMag[i]) / (Math.abs(openLoopMag[i]) + Math.abs(openLoopMag[i + 1]));
      crossoverFreq = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      phaseMargin = 180 + (openLoopPhase[i] + ratio * (openLoopPhase[i + 1] - openLoopPhase[i]));
      break;
    }
  }

  // 找到增益裕度（相位为-180度时的增益）
  for (let i = 0; i < openLoopPhase.length - 1; i++) {
    if ((openLoopPhase[i] >= -180 && openLoopPhase[i + 1] < -180) ||
        (openLoopPhase[i] <= -180 && openLoopPhase[i + 1] > -180)) {
      const ratio = Math.abs(openLoopPhase[i] + 180) / (Math.abs(openLoopPhase[i] + 180) + Math.abs(openLoopPhase[i + 1] + 180));
      gainMargin = -openLoopMag[i] - ratio * (openLoopMag[i + 1] - openLoopMag[i]);
      break;
    }
  }

  // 带宽（-3dB频率）
  let bandwidth = 0;
  for (let i = 0; i < closedLoopMag.length - 1; i++) {
    if ((closedLoopMag[i] >= -3 && closedLoopMag[i + 1] < -3) ||
        (closedLoopMag[i] <= -3 && closedLoopMag[i + 1] > -3)) {
      const ratio = Math.abs(closedLoopMag[i] + 3) / (Math.abs(closedLoopMag[i] + 3) + Math.abs(closedLoopMag[i + 1] + 3));
      bandwidth = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      break;
    }
  }

  // 判断稳定性
  const isStable = phaseMargin > 45 && gainMargin > 6;

  // 生成建议
  const recommendations: string[] = [];
  if (phaseMargin < 45) {
    recommendations.push('相位裕度不足，建议增加零点频率或减小极点频率');
  }
  if (gainMargin < 6) {
    recommendations.push('增益裕度不足，建议减小控制器增益');
  }
  if (bandwidth > frequency[0] / 10) {
    recommendations.push('带宽过高，可能引入噪声，建议降低交叉频率');
  }

  return {
    phaseMargin,
    gainMargin,
    bandwidth,
    isStable,
    recommendations,
  };
}

// 格式化数值为工程单位
export function formatLLCEngineering(value: number, unit: string): string {
  if (!isFinite(value) || value === 0) return `0 ${unit}`;
  
  const prefixes = [
    { factor: 1e-12, prefix: 'p' },
    { factor: 1e-9, prefix: 'n' },
    { factor: 1e-6, prefix: 'μ' },
    { factor: 1e-3, prefix: 'm' },
    { factor: 1, prefix: '' },
    { factor: 1e3, prefix: 'k' },
    { factor: 1e6, prefix: 'M' },
  ];
  
  const absValue = Math.abs(value);
  for (let i = prefixes.length - 1; i >= 0; i--) {
    if (absValue >= prefixes[i].factor * 0.999) {
      const scaled = value / prefixes[i].factor;
      return `${scaled.toFixed(3)} ${prefixes[i].prefix}${unit}`;
    }
  }
  
  return `${value.toExponential(3)} ${unit}`;
}