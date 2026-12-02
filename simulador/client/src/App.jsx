import { useEffect, useState } from 'react';

const metricDefinitions = [
  { key: 'temperature', label: 'Temperatura', unit: '°C', digits: 1 },
  { key: 'pressure', label: 'Presión', unit: 'bar', digits: 2 },
  { key: 'vibration', label: 'Vibración', unit: 'mm/s', digits: 2 },
];

const manualFaults = [
  { value: 'temperature_peak', label: 'Pico de temperatura' },
  { value: 'pressure_drop', label: 'Caída de presión' },
  { value: 'stop', label: 'Parada de máquina' },
];

async function request(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `Error HTTP ${response.status}`);
  return data;
}

function Topbar({ running, connectionError }) {
  const status = connectionError
    ? `Error de conexión: ${connectionError}`
    : running
      ? 'Simulación activa'
      : 'Simulación pausada';

  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="Monitor Industrial, inicio">
        <span className="brand-mark" aria-hidden="true">MI</span>
        <span>MONITOR<span className="brand-light"> INDUSTRIAL</span></span>
      </a>
      <div className="topbar-meta">
        <span className={`live-indicator ${running ? '' : 'is-paused'} ${connectionError ? 'has-error' : ''}`}>
          <i></i> {status}
        </span>
        <span className="plant-label">PLANTA NORTE <span>·</span> LÍNEA 01</span>
      </div>
    </header>
  );
}

function SummaryCards({ readings }) {
  return (
    <section className="summary-grid" aria-label="Resumen de planta">
      <article className="summary-card">
        <span className="summary-label">MÁQUINAS MONITORIZADAS</span>
        <strong>{readings.length}</strong>
        <span className="summary-foot">Equipos conectados</span>
      </article>
      <article className="summary-card">
        <span className="summary-label">OPERATIVAS</span>
        <strong>{readings.filter(({ status }) => status === 'Operativa').length}</strong>
        <span className="summary-foot">Funcionamiento normal</span>
      </article>
      <article className="summary-card summary-warning">
        <span className="summary-label">EN ATENCIÓN</span>
        <strong>{readings.filter(({ status }) => status === 'Atención').length}</strong>
        <span className="summary-foot">Requieren seguimiento</span>
      </article>
      <article className="summary-card summary-critical">
        <span className="summary-label">ALARMAS / PARADAS</span>
        <strong>{readings.filter(({ status }) => ['Alarma', 'Parada'].includes(status)).length}</strong>
        <span className="summary-foot">Requieren intervención</span>
      </article>
    </section>
  );
}

function MachineCard({ reading, history, onInjectFault, onClearFault }) {
  const [selectedFault, setSelectedFault] = useState(manualFaults[0].value);
  const activeFault = manualFaults.find(({ value }) => value === reading.manualFault);

  return (
    <article className={`machine-card state-${reading.status.toLowerCase()}`}>
      <div className="machine-heading">
        <div className="machine-title">
          <span className="machine-icon" aria-hidden="true">M</span>
          <h3>{reading.machineId}</h3>
        </div>
        <span className={`status-badge status-${reading.status.toLowerCase()}`}>{reading.status}</span>
      </div>
      <div className="metrics">
        {metricDefinitions.map((metric) => (
          <div className="metric" key={metric.key}>
            <span className="metric-label">{metric.label}</span>
            <strong className="metric-value">
              {reading[metric.key].toFixed(metric.digits)}{' '}
              <small>{metric.unit}</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="machine-charts">
        {metricDefinitions.map((metric) => (
          <div className="machine-chart" key={metric.key}>
            <span>{metric.label}</span>
            <Sparkline
              values={(history?.[metric.key] ?? []).map((value) => value)}
              unit={metric.unit}
              color={metric.key === 'temperature' ? '#d97706' : metric.key === 'pressure' ? '#2563eb' : '#7c3aed'}
            />
          </div>
        ))}
      </div>
      <div className="machine-foot">
        <span className="state-dot"></span>
        <span>Estado: {reading.machineState}</span>
      </div>
      <div className="machine-fault-controls">
        <select
          aria-label={`Fallo manual para ${reading.machineId}`}
          value={selectedFault}
          disabled={Boolean(activeFault)}
          onChange={(event) => setSelectedFault(event.target.value)}
        >
          {manualFaults.map((fault) => (
            <option value={fault.value} key={fault.value}>{fault.label}</option>
          ))}
        </select>
        <button
          className="button button-secondary"
          type="button"
          disabled={Boolean(activeFault)}
          onClick={() => onInjectFault(reading.machineId, selectedFault)}
        >
          Simular fallo
        </button>
        {activeFault && (
          <>
            <span className="manual-fault-active">Activo: {activeFault.label}</span>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => onClearFault(reading.machineId)}
            >
              Normalizar
            </button>
          </>
        )}
      </div>
    </article>
  );
}

function Sparkline({ values, unit, color = '#2e9b70' }) {
  if (!values.length) return null;
  const width = 280;
  const height = 72;
  const visible = values.slice(-30);
  const minimum = Math.min(...visible);
  const maximum = Math.max(...visible);
  const range = maximum - minimum || 1;
  const points = visible.map((value, index) => {
    const x = visible.length === 1 ? width / 2 : index * (width / (visible.length - 1));
    const y = height - 8 - ((value - minimum) / range) * (height - 16);
    return `${x},${y}`;
  }).join(' ');

  return (
    <div className="sparkline" aria-label={`Evolución reciente en ${unit}`}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img">
        <polyline points={points} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <span>{minimum.toFixed(unit === '°C' ? 1 : 2)} – {maximum.toFixed(unit === '°C' ? 1 : 2)} {unit}</span>
    </div>
  );
}

function RulesPanel({ rules, onSave, saving, error }) {
  const [draft, setDraft] = useState(rules);

  useEffect(() => setDraft(rules), [rules]);

  if (!draft) return null;

  const definitions = [
    ['temperature', 'Temperatura', '°C'],
    ['pressure', 'Presión baja', 'bar'],
    ['vibration', 'Vibración alta', 'mm/s'],
  ];

  return (
    <section className="rules-section">
      <div className="section-heading">
        <div>
          <h2>Reglas de alerta</h2>
          <p>Los cambios se aplican a la simulación activa</p>
        </div>
      </div>
      <div className="rules-grid">
        {definitions.map(([metric, label, unit]) => (
          <div className="rule-field" key={metric}>
            <strong>{label}</strong>
            <label>
              Umbral ({unit})
              <input
                type="number"
                step={metric === 'temperature' ? '1' : '0.1'}
                value={draft[metric]?.threshold ?? ''}
                onChange={(event) => setDraft((current) => ({
                  ...current,
                  [metric]: { ...current[metric], threshold: Number(event.target.value) },
                }))}
              />
            </label>
            <label>
              Duración (s)
              <input
                type="number"
                min="1"
                max="3600"
                value={draft[metric]?.durationSeconds ?? ''}
                onChange={(event) => setDraft((current) => ({
                  ...current,
                  [metric]: { ...current[metric], durationSeconds: Number(event.target.value) },
                }))}
              />
            </label>
          </div>
        ))}
      </div>
      {error && <p className="form-error">{error}</p>}
      <button className="button button-primary" type="button" disabled={saving} onClick={() => onSave(draft)}>
        {saving ? 'Guardando…' : 'Guardar reglas'}
      </button>
    </section>
  );
}

function AlertsTable({ readings }) {
  const alerts = readings.flatMap((reading) =>
    reading.alerts.map((alert) => ({
      machineId: reading.machineId,
      timestamp: reading.timestamp,
      ...alert,
    })),
  );

  return (
    <section className="alerts-section">
      <div className="section-heading">
        <div>
          <h2>Alertas activas</h2>
          <p>Condiciones detectadas en la última lectura</p>
        </div>
        <span className="alert-total">{alerts.length} {alerts.length === 1 ? 'alerta' : 'alertas'}</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Equipo</th><th>Condición</th><th>Nivel</th><th>Hora</th></tr>
          </thead>
          <tbody>
            {alerts.length === 0 ? (
              <tr>
                <td className="empty-state" colSpan="4">Sin alertas activas. La planta funciona dentro de los umbrales.</td>
              </tr>
            ) : alerts.map((alert, index) => (
              <tr key={`${alert.machineId}-${alert.code}-${index}`}>
                <td className="table-machine">{alert.machineId}</td>
                <td>{alert.message}</td>
                <td>
                  <span className={`severity severity-${alert.severity}`}>
                    {alert.severity === 'critical' ? 'Crítica' : 'Aviso'}
                  </span>
                </td>
                <td className="table-time">{new Date(alert.timestamp).toLocaleTimeString('es-ES')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function HistoryTable({ readings, machineId, onMachineChange, error }) {
  return (
    <section className="history-section">
      <div className="section-heading">
        <div>
          <h2>Histórico reciente</h2>
          <p>Lecturas guardadas en SQLite</p>
        </div>
        <label className="history-filter">
          Equipo
          <select value={machineId} onChange={(event) => onMachineChange(event.target.value)}>
            <option value="">Todas</option>
            <option value="M-01">M-01</option>
            <option value="M-02">M-02</option>
            <option value="M-03">M-03</option>
            <option value="M-04">M-04</option>
          </select>
        </label>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Equipo</th><th>Temperatura</th><th>Presión</th><th>Vibración</th><th>Estado</th><th>Hora</th></tr>
          </thead>
          <tbody>
            {error ? (
              <tr><td className="empty-state" colSpan="6">No se pudo cargar el histórico: {error}</td></tr>
            ) : readings.length === 0 ? (
              <tr><td className="empty-state" colSpan="6">Todavía no hay lecturas guardadas.</td></tr>
            ) : [...readings].reverse().map((reading, index) => (
              <tr key={`${reading.machineId}-${reading.timestamp}-${index}`}>
                <td className="table-machine">{reading.machineId}</td>
                <td>{reading.temperature.toFixed(1)} °C</td>
                <td>{reading.pressure.toFixed(2)} bar</td>
                <td>{reading.vibration.toFixed(2)} mm/s</td>
                <td>{reading.status}</td>
                <td className="table-time">{new Date(reading.timestamp).toLocaleTimeString('es-ES')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function App() {
  const [readings, setReadings] = useState([]);
  const [series, setSeries] = useState({});
  const [running, setRunning] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [historyMachine, setHistoryMachine] = useState('');
  const [historyReadings, setHistoryReadings] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [lastUpdate, setLastUpdate] = useState('—');
  const [rules, setRules] = useState(null);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesError, setRulesError] = useState('');

  function updateSeries(nextReadings) {
    setSeries((current) => {
      const next = { ...current };
      for (const reading of nextReadings) {
        const machine = next[reading.machineId] ?? { temperature: [], pressure: [], vibration: [] };
        for (const metric of metricDefinitions) {
          machine[metric.key] = [...machine[metric.key], reading[metric.key]].slice(-30);
        }
        next[reading.machineId] = machine;
      }
      return next;
    });
  }

  async function refreshReadings() {
    try {
      const data = await request('/api/lecturas');
      setReadings(data.readings);
      updateSeries(data.readings);
      setRunning(data.running);
      setConnectionError('');
      setLastUpdate(new Date().toLocaleTimeString('es-ES'));
    } catch (error) {
      setConnectionError(error.message);
    }
  }

  async function refreshHistory(machineId = historyMachine) {
    try {
      const query = machineId ? `?machineId=${encodeURIComponent(machineId)}&limit=20` : '?limit=20';
      const data = await request(`/api/historico${query}`);
      setHistoryReadings(data.readings);
      setHistoryError('');
    } catch (error) {
      setHistoryReadings([]);
      setHistoryError(error.message);
    }
  }

  async function refreshRules() {
    try {
      setRules(await request('/api/reglas'));
      setRulesError('');
    } catch (error) {
      setRulesError(error.message);
    }
  }

  async function saveRules(nextRules) {
    setRulesSaving(true);
    try {
      setRules(await request('/api/reglas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextRules),
      }));
      setRulesError('');
    } catch (error) {
      setRulesError(error.message);
    } finally {
      setRulesSaving(false);
    }
  }

  useEffect(() => {
    refreshReadings();
    refreshHistory();
    refreshRules();
    const events = new EventSource('/api/eventos');
    events.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setReadings(data.readings);
        updateSeries(data.readings);
        setRunning(data.running);
        setConnectionError('');
        setLastUpdate(new Date().toLocaleTimeString('es-ES'));
      } catch (error) {
        setConnectionError(error.message);
      }
    };
    events.onerror = () => setConnectionError('Reconectando con el servidor…');

    const historyInterval = setInterval(() => refreshHistory(), 5000);
    return () => {
      events.close();
      clearInterval(historyInterval);
    };
  }, []);

  async function changeRunningState(action) {
    try {
      const data = await request('/api/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      setRunning(data.running);
      setReadings(data.readings);
      setConnectionError('');
      setLastUpdate(new Date().toLocaleTimeString('es-ES'));
    } catch (error) {
      setConnectionError(error.message);
    }
  }

  async function setManualFault(machineId, faultType) {
    const action = faultType ? 'inject-fault' : 'clear-fault';
    try {
      const data = await request('/api/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, machineId, ...(faultType ? { faultType } : {}) }),
      });
      setRunning(data.running);
      setReadings(data.readings);
      updateSeries(data.readings);
      setConnectionError('');
      setLastUpdate(new Date().toLocaleTimeString('es-ES'));
    } catch (error) {
      setConnectionError(error.message);
    }
  }

  function changeHistoryMachine(machineId) {
    setHistoryMachine(machineId);
    refreshHistory(machineId);
  }

  return (
    <>
      <Topbar running={running} connectionError={connectionError} />
      <main className="dashboard">
        <section className="page-heading">
          <div>
            <p className="eyebrow">CENTRO DE OPERACIONES <span>/</span> SUPERVISIÓN</p>
            <h1>Estado de planta</h1>
            <p className="subtitle">Telemetría simulada de maquinaria en tiempo real.</p>
          </div>
          <div className="controls">
            <button
              className="button button-secondary"
              type="button"
              disabled={!readings.length}
              onClick={() => changeRunningState(running ? 'pause' : 'start')}
            >
              <span aria-hidden="true">{running ? 'Ⅱ' : '▶'}</span> {running ? 'Pausar' : 'Reanudar'}
            </button>
            <button
              className="button button-primary"
              type="button"
              disabled={!readings.length}
              onClick={() => changeRunningState('reset')}
            >
              <span aria-hidden="true">↻</span> Reiniciar
            </button>
          </div>
        </section>
        <SummaryCards readings={readings} />
        <section className="section-heading">
          <div>
            <h2>Equipos</h2>
            <p>Lecturas más recientes de cada máquina</p>
          </div>
          <span className="updated-label">ACTUALIZACIÓN AUTOMÁTICA · 1 S</span>
        </section>
        <section className="machine-grid" aria-live="polite" aria-label="Estado de las máquinas">
          {readings.map((reading) => (
            <MachineCard
              reading={reading}
              history={series[reading.machineId]}
              onInjectFault={setManualFault}
              onClearFault={(machineId) => setManualFault(machineId, null)}
              key={reading.machineId}
            />
          ))}
        </section>
        <AlertsTable readings={readings} />
        <RulesPanel
          rules={rules}
          onSave={saveRules}
          saving={rulesSaving}
          error={rulesError}
        />
        <HistoryTable
          readings={historyReadings}
          machineId={historyMachine}
          onMachineChange={changeHistoryMachine}
          error={historyError}
        />
        <footer>
          <span>MONITOR INDUSTRIAL <span className="footer-divider">/</span> SIMULADOR DE TELEMETRÍA</span>
          <span>Última actualización: {lastUpdate}</span>
        </footer>
      </main>
    </>
  );
}
