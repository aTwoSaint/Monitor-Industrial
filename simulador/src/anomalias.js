export function createAnomalyDetector({ windowSize = 20, deviationMultiplier = 2.5 } = {}) {
  const samples = new Map();

  const detector = (reading) => {
    if (reading.machineState === 'Parada') return reading;

    const history = samples.get(reading.machineId) ?? {
      temperature: [],
      pressure: [],
      vibration: [],
    };
    const alerts = [...reading.alerts];

    for (const metric of ['temperature', 'pressure', 'vibration']) {
      const values = history[metric];
      if (values.length >= windowSize) {
        const average = values.reduce((sum, value) => sum + value, 0) / values.length;
        const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length;
        const deviation = Math.sqrt(variance);
        const distance = deviation === 0
          ? (reading[metric] === average ? 0 : Number.POSITIVE_INFINITY)
          : Math.abs(reading[metric] - average) / deviation;

        if (distance >= deviationMultiplier) {
          const label = metric === 'temperature'
            ? 'temperatura'
            : metric === 'pressure'
              ? 'presión'
              : 'vibración';
          alerts.push({
            code: `anomaly-${metric}`,
            severity: 'warning',
            message: `Anomalía inusual de ${label}`,
          });
        }
      }

      values.push(reading[metric]);
      if (values.length > windowSize) values.shift();
    }

    samples.set(reading.machineId, history);
    return {
      ...reading,
      alerts,
      status: reading.machineState === 'Parada'
        ? 'Parada'
        : reading.status === 'Alarma'
          ? 'Alarma'
          : alerts.length
            ? 'Atención'
            : 'Operativa',
    };
  };

  detector.reset = (machineId) => {
    if (machineId) samples.delete(machineId);
    else samples.clear();
  };
  return detector;
}
