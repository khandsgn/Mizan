import {
  InflationClean,
  InflationPrediction,
  InflationPrepared,
  InflationRaw,
  PrepOptions,
  RegressionModel,
  RegressionType,
  ScalerStats,
} from '../types';

function createRng(seed: number) {
  let a = seed;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randNormal(rand: () => number) {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Generate 240 realistic synthetic Uzbekistan inflation records (prices in ming so'm) */
export function generateSyntheticInflation(count = 240): InflationRaw[] {
  const rand = createRng(13132026);
  const rows: InflationRaw[] = [];

  for (let i = 0; i < count; i++) {
    // Initial price in ming so'm: 50 .. 2500 ming so'm
    const boshlangichNarx = Math.round((50 + rand() * 2450) / 10) * 10;
    // Annual inflation rate in Uzbekistan context: 5% .. 18%
    const inflyatsiya = Number((5 + rand() * 13).toFixed(1));
    // Years: 1 .. 15
    const yillar = Math.floor(1 + rand() * 15);

    // True compound inflation with mild real-world market noise (±2.5%)
    const compound = boshlangichNarx * Math.pow(1 + inflyatsiya / 100, yillar);
    const noiseFactor = 1 + randNormal(rand) * 0.025;
    const kelajakNarx = Number(Math.max(boshlangichNarx, compound * noiseFactor).toFixed(1));

    rows.push({
      id: `INF-${2001 + i}`,
      boshlangichNarx,
      inflyatsiya,
      yillar,
      kelajakNarx,
    });
  }

  // Inject 14 missing cells for preprocessing demonstration
  const keys: Array<'boshlangichNarx' | 'inflyatsiya' | 'yillar'> = [
    'boshlangichNarx',
    'inflyatsiya',
    'yillar',
  ];
  for (let m = 0; m < 14; m++) {
    const idx = Math.floor(rand() * count);
    rows[idx][keys[m % keys.length]] = null;
  }

  return rows;
}

export function countInflationMissing(rows: InflationRaw[]): number {
  let c = 0;
  for (const r of rows) {
    if (r.boshlangichNarx === null) c++;
    if (r.inflyatsiya === null) c++;
    if (r.yillar === null) c++;
    if (r.kelajakNarx === null) c++;
  }
  return c;
}

export function parseInflationCsv(csvText: string): { rows: InflationRaw[]; error?: string } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 11) {
    return { rows: [], error: "CSV faylda kamida 10 ta inflyatsiya yozuvi bo'lishi kerak." };
  }
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const findCol = (aliases: string[], fallback: number) => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx !== -1) return idx;
    }
    return fallback;
  };

  const idIdx = findCol(['id'], 0);
  const pIdx = findCol(['boshlangich_narx', 'boshlangichnarx', 'narx', 'price'], 1);
  const iIdx = findCol(['inflyatsiya', 'inflyatsiya_darajasi', 'rate'], 2);
  const yIdx = findCol(['yillar', 'yil', 'years'], 3);
  const fIdx = findCol(['kelajak_narx', 'kelajaknarx', 'future_price'], 4);

  const toNum = (s?: string) => {
    if (!s || s === 'null' || s === 'NaN' || s === '-') return null;
    const n = Number(s.trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const rows: InflationRaw[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length < 4) continue;
    const p = toNum(cols[pIdx]);
    const rate = toNum(cols[iIdx]);
    const yrs = toNum(cols[yIdx]);
    const fut = toNum(cols[fIdx]);
    rows.push({
      id: cols[idIdx]?.trim() || `CSV-${2000 + i}`,
      boshlangichNarx: p,
      inflyatsiya: rate,
      yillar: yrs,
      kelajakNarx: fut ?? (p && rate && yrs ? Number((p * Math.pow(1 + rate / 100, yrs)).toFixed(1)) : null),
    });
  }

  if (rows.length < 10) {
    return { rows: [], error: "CSV ustunlari noto'g'ri formatda. Kamida 10 ta yaroqli qator kerak." };
  }
  return { rows };
}

export function inflationToCsv(rows: InflationRaw[]): string {
  const header = 'id,boshlangich_narx,inflyatsiya_darajasi,yillar,kelajak_narx';
  const body = rows.map((r) =>
    [
      r.id,
      r.boshlangichNarx ?? '',
      r.inflyatsiya ?? '',
      r.yillar ?? '',
      r.kelajakNarx ?? '',
    ].join(',')
  );
  return [header, ...body].join('\n');
}

function getMedian(arr: number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function getMean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

/** Prepare inflation dataset with strict Train/Test separation */
export function prepareInflationDataset(
  raw: InflationRaw[],
  options: PrepOptions
): InflationPrepared {
  const shuffled = raw
    .map((r, i) => ({ r, key: ((i * 2654435761) >>> 0) % 100000 }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.r);

  const splitIdx = Math.max(
    12,
    Math.min(shuffled.length - 6, Math.round(shuffled.length * options.trainRatio))
  );
  const rawTrain = shuffled.slice(0, splitIdx);
  const rawTest = shuffled.slice(splitIdx);

  const cols = {
    p: rawTrain.map((r) => r.boshlangichNarx).filter((v): v is number => v !== null),
    inf: rawTrain.map((r) => r.inflyatsiya).filter((v): v is number => v !== null),
    y: rawTrain.map((r) => r.yillar).filter((v): v is number => v !== null),
    f: rawTrain.map((r) => r.kelajakNarx).filter((v): v is number => v !== null),
  };

  const fill = {
    p: options.impute === 'mean' ? getMean(cols.p) : getMedian(cols.p),
    inf: options.impute === 'mean' ? getMean(cols.inf) : getMedian(cols.inf),
    y: options.impute === 'mean' ? getMean(cols.y) : getMedian(cols.y),
    f: options.impute === 'mean' ? getMean(cols.f) : getMedian(cols.f),
  };

  let imputedCells = 0;
  let droppedRows = 0;

  const cleanList = (list: InflationRaw[]): InflationClean[] => {
    const out: InflationClean[] = [];
    for (const r of list) {
      const hasNull =
        r.boshlangichNarx === null ||
        r.inflyatsiya === null ||
        r.yillar === null ||
        r.kelajakNarx === null;
      if (hasNull && options.impute === 'drop') {
        droppedRows++;
        continue;
      }
      if (r.boshlangichNarx === null) imputedCells++;
      if (r.inflyatsiya === null) imputedCells++;
      if (r.yillar === null) imputedCells++;
      if (r.kelajakNarx === null) imputedCells++;
      out.push({
        id: r.id,
        boshlangichNarx: Number((r.boshlangichNarx ?? fill.p).toFixed(1)),
        inflyatsiya: Number((r.inflyatsiya ?? fill.inf).toFixed(1)),
        yillar: Math.max(1, Math.round(r.yillar ?? fill.y)),
        kelajakNarx: Number((r.kelajakNarx ?? fill.f).toFixed(1)),
      });
    }
    return out;
  };

  const trainRaw = cleanList(rawTrain);
  const testRaw = cleanList(rawTest);

  // Fit scaler on 3 base features strictly on trainRaw
  const baseVecs = trainRaw.map((r) => [r.boshlangichNarx, r.inflyatsiya, r.yillar]);
  const means: number[] = [];
  const stds: number[] = [];
  const mins: number[] = [];
  const maxs: number[] = [];

  for (let j = 0; j < 3; j++) {
    const vals = baseVecs.map((v) => v[j]);
    const m = getMean(vals);
    const sd = Math.sqrt(vals.reduce((acc, v) => acc + (v - m) ** 2, 0) / (vals.length || 1)) || 1;
    means.push(m);
    stds.push(sd);
    mins.push(vals.length ? Math.min(...vals) : 0);
    maxs.push(vals.length ? Math.max(...vals) : 1);
  }

  return {
    trainRaw,
    testRaw,
    scaler: { means, stds, mins, maxs },
    imputedCells,
    droppedRows,
    options,
    preparedAt: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
  };
}

function buildFeatureVector(
  p: number,
  inf: number,
  y: number,
  scaler: ScalerStats,
  scaleMethod: PrepOptions['scale'],
  regType: RegressionType
): number[] {
  const scaleOne = (val: number, idx: number) => {
    if (scaleMethod === 'none') return val;
    if (scaleMethod === 'zscore') return (val - scaler.means[idx]) / (scaler.stds[idx] || 1);
    const span = scaler.maxs[idx] - scaler.mins[idx];
    return span === 0 ? 0 : (val - scaler.mins[idx]) / span;
  };

  const sp = scaleOne(p, 0);
  const si = scaleOne(inf, 1);
  const sy = scaleOne(y, 2);

  if (regType === 'linear') {
    return [sp, si, sy];
  }
  // Polynomial / interaction terms capture compound inflation accurately!
  return [sp, si, sy, sp * si, sp * sy, si * sy, sp * si * sy];
}

/** Solve (X^T X + lambda I) w = X^T y via Gaussian elimination (exact OLS / Ridge!) */
function solveNormalEquations(X: number[][], y: number[], ridgeLambda = 1e-4): { bias: number; weights: number[] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const m = d + 1; // +1 for intercept (bias)

  // Augmented matrix [A | b] of size m x (m + 1)
  const A: number[][] = Array.from({ length: m }, () => new Array<number>(m + 1).fill(0));

  for (let i = 0; i < n; i++) {
    const row = [1, ...X[i]];
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < m; c++) {
        A[r][c] += row[r] * row[c];
      }
      A[r][m] += row[r] * y[i];
    }
  }

  // Tiny ridge regularization on weights (not bias) for numerical stability
  for (let r = 1; r < m; r++) {
    A[r][r] += ridgeLambda;
  }

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivotRow][col])) pivotRow = r;
    }
    [A[col], A[pivotRow]] = [A[pivotRow], A[col]];

    const pivot = A[col][col];
    if (Math.abs(pivot) < 1e-12) continue;

    for (let c = col; c <= m; c++) A[col][c] /= pivot;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let c = col; c <= m; c++) {
        A[r][c] -= factor * A[col][c];
      }
    }
  }

  const sol = A.map((row) => row[m]);
  return {
    bias: sol[0] ?? 0,
    weights: sol.slice(1),
  };
}

function evaluateRegression(actuals: number[], preds: number[]) {
  const n = actuals.length || 1;
  let absSum = 0;
  let sqSum = 0;
  const meanY = actuals.reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;

  for (let i = 0; i < actuals.length; i++) {
    const err = preds[i] - actuals[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    ssTot += (actuals[i] - meanY) ** 2;
  }

  const mae = absSum / n;
  const rmse = Math.sqrt(sqSum / n);
  const r2 = ssTot > 1e-9 ? 1 - sqSum / ssTot : 0;

  return {
    mae: Number(mae.toFixed(1)),
    rmse: Number(rmse.toFixed(1)),
    r2: Number(r2.toFixed(4)),
  };
}

export function trainInflationRegression(
  prepared: InflationPrepared,
  regType: RegressionType
): RegressionModel {
  const featureNames =
    regType === 'linear'
      ? ["Boshlang'ich narx", 'Inflyatsiya (%)', 'Yillar']
      : [
          "Boshlang'ich narx",
          'Inflyatsiya (%)',
          'Yillar',
          'Narx × Inflyatsiya',
          'Narx × Yillar',
          'Inflyatsiya × Yillar',
          'Narx × Inflyatsiya × Yillar',
        ];

  const Xtrain = prepared.trainRaw.map((r) =>
    buildFeatureVector(
      r.boshlangichNarx,
      r.inflyatsiya,
      r.yillar,
      prepared.scaler,
      prepared.options.scale,
      regType
    )
  );
  const yTrain = prepared.trainRaw.map((r) => r.kelajakNarx);

  const { bias, weights } = solveNormalEquations(Xtrain, yTrain, 1e-3);

  const predictVec = (vec: number[]) => {
    let val = bias;
    for (let j = 0; j < weights.length; j++) val += weights[j] * vec[j];
    return Math.max(0, val);
  };

  const trainPreds = Xtrain.map(predictVec);
  const trainMetrics = evaluateRegression(yTrain, trainPreds);

  const Xtest = prepared.testRaw.map((r) =>
    buildFeatureVector(
      r.boshlangichNarx,
      r.inflyatsiya,
      r.yillar,
      prepared.scaler,
      prepared.options.scale,
      regType
    )
  );
  const yTest = prepared.testRaw.map((r) => r.kelajakNarx);
  const testPreds = Xtest.map(predictVec);
  const testMetrics = evaluateRegression(yTest, testPreds);

  const testPoints = prepared.testRaw.map((r, i) => ({
    id: r.id,
    actual: r.kelajakNarx,
    predicted: Number(testPreds[i].toFixed(1)),
    residual: Number((testPreds[i] - r.kelajakNarx).toFixed(1)),
    boshlangichNarx: r.boshlangichNarx,
    inflyatsiya: r.inflyatsiya,
    yillar: r.yillar,
  }));

  // Standardized feature importances
  const absSum = weights.reduce((a, w) => a + Math.abs(w), 0) || 1;
  const featureImportances = featureNames
    .map((label, idx) => ({
      feature: `f_${idx}`,
      label,
      weight: Number(weights[idx].toFixed(2)),
      sharePct: Number(((Math.abs(weights[idx]) / absSum) * 100).toFixed(1)),
    }))
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));

  return {
    type: regType,
    featureNames,
    weights,
    bias,
    trainMetrics,
    testMetrics,
    testPoints,
    featureImportances,
    scaler: prepared.scaler,
    options: prepared.options,
    trainedAt: new Date().toLocaleTimeString('uz-UZ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
}

export function predictInflationImpact(
  boshlangichNarx: number,
  inflyatsiya: number,
  yillar: number,
  model: RegressionModel
): InflationPrediction {
  const predictAtYear = (yr: number) => {
    if (yr === 0) return boshlangichNarx;
    const vec = buildFeatureVector(
      boshlangichNarx,
      inflyatsiya,
      yr,
      model.scaler,
      model.options.scale,
      model.type
    );
    let val = model.bias;
    for (let j = 0; j < model.weights.length; j++) val += model.weights[j] * vec[j];
    return Math.max(boshlangichNarx, val);
  };

  const predictedFuturePrice = Number(predictAtYear(yillar).toFixed(1));
  const compoundFormulaPrice = Number(
    (boshlangichNarx * Math.pow(1 + inflyatsiya / 100, yillar)).toFixed(1)
  );
  const purchasingPower = Number(
    (boshlangichNarx / Math.pow(1 + inflyatsiya / 100, yillar)).toFixed(1)
  );
  const purchasingPowerLossPct = Number(
    ((1 - purchasingPower / Math.max(boshlangichNarx, 1e-6)) * 100).toFixed(1)
  );
  const totalPriceIncreasePct = Number(
    (((predictedFuturePrice - boshlangichNarx) / Math.max(boshlangichNarx, 1e-6)) * 100).toFixed(1)
  );

  const yearlySeries: { year: number; predictedPrice: number; purchasingPower: number }[] = [];
  for (let yr = 0; yr <= yillar; yr++) {
    yearlySeries.push({
      year: yr,
      predictedPrice: Number(predictAtYear(yr).toFixed(1)),
      purchasingPower: Number((boshlangichNarx / Math.pow(1 + inflyatsiya / 100, yr)).toFixed(1)),
    });
  }

  const explanation = `O'qitilgan ${model.type === 'polynomial' ? 'Polinomial (o‘zaro ta’sirli)' : 'Chiziqli'} regressiya modeli (Test R² = ${model.testMetrics.r2.toFixed(3)}) bo'yicha, ${boshlangichNarx.toLocaleString('uz-UZ')} ming so'mlik tovar yillik ${inflyatsiya}% inflyatsiya sharoitida ${yillar} yildan keyin taxminan ${predictedFuturePrice.toLocaleString('uz-UZ')} ming so'mga (+${totalPriceIncreasePct}%) yetadi. Shu davrda ${boshlangichNarx.toLocaleString('uz-UZ')} ming so'm naqd pulning real xarid qobiliyati ${purchasingPower.toLocaleString('uz-UZ')} ming so'mgacha (-${purchasingPowerLossPct}%) pasayadi.`;

  return {
    boshlangichNarx,
    inflyatsiya,
    yillar,
    predictedFuturePrice,
    compoundFormulaPrice,
    purchasingPower,
    purchasingPowerLossPct,
    totalPriceIncreasePct,
    yearlySeries,
    explanation,
  };
}

export function downloadCsvFile(content: string, filename: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
