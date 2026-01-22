import { useRef, useEffect } from 'react';
import { BodeData } from '../lib/topologies/buck';

interface Props {
  data: BodeData;
}

export function NyquistPlot({ data }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !data.nyquistReal || !data.nyquistImag) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const padding = 20;
    const cx = w / 2;
    const cy = h / 2;
    const scale = (Math.min(w, h) / 2 - padding) / 2; // Assume max mag is around 2

    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.fillRect(0, 0, w, h);

    // Axes
    ctx.strokeStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
    ctx.stroke();

    // Unit circle
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.arc(cx, cy, scale, 0, 2 * Math.PI);
    ctx.stroke();

    // Critical point (-1, 0)
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx - scale, cy, 4, 0, 2 * Math.PI);
    ctx.fill();

    // Data
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < data.nyquistReal.length; i++) {
      const px = cx + data.nyquistReal[i] * scale;
      const py = cy - data.nyquistImag[i] * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

  }, [data]);

  return (
    <div className="space-y-2">
      <h3 className="text-sm text-slate-400">奈奎斯特图 (Nyquist Plot)</h3>
      <canvas ref={canvasRef} className="w-full h-64 rounded-xl border border-slate-700" />
    </div>
  );
}

export function StepResponsePlot({ data }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !data.stepTime || !data.stepResponse) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const padding = { top: 20, right: 20, bottom: 30, left: 40 };

    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.fillRect(0, 0, w, h);

    const tMax = data.stepTime[data.stepTime.length - 1];
    const yMax = Math.max(...data.stepResponse) * 1.2;
    const yMin = 0;

    const toX = (t: number) => padding.left + (t / tMax) * (w - padding.left - padding.right);
    const toY = (v: number) => padding.top + ((yMax - v) / (yMax - yMin)) * (h - padding.top - padding.bottom);

    // Grid
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 5; i++) {
      const y = yMin + (yMax - yMin) * i / 5;
      const py = toY(y);
      ctx.beginPath(); ctx.moveTo(padding.left, py); ctx.lineTo(w - padding.right, py); ctx.stroke();
    }

    // Data
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < data.stepTime.length; i++) {
      const px = toX(data.stepTime[i]);
      const py = toY(data.stepResponse[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText('时间 (ms)', w - padding.right - 40, h - 5);
    ctx.fillText('电压 (V)', 5, 15);

  }, [data]);

  return (
    <div className="space-y-2">
      <h3 className="text-sm text-slate-400">阶跃响应 (Step Response)</h3>
      <canvas ref={canvasRef} className="w-full h-64 rounded-xl border border-slate-700" />
    </div>
  );
}

export function SensitivityPlot({ data }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !data.sensitivityMag) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const padding = { top: 20, right: 20, bottom: 30, left: 40 };

    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.fillRect(0, 0, w, h);

    const xMin = Math.log10(data.frequency[0]);
    const xMax = Math.log10(data.frequency[data.frequency.length - 1]);
    const yMax = 20;
    const yMin = -60;

    const toX = (f: number) => padding.left + ((Math.log10(f) - xMin) / (xMax - xMin)) * (w - padding.left - padding.right);
    const toY = (v: number) => padding.top + ((yMax - v) / (yMax - yMin)) * (h - padding.top - padding.bottom);

    // Data
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < data.frequency.length; i++) {
      const px = toX(data.frequency[i]);
      const py = toY(data.sensitivityMag[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

  }, [data]);

  return (
    <div className="space-y-2">
      <h3 className="text-sm text-slate-400">灵敏度函数 (Sensitivity Magnitude) [dB]</h3>
      <canvas ref={canvasRef} className="w-full h-64 rounded-xl border border-slate-700" />
    </div>
  );
}
