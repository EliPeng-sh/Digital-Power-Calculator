// 电源设计工具 v3.0 - 主应用

import { HashRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { useDesignStore } from './stores/designStore';
import { TOPOLOGIES, TopologyType } from './lib/topologies/types';
import { HardwarePage } from './pages/HardwarePage';
import { SoftwarePage } from './pages/SoftwarePage';
import { Zap, Cpu, Activity, ChevronDown, Save, HelpCircle } from 'lucide-react';
import { DesignManager } from './components/DesignManager';
import { UserGuide } from './components/UserGuide';
import { useState, useRef, useEffect } from 'react';

function TopologySelector() {
  const { topology, setTopology } = useDesignStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  
  const current = TOPOLOGIES.find((t) => t.id === topology);
  
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors"
      >
        <span className="text-sm font-medium">{current?.name || '选择拓扑'}</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      
      {open && (
        <div className="absolute top-full right-0 mt-2 w-64 bg-slate-800 border border-slate-700 rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="p-2 border-b border-slate-700">
            <p className="text-xs text-slate-400 px-2">选择电源拓扑</p>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {TOPOLOGIES.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  if (t.available) {
                    setTopology(t.id);
                    setOpen(false);
                  }
                }}
                disabled={!t.available}
                className={`w-full px-4 py-3 text-left flex items-center gap-3 transition-colors ${
                  t.available
                    ? topology === t.id
                      ? 'bg-blue-500/20 text-blue-400'
                      : 'hover:bg-slate-700 text-white'
                    : 'opacity-40 cursor-not-allowed text-slate-500'
                }`}
              >
                <span className="text-xl">{t.icon}</span>
                <div>
                  <p className="font-medium text-sm">{t.name}</p>
                  <p className="text-xs text-slate-400">{t.description}</p>
                </div>
                {!t.available && (
                  <span className="ml-auto text-xs bg-slate-700 px-2 py-0.5 rounded">即将推出</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Header({ onOpenDesigns, onOpenGuide }: { onOpenDesigns: () => void; onOpenGuide: () => void }) {
  const { topology } = useDesignStore();
  const isMultiphase = topology === 'buck-multi';
  
  return (
    <header className="bg-slate-800/80 border-b border-slate-700 backdrop-blur-md sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-cyan-400 rounded-xl flex items-center justify-center">
              <Zap className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
                电源设计工具
              </h1>
              <p className="text-xs text-slate-400">
                {isMultiphase ? 'Buck多相同步' : 'Buck单相同步'} | v3.0
              </p>
            </div>
          </div>
          
          {/* 导航 */}
          <nav className="flex items-center gap-1">
            <NavLink
              to="/hardware"
              className={({ isActive }) =>
                `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                    : 'text-slate-300 hover:bg-slate-700'
                }`
              }
            >
              <Cpu className="w-4 h-4" />
              硬件计算
            </NavLink>
            <NavLink
              to="/software"
              className={({ isActive }) =>
                `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                    : 'text-slate-300 hover:bg-slate-700'
                }`
              }
            >
              <Activity className="w-4 h-4" />
              软件计算
            </NavLink>
          </nav>
          
          {/* 工具栏 */}
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenDesigns}
              className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
              title="设计管理"
            >
              <Save className="w-4 h-4" />
              <span className="hidden sm:inline">设计</span>
            </button>
            <button
              onClick={onOpenGuide}
              className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
              title="使用指南"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">帮助</span>
            </button>
            <TopologySelector />
          </div>
        </div>
      </div>
    </header>
  );
}

function AppContent() {
  const [showDesigns, setShowDesigns] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
      <Header onOpenDesigns={() => setShowDesigns(true)} onOpenGuide={() => setShowGuide(true)} />
      
      <main className="max-w-7xl mx-auto px-4 py-6">
        <Routes>
          <Route path="/" element={<Navigate to="/hardware" replace />} />
          <Route path="/hardware" element={<HardwarePage />} />
          <Route path="/software" element={<SoftwarePage />} />
        </Routes>
      </main>
      
      <footer className="py-6 border-t border-slate-700 text-center text-slate-500 text-sm">
        <p>电源设计工具 v3.0 | 硬件设计 + 软件控制 | 支持多相Buck</p>
      </footer>
      
      {/* 模态框 */}
      <DesignManager isOpen={showDesigns} onClose={() => setShowDesigns(false)} />
      <UserGuide isOpen={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
}

function App() {
  return (
    <HashRouter>
      <AppContent />
    </HashRouter>
  );
}

export default App;
