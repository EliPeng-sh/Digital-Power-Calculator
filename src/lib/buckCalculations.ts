// Buck电源设计核心计算模块 - 增强版

export interface BuckParams {
  Vin: number;      // 输入电压 (V)
  Vout: number;     // 输出电压 (V)
  Iout: number;     // 输出电流 (A)
  fsw: number;      // 开关频率 (Hz)
  deltaIL: number;  // 电感电流纹波比 (0-1)
  deltaVout: number;// 输出电压纹波 (V)
  ESR: number;      // 电容ESR (Ω)
}

export interface DigitalControlParams {
  adcBits: number;      // ADC位数
  pwmBits: number;      // PWM位数
  computeDelay: number; // 计算延迟周期数
  adcFilterFreq: number;// ADC滤波器截止频率 (Hz)
  enableDelay: boolean; // 是否启用延迟建模
}

export interface CalculationResult {
  D: number;        // 占空比
  L: number;        // 电感 (H)
  C: number;        // 电容 (F)
  IL_ripple: number;// 电感电流纹波 (A)
  Pout: number;     // 输出功率 (W)
  Pin: number;      // 输入功率 (W)
  efficiency: number;// 效率 (0-1)
  fc: number;       // 截止频率 (Hz)
  f0: number;       // 谐振频率 (Hz)
  Q: number;        // 品质因数
  // 数字控制参数
  Tsw: number;      // 开关周期 (s)
  Tdelay: number;   // 总延迟 (s)
  adcResolution: number; // ADC分辨率 (V)
  pwmResolution: number; // PWM分辨率
}

export type CompensatorType = 'PI' | 'TypeII' | 'TypeIII' | 'PID';

export interface ControllerParams {
  type: CompensatorType;
  Kp: number;
  Ki: number;
  Kd: number;
  // Type II/III零极点
  fz1: number;  // 零点1频率
  fz2: number;  // 零点2频率 (Type III)
  fp1: number;  // 极点1频率
  fp2: number;  // 极点2频率 (Type III)
  phaseMargin: number;
  gainMargin: number;
  crossoverFreq: number;
}

export interface BodeData {
  frequency: number[];
  magnitude: number[];
  phase: number[];
  // 各环节分解
  plantMag?: number[];
  plantPhase?: number[];
  controllerMag?: number[];
  controllerPhase?: number[];
  delayMag?: number[];
  delayPhase?: number[];
}

const defaultDigitalParams: DigitalControlParams = {
  adcBits: 12,
  pwmBits: 12,
  computeDelay: 1,
  adcFilterFreq: 0, // 0表示自动
  enableDelay: true,
};

// 基本计算
export function calculateBuck(params: BuckParams, digital: DigitalControlParams = defaultDigitalParams): CalculationResult {
  const { Vin, Vout, Iout, fsw, deltaIL, deltaVout, ESR } = params;
  
  const D = Vout / Vin;
  const IL_ripple = Iout * deltaIL;
  const L = IL_ripple > 0 ? (Vin - Vout) * D / (fsw * IL_ripple) : 0;
  const C = deltaVout > 0 ? IL_ripple / (8 * fsw * deltaVout) : 0;
  const Pout = Vout * Iout;
  const efficiency = 0.90;
  const Pin = Pout / efficiency;
  const R = Vout / Iout;
  const f0 = L > 0 && C > 0 ? 1 / (2 * Math.PI * Math.sqrt(L * C)) : 0;
  const fc = R > 0 && C > 0 ? 1 / (2 * Math.PI * R * C) : 0;
  const Q = L > 0 && C > 0 ? R * Math.sqrt(C / L) : 0;
  
  // 数字控制参数
  const Tsw = 1 / fsw;
  const Tdelay = digital.enableDelay ? Tsw * (0.5 + digital.computeDelay) : 0;
  const adcResolution = Vout / Math.pow(2, digital.adcBits);
  const pwmResolution = 1 / Math.pow(2, digital.pwmBits);
  
  return { D, L, C, IL_ripple, Pout, Pin, efficiency, fc, f0, Q, Tsw, Tdelay, adcResolution, pwmResolution };
}

// Type II/III补偿器计算
export function calculateController(
  params: BuckParams,
  result: CalculationResult,
  type: CompensatorType = 'TypeII',
  digital: DigitalControlParams = defaultDigitalParams
): ControllerParams {
  const { Vin, Vout, Iout, fsw, ESR } = params;
  const { L, C, f0, Tdelay } = result;
  
  const R = Vout / Iout;
  
  // 延迟限制的交叉频率
  const maxPhaselagDeg = 30;
  const fcDelayLimited = digital.enableDelay && Tdelay > 0 
    ? maxPhaselagDeg / (360 * Tdelay) 
    : fsw / 10;
  
  // 实际交叉频率
  const fcTarget = Math.min(fsw / 10, 0.5 * f0, fcDelayLimited);
  const fc = Math.max(fcTarget, fsw / 50);
  
  // ESR零点频率
  const fz_esr = ESR > 0 && C > 0 ? 1 / (2 * Math.PI * ESR * C) : fsw;
  
  let Kp: number, Ki: number, Kd: number;
  let fz1: number, fz2: number, fp1: number, fp2: number;
  
  const voltageRatio = Vin / Vout;
  
  switch (type) {
    case 'TypeIII': {
      // Type III补偿器：2个零点 + 2个极点
      Kp = voltageRatio > 5 ? 0.3 : 0.6;
      Ki = 2 * Math.PI * (fsw / 20) * Kp * 0.4;
      Kd = Kp / (2 * Math.PI * fc * 10);
      
      // 零点放在LC谐振频率附近
      fz1 = f0 * 0.8;
      fz2 = f0 * 1.2;
      // 极点放在高频
      fp1 = Math.min(fz_esr, fsw / 2);
      fp2 = fsw / 2;
      break;
    }
    case 'TypeII': {
      // Type II补偿器：1个零点 + 1个极点
      Kp = voltageRatio > 5 ? 0.3 : 0.6;
      Ki = 2 * Math.PI * (fsw / 20) * Kp * 0.4;
      Kd = 0;
      
      fz1 = f0;
      fz2 = 0;
      fp1 = Math.min(fz_esr, fsw / 2);
      fp2 = 0;
      break;
    }
    case 'PID': {
      Kp = (2 * Math.PI * fc * L * C) / Vin;
      Ki = Kp * (2 * Math.PI * f0) / 5;
      Kd = Kp / (2 * Math.PI * fc * 10);
      fz1 = f0;
      fz2 = 0;
      fp1 = fc * 10;
      fp2 = 0;
      break;
    }
    default: { // PI
      Kp = (2 * Math.PI * fc * L * C) / Vin;
      Ki = Kp * (2 * Math.PI * f0) / 5;
      Kd = 0;
      fz1 = f0;
      fz2 = 0;
      fp1 = 0;
      fp2 = 0;
    }
  }
  
  return {
    type,
    Kp: isFinite(Kp) ? Kp : 0.1,
    Ki: isFinite(Ki) ? Ki : 10,
    Kd: isFinite(Kd) ? Kd : 0,
    fz1, fz2, fp1, fp2,
    phaseMargin: 60,
    gainMargin: 10,
    crossoverFreq: fc
  };
}

// 复数运算辅助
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

// 生成波德图数据（增强版）
export function generateBodeData(
  params: BuckParams,
  result: CalculationResult,
  controller: ControllerParams,
  digital: DigitalControlParams = defaultDigitalParams
): BodeData {
  const { Vin, Vout, Iout, ESR, fsw } = params;
  const { L, C, Tdelay } = result;
  const { type, Kp, Ki, Kd, fz1, fz2, fp1, fp2 } = controller;
  
  const R = Vout / Iout;
  const frequency: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];
  const plantMag: number[] = [];
  const plantPhase: number[] = [];
  const controllerMag: number[] = [];
  const controllerPhase: number[] = [];
  const delayMag: number[] = [];
  const delayPhase: number[] = [];
  
  const fMin = 1;
  const fMax = fsw;
  const points = 300;
  
  for (let i = 0; i < points; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / (points - 1));
    frequency.push(f);
    const w = 2 * Math.PI * f;
    const s: Complex = { re: 0, im: w };
    
    // 功率级: Gvd(s) = Vin * (1 + s*ESR*C) / (L*C*s² + (L/R + ESR*C)*s + 1)
    const plantNum: Complex = { re: Vin, im: Vin * w * ESR * C };
    const plantDen: Complex = { re: 1 - w * w * L * C, im: w * (L / R + ESR * C) };
    const Gvd = cDiv(plantNum, plantDen);
    plantMag.push(20 * Math.log10(cMag(Gvd)));
    plantPhase.push(cPhase(Gvd) * 180 / Math.PI);
    
    // 控制器
    let Gc: Complex;
    if (type === 'TypeIII' && fz1 > 0 && fz2 > 0 && fp1 > 0 && fp2 > 0) {
      // Type III: K * (1 + s/wz1)(1 + s/wz2) / [s * (1 + s/wp1)(1 + s/wp2)]
      const wz1 = 2 * Math.PI * fz1, wz2 = 2 * Math.PI * fz2;
      const wp1 = 2 * Math.PI * fp1, wp2 = 2 * Math.PI * fp2;
      const num1: Complex = { re: 1, im: w / wz1 };
      const num2: Complex = { re: 1, im: w / wz2 };
      const den1: Complex = { re: 1, im: w / wp1 };
      const den2: Complex = { re: 1, im: w / wp2 };
      const numC = cMul(num1, num2);
      const denC = cMul(cMul(s, den1), den2);
      Gc = cDiv({ re: Kp * numC.re, im: Kp * numC.im }, denC);
    } else if (type === 'TypeII' && fz1 > 0 && fp1 > 0) {
      // Type II: K * (1 + s/wz) / [s * (1 + s/wp)]
      const wz = 2 * Math.PI * fz1, wp = 2 * Math.PI * fp1;
      const numC: Complex = { re: 1, im: w / wz };
      const denC = cMul(s, { re: 1, im: w / wp });
      Gc = cDiv({ re: Kp * numC.re, im: Kp * numC.im }, denC);
    } else {
      // PI: (Kp*s + Ki) / s
      const numC: Complex = { re: Ki, im: Kp * w };
      Gc = cDiv(numC, s);
    }
    controllerMag.push(20 * Math.log10(cMag(Gc)));
    controllerPhase.push(cPhase(Gc) * 180 / Math.PI);
    
    // 延迟 (Padé二阶近似)
    let Hdelay: Complex = { re: 1, im: 0 };
    if (digital.enableDelay && Tdelay > 0) {
      const T2_12 = Tdelay * Tdelay / 12;
      const T_2 = Tdelay / 2;
      const delayNum: Complex = { re: 1 - T2_12 * w * w, im: -T_2 * w };
      const delayDen: Complex = { re: 1 - T2_12 * w * w, im: T_2 * w };
      Hdelay = cDiv(delayNum, delayDen);
    }
    delayMag.push(20 * Math.log10(cMag(Hdelay)));
    delayPhase.push(cPhase(Hdelay) * 180 / Math.PI);
    
    // 开环传递函数
    const total = cMul(cMul(Gvd, Gc), Hdelay);
    magnitude.push(20 * Math.log10(cMag(total)));
    phase.push(cPhase(total) * 180 / Math.PI);
  }
  
  return { frequency, magnitude, phase, plantMag, plantPhase, controllerMag, controllerPhase, delayMag, delayPhase };
}

// 稳定性分析
export function analyzeStability(bodeData: BodeData): {
  phaseMargin: number;
  gainMargin: number;
  crossoverFreq: number;
  phaseMarginFreq: number;
  gainMarginFreq: number;
  isStable: boolean;
  bandwidth: number;
} {
  const { frequency, magnitude, phase } = bodeData;
  
  let crossoverFreq = 0;
  let phaseAtCrossover = -180;
  let phaseMarginFreq = 0;
  
  // 找增益交叉频率
  for (let i = 0; i < magnitude.length - 1; i++) {
    if (magnitude[i] >= 0 && magnitude[i + 1] < 0) {
      const ratio = -magnitude[i] / (magnitude[i + 1] - magnitude[i]);
      crossoverFreq = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      phaseAtCrossover = phase[i] + ratio * (phase[i + 1] - phase[i]);
      phaseMarginFreq = crossoverFreq;
      break;
    }
  }
  
  const phaseMargin = 180 + phaseAtCrossover;
  
  // 找相位交叉频率
  let gainMargin = 20;
  let gainMarginFreq = 0;
  for (let i = 0; i < phase.length - 1; i++) {
    const p1 = phase[i] % 360;
    const p2 = phase[i + 1] % 360;
    if ((p1 >= -180 && p2 < -180) || (p1 <= -180 && p2 > -180)) {
      const ratio = Math.abs((-180 - p1) / (p2 - p1));
      gainMarginFreq = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      const magAtPhaseCross = magnitude[i] + ratio * (magnitude[i + 1] - magnitude[i]);
      gainMargin = -magAtPhaseCross;
      break;
    }
  }
  
  // 带宽 (-3dB)
  let bandwidth = crossoverFreq;
  for (let i = 0; i < magnitude.length - 1; i++) {
    if (magnitude[i] >= -3 && magnitude[i + 1] < -3) {
      const ratio = (-3 - magnitude[i]) / (magnitude[i + 1] - magnitude[i]);
      bandwidth = frequency[i] + ratio * (frequency[i + 1] - frequency[i]);
      break;
    }
  }
  
  const isStable = phaseMargin > 45 && gainMargin > 6;
  
  return { phaseMargin, gainMargin, crossoverFreq, phaseMarginFreq, gainMarginFreq, isStable, bandwidth };
}

// 设计质量评分
export function calculateDesignScore(
  params: BuckParams,
  result: CalculationResult,
  stability: { phaseMargin: number; gainMargin: number; isStable: boolean }
): { score: number; suggestions: string[] } {
  let score = 100;
  const suggestions: string[] = [];
  
  if (result.D < 0.1 || result.D > 0.9) {
    score -= 20;
    suggestions.push('占空比不在理想范围(0.1-0.9)，考虑调整输入/输出电压比');
  }
  
  if (params.deltaIL < 0.2) {
    score -= 10;
    suggestions.push('电流纹波过小，电感可能偏大');
  } else if (params.deltaIL > 0.4) {
    score -= 10;
    suggestions.push('电流纹波过大，考虑增大电感');
  }
  
  if (!stability.isStable) {
    score -= 30;
    suggestions.push('系统不稳定！需要调整控制器参数');
  } else {
    if (stability.phaseMargin < 60) {
      score -= 10;
      suggestions.push('相位裕度偏低，建议>60°');
    }
    if (stability.gainMargin < 10) {
      score -= 10;
      suggestions.push('增益裕度偏低，建议>10dB');
    }
  }
  
  if (suggestions.length === 0) {
    suggestions.push('设计参数良好！');
  }
  
  return { score: Math.max(0, score), suggestions };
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

// 导出波德图数据为CSV
export function exportBodeDataCSV(bodeData: BodeData): string {
  let csv = 'Frequency(Hz),Magnitude(dB),Phase(deg)\n';
  for (let i = 0; i < bodeData.frequency.length; i++) {
    csv += `${bodeData.frequency[i].toExponential(4)},${bodeData.magnitude[i].toFixed(2)},${bodeData.phase[i].toFixed(2)}\n`;
  }
  return csv;
}
