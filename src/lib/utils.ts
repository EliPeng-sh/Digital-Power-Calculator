import { clsx, ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// 单位定义接口
export interface Unit {
  value: number;
  label: string;
}

// 电容单位
export const CAPACITANCE_UNITS: Unit[] = [
  { value: 1e-12, label: 'pF' },
  { value: 1e-9, label: 'nF' },
  { value: 1e-6, label: 'μF' },
  { value: 1e-3, label: 'mF' },
  { value: 1, label: 'F' },
];

// 电感单位
export const INDUCTANCE_UNITS: Unit[] = [
  { value: 1e-9, label: 'nH' },
  { value: 1e-6, label: 'μH' },
  { value: 1e-3, label: 'mH' },
  { value: 1, label: 'H' },
];

// 电阻单位
export const RESISTANCE_UNITS: Unit[] = [
  { value: 1e-3, label: 'mΩ' },
  { value: 1, label: 'Ω' },
  { value: 1e3, label: 'kΩ' },
  { value: 1e6, label: 'MΩ' },
];

// 电压单位
export const VOLTAGE_UNITS: Unit[] = [
  { value: 1e-3, label: 'mV' },
  { value: 1, label: 'V' },
  { value: 1e3, label: 'kV' },
];

// 电流单位
export const CURRENT_UNITS: Unit[] = [
  { value: 1e-3, label: 'mA' },
  { value: 1, label: 'A' },
  { value: 1e3, label: 'kA' },
];

// 频率单位
export const FREQUENCY_UNITS: Unit[] = [
  { value: 1, label: 'Hz' },
  { value: 1e3, label: 'kHz' },
  { value: 1e6, label: 'MHz' },
];

// 单位转换函数
export function convertToStandard(value: number, unitFactor: number): number {
  return value * unitFactor;
}

export function convertFromStandard(value: number, unitFactor: number): number {
  return value / unitFactor;
}

// 智能选择默认单位（基于值的大小）
export function selectDefaultUnit(value: number, units: Unit[]): Unit {
  const absValue = Math.abs(value);

  // 如果值为0，返回中间单位
  if (absValue === 0) {
    return units[Math.floor(units.length / 2)];
  }

  // 找到最合适的单位（使显示值在1-1000范围）
  for (let i = units.length - 1; i >= 0; i--) {
    const displayValue = absValue / units[i].value;
    if (displayValue >= 1 && displayValue < 1000) {
      return units[i];
    }
  }

  // 如果值太小，返回最小单位
  return units[0];
}
