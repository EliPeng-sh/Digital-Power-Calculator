// 设计方案管理组件 - 保存/加载设计方案

import { useState, useRef } from 'react';
import { useDesignStore } from '../stores/designStore';
import { Save, Upload, Download, FileJson, X, Check } from 'lucide-react';

interface DesignFile {
  version: string;
  name: string;
  timestamp: string;
  topology: string;
  phases: number;
  hardwareParams: object;
  softwareParams: object;
  compensatorType: string;
}

interface DesignManagerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DesignManager({ isOpen, onClose }: DesignManagerProps) {
  const [designName, setDesignName] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const store = useDesignStore();

  const handleExport = () => {
    const name = designName.trim() || `设计方案_${new Date().toLocaleDateString('zh-CN')}`;
    
    const designData: DesignFile = {
      version: '3.0',
      name,
      timestamp: new Date().toISOString(),
      topology: store.topology,
      phases: store.phases,
      hardwareParams: store.hardwareParams,
      softwareParams: store.softwareParams,
      compensatorType: store.compensatorType,
    };
    
    const blob = new Blob([JSON.stringify(designData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}.json`;
    a.click();
    URL.revokeObjectURL(url);
    
    setMessage({ type: 'success', text: '设计方案已导出！' });
    setTimeout(() => setMessage(null), 3000);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string) as DesignFile;
        
        if (!data.version || !data.hardwareParams || !data.softwareParams) {
          throw new Error('无效的设计文件格式');
        }
        
        store.setTopology(data.topology as any);
        store.setPhases(data.phases || 2);
        store.setHardwareParams(data.hardwareParams as any);
        store.setSoftwareParams(data.softwareParams as any);
        store.setCompensatorType(data.compensatorType as any);
        store.resetController();
        
        setMessage({ type: 'success', text: `已加载设计方案: ${data.name}` });
        onClose();
      } catch (err) {
        setMessage({ type: 'error', text: '文件解析失败，请检查文件格式' });
      }
    };
    reader.readAsText(file);
    
    // 重置input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  if (!isOpen) return message ? (
    <div className={`fixed top-20 right-4 z-50 px-4 py-3 rounded-lg flex items-center gap-2 ${message.type === 'success' ? 'bg-green-500' : 'bg-red-500'}`}>
      {message.type === 'success' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
      {message.text}
    </div>
  ) : null;

  return (
    <>
      {/* 消息提示 */}
      {message && (
        <div className={`fixed top-20 right-4 z-50 px-4 py-3 rounded-lg flex items-center gap-2 ${
          message.type === 'success' ? 'bg-green-500' : 'bg-red-500'
        }`}>
          {message.type === 'success' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      {/* 模态框 */}
      {
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-slate-700">
              <h2 className="text-lg font-semibold">设计方案管理</h2>
              <button onClick={onClose} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-4 space-y-4">
              {/* 保存方案 */}
              <div className="p-4 bg-slate-700/50 rounded-xl">
                <h3 className="font-medium mb-3 flex items-center gap-2">
                  <Save className="w-4 h-4 text-green-400" />
                  保存当前设计
                </h3>
                <input
                  type="text"
                  placeholder="输入方案名称（可选）"
                  value={designName}
                  onChange={(e) => setDesignName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-600 rounded-lg border border-slate-500 mb-3 text-sm"
                />
                <button
                  onClick={handleExport}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-green-500 hover:bg-green-600 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  导出为JSON文件
                </button>
              </div>

              {/* 加载方案 */}
              <div className="p-4 bg-slate-700/50 rounded-xl">
                <h3 className="font-medium mb-3 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-blue-400" />
                  加载设计方案
                </h3>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleImport}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-500 hover:bg-blue-600 rounded-lg transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  选择JSON文件导入
                </button>
              </div>

              {/* 提示 */}
              <p className="text-xs text-slate-400 text-center">
                设计方案包含所有参数配置，可在不同设备间共享
              </p>
            </div>
          </div>
        </div>
      }
    </>
  );
}
