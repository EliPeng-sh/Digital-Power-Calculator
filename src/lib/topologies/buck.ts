// Buck转换器计算模块 - 支持单相和多相

import {
  HardwareInputParams,
  HardwareOutputParams,
  SoftwareInputParams,
  ControllerResult,
  CompensatorType,
  PCMParams,
  ACMParams,
  SCMParams,
  DualLoopResult,
  CalculationStep,
} from './types';

// 标准电感值 (uH)
const STANDARD_INDUCTORS = [0.1, 0.22, 0.47, 1, 2.2, 4.7, 10, 22, 47, 100, 220, 470, 1000];
// 标准电容值 (uF)
const STANDARD_CAPACITORS = [0.1, 0.22, 0.47, 1, 2.2, 4.7, 10, 22, 47, 100, 220, 470, 1000, 2200, 4700];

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

// 多相纹波抵消系数
function getMultiphaseRippleReduction(phases: number, D: number): number {
  // 简化模型：纹波随相数减少
  // 实际上依赖于占空比和相位差
  const k = D * phases - Math.floor(D * phases);
  const reduction = 1 - (phases - 1) * 0.3; // 简化：每增加一相减少30%
  return Math.max(0.1, reduction);
}

// ============== 硬件计算 ==============

export function calculateBuckHardware(params: HardwareInputParams, isMultiphase: boolean = false): HardwareOutputParams {
  const { Vin, Vout, Iout, fsw, deltaIL_percent, deltaVout_percent } = params;
  const phases = isMultiphase ? (params.phases || 2) : 1;
  
  // 每相电流
  const Iout_per_phase = Iout / phases;
  
  // 占空比 D = Vout / Vin
  const D = Vout / Vin;
  
  // 纹波要求转换
  const deltaIL_ratio = deltaIL_percent / 100;
  const deltaVout = Vout * (deltaVout_percent / 100);
  
  // 电感电流纹波 (峰峰值)
  const deltaIL = Iout_per_phase * deltaIL_ratio;
  
  // 电感计算 L = (Vin - Vout) * D / (fsw * ΔIL)
  const L = deltaIL > 0 ? (Vin - Vout) * D / (fsw * deltaIL) : 1e-6;
  const L_recommended = findNearestStandard(L, STANDARD_INDUCTORS, 1e-6);
  
  // 多相纹波抵消
  const ripple_reduction = isMultiphase ? getMultiphaseRippleReduction(phases, D) : 1;
  const effective_ripple = deltaIL * phases * ripple_reduction;
  
  // 电容计算 C = ΔIL / (8 * fsw * ΔVout)
  const C = deltaVout > 0 ? effective_ripple / (8 * fsw * deltaVout) : 1e-6;
  const C_recommended = findNearestStandard(C, STANDARD_CAPACITORS, 1e-6);
  
  // 电感峰值电流
  const IL_peak = Iout_per_phase + deltaIL / 2;
  
  // 电感RMS电流
  const IL_rms = Math.sqrt(Iout_per_phase * Iout_per_phase + (deltaIL * deltaIL) / 12);
  
  // 输出功率
  const Pout = Vout * Iout;
  
  // 效率估算 (简化模型)
  const efficiency_est = 0.90 - 0.02 * (Vin / Vout - 1); // 降压比越大效率略低
  
  // MOSFET选型建议
  const mosfet_Vds_min = Vin * 1.5; // 留50%裕量
  const mosfet_Id_min = IL_peak * 1.5;
  const mosfet_Rdson_max = (1 - efficiency_est) * Vout / (IL_peak * IL_peak) * 0.5;
  
  return {
    D,
    L,
    L_recommended,
    C,
    C_recommended,
    IL_peak,
    IL_rms,
    Pout,
    efficiency_est: Math.min(0.98, Math.max(0.75, efficiency_est)),
    mosfet_Vds_min,
    mosfet_Id_min,
    mosfet_Rdson_max,
    phases: isMultiphase ? phases : undefined,
    ripple_reduction: isMultiphase ? ripple_reduction : undefined,
  };
}

// ============== 软件/控制器计算 ==============

interface Complex { re: number; im: number; }
const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re
});
const cDiv = (a: Complex, b: Complex): Complex => {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
};
const cMag = (c: Complex): number => Math.sqrt(c.re * c.re + c.im * c.im);
const cPhase = (c: Complex): number => Math.atan2(c.im, c.re);

export interface BodeData {
  frequency: number[];
  magnitude: number[];
  phase: number[];
  // 新增分析数据
  plantMag?: number[];
  plantPhase?: number[];
  controllerMag?: number[];
  controllerPhase?: number[];
  nyquistReal?: number[];
  nyquistImag?: number[];
  stepTime?: number[];
  stepResponse?: number[];
  sensitivityMag?: number[];
}

// 转移函数详细信息接口
export interface TransferFunctionDetails {
  mode: 'VCM' | 'SCM' | 'PCM' | 'ACM';  // 控制模式
  // 功率级参数
  plant: {
    f0: number;          // 共振频率
    Q: number;           // 品质因数
    fz_esr: number;      // ESR零点
    G0: number;          // DC增益 (V)
    G0_dB: number;       // DC增益 (dB)
    multiphase: boolean; // 是否多相
    phases?: number;     // 相数
    R_load?: number;     // 等效负载电阻
  };
  // 控制器参数
  controller: {
    Kp: number;
    Ki: number;
    Kd: number;
    fz1: number;
    fz2: number;
    fp1: number;
    fp2: number;
    compensatorType: CompensatorType;
  };
  // 延迟参数
  delay: {
    enableDelay: boolean;
    delayModel: 'basic' | 'advanced';
    Tsw: number;         // 开关周期
    Tdelay: number;      // 总延迟
    // 进阶模型分解
    T_adc?: number;      // ADC采样延迟
    T_compute?: number;  // MCU计算延迟
    T_pwm?: number;      // PWM更新延迟
    T_deadtime?: number; // 死区时间
  };
  // 目标参数
  design: {
    fc: number;              // 目标交叉频率
    fc_delay_limit: number;  // 延迟限制的交叉频率
    fc_max: number;          // 最大交叉频率
    fc_min: number;          // 最小交叉频率
    targetPM: number;        // 目标相位裕度
  };
  // 环路参数
  loop: {
    loopTransferFunction: string;  // 环路传递函数字符串
    stability: {
      isStable: boolean;
      phaseMargin: number;
      gainMargin: number;
      crossoverFreq: number;
    };
  };
}

export function calculateBuckController(
  params: SoftwareInputParams,
  compensatorType: CompensatorType = 'TypeII',
  manualKp?: number,
  manualKi?: number,
  manualKd?: number
): { controller: ControllerResult; bodeData: BodeData } {
  const { Vin, Vout, Iout, fsw, L, C, ESR, R_DCR, computeDelay, enableDelay, fc_override, delayModel, pwmUpdateDelay, deadtime } = params;
  const phases = params.phases || 1;
  const R = Vout / (Iout / phases);
  const Tsw = 1 / fsw;
  
  // 根据延迟模型计算总延迟
  let Tdelay: number;
  if (!enableDelay) {
    Tdelay = 0;
  } else if (delayModel === 'basic') {
    // 基础模型：Tdelay = Tsw × (0.5 + computeDelay)
    Tdelay = Tsw * (0.5 + computeDelay);
  } else {
    // 进阶模型：分离延迟计算
    const T_adc = Tsw * 0.5;  // ADC采样延迟（PWM周期中点）
    const T_compute = Tsw * computeDelay;  // MCU计算延迟
    const T_pwm = Tsw * (pwmUpdateDelay ?? 1);  // PWM更新延迟
    const T_deadtime_val = deadtime ?? 100e-9;  // 死区时间（默认100ns）
    
    // 总延迟 = ADC + 计算 + PWM + 死区
    Tdelay = T_adc + T_compute + T_pwm + T_deadtime_val;
  }

  // --- 1. 功率级特性计算 ---
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  const Q = R * Math.sqrt(C / L);
  const fz_esr = ESR > 0 ? 1 / (2 * Math.PI * ESR * C) : fsw * 10;
  const G0_dB = 20 * Math.log10(Vin);

  const steps: CalculationStep[] = [
    { label: '共振频率 (f0)', formula: '1 / (2π√(LC))', value: formatEngineering(f0, 'Hz'), description: 'LC滤波器的固有谐振频率' },
    { label: '品质因数 (Q)', formula: 'R * √(C/L)', value: Q.toFixed(2), description: '谐振峰的尖锐程度' },
    { label: 'ESR零点 (fz_esr)', formula: '1 / (2π*ESR*C)', value: formatEngineering(fz_esr, 'Hz'), description: '输出电容ESR引起的零点' },
    { label: 'DC增益', formula: 'Vin', value: `${Vin.toFixed(1)} (${G0_dB.toFixed(1)} dB)`, description: '功率级直流开环增益' }
  ];

  // --- 2. 目标设计参数 ---
  const targetPM = 60; 
  // 交叉频率设计策略：
  // 1. 最大值：fsw/10 (Nyquist限制) 或受延迟限制
  // 2. 最小值：f0*2 (需要在LC谐振之上以获得足够相位裕度) 或 fsw/20 (至少5%的开关频率)
  // 3. 典型目标：fsw/10
  // 4. 支持用户手动指定fc_override
  const fc_delay_limit = Tdelay > 0 ? 1 / (2 * Math.PI * Tdelay * 4) : fsw / 5;
  const fc_max = Math.min(fsw / 10, fc_delay_limit);
  const fc_min = Math.max(f0 * 2, fsw / 20); // 至少是f0的2倍或fsw的5%
  // 目标交叉频率：如果用户提供了fc_override则使用，否则自动计算
  const fc_auto = Math.max(fc_min, Math.min(fc_max, fsw / 10));
  const fc = fc_override ?? fc_auto;
  
  steps.push({ label: '设计目标交叉频率 (fc)', formula: 'max(f0×2, min(fsw/10, delay_limit))', value: formatEngineering(fc, 'Hz'), description: '闭环带宽目标值' });

  // --- 3. 计算 Kp, Ki, Kd ---
  let Kp: number, Ki: number, Kd: number;
  let fz1: number = 0, fz2: number = 0, fp1: number = 0, fp2: number = 0;

  if (manualKp !== undefined) {
    Kp = manualKp;
    Ki = manualKi ?? 0;
    Kd = manualKd ?? 0;
    
    // 根据手动Ki计算零极点位置（使Bode图随Ki变化）
    // 对于 Type II: Ki = Kp * (fz1 / fc), 所以 fz1 = Ki * fc / Kp
    // 对于 PI: Ki 直接用于传递函数
    if (compensatorType === 'TypeII' || compensatorType === 'TypeIII') {
      // 从Ki反推零点位置
      if (Kp > 0 && Ki > 0) {
        fz1 = Ki * fc / Kp;
        fz2 = fz1; // TypeIII用相同值
      } else {
        fz1 = f0;
        fz2 = f0;
      }
      // 极点基于ESR零点或Nyquist限制
      fp1 = Math.min(fz_esr, fsw / 2);
      fp2 = fsw / 2;
    } else {
      // PI/PID模式：Ki直接使用
      fz1 = f0;
      fp1 = Math.min(fz_esr, fsw / 2);
    }
  } else {
    // 自动计算逻辑：K-Factor 方法
    const w_c = 2 * Math.PI * fc;
    // 计算功率级在 fc 处的增益和相位
    const plantNum_c: Complex = { re: Vin, im: Vin * w_c * ESR * C };
    const plantDen_c: Complex = { re: 1 - w_c * w_c * L * C, im: w_c * (L / R + ESR * C) };
    const Gvd_c = cDiv(plantNum_c, plantDen_c);
    const Gvd_mag_c = cMag(Gvd_c);
    const Gvd_phase_c = cPhase(Gvd_c) * 180 / Math.PI;
    
    // 延迟引起的相位滞后
    const delayPhase_c = - (Tdelay * w_c * 180 / Math.PI);
    
    // 计算补偿器所需的相位提升 (Boost)
    // PI 提供 -90, Type II 提供达 90, Type III 提供达 180
    const currentPhase = 180 + Gvd_phase_c + delayPhase_c;
    let boost = targetPM - currentPhase;
    
    if (compensatorType === 'TypeIII') {
      boost = Math.max(10, Math.min(160, boost + 90)); // Type III 包含积分项带来的-90
      const k = Math.pow(Math.tan((boost / 4 + 45) * Math.PI / 180), 2);
      fz1 = fc / Math.sqrt(k);
      fz2 = fc / Math.sqrt(k);
      fp1 = fc * Math.sqrt(k);
      fp2 = fc * Math.sqrt(k);
      // 计算所需增益 Kp
      const Gc_mag_required = 1 / Gvd_mag_c;
      // 对于 Type III: |Gc(jc)| = Kp * k / wc
      Kp = Gc_mag_required * w_c / k;
      // Ki normalized: Ki = Kp * (fz1 / fc) 使 Ki 与 Kp 在同一数量级
      // 对于数字控制，Ki 表示积分增益系数，应该 < Kp
      Ki = Kp * (fz1 / fc);
      Kd = Kp / (2 * Math.PI * fp1);
    } else if (compensatorType === 'TypeII') {
      boost = Math.max(10, Math.min(85, boost + 90));
      const k = Math.tan((boost / 2 + 45) * Math.PI / 180);
      fz1 = fc / k;
      fp1 = fc * k;
      const Gc_mag_required = 1 / Gvd_mag_c;
      // 对于 Type II: |Gc(jc)| = Kp * k / wc
      Kp = Gc_mag_required * w_c / k;
      // Ki normalized: Ki = Kp * (fz1 / fc) = Kp / k，使 Ki < Kp
      // 这符合数字PID控制器中 Ki 通常小于 Kp 的惯例
      Ki = Kp * (fz1 / fc);
      Kd = 0;
    } else {
      // PI / PID 默认
      Kp = (1 / Gvd_mag_c) * 0.8;
      // Ki = Kp * (f0 / fc) 使积分增益合理
      Ki = Kp * (f0 / fc);
      Kd = 0;
      fz1 = f0;
    }
  }

  // --- 4. 生成数据与分析 ---
  const frequency: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];
  const plantMag: number[] = [];
  const plantPhase: number[] = [];
  const controllerMag: number[] = [];
  const controllerPhase: number[] = [];
  const nyquistReal: number[] = [];
  const nyquistImag: number[] = [];
  const sensitivityMag: number[] = [];

  const fMin = 1;
  const fMax = fsw;
  const points = 300;

  for (let i = 0; i < points; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / (points - 1));
    frequency.push(f);
    const w = 2 * Math.PI * f;
    const s: Complex = { re: 0, im: w };

    // 功率级
    const plantNum: Complex = { re: Vin, im: Vin * w * ESR * C };
    const plantDen: Complex = { re: 1 - w * w * L * C, im: w * (L / R + ESR * C) };
    const Gvd = cDiv(plantNum, plantDen);
    plantMag.push(20 * Math.log10(cMag(Gvd)));
    plantPhase.push(cPhase(Gvd) * 180 / Math.PI);

    // 控制器
    let Gc: Complex;
    if (compensatorType === 'TypeIII') {
      const wz1 = 2 * Math.PI * fz1, wz2 = 2 * Math.PI * fz2;
      const wp1 = 2 * Math.PI * fp1, wp2 = 2 * Math.PI * fp2;
      const numC = cMul({ re: 1, im: w / wz1 }, { re: 1, im: w / wz2 });
      const denC = cMul(cMul(s, { re: 1, im: w / wp1 }), { re: 1, im: w / wp2 });
      Gc = cMul({ re: Kp, im: 0 }, cDiv(numC, denC));
    } else if (compensatorType === 'TypeII') {
      const wz = 2 * Math.PI * fz1, wp = 2 * Math.PI * fp1;
      const numC = { re: 1, im: w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      Gc = cMul({ re: Kp, im: 0 }, cDiv(numC, denC));
    } else {
      Gc = { re: Kp, im: -Ki / w };
    }
    controllerMag.push(20 * Math.log10(cMag(Gc)));
    controllerPhase.push(cPhase(Gc) * 180 / Math.PI);

    // 延迟
    let Hdelay: Complex = { re: 1, im: 0 };
    if (enableDelay && Tdelay > 0) {
      const Tw = Tdelay * w;
      Hdelay = { re: Math.cos(Tw), im: -Math.sin(Tw) }; // 直接使用相移
    }

    // 零阶保持器（ZOH）
    // H_ZOH(s) = (1 - e^(-s*Tsw)) / (s*Tsw)
    // |H_ZOH(jω)| = |sin(ωTsw/2)| / (ωTsw/2)
    // φ_ZOH = arg(1 - e^(-jωTsw)) - arg(jωTsw)
    let Hzoh: Complex = { re: 1, im: 0 };
    const Tw_zoh = Tsw * w;
    if (Tw_zoh > 0) {
      const sin_half = Math.sin(Tw_zoh / 2);
      const mag_zoh = Math.abs(sin_half) / (Tw_zoh / 2);
      const phase_zoh = -Tw_zoh / 2; // arg(1 - e^(-jωTsw)) = -ωTsw/2
      Hzoh = { re: mag_zoh * Math.cos(phase_zoh), im: mag_zoh * Math.sin(phase_zoh) };
    }

    // 环路总计：T(s) = Gvd(s) × Gc(s) × H_ZOH(s) × H_delay(s)
    const total = cMul(cMul(cMul(Gvd, Gc), Hzoh), Hdelay);
    magnitude.push(20 * Math.log10(cMag(total)));
    let p = cPhase(total) * 180 / Math.PI;
    while (p > 180) p -= 360;
    while (p < -180) p += 360;
    phase.push(p);

    // Nyquist
    nyquistReal.push(total.re);
    nyquistImag.push(total.im);

    // 灵敏度 S = 1 / (1 + T)
    const sens = cDiv({ re: 1, im: 0 }, { re: 1 + total.re, im: total.im });
    sensitivityMag.push(20 * Math.log10(cMag(sens)));
  }

  // 稳定性分析
  const analysis = analyzeStability({ frequency, magnitude, phase });

  // 阶跃响应仿真 (线性模型)
  const stepRes = calculateStepResponseSim(Vin, Vout, L, C, ESR, R, Kp, Ki, Kd, compensatorType, fsw, Tdelay);

  steps.push(
    { label: '实际交叉频率', formula: 'Gain = 0dB', value: formatEngineering(analysis.crossoverFreq, 'Hz') },
    { label: '相位裕度 (PM)', formula: '180 + Phase(fc)', value: `${analysis.phaseMargin.toFixed(1)}°` },
    { label: '增益裕度 (GM)', formula: '-Gain(Phase=-180)', value: `${analysis.gainMargin.toFixed(1)} dB` }
  );

  // 构建延迟传递函数详情
  let delayDetails = {
    enableDelay,
    delayModel: delayModel as 'basic' | 'advanced',
    Tsw,
    Tdelay
  };

  if (enableDelay && delayModel === 'advanced') {
    const T_adc = Tsw * 0.5;
    const T_compute = Tsw * computeDelay;
    const T_pwm = Tsw * (pwmUpdateDelay ?? 1);
    const T_deadtime_val = deadtime ?? 100e-9;
    delayDetails = {
      ...delayDetails,
      T_adc,
      T_compute,
      T_pwm,
      T_deadtime: T_deadtime_val
    };
  }

  // 构建转移函数详情
  const transferFunctionDetails: TransferFunctionDetails = {
    mode: 'VCM',
    plant: {
      f0,
      Q,
      fz_esr,
      G0: Vin,
      G0_dB,
      multiphase: phases > 1,
      phases,
      R_load: R
    },
    controller: {
      Kp,
      Ki,
      Kd,
      fz1,
      fz2,
      fp1,
      fp2,
      compensatorType
    },
    delay: delayDetails,
    design: {
      fc,
      fc_delay_limit,
      fc_max,
      fc_min,
      targetPM
    },
    loop: {
      loopTransferFunction: 'T(s) = Gvd(s) × Gc(s) × HZOH(s) × Hdelay(s)',
      stability: {
        isStable: analysis.isStable,
        phaseMargin: analysis.phaseMargin,
        gainMargin: analysis.gainMargin,
        crossoverFreq: analysis.crossoverFreq
      }
    }
  };

  return {
    controller: {
      Kp, Ki, Kd, fz1, fz2, fp1, fp2,
      ...analysis,
      steps
    },
    bodeData: {
      frequency, magnitude, phase,
      plantMag, plantPhase, controllerMag, controllerPhase,
      nyquistReal, nyquistImag,
      sensitivityMag,
      stepTime: stepRes.time,
      stepResponse: stepRes.response
    },
    transferFunctionDetails
  };
}

// 阶跃响应仿真辅助函数
function calculateStepResponseSim(
  Vin: number, Vout: number, L: number, C: number, ESR: number, R: number,
  Kp: number, Ki: number, Kd: number, type: string, fsw: number, Tdelay: number
) {
  const dt = 1 / (fsw * 20);
  const tMax = 0.002; // 2ms
  const steps = Math.floor(tMax / dt);
  const time: number[] = [];
  const response: number[] = [];
  
  let iL = 0, vC = 0, errorInt = 0, lastError = 0;
  const vRef = Vout;
  const vStep = Vout * 1.05; // 5% 阶跃或直接看启动
  
  // 简单离散仿真
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    const curVref = t < 0.0001 ? 0 : Vout; // 软启动
    const vOut = vC + iL * ESR;
    const error = curVref - vOut;
    errorInt += error * dt;
    
    let vCtrl = Kp * error + Ki * errorInt + Kd * (error - lastError) / dt;
    vCtrl = Math.max(0, Math.min(Vin, vCtrl)); // 饱和
    
    // 状态更新
    const diL = (vCtrl - vOut) / L * dt;
    const dvC = (iL - vC / R) / C * dt;
    iL += diL;
    vC += dvC;
    lastError = error;
    
    if (i % 5 === 0) { // 降采样
      time.push(t * 1000); // ms
      response.push(vOut);
    }
  }
  return { time, response };
}

// 计算瞬态响应指标
export function calculateTransientMetrics(
  time: number[],
  response: number[],
  vRef: number
): {
  overshoot: number;      // 超调量 (%)
  settlingTime: number;   // 调节时间 (ms)
  riseTime: number;       // 上升时间 (ms)
  steadyStateError: number; // 稳态误差 (%)
} {
  // 稳态误差：取最后10个点的平均值
  const steadyStateValue = response.slice(-10).reduce((a, b) => a + b, 0) / 10;
  const steadyStateError = Math.abs(vRef - steadyStateValue) / vRef * 100;

  // 超调量
  const maxResponse = Math.max(...response);
  const overshoot = Math.max(0, (maxResponse - vRef) / vRef * 100);

  // 调节时间：进入±2%范围的时间
  const tolerance = vRef * 0.02;
  let settlingTime = 0;
  for (let i = 0; i < response.length; i++) {
    if (Math.abs(response[i] - vRef) <= tolerance) {
      settlingTime = time[i];
      break;
    }
  }

  // 上升时间：10%到90%的时间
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
  const riseTime = t90 - t10;

  return {
    overshoot,
    settlingTime,
    riseTime,
    steadyStateError
  };
}

// 计算低频性能指标
export function calculateLowFreqMetrics(
  bodeData: { frequency: number[]; magnitude: number[] },
  outputImpedance?: number[],
  audioSusceptibility?: number[]
): {
  gainAt10Hz: number;
  gainAt100Hz: number;
  gainAt1kHz: number;
  outputImpedanceAt10Hz?: number; // dB
  audioSusceptibilityAt10Hz?: number; // dB
} {
  const freqIndex = (freq: number) => {
    const idx = bodeData.frequency.findIndex(f => Math.abs(f - freq) < freq * 0.1);
    return idx >= 0 ? idx : 0;
  };

  const gainAt10Hz = bodeData.magnitude[freqIndex(10)];
  const gainAt100Hz = bodeData.magnitude[freqIndex(100)];
  const gainAt1kHz = bodeData.magnitude[freqIndex(1000)];

  let outputImpedanceAt10Hz: number | undefined;
  let audioSusceptibilityAt10Hz: number | undefined;

  if (outputImpedance && outputImpedance.length > 0) {
    outputImpedanceAt10Hz = outputImpedance[freqIndex(10)];
  }

  if (audioSusceptibility && audioSusceptibility.length > 0) {
    audioSusceptibilityAt10Hz = audioSusceptibility[freqIndex(10)];
  }

  return {
    gainAt10Hz,
    gainAt100Hz,
    gainAt1kHz,
    outputImpedanceAt10Hz,
    audioSusceptibilityAt10Hz
  };
}

// 格式化工程单位
export function formatEngineering(value: number, unit: string): string {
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

export function exportBodeDataCSV(bodeData: BodeData): string {
  let csv = 'Frequency(Hz),Magnitude(dB),Phase(deg)\n';
  for (let i = 0; i < bodeData.frequency.length; i++) {
    csv += `${bodeData.frequency[i].toExponential(4)},${bodeData.magnitude[i].toFixed(2)},${bodeData.phase[i].toFixed(2)}\n`;
  }
  return csv;
}

// 稳定性分析函数（供双环控制器使用）
export function analyzeStability(bodeData: BodeData): {
  phaseMargin: number;
  gainMargin: number;
  crossoverFreq: number;
  bandwidth: number;
  isStable: boolean;
} {
  const { frequency, magnitude, phase } = bodeData;

  let crossoverFreq = 0;
  let phaseAtCrossover = -180;

  // Find 0dB crossover (gain crossover frequency)
  for (let i = 0; i < magnitude.length - 1; i++) {
    if (magnitude[i] >= 0 && magnitude[i + 1] < 0) {
      const ratio = -magnitude[i] / (magnitude[i + 1] - magnitude[i]);
      crossoverFreq = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      phaseAtCrossover = phase[i] + ratio * (phase[i + 1] - phase[i]);
      break;
    }
  }

  const phaseMargin = 180 + phaseAtCrossover;

  // Find gain margin at phase = -180° crossing
  let gainMargin = Infinity; // Default to infinite if phase never crosses -180°
  let phaseCrossFound = false;
  
  for (let i = 0; i < phase.length - 1; i++) {
    // Check for phase crossing -180° (from above to below)
    if (phase[i] >= -180 && phase[i + 1] < -180) {
      const ratio = (-180 - phase[i]) / (phase[i + 1] - phase[i]);
      const magAtPhaseCross = magnitude[i] + ratio * (magnitude[i + 1] - magnitude[i]);
      gainMargin = -magAtPhaseCross;
      phaseCrossFound = true;
      break;
    }
    // Also check for phase crossing -180° (from below to above, wrapped)
    if (phase[i] < -180 && phase[i + 1] >= -180) {
      const ratio = (-180 - phase[i]) / (phase[i + 1] - phase[i]);
      const magAtPhaseCross = magnitude[i] + ratio * (magnitude[i + 1] - magnitude[i]);
      gainMargin = -magAtPhaseCross;
      phaseCrossFound = true;
      break;
    }
  }
  
  // If phase never crosses -180°, check if it's always above or below
  if (!phaseCrossFound) {
    const minPhase = Math.min(...phase);
    const maxPhase = Math.max(...phase);
    
    if (minPhase > -180) {
      // Phase is always above -180°, gain margin is effectively infinite
      // Find the minimum distance to -180° and estimate gain margin
      let minPhaseDist = Infinity;
      let magAtMinPhase = 0;
      for (let i = 0; i < phase.length; i++) {
        const dist = phase[i] - (-180);
        if (dist < minPhaseDist && dist > 0) {
          minPhaseDist = dist;
          magAtMinPhase = magnitude[i];
        }
      }
      // If magnitude at closest point to -180° is negative, gain margin is positive
      gainMargin = magAtMinPhase < 0 ? -magAtMinPhase : 100;
    } else if (maxPhase < -180) {
      // Phase is always below -180°, system may be unstable
      // Find the gain at lowest frequency where phase is below -180°
      for (let i = 0; i < phase.length; i++) {
        if (magnitude[i] > 0) {
          gainMargin = -magnitude[i];
          break;
        }
      }
    }
  }
  
  // Cap gain margin display value
  if (gainMargin > 100) gainMargin = 100;
  if (gainMargin < -20) gainMargin = -20;

  let bandwidth = crossoverFreq;
  for (let i = 0; i < magnitude.length - 1; i++) {
    if (magnitude[i] >= -3 && magnitude[i + 1] < -3) {
      const ratio = (-3 - magnitude[i]) / (magnitude[i + 1] - magnitude[i]);
      bandwidth = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      break;
    }
  }

  // Stability check: PM > 45° AND GM > 6dB
  const isStable = phaseMargin > 45 && gainMargin > 6;

  return { phaseMargin, gainMargin, crossoverFreq, bandwidth, isStable };
}

// ==================== SCM（单环电流模式）控制器计算 ====================

/**
 * 计算SCM（单环电流模式）控制器
 *
 * SCM控制特点：
 * - 单环控制，直接控制电感电流
 * - 电流环传递函数：Gci(s) = R_sense / (1 + s*L/R + s²*L*C)
 * - 适用于需要精确电流控制的场景
 */
export function calculateSCMController(
  params: SoftwareInputParams,
  scm: SCMParams,
  compensatorType: CompensatorType = 'TypeII'
): { controller: ControllerResult; bodeData: BodeData } {
  const { Vin, Vout, Iout, fsw, L, C, ESR, enableDelay, computeDelay, phases, delayModel, pwmUpdateDelay, deadtime } = params;
  const Tsw = 1 / fsw;
  
  // 根据延迟模型计算总延迟
  let Tdelay: number;
  if (!enableDelay) {
    Tdelay = 0;
  } else if (delayModel === 'basic') {
    // 基础模型：Tdelay = Tsw × (0.5 + computeDelay)
    Tdelay = Tsw * (0.5 + computeDelay);
  } else {
    // 进阶模型：分离延迟计算
    const T_adc = Tsw * 0.5;  // ADC采样延迟（PWM周期中点）
    const T_compute = Tsw * computeDelay;  // MCU计算延迟
    const T_pwm = Tsw * (pwmUpdateDelay ?? 1);  // PWM更新延迟
    const T_deadtime_val = deadtime ?? 100e-9;  // 死区时间（默认100ns）
    
    // 总延迟 = ADC + 计算 + PWM + 死区
    Tdelay = T_adc + T_compute + T_pwm + T_deadtime_val;
  }
  
  const R = Vout / (Iout / (phases || 1));

  // SCM参数
  const R_sense = scm.R_sense;
  const currentLoopBw = scm.currentLoopBw;

  // 谐振频率和ESR零点
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  const fz_esr = ESR > 0 ? 1 / (2 * Math.PI * ESR * C) : fsw;

  // 电流采样增益
  const K_sense = R_sense;

  // 电流环带宽设计
  const fc_current = currentLoopBw > 0 ? currentLoopBw : fsw / 10;

  // 计算电流环补偿器参数
  // SCM使用TypeII或PI补偿
  let Kp: number, Ki: number, Kd: number;
  let fz1: number, fp1: number, fz2: number, fp2: number;

  switch (compensatorType) {
    case 'TypeII':
      // TypeII: Gc(s) = Kp * (1 + s/wz) / (s * (1 + s/wp))
      Kp = K_sense * 0.5;
      // Ki normalized: Ki = Kp * (f0 / fc_current)，使 Ki < Kp
      Ki = Kp * (f0 / fc_current);
      Kd = Kp / (2 * Math.PI * fc_current);
      fz1 = f0;
      fp1 = Math.min(fz_esr, fsw / 2);
      fz2 = 0;
      fp2 = 0;
      break;
    case 'PI':
    default:
      // PI: Gc(s) = Kp + Ki/s
      Kp = K_sense * 0.5;
      // Ki normalized: Ki = Kp * 0.1，保持合理的积分增益
      Ki = Kp * 0.1;
      Kd = 0;
      fz1 = fc_current;
      fp1 = 0;
      fz2 = 0;
      fp2 = 0;
  }

  // 生成波德图数据
  const frequency: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];
  const nyquistReal: number[] = [];
  const nyquistImag: number[] = [];
  const sensitivityMag: number[] = [];

  const fMin = 1;
  const fMax = fsw;
  const points = 300;

  for (let i = 0; i < points; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / (points - 1));
    frequency.push(f);
    const w = 2 * Math.PI * f;
    const s: Complex = { re: 0, im: w };

    // 电流环传递函数
    // Gci(s) = R_sense / (1 + s*L/R + s²*L*C)
    const Gci_num: Complex = { re: K_sense, im: 0 };
    const Gci_den: Complex = { re: 1 - w * w * L * C, im: w * L / R };
    const Gci = cDiv(Gci_num, Gci_den);

    // 电流环控制器
    let Gc: Complex;
    if (compensatorType === 'TypeII' && fz1 > 0 && fp1 > 0) {
      const wz = 2 * Math.PI * fz1, wp = 2 * Math.PI * fp1;
      const numC: Complex = { re: Kp, im: Kp * w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      Gc = cDiv(numC, denC);
    } else {
      // PI: Gc(s) = Kp + Ki/s
      // 在频域: Gc(jω) = Kp + Ki/(jω) = Kp - j*(Ki/ω)
      // 正确的复数实现: Gc = Kp - j*(Ki/ω)
      Gc = { re: Kp, im: -Ki / w };
    }

    // 电流环开环传递函数 Gci_loop(s) = Gc(s) * Gci(s)
    const Gci_loop = cMul(Gc, Gci);

    // 延迟
    let Hdelay: Complex = { re: 1, im: 0 };
    if (enableDelay && Tdelay > 0) {
      const Tw = Tdelay * w;
      Hdelay = { re: Math.cos(Tw), im: -Math.sin(Tw) };
    }

    const total = cMul(Gci_loop, Hdelay);
    magnitude.push(20 * Math.log10(cMag(total)));
    let p = cPhase(total) * 180 / Math.PI;
    while (p > 180) p -= 360;
    while (p < -180) p += 360;
    phase.push(p);

    // Nyquist
    nyquistReal.push(total.re);
    nyquistImag.push(total.im);

    // 灵敏度
    const sens = cDiv({ re: 1, im: 0 }, { re: 1 + total.re, im: total.im });
    sensitivityMag.push(20 * Math.log10(cMag(sens)));
  }

  // 稳定性分析
  const result = analyzeStability({ frequency, magnitude, phase });
  const stepRes = calculateStepResponseSim(Vin, Vout, L, C, ESR, R, Kp, Ki, Kd, compensatorType, fsw, Tdelay);

  const steps: CalculationStep[] = [
    { label: '共振频率 (f0)', formula: '1 / (2π√(LC))', value: formatEngineering(f0, 'Hz') },
    { label: '电流采样增益 (Ks)', formula: 'Rs', value: K_sense.toFixed(3) },
    { label: '设计带宽 (fc)', formula: 'scm.currentLoopBw', value: formatEngineering(fc_current, 'Hz') }
  ];

  // 构建转移函数详情
  const scmTransferFunctionDetails: TransferFunctionDetails = {
    mode: 'SCM',
    plant: {
      f0,
      Q: R * Math.sqrt(C / L),
      fz_esr,
      G0: Vin,
      G0_dB: 20 * Math.log10(Vin),
      multiphase: (phases || 1) > 1,
      phases: phases || 1,
      R_load: R
    },
    controller: {
      Kp,
      Ki,
      Kd,
      fz1,
      fz2,
      fp1,
      fp2,
      compensatorType
    },
    delay: enableDelay ? {
      enableDelay: true,
      delayModel: delayModel || 'basic',
      Tsw,
      Tdelay,
      ...(delayModel === 'advanced' ? {
        T_adc: Tsw * 0.5,
        T_compute: Tsw * computeDelay,
        T_pwm: Tsw * (pwmUpdateDelay ?? 1),
        T_deadtime: deadtime ?? 100e-9
      } : {})
    } : {
      enableDelay: false,
      delayModel: 'basic',
      Tsw,
      Tdelay: 0
    },
    design: {
      fc: fc_current,
      fc_delay_limit: Tdelay > 0 ? 1 / (2 * Math.PI * Tdelay * 4) : fsw / 5,
      fc_max: fsw / 10,
      fc_min: f0 * 2,
      targetPM: 60
    },
    loop: {
      loopTransferFunction: 'Gci(s) = 1 / (1 + s×L/R_sense + s²×L×C) × Fm / (1 + Fm×R_sense)',
      stability: {
        isStable: result.isStable,
        phaseMargin: result.phaseMargin,
        gainMargin: result.gainMargin,
        crossoverFreq: result.crossoverFreq
      }
    }
  };

  return {
    controller: {
      Kp, Ki, Kd,
      fz1, fz2, fp1, fp2,
      ...result,
      steps
    },
    bodeData: {
      frequency, magnitude, phase,
      nyquistReal, nyquistImag,
      sensitivityMag,
      stepTime: stepRes.time,
      stepResponse: stepRes.response
    },
    transferFunctionDetails: scmTransferFunctionDetails
  };
}

// ==================== PCM（峰值电流模式）控制器计算 ====================

export interface PCMBodeData extends BodeData {
  currentLoopMag?: number[];
  currentLoopPhase?: number[];
  currentLoopOpenMag?: number[];
  currentLoopOpenPhase?: number[];
  voltageLoopMag?: number[];
  voltageLoopPhase?: number[];
  outputImpedance?: number[];
  audioSusceptibility?: number[];
}

/**
 * 计算PCM（峰值电流模式）双环控制器
 *
 * PCM控制特点：
 * 1. 内环：电流环，检测电感电流峰值，通过斜坡补偿防止次谐波振荡
 * 2. 外环：电压环，输出电压误差控制内环参考电流
 *
 * 传递函数：
 * - 电流环：Gci(s) = 1 / (1 + s*L/R_sense + s²*L*Cs) * Fm / (1 + Fm*Rs)
 * - 电压环：Gcv(s) = Gvd(s) / (1 + Gvd(s)*Gci(s))
 */
export function calculatePCMController(
  params: SoftwareInputParams,
  pcm: PCMParams,
  compensatorType: CompensatorType = 'TypeII',
  // 内环（电流环）手动参数
  innerManualKp?: number,
  innerManualKi?: number,
  innerManualKd?: number,
  // 外环（电压环）手动参数
  outerManualKp?: number,
  outerManualKi?: number,
  outerManualKd?: number
): { controller: DualLoopResult; bodeData: PCMBodeData } {
  const { Vin, Vout, Iout, fsw, L, C, ESR, R_DCR, enableDelay, computeDelay, phases, delayModel, pwmUpdateDelay, deadtime } = params;
  const Tsw = 1 / fsw;
  
  // 根据延迟模型计算总延迟
  let Tdelay: number;
  if (!enableDelay) {
    Tdelay = 0;
  } else if (delayModel === 'basic') {
    // 基础模型：Tdelay = Tsw × (0.5 + computeDelay)
    Tdelay = Tsw * (0.5 + computeDelay);
  } else {
    // 进阶模型：分离延迟计算
    const T_adc = Tsw * 0.5;  // ADC采样延迟（PWM周期中点）
    const T_compute = Tsw * computeDelay;  // MCU计算延迟
    const T_pwm = Tsw * (pwmUpdateDelay ?? 1);  // PWM更新延迟
    const T_deadtime_val = deadtime ?? 100e-9;  // 死区时间（默认100ns）
    
    // 总延迟 = ADC + 计算 + PWM + 死区
    Tdelay = T_adc + T_compute + T_pwm + T_deadtime_val;
  }
  
  const R = Vout / (Iout / (phases || 1));

  // PCM参数
  const R_sense = pcm.R_sense;
  const V_ref = pcm.V_ref;
  const R_i = pcm.R_i || 0;
  const m_c = pcm.slopeCompensation;
  const currentLoopBw = pcm.currentLoopBw;

  // 谐振频率和ESR零点
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  const fz_esr = ESR > 0 ? 1 / (2 * Math.PI * ESR * C) : fsw;

  // PCM调制的调制增益 Fm
  // Fm = 1 / (m_c * Tsw)，其中 m_c 是斜坡补偿斜率
  const Fm = m_c > 0 ? 1 / (m_c * Tsw) : 1 / (0.5 * Vin * Tsw);

  // 电流采样增益
  const K_sense = R_sense * (R_i > 0 ? 1 + R_i / R_sense : 1);

  // 电流环带宽设计（通常设为开关频率的1/5~1/10）
  const fc_current = currentLoopBw > 0 ? currentLoopBw : fsw / 10;
  const fc_voltage = Math.min(fsw / 10, fc_current / 5);

  // 计算电流环补偿器参数
  const voltageRatio = Vin / Vout;
  let innerKp: number, innerKi: number, innerKd: number;
  let innerFz1: number, innerFp1: number, innerFz2: number, innerFp2: number;

  // 如果提供了手动参数，使用手动参数；否则使用自动计算的参数
  if (innerManualKp !== undefined || innerManualKi !== undefined || innerManualKd !== undefined) {
    // 手动模式：使用用户提供的参数
    innerKp = innerManualKp ?? 0.1 / K_sense;
    innerKi = innerManualKi ?? innerKp * 0.1;
    innerKd = innerManualKd ?? 0;
    innerFz1 = fc_current / 5;
    innerFp1 = fsw / 2;
    innerFz2 = 0;
    innerFp2 = 0;
  } else {
    // 自动模式：计算电流环补偿器参数
    // 电流环使用TypeI或TypeII补偿
    // 电流环传递函数近似：Gci(s) ≈ 1 / (s * L / K_sense + 1)
    const innerGain = 1 / K_sense;
    innerKp = innerGain * 0.1;
    // Ki normalized: Ki = Kp * 0.1，保持 Ki < Kp
    innerKi = innerKp * 0.1;
    innerKd = 0;
    innerFz1 = fc_current / 5;
    innerFp1 = fsw / 2;
    innerFz2 = 0;
    innerFp2 = 0;
  }

  // 计算电压环补偿器参数
  let outerKp: number, outerKi: number, outerKd: number;
  let outerFz1: number, outerFp1: number, outerFz2: number, outerFp2: number;

  // 如果提供了外环手动参数，使用手动参数；否则使用自动计算的参数
  if (outerManualKp !== undefined || outerManualKi !== undefined || outerManualKd !== undefined) {
    // 手动模式
    outerKp = outerManualKp ?? 0.05;
    outerKi = outerManualKi ?? outerKp * 0.1;
    outerKd = outerManualKd ?? 0;
    outerFz1 = f0;
    outerFp1 = Math.min(fz_esr, fsw / 2);
    outerFz2 = 0;
    outerFp2 = 0;
  } else {
    // 自动模式
    switch (compensatorType) {
      case 'TypeIII':
        outerKp = (voltageRatio > 5 ? 0.3 : 0.6) * 0.1;
        // Ki normalized: Ki = Kp * (f0 / fc_voltage)，使 Ki < Kp
        outerKi = outerKp * (f0 / fc_voltage) * 0.1;
        outerKd = outerKp / (2 * Math.PI * fc_voltage * 10);
        outerFz1 = f0 * 0.8;
        outerFz2 = f0 * 1.2;
        outerFp1 = Math.min(fz_esr, fsw / 2);
        outerFp2 = fsw / 2;
        break;
      case 'TypeII':
        outerKp = (voltageRatio > 5 ? 0.3 : 0.6) * 0.1;
        // Ki normalized: Ki = Kp * (f0 / fc_voltage)，使 Ki < Kp
        outerKi = outerKp * (f0 / fc_voltage) * 0.1;
        outerKd = 0;
        outerFz1 = f0;
        outerFp1 = Math.min(fz_esr, fsw / 2);
        outerFz2 = 0;
        outerFp2 = 0;
        break;
      case 'PI':
      default:
        outerKp = (voltageRatio > 5 ? 0.3 : 0.6) * 0.1;
        // Ki normalized: Ki = Kp * 0.1，保持 Ki < Kp
        outerKi = outerKp * 0.1;
        outerKd = 0;
        outerFz1 = f0;
        outerFp1 = 0;
        outerFz2 = 0;
        outerFp2 = 0;
    }
  }

  // 生成波德图数据
  const frequency: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];
  const currentLoopMag: number[] = [];
  const currentLoopPhase: number[] = [];
  const currentLoopOpenMag: number[] = [];  // 内环开环幅值
  const currentLoopOpenPhase: number[] = [];  // 内环开环相位
  const voltageLoopMag: number[] = [];
  const voltageLoopPhase: number[] = [];
  const outputImpedance: number[] = [];
  const audioSusceptibility: number[] = [];
  const nyquistReal: number[] = [];
  const nyquistImag: number[] = [];
  const sensitivityMag: number[] = [];

  const fMin = 1;
  const fMax = fsw;
  const points = 300;

  for (let i = 0; i < points; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / (points - 1));
    frequency.push(f);
    const w = 2 * Math.PI * f;
    const s: Complex = { re: 0, im: w };

    // 功率级传递函数（电流到输出电压）
    // Gid(s) = Vin * (1 + s*ESR*C) / (L*C*s² + (L/R + ESR*C)*s + 1)
    const plantNum: Complex = { re: Vin, im: Vin * w * ESR * C };
    const plantDen: Complex = { re: 1 - w * w * L * C, im: w * (L / R + ESR * C) };
    const Gid = cDiv(plantNum, plantDen);

    // 电流环传递函数（近似）
    // Gci(s) = 1 / (1 + s*L/(R*K_sense))
    const Gci_num: Complex = { re: K_sense, im: 0 };
    const Gci_den: Complex = { re: L / K_sense, im: w * L / (R * K_sense) };
    const Gci = cDiv(Gci_num, Gci_den);

    // 调制器增益（包含斜坡补偿）
    // Fm(s) ≈ Fm / (1 + s*Tm)
    const Fm_eff = Fm / Math.sqrt(1 + Math.pow(w * Tsw / (2 * Math.PI), 2));

    // 内环控制器传递函数 Gci_controller(s)
    let Gci_controller: Complex;
    if (compensatorType === 'TypeII' && innerFz1 > 0 && innerFp1 > 0) {
      const wz = 2 * Math.PI * innerFz1, wp = 2 * Math.PI * innerFp1;
      const numC: Complex = { re: innerKp, im: innerKp * w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      Gci_controller = cDiv(numC, denC);
    } else if (compensatorType === 'PI') {
      // PI: Gc(s) = Kp + Ki/s
      Gci_controller = { re: innerKp, im: -innerKi / w };
    } else {
      // TypeI: Gc(s) = Kp/s
      Gci_controller = cDiv({ re: innerKp, im: 0 }, s);
    }

    // 电流环开环传递函数（包含控制器）
    // Tci_open(s) = Gci_controller(s) * Gci(s) * Fm * K_sense
    const Gci_loop = cMul(cMul(Gci_controller, Gci), { re: Fm_eff * K_sense, im: 0 });

    // 保存内环开环传递函数数据（用于稳定性分析）
    currentLoopOpenMag.push(20 * Math.log10(cMag(Gci_loop)));
    currentLoopOpenPhase.push(cPhase(Gci_loop) * 180 / Math.PI);

    // 电流环闭环传递函数 Tci(s) = Gci_loop / (1 + Gci_loop)
    const Tci = cDiv(Gci_loop, { re: 1 + Gci_loop.re, im: Gci_loop.im });

    currentLoopMag.push(20 * Math.log10(cMag(Tci)));
    currentLoopPhase.push(cPhase(Tci) * 180 / Math.PI);

    // 电压环控制器（使用原有逻辑）
    let Gcv_outer: Complex;
    if (compensatorType === 'TypeII' && outerFz1 > 0 && outerFp1 > 0) {
      const wz = 2 * Math.PI * outerFz1, wp = 2 * Math.PI * outerFp1;
      const numC: Complex = { re: outerKp, im: outerKp * w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      Gcv_outer = cDiv(numC, denC);
    } else if (compensatorType === 'PI') {
      // PI: Gc(s) = Kp + Ki/s
      // 在频域: Gc(jω) = Kp + Ki/(jω) = Kp - j*(Ki/ω)
      // 正确的复数实现: Gc = Kp - j*(Ki/ω)
      Gcv_outer = { re: outerKp, im: -outerKi / w };
    } else {
      const numC: Complex = { re: outerKp, im: outerKp * w / (2 * Math.PI * outerFz1) };
      Gcv_outer = cDiv(numC, s);
    }

    voltageLoopMag.push(20 * Math.log10(cMag(Gcv_outer)));
    voltageLoopPhase.push(cPhase(Gcv_outer) * 180 / Math.PI);

    // 电压环开环传递函数（外环闭合）
    // Gvo(s) = Gcv(s) * Gid(s) * Tci(s)
    const Gvo = cMul(cMul(Gcv_outer, Gid), Tci);

    // 延迟
    let Hdelay: Complex = { re: 1, im: 0 };
    if (enableDelay && Tdelay > 0) {
      const T2_12 = Tdelay * Tdelay / 12;
      const T_2 = Tdelay / 2;
      const delayNum: Complex = { re: 1 - T2_12 * w * w, im: -T_2 * w };
      const delayDen: Complex = { re: 1 - T2_12 * w * w, im: T_2 * w };
      Hdelay = cDiv(delayNum, delayDen);
    }

    const total = cMul(Gvo, Hdelay);
    magnitude.push(20 * Math.log10(cMag(total)));
    let p = cPhase(total) * 180 / Math.PI;
    while (p > 180) p -= 360;
    while (p < -180) p += 360;
    phase.push(p);

    // Nyquist
    nyquistReal.push(total.re);
    nyquistImag.push(total.im);

    // 灵敏度
    const sens = cDiv({ re: 1, im: 0 }, { re: 1 + total.re, im: total.im });
    sensitivityMag.push(20 * Math.log10(cMag(sens)));

    // 输出阻抗 Zout(s) = Gid(s) / (1 + Gvo(s))
    const one_plus_Gvo = { re: 1 + total.re, im: total.im };
    const Zout = cDiv(Gid, one_plus_Gvo);
    outputImpedance.push(20 * Math.log10(cMag(Zout)));

    // 音频敏感度（输入电压到输出电压的传递函数）
    // Gvs(s) = Gid(s) * Tci(s) / (1 + Gvo(s))
    const Gid_Tci = cMul(Gid, Tci);
    const Gvs = cDiv(Gid_Tci, one_plus_Gvo);
    audioSusceptibility.push(20 * Math.log10(cMag(Gvs)));
  }

  // 电流环稳定性分析（使用开环传递函数）
  const innerResult = analyzeStability({ frequency, magnitude: currentLoopOpenMag, phase: currentLoopOpenPhase });

  // 电压环稳定性分析
  const outerResult = analyzeStability({ frequency, magnitude, phase });
  const stepRes = calculateStepResponseSim(Vin, Vout, L, C, ESR, R, outerKp, outerKi, outerKd, compensatorType, fsw, Tdelay);

  // 计算步骤记录
  const steps: CalculationStep[] = [
    { label: '共振频率 (f0)', formula: '1 / (2π√(LC))', value: formatEngineering(f0, 'Hz') },
    { label: '调制增益 (Fm)', formula: '1 / (mc * Tsw)', value: Fm.toFixed(2) },
    { label: '电流采样增益 (Ks)', formula: 'Rs * (1 + Ri/Rs)', value: K_sense.toFixed(3) },
    { label: '内环带宽 (fci)', formula: 'currentLoopBw', value: formatEngineering(fc_current, 'Hz') },
    { label: '外环设计带宽 (fcv)', formula: 'min(fsw/10, fci/5)', value: formatEngineering(fc_voltage, 'Hz') }
  ];

  return {
    controller: {
      outerLoop: {
        Kp: outerKp, Ki: outerKi, Kd: outerKd,
        fz1: outerFz1, fz2: outerFz2, fp1: outerFp1, fp2: outerFp2,
        ...outerResult,
        steps // 在外环中包含步骤
      },
      innerLoop: {
        Kp: innerKp, Ki: innerKi, Kd: innerKd,
        fz1: innerFz1, fz2: innerFz2, fp1: innerFp1, fp2: innerFp2,
        ...innerResult
      },
      openLoop: {
        magnitude,
        phase,
        crossoverFreq: outerResult.crossoverFreq,
        phaseMargin: outerResult.phaseMargin,
        gainMargin: outerResult.gainMargin,
        isStable: outerResult.isStable
      },
      closedLoop: {
        outputImpedance,
        audioSusceptibility
      }
    },
    bodeData: {
      frequency, magnitude, phase,
      currentLoopMag, currentLoopPhase,
      currentLoopOpenMag, currentLoopOpenPhase,
      voltageLoopMag, voltageLoopPhase,
      outputImpedance, audioSusceptibility,
      nyquistReal, nyquistImag, sensitivityMag,
      stepTime: stepRes.time, stepResponse: stepRes.response
    },
    transferFunctionDetails: {
      mode: 'PCM',
      plant: {
        f0,
        Q: R * Math.sqrt(C / L),
        fz_esr,
        G0: Vin,
        G0_dB: 20 * Math.log10(Vin),
        multiphase: (phases || 1) > 1,
        phases: phases || 1,
        R_load: R
      },
      controller: {
        Kp: outerKp,
        Ki: outerKi,
        Kd: outerKd,
        fz1: outerFz1,
        fz2: outerFz2,
        fp1: outerFp1,
        fp2: outerFp2,
        compensatorType
      },
      delay: enableDelay ? {
        enableDelay: true,
        delayModel: delayModel || 'basic',
        Tsw,
        Tdelay,
        ...(delayModel === 'advanced' ? {
          T_adc: Tsw * 0.5,
          T_compute: Tsw * computeDelay,
          T_pwm: Tsw * (pwmUpdateDelay ?? 1),
          T_deadtime: deadtime ?? 100e-9
        } : {})
      } : {
        enableDelay: false,
        delayModel: 'basic',
        Tsw,
        Tdelay: 0
      },
      design: {
        fc: fc_voltage,
        fc_delay_limit: Tdelay > 0 ? 1 / (2 * Math.PI * Tdelay * 4) : fsw / 5,
        fc_max: fsw / 10,
        fc_min: f0 * 2,
        targetPM: 60
      },
      loop: {
        loopTransferFunction: 'Gci(s) = 1 / (1 + s×L/R_sense + s²×L×C) × Fm / (1 + Fm×R_sense)',
        stability: {
          isStable: outerResult.isStable,
          phaseMargin: outerResult.phaseMargin,
          gainMargin: outerResult.gainMargin,
          crossoverFreq: outerResult.crossoverFreq
        }
      }
    }
  };
}

// ==================== ACM（平均电流模式）控制器计算 ====================

/**
 * 计算ACM（平均电流模式）双环控制器
 *
 * ACM控制特点：
 * 1. 内环：平均电流环，通过精确检测电感电流平均值实现高精度电流控制
 * 2. 外环：电压环，输出电压误差控制内环参考电流
 *
 * 传递函数：
 * - 电流环：Gci(s) = R_sense / (1 + s*L/R + s²*L*C)
 * - 电压环：Gcv(s) = Gvd(s) / (1 + Gvd(s)*Gci(s))
 */
export function calculateACMController(
  params: SoftwareInputParams,
  acm: ACMParams,
  compensatorType: CompensatorType = 'TypeII',
  // 内环（电流环）手动参数
  innerManualKp?: number,
  innerManualKi?: number,
  innerManualKd?: number,
  // 外环（电压环）手动参数
  outerManualKp?: number,
  outerManualKi?: number,
  outerManualKd?: number
): { controller: DualLoopResult; bodeData: PCMBodeData } {
  const { Vin, Vout, Iout, fsw, L, C, ESR, enableDelay, computeDelay, phases, delayModel, pwmUpdateDelay, deadtime } = params;
  const Tsw = 1 / fsw;
  
  // 根据延迟模型计算总延迟
  let Tdelay: number;
  if (!enableDelay) {
    Tdelay = 0;
  } else if (delayModel === 'basic') {
    // 基础模型：Tdelay = Tsw × (0.5 + computeDelay)
    Tdelay = Tsw * (0.5 + computeDelay);
  } else {
    // 进阶模型：分离延迟计算
    const T_adc = Tsw * 0.5;  // ADC采样延迟（PWM周期中点）
    const T_compute = Tsw * computeDelay;  // MCU计算延迟
    const T_pwm = Tsw * (pwmUpdateDelay ?? 1);  // PWM更新延迟
    const T_deadtime_val = deadtime ?? 100e-9;  // 死区时间（默认100ns）
    
    // 总延迟 = ADC + 计算 + PWM + 死区
    Tdelay = T_adc + T_compute + T_pwm + T_deadtime_val;
  }
  
  const R = Vout / (Iout / (phases || 1));

  // ACM参数
  const R_sense = acm.R_sense;
  const V_ref = acm.V_ref;
  const currentLoopBw = acm.currentLoopBw;

  // 谐振频率和ESR零点
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  const fz_esr = ESR > 0 ? 1 / (2 * Math.PI * ESR * C) : fsw;

  // 电流采样增益
  const K_sense = R_sense;

  // 电流环带宽设计
  const fc_current = currentLoopBw > 0 ? currentLoopBw : fsw / 10;
  const fc_voltage = Math.min(fsw / 10, fc_current / 5);

  // 计算电流环补偿器参数
  const voltageRatio = Vin / Vout;
  let innerKp: number, innerKi: number, innerKd: number;
  let innerFz1: number, innerFp1: number, innerFz2: number, innerFp2: number;

  // 如果提供了手动参数，使用手动参数；否则使用自动计算的参数
  if (innerManualKp !== undefined || innerManualKi !== undefined || innerManualKd !== undefined) {
    // 手动模式：使用用户提供的参数
    innerKp = innerManualKp ?? K_sense * 0.5;
    innerKi = innerManualKi ?? innerKp * 0.1;
    innerKd = innerManualKd ?? innerKp / (2 * Math.PI * fc_current);
    // 零点放在谐振频率附近
    innerFz1 = f0;
    innerFz2 = f0 * 2;
    // 极点放在ESR零点和开关频率之间
    innerFp1 = Math.min(fz_esr, fsw / 2);
    innerFp2 = fsw / 2;
  } else {
    // 自动模式
    // ACM电流环使用TypeII补偿
    // 电流环传递函数：Gci(s) = R_sense / (1 + s*L/R + s²*L*C)
    // 这是一个二阶系统，需要补偿器来稳定
    const plantGain = K_sense;
    const innerGain = plantGain;

    innerKp = innerGain * 0.5;
    // Ki normalized: Ki = Kp * (f0 / fc_current)，使 Ki < Kp
    innerKi = innerKp * (f0 / fc_current) * 0.1;
    innerKd = innerKp / (2 * Math.PI * fc_current);

    // 零点放在谐振频率附近
    innerFz1 = f0;
    innerFz2 = f0 * 2;
    // 极点放在ESR零点和开关频率之间
    innerFp1 = Math.min(fz_esr, fsw / 2);
    innerFp2 = fsw / 2;
  }

  // 计算电压环补偿器参数
  let outerKp: number, outerKi: number, outerKd: number;
  let outerFz1: number, outerFp1: number, outerFz2: number, outerFp2: number;

  // 如果提供了外环手动参数，使用手动参数；否则使用自动计算的参数
  if (outerManualKp !== undefined || outerManualKi !== undefined || outerManualKd !== undefined) {
    // 手动模式
    outerKp = outerManualKp ?? 0.05;
    outerKi = outerManualKi ?? outerKp * 0.1;
    outerKd = outerManualKd ?? 0;
    outerFz1 = f0;
    outerFp1 = Math.min(fz_esr, fsw / 2);
    outerFz2 = 0;
    outerFp2 = 0;
  } else {
    // 自动模式
    switch (compensatorType) {
      case 'TypeIII':
        outerKp = (voltageRatio > 5 ? 0.3 : 0.6) * 0.1;
        // Ki normalized: Ki = Kp * (f0 / fc_voltage)，使 Ki < Kp
        outerKi = outerKp * (f0 / fc_voltage) * 0.1;
        outerKd = outerKp / (2 * Math.PI * fc_voltage * 10);
        outerFz1 = f0 * 0.8;
        outerFz2 = f0 * 1.2;
        outerFp1 = Math.min(fz_esr, fsw / 2);
        outerFp2 = fsw / 2;
        break;
      case 'TypeII':
        outerKp = (voltageRatio > 5 ? 0.3 : 0.6) * 0.1;
        // Ki normalized: Ki = Kp * (f0 / fc_voltage)，使 Ki < Kp
        outerKi = outerKp * (f0 / fc_voltage) * 0.1;
        outerKd = 0;
        outerFz1 = f0;
        outerFp1 = Math.min(fz_esr, fsw / 2);
        outerFz2 = 0;
        outerFp2 = 0;
        break;
      case 'PI':
      default:
        outerKp = (voltageRatio > 5 ? 0.3 : 0.6) * 0.1;
        // Ki normalized: Ki = Kp * 0.1，保持 Ki < Kp
        outerKi = outerKp * 0.1;
        outerKd = 0;
        outerFz1 = f0;
        outerFp1 = 0;
        outerFz2 = 0;
        outerFp2 = 0;
    }
  }

  // 生成波德图数据
  const frequency: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];
  const currentLoopMag: number[] = [];
  const currentLoopPhase: number[] = [];
  const currentLoopOpenMag: number[] = [];  // 内环开环幅值
  const currentLoopOpenPhase: number[] = [];  // 内环开环相位
  const voltageLoopMag: number[] = [];
  const voltageLoopPhase: number[] = [];
  const outputImpedance: number[] = [];
  const audioSusceptibility: number[] = [];
  const nyquistReal: number[] = [];
  const nyquistImag: number[] = [];
  const sensitivityMag: number[] = [];

  const fMin = 1;
  const fMax = fsw;
  const points = 300;

  for (let i = 0; i < points; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / (points - 1));
    frequency.push(f);
    const w = 2 * Math.PI * f;
    const s: Complex = { re: 0, im: w };

    // 功率级传递函数（电流到输出电压）
    const plantNum: Complex = { re: Vin, im: Vin * w * ESR * C };
    const plantDen: Complex = { re: 1 - w * w * L * C, im: w * (L / R + ESR * C) };
    const Gid = cDiv(plantNum, plantDen);

    // 电流环传递函数（ACM）
    // Gci(s) = R_sense / (1 + s*L/R + s²*L*C)
    const Gci_num: Complex = { re: K_sense, im: 0 };
    const Gci_den: Complex = { re: 1 - w * w * L * C, im: w * L / R };
    const Gci = cDiv(Gci_num, Gci_den);

    // 电流环补偿器
    let innerComp: Complex;
    if (compensatorType === 'TypeII' && innerFz1 > 0 && innerFp1 > 0) {
      const wz = 2 * Math.PI * innerFz1, wp = 2 * Math.PI * innerFp1;
      const numC: Complex = { re: innerKp, im: innerKp * w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      innerComp = cDiv(numC, denC);
    } else {
      const numC: Complex = { re: innerKp, im: -innerKi };
      innerComp = cDiv(numC, { re: 1, im: 0 });
    }

    // 电流环开环
    const Gci_loop = cMul(Gci, innerComp);
    
    // 保存内环开环传递函数数据（用于稳定性分析）
    currentLoopOpenMag.push(20 * Math.log10(cMag(Gci_loop)));
    currentLoopOpenPhase.push(cPhase(Gci_loop) * 180 / Math.PI);

    // 电流环闭环
    const Tci = cDiv(Gci_loop, { re: 1 + Gci_loop.re, im: Gci_loop.im });

    currentLoopMag.push(20 * Math.log10(cMag(Tci)));
    currentLoopPhase.push(cPhase(Tci) * 180 / Math.PI);

    // 电压环控制器
    let Gcv_outer: Complex;
    if (compensatorType === 'TypeII' && outerFz1 > 0 && outerFp1 > 0) {
      const wz = 2 * Math.PI * outerFz1, wp = 2 * Math.PI * outerFp1;
      const numC: Complex = { re: outerKp, im: outerKp * w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      Gcv_outer = cDiv(numC, denC);
    } else if (compensatorType === 'PI') {
      // PI: Gc(s) = Kp + Ki/s
      // 在频域: Gc(jω) = Kp + Ki/(jω) = Kp - j*(Ki/ω)
      // 正确的复数实现: Gc = Kp - j*(Ki/ω)
      Gcv_outer = { re: outerKp, im: -outerKi / w };
    } else {
      const numC: Complex = { re: outerKp, im: outerKp * w / (2 * Math.PI * outerFz1) };
      Gcv_outer = cDiv(numC, s);
    }

    voltageLoopMag.push(20 * Math.log10(cMag(Gcv_outer)));
    voltageLoopPhase.push(cPhase(Gcv_outer) * 180 / Math.PI);

    // 电压环开环传递函数
    const Gvo = cMul(cMul(Gcv_outer, Gid), Tci);

    // 延迟
    let Hdelay: Complex = { re: 1, im: 0 };
    if (enableDelay && Tdelay > 0) {
      const T2_12 = Tdelay * Tdelay / 12;
      const T_2 = Tdelay / 2;
      const delayNum: Complex = { re: 1 - T2_12 * w * w, im: -T_2 * w };
      const delayDen: Complex = { re: 1 - T2_12 * w * w, im: T_2 * w };
      Hdelay = cDiv(delayNum, delayDen);
    }

    const total = cMul(Gvo, Hdelay);
    magnitude.push(20 * Math.log10(cMag(total)));
    let p = cPhase(total) * 180 / Math.PI;
    while (p > 180) p -= 360;
    while (p < -180) p += 360;
    phase.push(p);

    // Nyquist
    nyquistReal.push(total.re);
    nyquistImag.push(total.im);

    // 灵敏度
    const sens = cDiv({ re: 1, im: 0 }, { re: 1 + total.re, im: total.im });
    sensitivityMag.push(20 * Math.log10(cMag(sens)));

    // 输出阻抗
    const one_plus_Gvo = { re: 1 + total.re, im: total.im };
    const Zout = cDiv(Gid, one_plus_Gvo);
    outputImpedance.push(20 * Math.log10(cMag(Zout)));

    // 音频敏感度
    const Gid_Tci = cMul(Gid, Tci);
    const Gvs = cDiv(Gid_Tci, one_plus_Gvo);
    audioSusceptibility.push(20 * Math.log10(cMag(Gvs)));
  }

  const innerResult = analyzeStability({ frequency, magnitude: currentLoopOpenMag, phase: currentLoopOpenPhase });
  const outerResult = analyzeStability({ frequency, magnitude, phase });
  const stepRes = calculateStepResponseSim(Vin, Vout, L, C, ESR, R, outerKp, outerKi, outerKd, compensatorType, fsw, Tdelay);

  // 计算步骤记录
  const steps: CalculationStep[] = [
    { label: '共振频率 (f0)', formula: '1 / (2π√(LC))', value: formatEngineering(f0, 'Hz') },
    { label: '电流采样增益 (Ks)', formula: 'Rs', value: K_sense.toFixed(3) },
    { label: '内环带宽 (fci)', formula: 'currentLoopBw', value: formatEngineering(fc_current, 'Hz') },
    { label: '外环带宽 (fcv)', formula: 'min(fsw/10, fci/5)', value: formatEngineering(fc_voltage, 'Hz') }
  ];

  return {
    controller: {
      outerLoop: {
        Kp: outerKp, Ki: outerKi, Kd: outerKd,
        fz1: outerFz1, fz2: outerFz2, fp1: outerFp1, fp2: outerFp2,
        ...outerResult,
        steps
      },
      innerLoop: {
        Kp: innerKp, Ki: innerKi, Kd: innerKd,
        fz1: innerFz1, fz2: innerFz2, fp1: innerFp1, fp2: innerFp2,
        ...innerResult
      },
      openLoop: {
        magnitude,
        phase,
        crossoverFreq: outerResult.crossoverFreq,
        phaseMargin: outerResult.phaseMargin,
        gainMargin: outerResult.gainMargin,
        isStable: outerResult.isStable
      },
      closedLoop: {
        outputImpedance,
        audioSusceptibility
      }
    },
        bodeData: {
          frequency, magnitude, phase,
          currentLoopMag, currentLoopPhase,
          currentLoopOpenMag, currentLoopOpenPhase,
          voltageLoopMag, voltageLoopPhase,
          outputImpedance, audioSusceptibility,
          nyquistReal, nyquistImag, sensitivityMag,
          stepTime: stepRes.time, stepResponse: stepRes.response
        },
        transferFunctionDetails: {
          mode: 'ACM',
          plant: {
            f0,
            Q: R * Math.sqrt(C / L),
            fz_esr,
            G0: Vin,
            G0_dB: 20 * Math.log10(Vin),
            multiphase: (phases || 1) > 1,
            phases: phases || 1,
            R_load: R
          },
          controller: {
            Kp: outerKp,
            Ki: outerKi,
            Kd: outerKd,
            fz1: outerFz1,
            fz2: outerFz2,
            fp1: outerFp1,
            fp2: outerFp2,
            compensatorType
          },
          delay: enableDelay ? {
            enableDelay: true,
            delayModel: delayModel || 'basic',
            Tsw,
            Tdelay,
            ...(delayModel === 'advanced' ? {
              T_adc: Tsw * 0.5,
              T_compute: Tsw * computeDelay,
              T_pwm: Tsw * (pwmUpdateDelay ?? 1),
              T_deadtime: deadtime ?? 100e-9
            } : {})
          } : {
            enableDelay: false,
            delayModel: 'basic',
            Tsw,
            Tdelay: 0
          },
          design: {
            fc: fc_voltage,
            fc_delay_limit: Tdelay > 0 ? 1 / (2 * Math.PI * Tdelay * 4) : fsw / 5,
            fc_max: fsw / 10,
            fc_min: f0 * 2,
            targetPM: 60
          },
          loop: {
            loopTransferFunction: 'Gci(s) = R_sense / (1 + s×L/R + s²×L×C)',
            stability: {
              isStable: outerResult.isStable,
              phaseMargin: outerResult.phaseMargin,
              gainMargin: outerResult.gainMargin,
              crossoverFreq: outerResult.crossoverFreq
            }
          }
        }
      };
    }
    
    
    // ==================== 统一的控制器计算入口 ====================

export interface UnifiedControllerResult {
  controlMode: 'VCM' | 'SCM' | 'PCM' | 'ACM';
  singleLoop: ControllerResult | null;
  dualLoop: DualLoopResult | null;
  bodeData: BodeData | PCMBodeData;
  transferFunctionDetails?: TransferFunctionDetails; // 转移函数详情
}

export function calculateUnifiedController(
  params: SoftwareInputParams,
  controlMode: 'VCM' | 'SCM' | 'PCM' | 'ACM',
  pcm: PCMParams | undefined,
  acm: ACMParams | undefined,
  scm: SCMParams | undefined,
  compensatorType: CompensatorType = 'TypeII',
  manualKp?: number,
  manualKi?: number,
  manualKd?: number,
  // 内环（电流环）手动参数 - 用于PCM/ACM模式
  innerManualKp?: number,
  innerManualKi?: number,
  innerManualKd?: number
): UnifiedControllerResult {
  switch (controlMode) {
    case 'VCM':
      // 电压模式控制（单环）
      const singleResult = calculateBuckController(params, compensatorType, manualKp, manualKi, manualKd);
      return {
        controlMode: 'VCM',
        singleLoop: singleResult.controller,
        dualLoop: null,
        bodeData: singleResult.bodeData,
        transferFunctionDetails: singleResult.transferFunctionDetails
      };

    case 'SCM':
      // 单环电流模式控制
      if (!scm || !scm.enable) {
        const fallback = calculateBuckController(params, compensatorType, manualKp, manualKi, manualKd);
        return {
          controlMode: 'SCM',
          singleLoop: fallback.controller,
          dualLoop: null,
          bodeData: fallback.bodeData,
          transferFunctionDetails: fallback.transferFunctionDetails
        };
      }
      const scmResult = calculateSCMController(params, scm, compensatorType);
      return {
        controlMode: 'SCM',
        singleLoop: scmResult.controller,
        dualLoop: null,
        bodeData: scmResult.bodeData,
        transferFunctionDetails: scmResult.transferFunctionDetails
      };

    case 'PCM':
      // 峰值电流模式控制（双环）
      if (!pcm || !pcm.enable) {
        const fallback = calculateBuckController(params, compensatorType, manualKp, manualKi, manualKd);
        return {
          controlMode: 'PCM',
          singleLoop: fallback.controller,
          dualLoop: null,
          bodeData: fallback.bodeData,
          transferFunctionDetails: fallback.transferFunctionDetails
        };
      }
      const pcmResult = calculatePCMController(
        params, pcm, compensatorType,
        innerManualKp, innerManualKi, innerManualKd,
        manualKp, manualKi, manualKd
      );
      return {
        controlMode: 'PCM',
        singleLoop: null,
        dualLoop: pcmResult.controller,
        bodeData: pcmResult.bodeData,
        transferFunctionDetails: pcmResult.transferFunctionDetails
      };

    case 'ACM':
      // 平均电流模式控制（双环）
      if (!acm || !acm.enable) {
        const fallback = calculateBuckController(params, compensatorType, manualKp, manualKi, manualKd);
        return {
          controlMode: 'ACM',
          singleLoop: fallback.controller,
          dualLoop: null,
          bodeData: fallback.bodeData,
          transferFunctionDetails: fallback.transferFunctionDetails
        };
      }
      const acmResult = calculateACMController(
        params, acm, compensatorType,
        innerManualKp, innerManualKi, innerManualKd,
        manualKp, manualKi, manualKd
      );
      return {
        controlMode: 'ACM',
        singleLoop: null,
        dualLoop: acmResult.controller,
        bodeData: acmResult.bodeData,
        transferFunctionDetails: acmResult.transferFunctionDetails
      };

    default:
      const defaultResult = calculateBuckController(params, compensatorType, manualKp, manualKi, manualKd);
      return {
        controlMode: 'VCM',
        singleLoop: defaultResult.controller,
        dualLoop: null,
        bodeData: defaultResult.bodeData,
        transferFunctionDetails: defaultResult.transferFunctionDetails
      };
  }
}
