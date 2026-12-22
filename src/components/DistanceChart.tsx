import React, { useEffect, useRef } from 'react';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Filler,
  Legend,
  Plugin,
  ChartConfiguration,
} from 'chart.js';
import { DistanceReading } from '../types/sensor';
import {
  PROXIMITY_META,
  VERY_CLOSE_THRESHOLD_CM,
  NEARBY_THRESHOLD_CM,
  formatAxisTime,
  formatFullDateTime,
} from '../utils/distance';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Filler,
  Legend
);

interface DistanceChartProps {
  readings: DistanceReading[];
  isLoading: boolean;
  isConfigured: boolean;
}

const thresholdLinesPlugin: Plugin<'line'> = {
  id: 'thresholdLines',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    if (!chartArea || !scales.y) return;

    const { left, right, top, bottom } = chartArea;
    const drawThreshold = (value: number, color: string, label: string) => {
      const y = scales.y.getPixelForValue(value);
      if (y < top || y > bottom) return;

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = '500 11px "IBM Plex Mono", monospace';
      ctx.fillStyle = color;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, right - 4, y - 4);
      ctx.restore();
    };

    drawThreshold(VERY_CLOSE_THRESHOLD_CM, 'rgba(220, 38, 38, 0.72)', '10 cm alert');
    drawThreshold(NEARBY_THRESHOLD_CM, 'rgba(217, 119, 6, 0.78)', '30 cm nearby');
  },
};

export const DistanceChart: React.FC<DistanceChartProps> = ({
  readings,
  isLoading,
  isConfigured,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart<'line'> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
      chartInstanceRef.current = null;
    }

    if (readings.length === 0) return;

    const labels = readings.map((r) => formatAxisTime(r.createdAt));
    const values = readings.map((r) => r.distanceCm);
    const pointColors = readings.map((r) => PROXIMITY_META[r.status].accentColor);

    const maxReading = Math.max(...values, 35);
    const suggestedMax = Math.ceil((maxReading * 1.15) / 10) * 10;

    const gradient = ctx.createLinearGradient(0, 0, 0, 290);
    gradient.addColorStop(0, 'rgba(37, 99, 235, 0.16)');
    gradient.addColorStop(1, 'rgba(37, 99, 235, 0.0)');

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Distance (cm)',
            data: values,
            borderColor: '#2563EB',
            borderWidth: 2,
            backgroundColor: gradient,
            fill: true,
            tension: 0.25,
            pointRadius: 4,
            pointHoverRadius: 6,
            pointBackgroundColor: pointColors,
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 1.5,
            pointHoverBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 240,
        },
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: '#0F172A',
            titleColor: '#E2E8F0',
            bodyColor: '#FFFFFF',
            borderColor: '#1E293B',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 6,
            displayColors: false,
            titleFont: {
              family: '"IBM Plex Mono", monospace',
              size: 11,
              weight: 400,
            },
            bodyFont: {
              family: '"Plus Jakarta Sans", sans-serif',
              size: 12,
              weight: 500,
            },
            callbacks: {
              title(items) {
                const idx = items[0]?.dataIndex ?? 0;
                const reading = readings[idx];
                if (!reading) return '';
                const entryPart = reading.entryId !== null ? `Entry #${reading.entryId} · ` : '';
                return `${entryPart}${formatFullDateTime(reading.createdAt)}`;
              },
              label(item) {
                const reading = readings[item.dataIndex];
                if (!reading) return '';
                const status = PROXIMITY_META[reading.status].label;
                return [`Distance: ${reading.distanceCm.toFixed(1)} cm`, `Status: ${status}`];
              },
            },
          },
        },
        scales: {
          x: {
            title: {
              display: true,
              text: 'Time',
              color: '#475569',
              font: {
                family: '"Plus Jakarta Sans", sans-serif',
                size: 12,
                weight: 500,
              },
              padding: { top: 8 },
            },
            grid: {
              display: false,
            },
            border: {
              color: '#E2E8F0',
            },
            ticks: {
              color: '#64748B',
              font: {
                family: '"IBM Plex Mono", monospace',
                size: 11,
              },
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: 7,
            },
          },
          y: {
            beginAtZero: true,
            suggestedMax,
            title: {
              display: true,
              text: 'Distance (cm)',
              color: '#475569',
              font: {
                family: '"Plus Jakarta Sans", sans-serif',
                size: 12,
                weight: 500,
              },
              padding: { bottom: 8 },
            },
            grid: {
              color: '#F1F5F9',
            },
            border: {
              display: false,
            },
            ticks: {
              color: '#64748B',
              font: {
                family: '"IBM Plex Mono", monospace',
                size: 11,
              },
              padding: 8,
            },
          },
        },
      },
      plugins: [thresholdLinesPlugin],
    };

    chartInstanceRef.current = new Chart(ctx, config);

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [readings]);

  if (readings.length === 0) {
    return (
      <div className="h-[300px] sm:h-[320px] flex flex-col items-center justify-center rounded-lg bg-slate-50 border border-dashed border-slate-200 px-6 text-center">
        {isLoading ? (
          <div className="w-full max-w-md space-y-3">
            <div className="h-3 w-1/3 mx-auto bg-slate-200 rounded animate-pulse" />
            <div className="h-40 w-full bg-slate-200/70 rounded animate-pulse" />
            <p className="text-xs text-slate-500">Fetching latest 20 readings from ThingSpeak…</p>
          </div>
        ) : (
          <>
            <p className="text-sm font-medium text-slate-800">
              {isConfigured ? 'No numeric Field 1 readings yet' : 'Connect a ThingSpeak channel to stream readings'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 max-w-sm leading-relaxed">
              {isConfigured
                ? 'Ensure your ESP32 is uploading ultrasonic distance values (in cm) to Field 1 of this channel.'
                : 'The live distance line chart will automatically plot the latest 20 readings with 10 cm and 30 cm threshold guides.'}
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-[300px] sm:h-[320px] w-full">
      <canvas ref={canvasRef} aria-label="Live ultrasonic distance chart showing latest 20 readings" />
    </div>
  );
};
