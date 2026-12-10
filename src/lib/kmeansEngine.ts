import {
  ClusterProfile,
  CustomerClean,
  CustomerClusterPrediction,
  CustomerRaw,
  KMeansModel,
  KMeansPrepared,
  PrepOptions,
  ScalerStats,
} from '../types';

export const CUSTOMER_FEATURE_LABELS = [
  "Oylik daromad (mln so'm)",
  "Oylik xarajat (mln so'm)",
  "Omonat (mln so'm)",
  'Tranzaksiyalar soni',
];

export const CLUSTER_COLORS = [
  '#0F766E', // Teal
  '#2563EB', // Blue
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#DC2626', // Rose/Red
  '#059669', // Emerald
];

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

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/** Generate 300 realistic synthetic Uzbekistan bank customer records with ~18 missing cells */
export function generateSyntheticCustomers(count = 300): CustomerRaw[] {
  const rand = createRng(4042026);
  const rows: CustomerRaw[] = [];

  // 4 natural underlying banking archetypes
  const archetypes = [
    // 0: Boshlang'ich / Talaba / Kam faollik
    { d: 4.5, dSd: 1.4, x: 3.4, xSd: 1.0, o: 2.5, oSd: 2.0, t: 18, tSd: 7 },
    // 1: Faol kundalik xarajat (O'rta daromad, ko'p tranzaksiya)
    { d: 11.5, dSd: 2.5, x: 9.2, xSd: 2.0, o: 12.0, oSd: 6.0, t: 74, tSd: 16 },
    // 2: Jamg'armachi / Omonatchi (O'rta-yuqori daromad, katta omonat, kam xarajat)
    { d: 18.0, dSd: 3.2, x: 6.5, xSd: 1.8, o: 68.0, oSd: 16.0, t: 32, tSd: 10 },
    // 3: VIP / Premium mijozlar (Yuqori daromad, yuqori omonat, yuqori tranzaksiya)
    { d: 34.0, dSd: 5.5, x: 21.0, xSd: 4.0, o: 125.0, oSd: 26.0, t: 112, tSd: 22 },
  ];

  for (let i = 0; i < count; i++) {
    const pick = rand();
    const a =
      pick < 0.28
        ? archetypes[0]
        : pick < 0.62
          ? archetypes[1]
          : pick < 0.84
            ? archetypes[2]
            : archetypes[3];

    const daromad = Number(clamp(a.d + randNormal(rand) * a.dSd, 1.8, 55).toFixed(1));
    const xarajat = Number(clamp(a.x + randNormal(rand) * a.xSd, 1.0, daromad * 0.96).toFixed(1));
    const omonat = Number(clamp(a.o + randNormal(rand) * a.oSd, 0, 220).toFixed(1));
    const tranzaksiyalar = Math.round(clamp(a.t + randNormal(rand) * a.tSd, 3, 180));

    rows.push({
      id: `MJZ-${1001 + i}`,
      daromad,
      xarajat,
      omonat,
      tranzaksiyalar,
    });
  }

  // Inject 18 missing cells for preprocessing demonstration
  const keys: Array<'daromad' | 'xarajat' | 'omonat' | 'tranzaksiyalar'> = [
    'daromad',
    'xarajat',
    'omonat',
    'tranzaksiyalar',
  ];
  for (let m = 0; m < 18; m++) {
    const idx = Math.floor(rand() * count);
    rows[idx][keys[m % keys.length]] = null;
  }

  return rows;
}

export function countCustomerMissing(rows: CustomerRaw[]): number {
  let c = 0;
  for (const r of rows) {
    if (r.daromad === null) c++;
    if (r.xarajat === null) c++;
    if (r.omonat === null) c++;
    if (r.tranzaksiyalar === null) c++;
  }
  return c;
}

export function parseCustomersCsv(csvText: string): { rows: CustomerRaw[]; error?: string } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 11) {
    return { rows: [], error: "CSV faylda kamida 10 ta mijoz yozuvi bo'lishi kerak." };
  }
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const findCol = (aliases: string[], fallback: number) => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx !== -1) return idx;
    }
    return fallback;
  };

  const idIdx = findCol(['id', 'mijoz_id'], 0);
  const dIdx = findCol(['daromad', 'oylik_daromad', 'income'], 1);
  const xIdx = findCol(['xarajat', 'oylik_xarajat', 'expense'], 2);
  const oIdx = findCol(['omonat', 'deposit', 'savings'], 3);
  const tIdx = findCol(['tranzaksiyalar', 'tranzaksiyalar_soni', 'transactions'], 4);

  const toNum = (s?: string) => {
    if (!s || s === 'null' || s === 'NaN' || s === '-') return null;
    const n = Number(s.trim());
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const rows: CustomerRaw[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length < 4) continue;
    rows.push({
      id: cols[idIdx]?.trim() || `CSV-${1000 + i}`,
      daromad: toNum(cols[dIdx]),
      xarajat: toNum(cols[xIdx]),
      omonat: toNum(cols[oIdx]),
      tranzaksiyalar: toNum(cols[tIdx]),
    });
  }

  if (rows.length < 10) {
    return { rows: [], error: "CSV ustunlari noto'g'ri formatda. Kamida 10 ta yaroqli qator kerak." };
  }
  return { rows };
}

export function customersToCsv(rows: CustomerRaw[]): string {
  const header = 'id,oylik_daromad,xarajat,omonat,tranzaksiyalar_soni';
  const body = rows.map((r) =>
    [r.id, r.daromad ?? '', r.xarajat ?? '', r.omonat ?? '', r.tranzaksiyalar ?? ''].join(',')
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

function customerToVec(r: CustomerClean): number[] {
  return [r.daromad, r.xarajat, r.omonat, r.tranzaksiyalar];
}

function applyScaler(vec: number[], scaler: ScalerStats, method: PrepOptions['scale']): number[] {
  if (method === 'none') return [...vec];
  if (method === 'zscore') {
    return vec.map((v, i) => (v - scaler.means[i]) / (scaler.stds[i] || 1));
  }
  return vec.map((v, i) => {
    const span = scaler.maxs[i] - scaler.mins[i];
    return span === 0 ? 0 : (v - scaler.mins[i]) / span;
  });
}

function unscaleVec(scaled: number[], scaler: ScalerStats, method: PrepOptions['scale']): number[] {
  if (method === 'none') return [...scaled];
  if (method === 'zscore') {
    return scaled.map((v, i) => v * (scaler.stds[i] || 1) + scaler.means[i]);
  }
  return scaled.map((v, i) => v * (scaler.maxs[i] - scaler.mins[i]) + scaler.mins[i]);
}

/** Preprocess customers with strict Train/Test separation (fit scaler & imputer ONLY on Train!) */
export function prepareCustomerDataset(raw: CustomerRaw[], options: PrepOptions): KMeansPrepared {
  // Deterministic shuffle before splitting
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

  // Compute imputation values strictly on rawTrain
  const cols = {
    daromad: rawTrain.map((r) => r.daromad).filter((v): v is number => v !== null),
    xarajat: rawTrain.map((r) => r.xarajat).filter((v): v is number => v !== null),
    omonat: rawTrain.map((r) => r.omonat).filter((v): v is number => v !== null),
    tranzaksiyalar: rawTrain.map((r) => r.tranzaksiyalar).filter((v): v is number => v !== null),
  };

  const fill = {
    daromad: options.impute === 'mean' ? getMean(cols.daromad) : getMedian(cols.daromad),
    xarajat: options.impute === 'mean' ? getMean(cols.xarajat) : getMedian(cols.xarajat),
    omonat: options.impute === 'mean' ? getMean(cols.omonat) : getMedian(cols.omonat),
    tranzaksiyalar:
      options.impute === 'mean' ? getMean(cols.tranzaksiyalar) : getMedian(cols.tranzaksiyalar),
  };

  let imputedCells = 0;
  let droppedRows = 0;

  const cleanList = (list: CustomerRaw[]): CustomerClean[] => {
    const out: CustomerClean[] = [];
    for (const r of list) {
      const hasNull =
        r.daromad === null ||
        r.xarajat === null ||
        r.omonat === null ||
        r.tranzaksiyalar === null;
      if (hasNull && options.impute === 'drop') {
        droppedRows++;
        continue;
      }
      if (r.daromad === null) imputedCells++;
      if (r.xarajat === null) imputedCells++;
      if (r.omonat === null) imputedCells++;
      if (r.tranzaksiyalar === null) imputedCells++;
      out.push({
        id: r.id,
        daromad: Number((r.daromad ?? fill.daromad).toFixed(1)),
        xarajat: Number((r.xarajat ?? fill.xarajat).toFixed(1)),
        omonat: Number((r.omonat ?? fill.omonat).toFixed(1)),
        tranzaksiyalar: Math.round(r.tranzaksiyalar ?? fill.tranzaksiyalar),
      });
    }
    return out;
  };

  const trainRaw = cleanList(rawTrain);
  const testRaw = cleanList(rawTest);

  // Fit scaler strictly on trainRaw
  const trainVecs = trainRaw.map(customerToVec);
  const d = 4;
  const means: number[] = [];
  const stds: number[] = [];
  const mins: number[] = [];
  const maxs: number[] = [];

  for (let j = 0; j < d; j++) {
    const vals = trainVecs.map((v) => v[j]);
    const m = getMean(vals);
    const sd = Math.sqrt(vals.reduce((acc, v) => acc + (v - m) ** 2, 0) / (vals.length || 1)) || 1;
    means.push(m);
    stds.push(sd);
    mins.push(vals.length ? Math.min(...vals) : 0);
    maxs.push(vals.length ? Math.max(...vals) : 1);
  }

  const scaler: ScalerStats = { means, stds, mins, maxs };
  const trainScaled = trainVecs.map((v) => applyScaler(v, scaler, options.scale));
  const testScaled = testRaw.map((r) => applyScaler(customerToVec(r), scaler, options.scale));

  return {
    trainRaw,
    testRaw,
    trainScaled,
    testScaled,
    scaler,
    imputedCells,
    droppedRows,
    options,
    preparedAt: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
  };
}

function euclideanSq(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    s += diff * diff;
  }
  return s;
}

function euclidean(a: number[], b: number[]): number {
  return Math.sqrt(euclideanSq(a, b));
}

function runKMeansCore(data: number[][], k: number, maxIter: number, seed = 99) {
  const n = data.length;
  const d = data[0]?.length ?? 4;
  const rand = createRng(seed + k * 31);

  // K-means++ initialization
  const centroids: number[][] = [];
  centroids.push([...data[Math.floor(rand() * n)]]);

  while (centroids.length < k) {
    const dists = data.map((pt) => {
      let minD = Infinity;
      for (const c of centroids) {
        const dSq = euclideanSq(pt, c);
        if (dSq < minD) minD = dSq;
      }
      return minD;
    });
    const total = dists.reduce((a, b) => a + b, 0);
    if (total === 0) {
      centroids.push([...data[Math.floor(rand() * n)]]);
      continue;
    }
    let r = rand() * total;
    let chosen = 0;
    for (let i = 0; i < n; i++) {
      r -= dists[i];
      if (r <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push([...data[chosen]]);
  }

  let assignments = new Array<number>(n).fill(0);
  let iterationsRun = 0;

  for (let iter = 1; iter <= maxIter; iter++) {
    iterationsRun = iter;
    let changed = false;

    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dist = euclideanSq(data[i], centroids[c]);
        if (dist < bestD) {
          bestD = dist;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }

    const sums = Array.from({ length: k }, () => new Array<number>(d).fill(0));
    const counts = new Array<number>(k).fill(0);
    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      counts[c]++;
      for (let j = 0; j < d; j++) sums[c][j] += data[i][j];
    }

    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }

    if (!changed) break;
  }

  let wcss = 0;
  for (let i = 0; i < n; i++) {
    wcss += euclideanSq(data[i], centroids[assignments[i]]);
  }

  return { centroids, assignments, wcss, iterationsRun };
}

/** Real pairwise Silhouette Score (-1 to +1) */
export function computeSilhouetteScore(data: number[][], assignments: number[], k: number): number {
  const n = data.length;
  if (n <= k || k < 2) return 0;

  let totalSil = 0;
  let valid = 0;

  for (let i = 0; i < n; i++) {
    const ci = assignments[i];
    let aSum = 0;
    let aCount = 0;
    const bSums = new Array<number>(k).fill(0);
    const bCounts = new Array<number>(k).fill(0);

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dist = euclidean(data[i], data[j]);
      const cj = assignments[j];
      if (cj === ci) {
        aSum += dist;
        aCount++;
      } else {
        bSums[cj] += dist;
        bCounts[cj]++;
      }
    }

    if (aCount === 0) continue;
    const a = aSum / aCount;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c === ci || bCounts[c] === 0) continue;
      const avg = bSums[c] / bCounts[c];
      if (avg < b) b = avg;
    }
    if (!Number.isFinite(b)) continue;
    const s = (b - a) / Math.max(a, b, 1e-9);
    totalSil += s;
    valid++;
  }

  return valid ? totalSil / valid : 0;
}

function computeDaviesBouldin(data: number[][], assignments: number[], centroids: number[][]): number {
  const k = centroids.length;
  if (k < 2) return 0;
  const scatter = new Array<number>(k).fill(0);
  const counts = new Array<number>(k).fill(0);

  for (let i = 0; i < data.length; i++) {
    const c = assignments[i];
    scatter[c] += euclidean(data[i], centroids[c]);
    counts[c]++;
  }
  for (let c = 0; c < k; c++) {
    scatter[c] = counts[c] > 0 ? scatter[c] / counts[c] : 0;
  }

  let dbSum = 0;
  for (let i = 0; i < k; i++) {
    let maxR = 0;
    for (let j = 0; j < k; j++) {
      if (i === j) continue;
      const dist = euclidean(centroids[i], centroids[j]);
      if (dist > 1e-9) {
        const r = (scatter[i] + scatter[j]) / dist;
        if (r > maxR) maxR = r;
      }
    }
    dbSum += maxR;
  }
  return dbSum / k;
}

function labelCluster(raw: { daromad: number; xarajat: number; omonat: number; tranzaksiyalar: number }) {
  if (raw.daromad >= 24 && raw.omonat >= 70) {
    return {
      label: 'VIP / Premium mijozlar',
      description: "Yuqori daromad, yirik omonat va faol tranzaksiyalar — shaxsiy menejer va premium kartalar uchun ideal.",
    };
  }
  if (raw.omonat >= 45 && raw.xarajat < raw.daromad * 0.55) {
    return {
      label: "Jamg'armachi (Omonatchilar)",
      description: "Barqaror daromad va katta omonat zaxirasi — muddatli omonat va investitsiya mahsulotlari tavsiya etiladi.",
    };
  }
  if (raw.tranzaksiyalar >= 55) {
    return {
      label: 'Faol kundalik mijozlar',
      description: "O'rtacha daromad, yuqori to'lov va tranzaksiya faolligi — keshbek kartalar va mobil xizmatlar uchun mos.",
    };
  }
  return {
    label: "Boshlang'ich / Bazaviy mijozlar",
    description: "Nisbatan past daromad va kam operatsiyalar — qulay mikro-xizmatlar va raqamli jalb qilish dasturlari kerak.",
  };
}

/** Train K-means strictly on Train set, evaluate Silhouette & WCSS on held-out Test set */
export function trainKMeansModel(
  prepared: KMeansPrepared,
  k: number,
  maxIter = 50
): KMeansModel {
  const { centroids, assignments: trainAssignments, wcss: trainWcss, iterationsRun } =
    runKMeansCore(prepared.trainScaled, k, maxIter, 2026);

  // Assign held-out Test points to trained centroids
  const testAssignments = prepared.testScaled.map((pt) => {
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < k; c++) {
      const d = euclideanSq(pt, centroids[c]);
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    return bestC;
  });

  let testWcss = 0;
  for (let i = 0; i < prepared.testScaled.length; i++) {
    testWcss += euclideanSq(prepared.testScaled[i], centroids[testAssignments[i]]);
  }

  const trainSilhouette = computeSilhouetteScore(prepared.trainScaled, trainAssignments, k);
  const testSilhouette = computeSilhouetteScore(prepared.testScaled, testAssignments, k);
  const daviesBouldin = computeDaviesBouldin(prepared.trainScaled, trainAssignments, centroids);

  // Compute Elbow Curve across k = 2..6
  const elbowCurve: { k: number; wcss: number; silhouette: number }[] = [];
  for (let kk = 2; kk <= 6; kk++) {
    const res =
      kk === k
        ? { wcss: trainWcss, assignments: trainAssignments }
        : runKMeansCore(prepared.trainScaled, kk, 35, 2026);
    const sil =
      kk === k
        ? trainSilhouette
        : computeSilhouetteScore(prepared.trainScaled, res.assignments, kk);
    elbowCurve.push({
      k: kk,
      wcss: Number(res.wcss.toFixed(1)),
      silhouette: Number(sil.toFixed(3)),
    });
  }

  // Build sorted cluster profiles (ordered by income ascending for consistent UI)
  const rawOrder = centroids
    .map((cScaled, idx) => {
      const u = unscaleVec(cScaled, prepared.scaler, prepared.options.scale);
      return {
        idx,
        cScaled,
        raw: {
          daromad: Number(u[0].toFixed(1)),
          xarajat: Number(u[1].toFixed(1)),
          omonat: Number(u[2].toFixed(1)),
          tranzaksiyalar: Math.round(u[3]),
        },
      };
    })
    .sort((a, b) => a.raw.daromad - b.raw.daromad);

  const remap = new Map<number, number>();
  rawOrder.forEach((item, newId) => remap.set(item.idx, newId));

  const remappedTrain = trainAssignments.map((c) => remap.get(c) ?? 0);
  const remappedTest = testAssignments.map((c) => remap.get(c) ?? 0);
  const sortedCentroids = rawOrder.map((x) => x.cScaled);

  const usedLabels = new Set<string>();
  const profiles: ClusterProfile[] = rawOrder.map((item, newId) => {
    const baseMeta = labelCluster(item.raw);
    let label = baseMeta.label;
    if (usedLabels.has(label)) {
      label = `${label} #${newId + 1}`;
    }
    usedLabels.add(label);

    return {
      clusterId: newId,
      label,
      description: baseMeta.description,
      color: CLUSTER_COLORS[newId % CLUSTER_COLORS.length],
      countTrain: remappedTrain.filter((c) => c === newId).length,
      countTest: remappedTest.filter((c) => c === newId).length,
      centroidScaled: item.cScaled,
      centroidRaw: item.raw,
    };
  });

  // Feature separation importance (between-cluster variance of scaled centroids)
  const keys = ['daromad', 'xarajat', 'omonat', 'tranzaksiyalar'];
  const rawScores = keys.map((_, j) => {
    const cVals = sortedCentroids.map((c) => c[j]);
    const meanC = getMean(cVals);
    return cVals.reduce((acc, v) => acc + (v - meanC) ** 2, 0) / k;
  });
  const scoreSum = rawScores.reduce((a, b) => a + b, 0) || 1;
  const featureVarianceScores = keys
    .map((feature, j) => ({
      feature,
      label: CUSTOMER_FEATURE_LABELS[j],
      score: Number(((rawScores[j] / scoreSum) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.score - a.score);

  return {
    k,
    maxIter,
    iterationsRun,
    centroidsScaled: sortedCentroids,
    profiles,
    trainAssignments: remappedTrain,
    testAssignments: remappedTest,
    trainWcss: Number(trainWcss.toFixed(1)),
    testWcss: Number(testWcss.toFixed(1)),
    trainSilhouette: Number(trainSilhouette.toFixed(3)),
    testSilhouette: Number(testSilhouette.toFixed(3)),
    daviesBouldin: Number(daviesBouldin.toFixed(3)),
    elbowCurve,
    featureVarianceScores,
    scaler: prepared.scaler,
    options: prepared.options,
    trainedAt: new Date().toLocaleTimeString('uz-UZ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
}

export function predictCustomerCluster(
  rawValues: { daromad: number; xarajat: number; omonat: number; tranzaksiyalar: number },
  model: KMeansModel
): CustomerClusterPrediction {
  const vec = [
    rawValues.daromad,
    rawValues.xarajat,
    rawValues.omonat,
    rawValues.tranzaksiyalar,
  ];
  const scaledValues = applyScaler(vec, model.scaler, model.options.scale);

  const distances = model.profiles
    .map((p) => ({
      clusterId: p.clusterId,
      label: p.label,
      color: p.color,
      distance: Number(euclidean(scaledValues, p.centroidScaled).toFixed(3)),
    }))
    .sort((a, b) => a.distance - b.distance);

  const best = distances[0];
  const profile = model.profiles.find((p) => p.clusterId === best.clusterId) ?? model.profiles[0];

  const explanation = `Kiritilgan mijozning standartlashtirilgan ko'rsatkichlari Evklid masofasi bo'yicha "${profile.label}" markaziga eng yaqin (masofa = ${best.distance.toFixed(3)}). Ushbu guruhda o'rtacha daromad ${profile.centroidRaw.daromad} mln so'm, omonat ${profile.centroidRaw.omonat} mln so'm va oylik tranzaksiyalar ${profile.centroidRaw.tranzaksiyalar} tani tashkil etadi.`;

  return {
    clusterId: profile.clusterId,
    profile,
    distances,
    rawValues,
    scaledValues,
    explanation,
  };
}
