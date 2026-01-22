import { useRef, useEffect, useState, useCallback } from 'react';
import { BodeData, exportBodeDataCSV } from '../lib/topologies/buck';
import { Download } from 'lucide-react';

interface Props {
  data: BodeData;
  stability: {
    phaseMargin: number;
    gainMargin: number;
    crossoverFreq: number;
    isStable: boolean;
  };
}

interface ChartState {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

interface HoverInfo {
  x: number;
  y: number;
  freq: number;
  mag: number;
  phase: number;
}

function drawChart(
  canvas: HTMLCanvasElement,
  data: { x: number[]; y: number[] },
  options: {
    color: string;
    yMin: number;
    yMax: number;
    refLine?: number;
    refLineColor?: string;
    crossoverFreq?: number;
    hoverX?: number;
  }
): { toX: (f: number) => number; toY: (v: number) => number; fromX: (px: number) => number; padding: { left: number; right: number; top: number; bottom: number } } | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const width = rect.width;
  const height = rect.height;
  const padding = { top: 20, right: 20, bottom: 30, left: 50 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
  ctx.fillRect(0, 0, width, height);

  const xMin = Math.log10(Math.max(data.x[0], 1));
  const xMax = Math.log10(data.x[data.x.length - 1]);
  const yMin = options.yMin;
  const yMax = options.yMax;

  const toX = (f: number) => padding.left + ((Math.log10(f) - xMin) / (xMax - xMin)) * chartW;
  const toY = (v: number) => padding.top + ((yMax - v) / (yMax - yMin)) * chartH;
  const fromX = (px: number) => Math.pow(10, xMin + ((px - padding.left) / chartW) * (xMax - xMin));

  // Grid
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.5;
  ctx.setLineDash([3, 3]);

  for (let y = yMin; y <= yMax; y += (yMax - yMin) / 5) {
    const py = toY(y);
    ctx.beginPath();
    ctx.moveTo(padding.left, py);
    ctx.lineTo(width - padding.right, py);
    ctx.stroke();
  }

  for (let exp = Math.ceil(xMin); exp <= xMax; exp++) {
    const px = toX(Math.pow(10, exp));
    ctx.beginPath();
    ctx.moveTo(px, padding.top);
    ctx.lineTo(px, height - padding.bottom);
    ctx.stroke();
  }

  ctx.setLineDash([]);

  // Reference line
  if (options.refLine !== undefined) {
    ctx.strokeStyle = options.refLineColor || '#22c55e';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    const refY = toY(options.refLine);
    ctx.beginPath();
    ctx.moveTo(padding.left, refY);
    ctx.lineTo(width - padding.right, refY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Crossover frequency line
  if (options.crossoverFreq && options.crossoverFreq > 0) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    const fcX = toX(options.crossoverFreq);
    ctx.beginPath();
    ctx.moveTo(fcX, padding.top);
    ctx.lineTo(fcX, height - padding.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Data line
  ctx.strokeStyle = options.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < data.x.length; i++) {
    const px = toX(data.x[i]);
    const py = Math.max(padding.top, Math.min(height - padding.bottom, toY(data.y[i])));
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Hover line
  if (options.hoverX !== undefined && options.hoverX > 0) {
    const hx = toX(options.hoverX);
    if (hx >= padding.left && hx <= width - padding.right) {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(hx, padding.top);
      ctx.lineTo(hx, height - padding.bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      // Find closest point
      let closest = 0;
      let minDist = Infinity;
      for (let i = 0; i < data.x.length; i++) {
        const d = Math.abs(Math.log10(data.x[i]) - Math.log10(options.hoverX));
        if (d < minDist) { minDist = d; closest = i; }
      }
      const pointY = toY(data.y[closest]);
      ctx.fillStyle = options.color;
      ctx.beginPath();
      ctx.arc(hx, pointY, 5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  // Axes labels
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'center';

  for (let exp = Math.ceil(xMin); exp <= xMax; exp++) {
    const px = toX(Math.pow(10, exp));
    let label = '';
    if (exp >= 6) label = `${Math.pow(10, exp - 6)}M`;
    else if (exp >= 3) label = `${Math.pow(10, exp - 3)}k`;
    else label = `${Math.pow(10, exp)}`;
    ctx.fillText(label, px, height - 10);
  }

  ctx.textAlign = 'right';
  for (let y = yMin; y <= yMax; y += (yMax - yMin) / 5) {
    const py = toY(y);
    ctx.fillText(y.toFixed(0), padding.left - 5, py + 3);
  }

  return { toX, toY, fromX, padding };
}

export function BodePlot({ data, stability }: Props) {
  const magCanvasRef = useRef<HTMLCanvasElement>(null);
  const phaseCanvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverFreq, setHoverFreq] = useState<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const chartFuncsRef = useRef<{ fromX: (px: number) => number; padding: { left: number; right: number } } | null>(null);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    
    if (chartFuncsRef.current && x >= chartFuncsRef.current.padding.left && x <= rect.width - chartFuncsRef.current.padding.right) {
      const freq = chartFuncsRef.current.fromX(x);
      setHoverFreq(freq);
      
      // Find closest data point
      let closest = 0;
      let minDist = Infinity;
      for (let i = 0; i < data.frequency.length; i++) {
        const d = Math.abs(Math.log10(data.frequency[i]) - Math.log10(freq));
        if (d < minDist) { minDist = d; closest = i; }
      }
      
      setHoverInfo({
        x: e.clientX,
        y: e.clientY,
        freq: data.frequency[closest],
        mag: data.magnitude[closest],
        phase: data.phase[closest],
      });
    }
  }, [data]);

  const handleMouseLeave = useCallback(() => {
    setHoverFreq(null);
    setHoverInfo(null);
  }, []);

  const handleExport = useCallback(() => {
    const csv = exportBodeDataCSV(data);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bode_data.csv';
    a.click();
    URL.revokeObjectURL(url);
  }, [data]);

  useEffect(() => {
    const drawAll = () => {
      if (magCanvasRef.current) {
        const result = drawChart(magCanvasRef.current, { x: data.frequency, y: data.magnitude }, {
          color: '#3b82f6',
          yMin: -60,
          yMax: 60,
          refLine: 0,
          refLineColor: '#22c55e',
          crossoverFreq: stability.crossoverFreq,
          hoverX: hoverFreq ?? undefined,
        });
        if (result) chartFuncsRef.current = result;
      }
      if (phaseCanvasRef.current) {
        drawChart(phaseCanvasRef.current, { x: data.frequency, y: data.phase }, {
          color: '#a855f7',
          yMin: -270,
          yMax: 90,
          refLine: -180,
          refLineColor: '#ef4444',
          crossoverFreq: stability.crossoverFreq,
          hoverX: hoverFreq ?? undefined,
        });
      }
    };

    drawAll();
    window.addEventListener('resize', drawAll);
    return () => window.removeEventListener('resize', drawAll);
  }, [data, stability, hoverFreq]);

  const formatFreq = (f: number) => {
    if (f >= 1e6) return `${(f / 1e6).toFixed(2)} MHz`;
    if (f >= 1e3) return `${(f / 1e3).toFixed(2)} kHz`;
    return `${f.toFixed(1)} Hz`;
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex justify-end gap-2">
        <button
          onClick={handleExport}
          className="flex items-center gap-1 px-3 py-1.5 text-xs bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors"
        >
          <Download className="w-3 h-3" />
          导出CSV
        </button>
      </div>

      {/* Hover tooltip */}
      {hoverInfo && (
        <div 
          className="fixed z-50 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-xs shadow-lg pointer-events-none"
          style={{ left: hoverInfo.x + 10, top: hoverInfo.y - 60 }}
        >
          <div className="text-slate-400">频率: <span className="text-white">{formatFreq(hoverInfo.freq)}</span></div>
          <div className="text-blue-400">幅值: <span className="text-white">{hoverInfo.mag.toFixed(2)} dB</span></div>
          <div className="text-purple-400">相位: <span className="text-white">{hoverInfo.phase.toFixed(2)}°</span></div>
        </div>
      )}

      <div>
        <h3 className="text-sm text-slate-400 mb-2">幅频特性 (Magnitude) [dB]</h3>
        <canvas
          ref={magCanvasRef}
          className="w-full h-48 rounded-xl cursor-crosshair"
          style={{ display: 'block' }}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        />
      </div>
      <div>
        <h3 className="text-sm text-slate-400 mb-2">相频特性 (Phase) [°]</h3>
        <canvas
          ref={phaseCanvasRef}
          className="w-full h-48 rounded-xl cursor-crosshair"
          style={{ display: 'block' }}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        />
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-400 justify-center">
        <div className="flex items-center gap-1">
          <span className="w-4 h-0.5 bg-green-500"></span>
          <span>0 dB 参考线</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-4 h-0.5 bg-red-500"></span>
          <span>-180° 参考线</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-4 h-0.5 bg-amber-500"></span>
          <span>交叉频率 ({(stability?.crossoverFreq ?? 0) / 1000 > 0 ? `${((stability?.crossoverFreq ?? 0) / 1000).toFixed(1)} kHz` : 'N/A'})</span>
        </div>
      </div>
    </div>
  );
}
