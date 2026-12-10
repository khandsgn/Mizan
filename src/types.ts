export type TopicId = 'kmeans' | 'inflation';

export type SectionId = 'predict' | 'data' | 'model' | 'reports';

export type ImputeMethod = 'median' | 'mean' | 'drop';
export type ScaleMethod = 'zscore' | 'minmax' | 'none';

export interface PrepOptions {
  impute: ImputeMethod;
  scale: ScaleMethod;
  trainRatio: number; // 0.6..0.9
}

/* ==================== TOPIC #4: BANK CUSTOMERS (K-MEANS) ==================== */

export interface CustomerRaw {
  id: string;
  /** Oylik daromad (mln so'm) */
  daromad: number | null;
  /** Oylik xarajat (mln so'm) */
  xarajat: number | null;
  /** Omonat miqdori (mln so'm) */
  omonat: number | null;
  /** Oylik tranzaksiyalar soni */
  tranzaksiyalar: number | null;
}

export interface CustomerClean {
  id: string;
  daromad: number;
  xarajat: number;
  omonat: number;
  tranzaksiyalar: number;
}

export interface ScalerStats {
  means: number[];
  stds: number[];
  mins: number[];
  maxs: number[];
}

export interface KMeansPrepared {
  trainRaw: CustomerClean[];
  testRaw: CustomerClean[];
  trainScaled: number[][];
  testScaled: number[][];
  scaler: ScalerStats;
  imputedCells: number;
  droppedRows: number;
  options: PrepOptions;
  preparedAt: string;
}

export interface ClusterProfile {
  clusterId: number;
  label: string;
  description: string;
  color: string;
  countTrain: number;
  countTest: number;
  centroidScaled: number[];
  centroidRaw: {
    daromad: number;
    xarajat: number;
    omonat: number;
    tranzaksiyalar: number;
  };
}

export interface KMeansModel {
  k: number;
  maxIter: number;
  iterationsRun: number;
  centroidsScaled: number[][];
  profiles: ClusterProfile[];
  trainAssignments: number[];
  testAssignments: number[];
  trainWcss: number;
  testWcss: number;
  trainSilhouette: number;
  testSilhouette: number;
  daviesBouldin: number;
  elbowCurve: { k: number; wcss: number; silhouette: number }[];
  featureVarianceScores: { feature: string; label: string; score: number }[];
  scaler: ScalerStats;
  options: PrepOptions;
  trainedAt: string;
}

export interface CustomerInput {
  name: string;
  daromad: string;
  xarajat: string;
  omonat: string;
  tranzaksiyalar: string;
}

export interface CustomerClusterPrediction {
  clusterId: number;
  profile: ClusterProfile;
  distances: { clusterId: number; label: string; color: string; distance: number }[];
  rawValues: { daromad: number; xarajat: number; omonat: number; tranzaksiyalar: number };
  scaledValues: number[];
  explanation: string;
}

/* ==================== TOPIC #13: INFLATION IMPACT (REGRESSION) ==================== */

export type RegressionType = 'linear' | 'polynomial';

export interface InflationRaw {
  id: string;
  /** Boshlang'ich narx (ming so'm) */
  boshlangichNarx: number | null;
  /** Yillik inflyatsiya darajasi (%) */
  inflyatsiya: number | null;
  /** Yillar soni */
  yillar: number | null;
  /** Kelajakdagi haqiqiy/kuzatilgan narx (ming so'm) */
  kelajakNarx: number | null;
}

export interface InflationClean {
  id: string;
  boshlangichNarx: number;
  inflyatsiya: number;
  yillar: number;
  kelajakNarx: number;
}

export interface InflationPrepared {
  trainRaw: InflationClean[];
  testRaw: InflationClean[];
  scaler: ScalerStats;
  imputedCells: number;
  droppedRows: number;
  options: PrepOptions;
  preparedAt: string;
}

export interface RegressionModel {
  type: RegressionType;
  featureNames: string[];
  weights: number[]; // includes weights for engineered features
  bias: number;
  trainMetrics: { mae: number; rmse: number; r2: number };
  testMetrics: { mae: number; rmse: number; r2: number };
  testPoints: {
    id: string;
    actual: number;
    predicted: number;
    residual: number;
    boshlangichNarx: number;
    inflyatsiya: number;
    yillar: number;
  }[];
  featureImportances: { feature: string; label: string; weight: number; sharePct: number }[];
  scaler: ScalerStats;
  options: PrepOptions;
  trainedAt: string;
}

export interface InflationInput {
  label: string;
  boshlangichNarx: string; // so'm (or ming so'm — let's use ming so'm clearly or so'm cleanly!)
  inflyatsiya: string; // %
  yillar: string; // years
}

export interface InflationPrediction {
  boshlangichNarx: number;
  inflyatsiya: number;
  yillar: number;
  predictedFuturePrice: number;
  compoundFormulaPrice: number;
  purchasingPower: number; // What boshlangichNarx will be worth in today's money
  purchasingPowerLossPct: number;
  totalPriceIncreasePct: number;
  yearlySeries: {
    year: number;
    predictedPrice: number;
    purchasingPower: number;
  }[];
  explanation: string;
}

/* ==================== UNIFIED REPORTS ==================== */

export interface SavedReportItem {
  id: string;
  topic: TopicId;
  createdAt: string;
  title: string;
  inputsSummary: string;
  resultSummary: string;
  metricNote: string;
}
