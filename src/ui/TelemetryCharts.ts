import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TelemetrySnapshot } from '../services/TelemetryService.ts';

const h = React.createElement;

function wrapResponsive(height: number, child: React.ReactElement): React.ReactElement {
  return h(ResponsiveContainer, { width: '100%', height, children: child });
}

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(5, 11, 20, 0.96)',
  border: '1px solid rgba(34, 211, 238, 0.4)',
  borderRadius: '8px',
  fontSize: '11px',
  color: '#f1f5f9',
  padding: '6px 10px',
};

const AXIS_TICK = { fill: '#94a3b8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' };
const LEGEND_STYLE: React.CSSProperties = { fontSize: '10px', paddingTop: '4px', color: '#cbd5e1' };

function TelemetryDashboardView(props: { snap: TelemetrySnapshot }): React.ReactElement {
  const { snap } = props;

  // Chart 1: Ubuntu Server Resource Utilization (CPU %, RAM %, Disk %)
  const serverChart = h(
    'div',
    { className: 'bh-chart-card' },
    h(
      'div',
      { className: 'bh-chart-head' },
      h('span', { className: 'bh-chart-title' }, 'Ubuntu Server Resource Utilization'),
      h(
        'span',
        { className: 'bh-chart-sub' },
        `Load ${snap.load1m.toFixed(2)} · RAM ${Math.round(snap.ramUsedMb)}/${Math.round(snap.ramTotalMb)} MB`,
      ),
    ),
    h(
      'div',
      { className: 'bh-chart-body' },
      wrapResponsive(
        185,
        h(
          AreaChart,
          { data: snap.history, margin: { top: 8, right: 8, left: -20, bottom: 0 } },
          h(
            'defs',
            null,
            h(
              'linearGradient',
              { id: 'aloCpuGrad', x1: '0', y1: '0', x2: '0', y2: '1' },
              h('stop', { offset: '5%', stopColor: '#22d3ee', stopOpacity: 0.48 }),
              h('stop', { offset: '95%', stopColor: '#22d3ee', stopOpacity: 0.04 }),
            ),
            h(
              'linearGradient',
              { id: 'aloRamGrad', x1: '0', y1: '0', x2: '0', y2: '1' },
              h('stop', { offset: '5%', stopColor: '#34d399', stopOpacity: 0.42 }),
              h('stop', { offset: '95%', stopColor: '#34d399', stopOpacity: 0.04 }),
            ),
            h(
              'linearGradient',
              { id: 'aloDiskGrad', x1: '0', y1: '0', x2: '0', y2: '1' },
              h('stop', { offset: '5%', stopColor: '#a78bfa', stopOpacity: 0.35 }),
              h('stop', { offset: '95%', stopColor: '#a78bfa', stopOpacity: 0.04 }),
            ),
          ),
          h(CartesianGrid, { strokeDasharray: '3 3', stroke: 'rgba(148,163,184,0.14)' }),
          h(XAxis, { dataKey: 'timeLabel', tick: AXIS_TICK, interval: 'preserveStartEnd', minTickGap: 32 }),
          h(YAxis, { domain: [0, 100], tick: AXIS_TICK, unit: '%' }),
          h(Tooltip, { contentStyle: TOOLTIP_STYLE }),
          h(Legend, { wrapperStyle: LEGEND_STYLE }),
          h(Area, {
            type: 'monotone',
            dataKey: 'cpuPct',
            name: 'CPU %',
            stroke: '#22d3ee',
            strokeWidth: 2,
            fill: 'url(#aloCpuGrad)',
            isAnimationActive: false,
          }),
          h(Area, {
            type: 'monotone',
            dataKey: 'ramPct',
            name: 'RAM %',
            stroke: '#34d399',
            strokeWidth: 2,
            fill: 'url(#aloRamGrad)',
            isAnimationActive: false,
          }),
          h(Area, {
            type: 'monotone',
            dataKey: 'diskPct',
            name: 'Disk %',
            stroke: '#a78bfa',
            strokeWidth: 1.5,
            fill: 'url(#aloDiskGrad)',
            isAnimationActive: false,
          }),
        ),
      ),
    ),
  );

  // Chart 2: WebXR Performance & Daemon /health Latency
  const perfChart = h(
    'div',
    { className: 'bh-chart-card' },
    h(
      'div',
      { className: 'bh-chart-head' },
      h('span', { className: 'bh-chart-title' }, 'WebXR Frame Rate & Daemon Latency'),
      h(
        'span',
        { className: 'bh-chart-sub' },
        `${snap.fps} FPS · ${snap.frameTimeMs} ms · ${snap.drawCalls} draws · ${Math.round(snap.triangles / 1000)}k tris`,
      ),
    ),
    h(
      'div',
      { className: 'bh-chart-body' },
      wrapResponsive(
        185,
        h(
          LineChart,
          { data: snap.history, margin: { top: 8, right: 8, left: -20, bottom: 0 } },
          h(CartesianGrid, { strokeDasharray: '3 3', stroke: 'rgba(148,163,184,0.14)' }),
          h(XAxis, { dataKey: 'timeLabel', tick: AXIS_TICK, interval: 'preserveStartEnd', minTickGap: 32 }),
          h(YAxis, { tick: AXIS_TICK }),
          h(Tooltip, { contentStyle: TOOLTIP_STYLE }),
          h(Legend, { wrapperStyle: LEGEND_STYLE }),
          h(Line, {
            type: 'monotone',
            dataKey: 'fps',
            name: 'WebXR FPS',
            stroke: '#34d399',
            strokeWidth: 2,
            dot: false,
            isAnimationActive: false,
          }),
          h(Line, {
            type: 'monotone',
            dataKey: 'latencyMs',
            name: 'Daemon Latency (ms)',
            stroke: '#f59e0b',
            strokeWidth: 2,
            dot: false,
            isAnimationActive: false,
          }),
          h(Line, {
            type: 'monotone',
            dataKey: 'frameTimeMs',
            name: 'Frame Time (ms)',
            stroke: '#38bdf8',
            strokeWidth: 1.5,
            dot: false,
            isAnimationActive: false,
          }),
        ),
      ),
    ),
  );

  // Chart 3: Active WebXR Workstations Utilization (BarChart)
  const workstationsChart = h(
    'div',
    { className: 'bh-chart-card bh-chart-wide' },
    h(
      'div',
      { className: 'bh-chart-head' },
      h('span', { className: 'bh-chart-title' }, 'Active WebXR Workstations & Daemon Allocation'),
      h(
        'span',
        { className: 'bh-chart-sub' },
        `${snap.isARSession ? 'WebXR AR Session' : 'Desktop Preview'} · ${snap.geometries} geos · ${snap.textures} tex${snap.heapMb > 0 ? ` · ${snap.heapMb} MB heap` : ''}`,
      ),
    ),
    h(
      'div',
      { className: 'bh-chart-body' },
      wrapResponsive(
        180,
        h(
          BarChart,
          { data: snap.workstations, margin: { top: 8, right: 8, left: -20, bottom: 0 } },
          h(CartesianGrid, { strokeDasharray: '3 3', stroke: 'rgba(148,163,184,0.14)' }),
          h(XAxis, { dataKey: 'name', tick: AXIS_TICK }),
          h(YAxis, { domain: [0, 100], tick: AXIS_TICK, unit: '%' }),
          h(Tooltip, { contentStyle: TOOLTIP_STYLE }),
          h(Legend, { wrapperStyle: LEGEND_STYLE }),
          h(Bar, {
            dataKey: 'xrLoadPct',
            name: 'WebXR Load %',
            fill: '#22d3ee',
            radius: [4, 4, 0, 0],
            isAnimationActive: false,
          }),
          h(Bar, {
            dataKey: 'audioEnergyPct',
            name: 'Spatial Audio %',
            fill: '#a78bfa',
            radius: [4, 4, 0, 0],
            isAnimationActive: false,
          }),
          h(Bar, {
            dataKey: 'daemonLoadPct',
            name: 'Ubuntu Worker %',
            fill: '#34d399',
            radius: [4, 4, 0, 0],
            isAnimationActive: false,
          }),
        ),
      ),
    ),
  );

  return h('div', { className: 'bh-telemetry-grid' }, serverChart, perfChart, workstationsChart);
}

/**
 * Pure TypeScript adapter mounting real-time Recharts performance graphs inside
 * the ALO AI Evo builder panel without introducing JSX or React into XR Blocks.
 */
export class TelemetryChartsMount {
  private root: Root | null = null;
  private container: HTMLElement | null = null;

  public mount(container: HTMLElement, snap: TelemetrySnapshot): void {
    if (this.container !== container) {
      this.unmount();
      this.container = container;
      this.root = createRoot(container);
    }
    this.update(snap);
  }

  public update(snap: TelemetrySnapshot): void {
    if (!this.root) return;
    this.root.render(h(TelemetryDashboardView, { snap }));
  }

  public unmount(): void {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.container = null;
  }

  public dispose(): void {
    this.unmount();
  }
}
