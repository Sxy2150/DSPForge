import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CursorReadout } from './canvas/ScopeCanvas';
import { CodeExportDrawer } from './components/CodeExportDrawer';
import { FftPanel } from './components/FftPanel';
import { FilterPanel } from './components/FilterPanel';
import { MetricsBar } from './components/MetricsBar';
import { Sidebar } from './components/Sidebar';
import { SourcePanel } from './components/SourcePanel';
import { TopBar } from './components/TopBar';
import { Viewport, type ViewportHandle } from './components/Viewport';
import { I18nProvider } from './i18n/I18nContext';
import { suggestAnalogParams } from './dsp/analog';
import { SPICE_TEMPLATES } from './dsp/spice';
import { parseCsvText, parseWavBuffer, type ParsedFileSignal } from './sources/fileParser';
import {
  DEFAULT_GENERATOR_CONFIG,
  generateSignalFrame,
  type GeneratorConfig,
  type GeneratorPreset,
} from './sources/generator';
import { RingBuffer } from './sources/ringBuffer';
import { WebSerialSession } from './sources/serial';
import type {
  DspResponse,
  FftConfig,
  FilterConfig,
  SerialProtocol,
  SignalMetrics,
  SignalSourceKind,
  SpiceDesignResult,
  TriggerConfig,
  TriggerStatus,
} from './types/signal';
import { DspWorkerClient } from './workers/dspClient';
import { FrameUpdates } from './workers/frameUpdates';

const DEFAULT_FFT: FftConfig = {
  size: 2048,
  window: 'hann',
  scale: 'db',
  showPeaks: true,
  showFilterResponse: true,
};

const DEFAULT_FILTER: FilterConfig = {
  enabled: true,
  family: 'iir',
  mode: 'lowpass',
  order: 4,
  cutoffLowHz: 500,
  cutoffHighHz: 1500,
  window: 'hamming',
  analog: suggestAnalogParams('rlc-bp', DEFAULT_GENERATOR_CONFIG.sampleRate),
  spice: {
    netlist: SPICE_TEMPLATES[2].netlist,
    inputNode: 'in',
    outputNode: 'out',
  },
};

const Workbench: React.FC = () => {
  const [sourceKind, setSourceKind] = useState<SignalSourceKind>('generator');
  const [running, setRunning] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [cursorsEnabled, setCursorsEnabled] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Generator state
  const [generatorConfig, setGeneratorConfig] = useState<GeneratorConfig>(DEFAULT_GENERATOR_CONFIG);

  // File state
  const [parsedFile, setParsedFile] = useState<ParsedFileSignal | null>(null);
  const [fileChannel, setFileChannel] = useState(0);
  const [fileSampleRate, setFileSampleRate] = useState(10000);
  const [fileError, setFileError] = useState<string | null>(null);

  // WebSerial state
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialBaud, setSerialBaud] = useState(115200);
  const [serialProtocol, setSerialProtocol] = useState<SerialProtocol>('firewater');
  const [serialFs, setSerialFs] = useState(1000);
  const [serialChannel, setSerialChannel] = useState(0);
  const [serialChannelsDetected, setSerialChannelsDetected] = useState(1);
  const [serialDropped, setSerialDropped] = useState(0);
  const [serialBuffered, setSerialBuffered] = useState(0);
  const [serialError, setSerialError] = useState<string | null>(null);

  // DSP state
  const [fftConfig, setFftConfig] = useState<FftConfig>(DEFAULT_FFT);
  const [filterConfig, setFilterConfig] = useState<FilterConfig>(DEFAULT_FILTER);
  const [triggerConfig, setTriggerConfig] = useState<TriggerConfig>({
    mode: 'rising',
    autoLevel: true,
    level: 0,
  });

  // Throttled UI telemetry
  const [rawMetrics, setRawMetrics] = useState<SignalMetrics | null>(null);
  const [filteredMetrics, setFilteredMetrics] = useState<SignalMetrics | null>(null);
  const [triggerStatus, setTriggerStatus] = useState<TriggerStatus | null>(null);
  const [spiceFailure, setSpiceFailure] = useState<SpiceDesignResult | null>(null);
  const [computeMs, setComputeMs] = useState(0);
  const [timeCursor, setTimeCursor] = useState<CursorReadout | null>(null);
  const [freqCursor, setFreqCursor] = useState<CursorReadout | null>(null);

  const viewportRef = useRef<ViewportHandle>(null);
  const workerRef = useRef<DspWorkerClient | null>(null);
  const [frameUpdates] = useState(() => new FrameUpdates(sourceKind));
  const phaseTimeRef = useRef(0);
  const fftConfigRef = useRef(fftConfig);
  fftConfigRef.current = fftConfig;

  // Serial refs
  const serialSessionRef = useRef<WebSerialSession | null>(null);
  const serialBuffersRef = useRef<RingBuffer[]>([new RingBuffer(8192)]);
  const serialChannelRef = useRef(serialChannel);
  serialChannelRef.current = serialChannel;

  const activeSampleRate =
    sourceKind === 'generator'
      ? generatorConfig.sampleRate
      : sourceKind === 'file'
        ? fileSampleRate
        : serialFs;

  // Initialize DSP Worker
  useEffect(() => {
    const client = new DspWorkerClient((res: DspResponse) => {
      const update = frameUpdates.finishFrame(res.id, performance.now());
      if (update === 'discard') return;
      viewportRef.current?.pushFrame(res, fftConfigRef.current);
      const failure = res.design?.family === 'spice' && res.design.error ? res.design : null;
      setSpiceFailure((previous) =>
        previous?.error === failure?.error && previous?.netlist === failure?.netlist &&
        previous?.inputNode === failure?.inputNode && previous?.outputNode === failure?.outputNode &&
        previous?.sampleRate === failure?.sampleRate ? previous : failure,
      );

      if (update === 'frame-and-metrics') {
        setRawMetrics(res.rawMetrics);
        setFilteredMetrics(res.filteredMetrics);
        setTriggerStatus(res.triggerStatus);
        setComputeMs(res.computeMs);
      }
    });
    workerRef.current = client;
    return () => {
      client.dispose();
      workerRef.current = null;
    };
  }, [frameUpdates]);

  const effectiveTrigger = useMemo<TriggerConfig>(() => {
    if (
      sourceKind === 'file' ||
      (sourceKind === 'generator' &&
        (generatorConfig.mode === 'formula' || generatorConfig.mode === 'chirp'))
    ) {
      return { ...triggerConfig, mode: 'off' };
    }
    return triggerConfig;
  }, [sourceKind, generatorConfig.mode, triggerConfig]);

  const submitSamples = useCallback(
    (samples: Float64Array, fs: number) => {
      if (!workerRef.current || samples.length < 2) return;
      const id = frameUpdates.startFrame(sourceKind);
      if (id === null) return;
      workerRef.current.submit({
        id,
        samples,
        sampleRate: fs,
        fft: fftConfig,
        filter: filterConfig,
        trigger: effectiveTrigger,
      });
    },
    [sourceKind, frameUpdates, fftConfig, filterConfig, effectiveTrigger],
  );

  // Generator animation / parameter refresh loop
  useEffect(() => {
    if (sourceKind !== 'generator') return;

    const renderOnce = () => {
      const frame = generateSignalFrame(generatorConfig, phaseTimeRef.current);
      submitSamples(frame, generatorConfig.sampleRate);
    };
    renderOnce();

    if (!running) return;

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      phaseTimeRef.current += dt * 0.25;
      renderOnce();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [sourceKind, generatorConfig, running, submitSamples]);

  // File re-processing on file/channel/DSP changes
  useEffect(() => {
    if (sourceKind !== 'file') return;
    if (!parsedFile) {
      viewportRef.current?.clear();
      setRawMetrics(null);
      setFilteredMetrics(null);
      return;
    }
    const ch = parsedFile.channels[Math.min(fileChannel, parsedFile.channels.length - 1)];
    if (ch) {
      submitSamples(ch, fileSampleRate);
    }
  }, [sourceKind, parsedFile, fileChannel, fileSampleRate, submitSamples]);

  // Serial display loop
  useEffect(() => {
    if (sourceKind !== 'serial') return;
    const buffers = serialBuffersRef.current;
    const currentBuf = buffers[Math.min(serialChannelRef.current, buffers.length - 1)];
    if (!currentBuf || currentBuf.length < 16) {
      viewportRef.current?.clear();
      setRawMetrics(null);
      setFilteredMetrics(null);
    }
    const timer = window.setInterval(() => {
      if (!running) return;
      const bufs = serialBuffersRef.current;
      const buf = bufs[Math.min(serialChannelRef.current, bufs.length - 1)];
      if (!buf || buf.length < 16) return;
      setSerialBuffered(buf.length);
      submitSamples(buf.toFloat64Array(), serialFs);
    }, 33);
    return () => window.clearInterval(timer);
  }, [sourceKind, running, serialFs, submitSamples]);

  // Clean up serial port on unmount
  useEffect(() => {
    return () => {
      const session = serialSessionRef.current;
      serialSessionRef.current = null;
      void session?.disconnect();
    };
  }, []);

  const handleGeneratorChange = (nextCfg: GeneratorConfig) => {
    if (nextCfg.sampleRate !== generatorConfig.sampleRate) {
      const ratio = nextCfg.sampleRate / Math.max(10, generatorConfig.sampleRate);
      setFilterConfig((prev) => ({
        ...prev,
        cutoffLowHz: Math.max(
          Math.round(nextCfg.sampleRate * 0.002),
          Math.min(Math.floor(nextCfg.sampleRate * 0.48), Math.round(prev.cutoffLowHz * ratio)),
        ),
        cutoffHighHz: Math.max(
          Math.round(nextCfg.sampleRate * 0.01),
          Math.min(Math.floor(nextCfg.sampleRate * 0.49), Math.round(prev.cutoffHighHz * ratio)),
        ),
        analog:
          prev.family === 'analog'
            ? suggestAnalogParams(prev.analog.topology, nextCfg.sampleRate)
            : prev.analog,
      }));
    }
    setGeneratorConfig(nextCfg);
  };

  const handleApplyPreset = (preset: GeneratorPreset) => {
    const fsChanged = preset.config.sampleRate !== generatorConfig.sampleRate;
    setGeneratorConfig({ ...preset.config });
    setFilterConfig((prev) => ({
      ...prev,
      ...(preset.recommendedFilter
        ? {
            enabled: preset.recommendedFilter.enabled,
            mode: preset.recommendedFilter.mode,
            cutoffLowHz: preset.recommendedFilter.cutoffLowHz,
            cutoffHighHz: preset.recommendedFilter.cutoffHighHz,
          }
        : {}),
      ...(fsChanged
        ? { analog: suggestAnalogParams(prev.analog.topology, preset.config.sampleRate) }
        : {}),
    }));
    viewportRef.current?.resetZoom();
  };

  const handleFileSelected = async (file: File) => {
    setFileError(null);
    try {
      const lower = file.name.toLowerCase();
      let parsed: ParsedFileSignal;
      if (lower.endsWith('.wav')) {
        const buf = await file.arrayBuffer();
        parsed = parseWavBuffer(buf, file.name);
      } else {
        const text = await file.text();
        parsed = parseCsvText(text, file.name);
      }
      setParsedFile(parsed);
      setFileChannel(0);
      setFileSampleRate(parsed.sampleRate);
      viewportRef.current?.resetZoom();
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to parse file.');
    }
  };

  const handleSerialToggleConnect = async () => {
    setSerialError(null);
    if (serialConnected) {
      await serialSessionRef.current?.disconnect();
      serialSessionRef.current = null;
      setSerialConnected(false);
      return;
    }
    if (serialSessionRef.current) return;

    const session = new WebSerialSession();
    serialSessionRef.current = session;
    serialBuffersRef.current = [new RingBuffer(8192)];
    setSerialDropped(0);
    setSerialBuffered(0);
    setSerialChannelsDetected(1);
    setSerialChannel(0);

    try {
      await session.connect(serialBaud, serialProtocol, {
        onSamples: (frames, dropped) => {
          setSerialDropped(dropped);
          for (const row of frames) {
            while (serialBuffersRef.current.length < row.length) {
              serialBuffersRef.current.push(new RingBuffer(8192));
            }
            for (let ch = 0; ch < row.length; ch++) {
              serialBuffersRef.current[ch].push(row[ch]);
            }
          }
          if (serialBuffersRef.current.length > 1) {
            setSerialChannelsDetected(serialBuffersRef.current.length);
          }
        },
        onDisconnect: (reason) => {
          if (serialSessionRef.current !== session) return;
          serialSessionRef.current = null;
          setSerialConnected(false);
          if (reason) setSerialError(reason);
        },
      });
      if (serialSessionRef.current === session) setSerialConnected(true);
    } catch (err) {
      if (serialSessionRef.current !== session) return;
      serialSessionRef.current = null;
      setSerialConnected(false);
      if (err instanceof Error && !err.message.includes('No port selected')) {
        setSerialError(err.message);
      }
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-slate-100 overflow-hidden">
      <TopBar
        sourceKind={sourceKind}
        onSourceChange={(kind) => {
          frameUpdates.selectSource(kind);
          setSourceKind(kind);
          viewportRef.current?.resetZoom();
        }}
        running={running}
        onToggleRun={() => setRunning((r) => !r)}
        sampleRate={activeSampleRate}
        cursorsEnabled={cursorsEnabled}
        onToggleCursors={() => setCursorsEnabled((c) => !c)}
        onResetZoom={() => viewportRef.current?.resetZoom()}
        onOpenExport={() => setExportOpen(true)}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
      />

      <div className="flex-1 flex min-h-0">
        <Sidebar
          open={sidebarOpen}
          sourceContent={
            <SourcePanel
              sourceKind={sourceKind}
              generatorConfig={generatorConfig}
              onGeneratorChange={handleGeneratorChange}
              onApplyPreset={handleApplyPreset}
              parsedFile={parsedFile}
              selectedChannel={fileChannel}
              fileSampleRate={fileSampleRate}
              fileError={fileError}
              onFileSelected={handleFileSelected}
              onChannelChange={setFileChannel}
              onFileSampleRateChange={setFileSampleRate}
              serialConnected={serialConnected}
              serialBaud={serialBaud}
              serialProtocol={serialProtocol}
              serialFs={serialFs}
              serialChannel={serialChannel}
              serialChannelsDetected={serialChannelsDetected}
              serialDropped={serialDropped}
              serialBuffered={serialBuffered}
              serialError={serialError}
              onSerialBaudChange={setSerialBaud}
              onSerialProtocolChange={setSerialProtocol}
              onSerialFsChange={setSerialFs}
              onSerialChannelChange={setSerialChannel}
              onSerialToggleConnect={handleSerialToggleConnect}
            />
          }
          filterContent={
            <FilterPanel
              config={filterConfig}
              sampleRate={activeSampleRate}
              spiceFailure={spiceFailure}
              onChange={setFilterConfig}
              onOpenExport={() => setExportOpen(true)}
            />
          }
          fftContent={<FftPanel config={fftConfig} onChange={setFftConfig} />}
        />

        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <MetricsBar
            rawMetrics={rawMetrics}
            filteredMetrics={filteredMetrics}
            computeMs={computeMs}
            timeCursor={timeCursor}
            freqCursor={freqCursor}
          />
          <Viewport
            ref={viewportRef}
            cursorsEnabled={cursorsEnabled}
            triggerConfig={effectiveTrigger}
            triggerStatus={triggerStatus}
            onTriggerChange={setTriggerConfig}
            onTimeCursor={setTimeCursor}
            onFreqCursor={setFreqCursor}
          />
        </main>
      </div>

      <CodeExportDrawer
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        filterConfig={filterConfig}
        sampleRate={activeSampleRate}
      />
    </div>
  );
};

export const App: React.FC = () => (
  <I18nProvider>
    <Workbench />
  </I18nProvider>
);

export default App;
