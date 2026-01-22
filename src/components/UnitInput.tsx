// 带单位选择器的参数输入组件

import { useState, useEffect } from 'react';
import { Unit, selectDefaultUnit } from '../lib/utils';

interface UnitInputProps {
  label: string;
  value: number; // 标准单位值
  onChange: (value: number) => void;
  units: Unit[];
  min?: number;
  max?: number;
  step?: number;
  color?: 'blue' | 'green' | 'purple' | 'orange';
}

export function UnitInput({
  label,
  value,
  onChange,
  units,
  min = 0,
  max = Infinity,
  step,
  color = 'green'
}: UnitInputProps) {
  // 自动选择合适的单位（仅初始化时）
  const [selectedUnit, setSelectedUnit] = useState<Unit>(() => selectDefaultUnit(value, units));

  // 当用户通过滑块或输入框修改数值时，重新选择合适的单位
  // 但不覆盖用户手动选择的单位
  useEffect(() => {
    const newUnit = selectDefaultUnit(value, units);
    // 只有当用户当前选择的单位会导致显示值超出合理范围时，才自动切换
    const currentDisplayValue = value / selectedUnit.value;
    const newDisplayValue = value / newUnit.value;

    // 如果当前显示值太小（< 0.01）或太大（>= 10000），则自动切换单位
    if (currentDisplayValue < 0.01 || currentDisplayValue >= 10000) {
      if (newUnit.value !== selectedUnit.value) {
        setSelectedUnit(newUnit);
      }
    }
  }, [value, units]); // 移除了 selectedUnit.value 依赖，避免循环触发
  
  // 计算显示值（基于选定单位）
  const displayValue = value / selectedUnit.value;
  
  // 计算滑块范围（基于选定单位）
  const sliderMin = min / selectedUnit.value;
  const sliderMax = max / selectedUnit.value;
  const sliderStep = step ? step / selectedUnit.value : (sliderMax - sliderMin) / 1000;
  
  const handleSliderChange = (newDisplayValue: number) => {
    const newStandardValue = newDisplayValue * selectedUnit.value;
    onChange(newStandardValue);
  };
  
  const handleInputChange = (newDisplayValue: number) => {
    // 检查是否为有效数字
    if (isNaN(newDisplayValue) || !isFinite(newDisplayValue)) {
      return; // 忽略无效输入
    }
    const newStandardValue = newDisplayValue * selectedUnit.value;
    onChange(newStandardValue);
  };
  
  const handleUnitChange = (newUnitValue: number) => {
    const newUnit = units.find(u => u.value === newUnitValue);
    if (newUnit) {
      setSelectedUnit(newUnit);
    }
  };
  
  const colorClasses = {
    blue: 'text-blue-400 accent-blue-500',
    green: 'text-green-400 accent-green-500',
    purple: 'text-purple-400 accent-purple-500',
    orange: 'text-orange-400 accent-orange-500',
  };
  
  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <label className="text-xs text-slate-400">{label}</label>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-mono ${colorClasses[color].split(' ')[0]}`}>
            {displayValue.toFixed(2)}
          </span>
          <select
            value={selectedUnit.value}
            onChange={(e) => handleUnitChange(Number(e.target.value))}
            className="text-xs bg-slate-700 rounded px-2 py-0.5 border border-slate-600 text-slate-300"
          >
            {units.map((u) => (
              <option key={u.label} value={u.value}>{u.label}</option>
            ))}
          </select>
        </div>
      </div>
      
      <div className="flex gap-2">
        <input
          type="range"
          min={sliderMin}
          max={sliderMax}
          step={sliderStep}
          value={displayValue}
          onChange={(e) => handleSliderChange(parseFloat(e.target.value))}
          className={`flex-1 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer ${colorClasses[color].split(' ')[1]}`}
        />
        <input
          type="number"
          value={displayValue}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            if (!isNaN(val)) handleInputChange(val);
          }}
          step={sliderStep}
          className="w-28 px-3 py-2 text-sm bg-slate-700 rounded-lg border border-slate-600
                     text-white text-right focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20
                     transition-all outline-none placeholder-slate-500"
          placeholder="输入数值"
          onFocus={(e) => e.target.select()} // 获得焦点时自动选中文本
        />
      </div>
    </div>
  );
}
