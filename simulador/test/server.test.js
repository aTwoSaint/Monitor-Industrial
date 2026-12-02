import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSimulator } from '../src/index.js';
import { createHistoryStore } from '../src/historico.js';
const test = (name, fn) => it(name, fn);

async function withServer(run, options = {}) {
  const server = createSimulator({ random: () => 0.5, intervalMs: 60_000, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('publica la interfaz y lecturas para las máquinas configuradas', async () => {
  await withServer(async (baseUrl) => {
    const page = await fetch(baseUrl);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);

    const response = await fetch(`${baseUrl}/api/lecturas`);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.running, true);
    assert.deepEqual(data.readings.map(({ machineId }) => machineId), ['M-01', 'M-02', 'M-03', 'M-04']);
  });
});

test('publica las lecturas por Server-Sent Events', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/eventos`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);

    const reader = response.body.getReader();
    const { value } = await reader.read();
    const payload = new TextDecoder().decode(value);
    assert.match(payload, /^data: /);
    assert.match(payload, /"running":true/);
    await reader.cancel();
  }, { intervalMs: 60_000 });
});

test('pausa y reanuda la simulación y rechaza acciones desconocidas', async () => {
  await withServer(async (baseUrl) => {
    const pause = await fetch(`${baseUrl}/api/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'pause' }),
    });
    assert.equal((await pause.json()).running, false);

    const invalid = await fetch(`${baseUrl}/api/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'explode' }),
    });
    assert.equal(invalid.status, 400);

    const resume = await fetch(`${baseUrl}/api/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    });
    assert.equal((await resume.json()).running, true);
  });
});

test('activa fallos manuales, mantiene las alertas y permite normalizar', async () => {
  await withServer(async (baseUrl) => {
    const sendControl = async (body) => {
      const response = await fetch(`${baseUrl}/api/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { response, data: await response.json() };
    };

    const temperatureFault = await sendControl({
      action: 'inject-fault',
      machineId: 'M-01',
      faultType: 'temperature_peak',
    });
    assert.equal(temperatureFault.response.status, 200);
    let reading = temperatureFault.data.readings.find(({ machineId }) => machineId === 'M-01');
    assert.equal(reading.manualFault, 'temperature_peak');
    assert.ok(reading.temperature > 88);
    assert.ok(reading.alerts.some(({ code }) => code === 'overheat'));

    const duplicateFault = await sendControl({
      action: 'inject-fault',
      machineId: 'M-01',
      faultType: 'stop',
    });
    assert.equal(duplicateFault.response.status, 409);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    const sustained = await fetch(`${baseUrl}/api/lecturas`);
    const sustainedData = await sustained.json();
    reading = sustainedData.readings.find(({ machineId }) => machineId === 'M-01');
    assert.ok(reading.alerts.some(({ code }) => code === 'temperature-persistent'));

    const normalized = await sendControl({ action: 'clear-fault', machineId: 'M-01' });
    reading = normalized.data.readings.find(({ machineId }) => machineId === 'M-01');
    assert.equal(reading.manualFault, undefined);
    assert.equal(reading.status, 'Operativa');

    const pressureFault = await sendControl({
      action: 'inject-fault',
      machineId: 'M-01',
      faultType: 'pressure_drop',
    });
    reading = pressureFault.data.readings.find(({ machineId }) => machineId === 'M-01');
    assert.equal(reading.pressure, 0);
    assert.ok(reading.alerts.some(({ code }) => code === 'pressure_drop'));
    await sendControl({ action: 'clear-fault', machineId: 'M-01' });

    const stopped = await sendControl({
      action: 'inject-fault',
      machineId: 'M-01',
      faultType: 'stop',
    });
    reading = stopped.data.readings.find(({ machineId }) => machineId === 'M-01');
    assert.equal(reading.machineState, 'Parada');
    assert.ok(reading.alerts.some(({ code }) => code === 'dropout'));
    await sendControl({ action: 'clear-fault', machineId: 'M-01' });

    await sendControl({
      action: 'inject-fault',
      machineId: 'M-01',
      faultType: 'stop',
    });
    const reset = await sendControl({ action: 'reset' });
    reading = reset.data.readings.find(({ machineId }) => machineId === 'M-01');
    assert.equal(reading.manualFault, undefined);
    assert.equal(reset.data.running, true);
  }, {
    intervalMs: 100,
    temperatureDurationSeconds: 1,
  });
});

test('rechaza controles con JSON mal formado y cuerpos demasiado grandes', async () => {
  await withServer(async (baseUrl) => {
    const malformed = await fetch(`${baseUrl}/api/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error, 'El cuerpo debe ser un JSON válido');

    const oversized = await fetch(`${baseUrl}/api/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: ' '.repeat(1025),
    });
    assert.equal(oversized.status, 413);
  });
});

test('consulta y actualiza las reglas de alerta mediante la API', async () => {
  await withServer(async (baseUrl) => {
    const initial = await fetch(`${baseUrl}/api/reglas`);
    assert.equal(initial.status, 200);
    assert.equal((await initial.json()).temperature.durationSeconds, 5);

    const updated = await fetch(`${baseUrl}/api/reglas`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        temperature: { threshold: 75, durationSeconds: 3 },
        pressure: { threshold: 2.8, durationSeconds: 4 },
        vibration: { threshold: 5.5, durationSeconds: 6 },
      }),
    });
    assert.equal(updated.status, 200);
    const rules = await updated.json();
    assert.equal(rules.temperature.threshold, 75);
    assert.equal(rules.pressure.durationSeconds, 4);
  });
});

test('valida los parámetros del histórico', async () => {
  await withServer(async (baseUrl) => {
    const invalidMachine = await fetch(`${baseUrl}/api/historico?machineId=M-99`);
    assert.equal(invalidMachine.status, 400);

    const invalidLimit = await fetch(`${baseUrl}/api/historico?limit=abc`);
    assert.equal(invalidLimit.status, 400);

    const oversizedLimit = await fetch(`${baseUrl}/api/historico?limit=501`);
    assert.equal(oversizedLimit.status, 400);

    const validLimit = await fetch(`${baseUrl}/api/historico?limit=1`);
    assert.equal(validLimit.status, 200);
  });
});

test('devuelve 404 para rutas que no existen', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/ruta-inexistente`);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, 'Recurso no encontrado');
  });
});

test('incluye en la API una alerta tras mantener la temperatura elevada', async () => {
  await withServer(async (baseUrl) => {
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const response = await fetch(`${baseUrl}/api/lecturas`);
    const data = await response.json();

    assert.ok(data.readings.some((reading) =>
      reading.alerts.some((alert) => alert.code === 'temperature-persistent')));
  }, {
    intervalMs: 100,
    temperatureThreshold: 40,
    temperatureDurationSeconds: 1,
  });
});

test('guarda y consulta lecturas en el histórico SQLite', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'monitor-industrial-'));
  const historyPath = path.join(directory, 'monitor.db');

  try {
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/historico?machineId=M-01&limit=10`);
      const data = await response.json();

      assert.equal(response.status, 200);
      assert.ok(data.readings.length > 0);
      assert.ok(data.readings.every((reading) => reading.machineId === 'M-01'));
    }, { historyPath });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('recupera lecturas después de cerrar y volver a abrir SQLite', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'monitor-historico-'));
  const historyPath = path.join(directory, 'monitor.db');
  const reading = {
    machineId: 'M-01',
    timestamp: new Date(0).toISOString(),
    temperature: 73.2,
    pressure: 6.1,
    vibration: 2.3,
    machineState: 'Operativa',
    status: 'Operativa',
    alerts: [],
  };

  try {
    const firstStore = await createHistoryStore({ filePath: historyPath });
    await firstStore.save([reading]);
    await firstStore.close();

    const reopenedStore = await createHistoryStore({ filePath: historyPath });
    const readings = await reopenedStore.getLatest({ machineId: 'M-01' });
    await reopenedStore.close();

    assert.equal(readings.length, 1);
    assert.equal(readings[0].machineId, 'M-01');
    assert.equal(readings[0].temperature, 73.2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
