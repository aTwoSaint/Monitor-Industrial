import assert from 'node:assert/strict';
import { createAnomalyDetector } from '../src/anomalias.js';
const test = (name, fn) => it(name, fn);

test('detecta una lectura muy alejada de la media móvil', () => {
  const detector = createAnomalyDetector({ windowSize: 5, deviationMultiplier: 2 });
  let reading;

  for (let index = 0; index < 5; index += 1) {
    reading = detector({
      machineId: 'M-01',
      temperature: 60,
      pressure: 5,
      vibration: 2,
      machineState: 'Operativa',
      status: 'Operativa',
      alerts: [],
    });
  }

  reading = detector({
    machineId: 'M-01',
    temperature: 90,
    pressure: 5,
    vibration: 2,
    machineState: 'Operativa',
    status: 'Operativa',
    alerts: [],
  });

  assert.ok(reading.alerts.some((alert) => alert.code === 'anomaly-temperature'));
  assert.equal(reading.status, 'Atención');
});
