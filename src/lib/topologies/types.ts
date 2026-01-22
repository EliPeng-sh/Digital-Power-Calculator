// 拓扑类型定义

export type TopologyType = 'buck-single' | 'buck-multi' | 'boost' | 'buck-boost' | 'llc' | 'psfb' | 'acf';

export interface TopologyInfo {
  id: TopologyType;
  name: string;
  description: string;
  icon: string;
  available: boolean;
}

export const TOPOLOGIES: TopologyInfo[] = [
  { id: 'buck-single', name: 'Buck (单相同步)', description: '同步降压转换器', icon: '⚡', available: true },
  { id: 'buck-multi', name: 'Buck (多相同步)', description: '多相交错降压转换器', icon: '⚡⚡', available: true },
  { id: 'boost', name: 'Boost', description: '升压转换器', icon: '↗️', available: false },
  { id: 'buck-boost', name: 'Buck-Boost', description: '升降压转换器', icon: '↔️', available: false },
  { id: 'llc', name: 'LLC谐振', description: 'LLC谐振半桥转换器', icon: '〰️', available: false },
  { id: 'psfb', name: 'PSFB', description: '移相全桥转换器', icon: '▣', available: false },
  { id: 'acf', name: 'Active Clamp Forward', description: '有源钳位正激转换器', icon: '▶', available: false },
];

// 硬件计算输入参数
export interface HardwareInputParams {
  Vin: number;           // 输入电压 (V)
  Vout: number;          // 输出电压 (V)
  Iout: number;          // 输出电流 (A)
  fsw: number;           // 开关频率 (Hz)
  deltaIL_percent: number; // 电感电流纹波比 (%)
  deltaVout_percent: number; // 输出电压纹波比 (%)
  phases?: number;       // 相数 (多相时使用)
}

// 硬件计算输出结果
export interface HardwareOutputParams {
  D: number;             // 占空比
  L: number;             // 电感值 (H)
  L_recommended: number; // 推荐电感值 (H)
  C: number;             // 电容值 (F)
  C_recommended: number; // 推荐电容值 (F)
  IL_peak: number;       // 电感峰值电流 (A)
  IL_rms: number;        // 电感RMS电流 (A)
  Pout: number;          // 输出功率 (W)
  efficiency_est: number; // 效率估算
  // MOSFET选型建议
  mosfet_Vds_min: number;
  mosfet_Id_min: number;
  mosfet_Rdson_max: number;
  // 多相参数
  phases?: number;
  ripple_reduction?: number;
}

// 软件计算输入参数（器件已知）
export interface SoftwareInputParams {
  Vin: number;           // 输入电压 (V)
  Vout: number;          // 输出电压 (V)
  Iout: number;          // 输出电流 (A)
  fsw: number;           // 开关频率 (Hz)
  L: number;             // 电感值 (H)
  C: number;             // 电容值 (F)
  ESR: number;           // 电容ESR (Ω)
  R_DCR: number;         // 电感DCR (Ω)
  phases?: number;       // 相数
  // 数字控制参数
  adcBits: number;
  pwmBits: number;
  computeDelay: number;
  enableDelay: boolean;
  fc_override?: number;  // 可选：用户指定的交叉频率 (Hz)，如果提供则覆盖自动计算的值
  
  // 延迟模型选择
  delayModel: 'basic' | 'advanced';  // 延迟模型类型：basic（基础模型）或 advanced（进阶模型）
  
  // 进阶模型参数（仅在advanced模式下使用）
  pwmUpdateDelay?: number;  // PWM更新延迟周期数（0-2），默认1
  deadtime?: number;  // 死区时间（秒），默认100ns
}

// 控制器计算结果
export interface CalculationStep {
  label: string;
  formula: string;
  value: string;
  description?: string;
}

export interface ControllerResult {
  Kp: number;
  Ki: number;
  Kd: number;
  fz1: number;
  fz2: number;
  fp1: number;
  fp2: number;
  crossoverFreq: number;
  phaseMargin: number;
  gainMargin: number;
  bandwidth: number;
  isStable: boolean;
  steps?: CalculationStep[]; // 计算过程步骤
}

// 控制模式类型
export type ControlMode = 'VCM' | 'SCM' | 'PCM' | 'ACM';
export type CompensatorType = 'PI' | 'TypeII' | 'TypeIII' | 'PID';

// SCM（单环电流模式）参数
export interface SCMParams {
  enable: boolean;           // 是否启用
  R_sense: number;           // 电流采样电阻 (Ω)
  V_ref: number;             // 电流环参考电压 (V)
  currentLoopBw: number;     // 电流环带宽 (Hz)
}

// PCM（峰值电流模式）参数
export interface PCMParams {
  enable: boolean;           // 是否启用电流环
  R_sense: number;           // 电流采样电阻 (Ω)
  V_ref: number;             // 电流环参考电压 (V)
  R_i: number;               // 电流环增益电阻 (Ω)
  slopeCompensation: number; // 斜坡补偿系数 (A/s 或 V/s)
  currentLoopBw: number;     // 电流环带宽 (Hz)
}

// ACM（平均电流模式）参数
export interface ACMParams {
  enable: boolean;           // 是否启用电流环
  R_sense: number;           // 电流采样电阻 (Ω)
  V_ref: number;             // 电流环参考电压 (V)
  currentLoopBw: number;     // 电流环带宽 (Hz)
}

// 双环控制器结果
export interface DualLoopResult {
  // 外环（电压环）
  outerLoop: ControllerResult;
  // 内环（电流环）
  innerLoop: ControllerResult;
  // 开环（外环闭合后的电压环开环）
  openLoop: {
    magnitude: number[];
    phase: number[];
    crossoverFreq: number;
    phaseMargin: number;
    gainMargin: number;
    isStable: boolean;
  };
  // 闭环传递函数数据
  closedLoop: {
    outputImpedance: number[];
    audioSusceptibility: number[];
  };
}

// 扩展软件参数以支持双环
export interface DualLoopSoftwareParams extends SoftwareInputParams {
  controlMode: ControlMode;  // 控制模式
  pcm?: PCMParams;           // PCM参数（仅PCM模式使用）
  acm?: ACMParams;           // ACM参数（仅ACM模式使用）
}
