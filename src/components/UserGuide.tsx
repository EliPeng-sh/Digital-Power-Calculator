// 新用户引导组件

import { useState, useEffect } from 'react';
import { X, ChevronRight, ChevronLeft, Cpu, Activity, Zap, CheckCircle } from 'lucide-react';

const GUIDE_KEY = 'power-design-guide-shown';

interface GuideStep {
  title: string;
  content: string;
  icon: React.ReactNode;
}

const steps: GuideStep[] = [
  {
    title: '欢迎使用电源设计工具',
    content: '本工具帮助您完成Buck电源转换器的硬件设计和软件控制参数计算。支持单相和多相同步Buck拓扑。',
    icon: <Zap className="w-12 h-12 text-blue-400" />,
  },
  {
    title: '第一步：硬件设计',
    content: '在"硬件计算"页面，输入您的设计规格（输入电压、输出电压、电流等），工具将自动计算推荐的电感、电容和MOSFET参数。',
    icon: <Cpu className="w-12 h-12 text-green-400" />,
  },
  {
    title: '第二步：软件控制',
    content: '在"软件计算"页面，根据实际选用的器件参数，计算控制器的Kp/Ki值。支持自动计算和手动微调，实时查看稳定性分析。',
    icon: <Activity className="w-12 h-12 text-purple-400" />,
  },
  {
    title: '工作流程建议',
    content: '推荐流程：\n1. 先在硬件页面完成器件选型\n2. 点击"前往软件计算"传递参数\n3. 调整控制器参数直到稳定\n4. 保存设计方案以便日后使用',
    icon: <CheckCircle className="w-12 h-12 text-yellow-400" />,
  },
];

interface UserGuideProps {
  isOpen: boolean;
  onClose: () => void;
}

export function UserGuide({ isOpen, onClose }: UserGuideProps) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (isOpen) setStep(0);
  }, [isOpen]);

  const handleClose = () => {
    onClose();
  };

  const handleNext = () => {
    if (step < steps.length - 1) {
      setStep(step + 1);
    } else {
      handleClose();
    }
  };

  const handlePrev = () => {
    if (step > 0) {
      setStep(step - 1);
    }
  };

  const handleSkip = () => {
    handleClose();
  };

  if (!isOpen) return null;

  const currentStep = steps[step];

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-lg shadow-2xl overflow-hidden">
        {/* 进度条 */}
        <div className="h-1 bg-slate-700">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-300"
            style={{ width: `${((step + 1) / steps.length) * 100}%` }}
          />
        </div>

        {/* 内容 */}
        <div className="p-8 text-center">
          <div className="mb-6 flex justify-center">
            {currentStep.icon}
          </div>
          <h2 className="text-xl font-bold mb-4">{currentStep.title}</h2>
          <p className="text-slate-300 whitespace-pre-line leading-relaxed">
            {currentStep.content}
          </p>
        </div>

        {/* 步骤指示器 */}
        <div className="flex justify-center gap-2 pb-4">
          {steps.map((_, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              className={`w-2 h-2 rounded-full transition-colors ${
                i === step ? 'bg-blue-400' : 'bg-slate-600'
              }`}
            />
          ))}
        </div>

        {/* 按钮 */}
        <div className="flex items-center justify-between p-4 border-t border-slate-700 bg-slate-800/50">
          <button
            onClick={handleSkip}
            className="text-sm text-slate-400 hover:text-white transition-colors"
          >
            跳过引导
          </button>
          
          <div className="flex gap-2">
            {step > 0 && (
              <button
                onClick={handlePrev}
                className="flex items-center gap-1 px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                上一步
              </button>
            )}
            <button
              onClick={handleNext}
              className="flex items-center gap-1 px-4 py-2 bg-blue-500 hover:bg-blue-600 rounded-lg transition-colors"
            >
              {step < steps.length - 1 ? (
                <>
                  下一步
                  <ChevronRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  开始使用
                  <CheckCircle className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// 帮助按钮 - 可以随时重新打开引导
export function HelpButton() {
  const handleShowGuide = () => {
    localStorage.removeItem(GUIDE_KEY);
    window.location.reload();
  };

  return (
    <button
      onClick={handleShowGuide}
      className="text-slate-400 hover:text-white transition-colors text-sm"
      title="查看使用引导"
    >
      帮助
    </button>
  );
}
