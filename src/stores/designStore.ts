// 全局设计状态管理

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { TopologyType, HardwareInputParams, SoftwareInputParams, CompensatorType, ControlMode, PCMParams, ACMParams, SCMParams, LLCHardwareInputParams, LLCSoftwareInputParams } from '../lib/topologies/types';

interface DesignState {
  // 拓扑选择
  topology: TopologyType;
  setTopology: (t: TopologyType) => void;

  // 多相参数
  phases: number;
  setPhases: (p: number) => void;

  // 硬件计算参数
  hardwareParams: HardwareInputParams;
  setHardwareParams: (params: Partial<HardwareInputParams>) => void;

  // 软件计算参数
  softwareParams: SoftwareInputParams;
  setSoftwareParams: (params: Partial<SoftwareInputParams>) => void;

  // 控制模式（VCM/PCM/ACM）
  controlMode: ControlMode;
  setControlMode: (mode: ControlMode) => void;

  // PCM参数
  pcmParams: PCMParams;
  setPcmParams: (params: Partial<PCMParams>) => void;

  // ACM参数
  acmParams: ACMParams;
  setAcmParams: (params: Partial<ACMParams>) => void;

  // SCM参数
  scmParams: SCMParams;
  setScmParams: (params: Partial<SCMParams>) => void;

  // 外环（电压环）控制器参数
  compensatorType: CompensatorType;
  setCompensatorType: (t: CompensatorType) => void;
  manualKp: number | null;
  setManualKp: (v: number | null) => void;
  manualKi: number | null;
  setManualKi: (v: number | null) => void;
  manualKd: number | null;
  setManualKd: (v: number | null) => void;

  // 内环（电流环）控制器参数 - 用于PCM/ACM模式
  innerManualKp: number | null;
  setInnerManualKp: (v: number | null) => void;
  innerManualKi: number | null;
  setInnerManualKi: (v: number | null) => void;
  innerManualKd: number | null;
  setInnerManualKd: (v: number | null) => void;

  // LLC硬件参数
  llcHardwareParams: LLCHardwareInputParams;
  setLlcHardwareParams: (params: Partial<LLCHardwareInputParams>) => void;

  // LLC软件参数
  llcSoftwareParams: LLCSoftwareInputParams;
  setLlcSoftwareParams: (params: Partial<LLCSoftwareInputParams>) => void;

  // 重置
  resetController: () => void;
  resetAll: () => void;
}

const defaultHardwareParams: HardwareInputParams = {
  Vin: 12,
  Vout: 5,
  Iout: 2,
  fsw: 100000,
  deltaIL_percent: 30,
  deltaVout_percent: 1,
  phases: 2,
};

const defaultSoftwareParams: SoftwareInputParams = {
  Vin: 12,
  Vout: 5,
  Iout: 2,
  fsw: 100000,
  L: 10e-6,
  C: 100e-6,
  ESR: 0.01,
  R_DCR: 0.01,
  phases: 1,
  adcBits: 12,
  pwmBits: 12,
  computeDelay: 1,
  enableDelay: true,
  delayModel: 'basic',
  pwmUpdateDelay: 1,
  deadtime: 100e-9,
};

// 默认PCM参数
const defaultPCMParams: PCMParams = {
  enable: false,
  R_sense: 0.05,
  V_ref: 1.0,
  R_i: 0,
  slopeCompensation: 10000,
  currentLoopBw: 10000,
};

// 默认ACM参数
const defaultACMParams: ACMParams = {
  enable: false,
  R_sense: 0.05,
  V_ref: 1.0,
  currentLoopBw: 10000,
};

// 默认SCM参数
const defaultSCMParams: SCMParams = {
  enable: false,
  R_sense: 0.05,
  V_ref: 1.0,
  currentLoopBw: 10000,
};

// 默认LLC硬件参数
const defaultLLCHardwareParams: LLCHardwareInputParams = {
  Vin_min: 350,
  Vin_nom: 390,
  Vin_max: 420,
  Vout: 12,
  Iout: 10,
  fsw_min: 80000,
  fsw_nom: 100000,
  fsw_max: 120000,
  efficiency: 0.92,
  Vf_rect: 0.7,
  Vf_mos: 0.1,
};

// 默认LLC软件参数
const defaultLLCSoftwareParams: LLCSoftwareInputParams = {
  Vin_min: 350,
  Vin_nom: 390,
  Vin_max: 420,
  Vout: 12,
  Iout: 10,
  fsw_min: 80000,
  fsw_nom: 100000,
  fsw_max: 120000,
  Lr: 10e-6,
  Lm: 50e-6,
  Cr: 47e-9,
  efficiency: 0.92,
  Vf_rect: 0.7,
  adcBits: 12,
  pwmBits: 12,
  computeDelay: 1,
  enableDelay: true,
  delayModel: 'basic',
  pwmUpdateDelay: 1,
  deadtime: 100e-9,
};

export const useDesignStore = create<DesignState>()(
  persist(
    (set) => ({
      topology: 'buck-single',
      setTopology: (topology) => set({ topology }),

      phases: 2,
      setPhases: (phases) => set({ phases }),

      hardwareParams: defaultHardwareParams,
      setHardwareParams: (params) => set((state) => ({
        hardwareParams: { ...state.hardwareParams, ...params }
      })),

      softwareParams: defaultSoftwareParams,
      setSoftwareParams: (params) => set((state) => ({
        softwareParams: { ...state.softwareParams, ...params }
      })),

      controlMode: 'VCM',
      setControlMode: (controlMode) => set({ controlMode }),

      pcmParams: defaultPCMParams,
      setPcmParams: (params) => set((state) => ({
        pcmParams: { ...state.pcmParams, ...params }
      })),

      acmParams: defaultACMParams,
      setAcmParams: (params) => set((state) => ({
        acmParams: { ...state.acmParams, ...params }
      })),

      scmParams: defaultSCMParams,
      setScmParams: (params) => set((state) => ({
        scmParams: { ...state.scmParams, ...params }
      })),

      compensatorType: 'TypeII',
      setCompensatorType: (compensatorType) => set({ compensatorType, manualKp: null, manualKi: null }),

      manualKp: null,
      setManualKp: (manualKp) => set((state) => {
        console.log('🔄 [store] setManualKp:', { 旧值: state.manualKp, 新值: manualKp });
        return { manualKp };
      }),

      manualKi: null,
      setManualKi: (manualKi) => set((state) => {
        console.log('🔄 [store] setManualKi:', { 旧值: state.manualKi, 新值: manualKi });
        return { manualKi };
      }),

      manualKd: null,
      setManualKd: (manualKd) => set((state) => {
        console.log('🔄 [store] setManualKd:', { 旧值: state.manualKd, 新值: manualKd });
        return { manualKd };
      }),

      // 内环（电流环）手动参数初始化
      innerManualKp: null,
      setInnerManualKp: (innerManualKp) => set((state) => {
        console.log('🔄 [store] setInnerManualKp:', { 旧值: state.innerManualKp, 新值: innerManualKp });
        return { innerManualKp };
      }),

      innerManualKi: null,
      setInnerManualKi: (innerManualKi) => set((state) => {
        console.log('🔄 [store] setInnerManualKi:', { 旧值: state.innerManualKi, 新值: innerManualKi });
        return { innerManualKi };
      }),

      innerManualKd: null,
      setInnerManualKd: (innerManualKd) => set((state) => {
        console.log('🔄 [store] setInnerManualKd:', { 旧值: state.innerManualKd, 新值: innerManualKd });
        return { innerManualKd };
      }),

      // LLC硬件参数
      llcHardwareParams: defaultLLCHardwareParams,
      setLlcHardwareParams: (params) => set((state) => ({
        llcHardwareParams: { ...state.llcHardwareParams, ...params }
      })),

      // LLC软件参数
      llcSoftwareParams: defaultLLCSoftwareParams,
      setLlcSoftwareParams: (params) => set((state) => ({
        llcSoftwareParams: { ...state.llcSoftwareParams, ...params }
      })),

      resetController: () => set({ manualKp: null, manualKi: null, manualKd: null, innerManualKp: null, innerManualKi: null, innerManualKd: null }),

      resetAll: () => set({
        topology: 'buck-single',
        phases: 2,
        hardwareParams: defaultHardwareParams,
        softwareParams: defaultSoftwareParams,
        controlMode: 'VCM',
        pcmParams: defaultPCMParams,
        acmParams: defaultACMParams,
        scmParams: defaultSCMParams,
        compensatorType: 'TypeII',
        manualKp: null,
        manualKi: null,
        manualKd: null,
        innerManualKp: null,
        innerManualKi: null,
        innerManualKd: null,
        llcHardwareParams: defaultLLCHardwareParams,
        llcSoftwareParams: defaultLLCSoftwareParams,
      }),
    }),
    {
      name: 'buck-design-storage',
    }
  )
);
