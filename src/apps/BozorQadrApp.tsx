import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart2,
  BookmarkPlus,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileText,
  Play,
  PlusCircle,
  RefreshCw,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ImputeMethod,
  InflationPrediction,
  InflationRaw,
  PrepOptions,
  RegressionType,
  ScaleMethod,
} from '../types';
import {
  countInflationMissing,
  downloadCsvFile,
  generateSyntheticInflation,
  inflationToCsv,
  parseInflationCsv,
  predictInflationImpact,
  prepareInflationDataset,
  trainInflationRegression,
} from '../lib/regressionEngine';

type InfTab = 'predict' | 'data' | 'model' | 'reports';

interface SavedInfReport {
  id: string;
  time: string;
  label: string;
  startPrice: number;
  rate: number;
  years: number;
  futurePrice: number;
  purchasingPower: number;
  lossPct: number;
}

const DEFAULT_PREP: PrepOptions = { impute: 'median', scale: 'zscore', trainRatio: 0.8 };
const INIT_RAW = generateSyntheticInflation(240);
const INIT_PREP = prepareInflationDataset(INIT_RAW, DEFAULT_PREP);
const INIT_MODEL = trainInflationRegression(INIT_PREP, 'polynomial');

export const BozorQadrApp: React.FC = () => {
  const [tab, setTab] = useState<InfTab>('predict');
  const [raw, setRaw] = useState<InflationRaw[]>(INIT_RAW);
  const [source, setSource] = useState('Sintetik inflyatsiya bazasi (240 ta)');
  const [opts, setOpts] = useState<PrepOptions>(DEFAULT_PREP);
  const [prepared, setPrepared] = useState(INIT_PREP);
  const [regType, setRegType] = useState<RegressionType>('polynomial');
  const [model, setModel] = useState(INIT_MODEL);

  // Predict form state
  const [label, setLabel] = useState("Oylik iste'mol savati");
  const [startPrice, setStartPrice] = useState('1000');
  const [rate, setRate] = useState('10.5');
  const [years, setYears] = useState('5');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [result, setResult] = useState<InflationPrediction>(() =>
    predictInflationImpact(1000, 10.5, 5, INIT_MODEL)
  );
  const [savedToast, setSavedToast] = useState(false);

  // Data table
  const [page, setPage] = useState(1);
  const [csvErr, setCsvErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Reports
  const [reports, setReports] = useState<SavedInfReport[]>([]);

  const rebuild = (nextRaw: InflationRaw[], nextOpts: PrepOptions, nextType: RegressionType) => {
    const p = prepareInflationDataset(nextRaw, nextOpts);
    const m = trainInflationRegression(p, nextType);
    setPrepared(p);
    setModel(m);
    const sp = Number(startPrice);
    const rt = Number(rate);
    const yr = Number(years);
    if (Number.isFinite(sp) && sp > 0 && Number.isFinite(rt) && rt > 0 && Number.isFinite(yr) && yr >= 1) {
      setResult(predictInflationImpact(sp, rt, Math.round(yr), m));
    }
  };

  const handlePredict = (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const sp = Number(startPrice);
    const rt = Number(rate);
    const yr = Number(years);

    if (!startPrice.trim() || !rate.trim() || !years.trim()) {
      return setFormErr("Boshlang'ich narx, inflyatsiya va yillar sonini to'liq kiriting.");
    }
    if (!Number.isFinite(sp) || sp <= 0 || sp > 1000000) {
      return setFormErr("Boshlang'ich narx 0 dan katta musbat son bo'lishi kerak.");
    }
    if (!Number.isFinite(rt) || rt <= 0 || rt > 100) {
      return setFormErr("Yillik inflyatsiya darajasi 0.1% dan 100% gacha bo'lishi kerak.");
    }
    if (!Number.isFinite(yr) || yr < 1 || yr > 30 || !Number.isInteger(yr)) {
      return setFormErr("Yillar soni 1 dan 30 gacha butun son bo'lishi kerak.");
    }

    setResult(predictInflationImpact(sp, rt, yr, model));
  };

  const handleSave = () => {
    setReports((prev) => [
      {
        id: `BQ-${String(prev.length + 1).padStart(3, '0')}`,
        time: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
        label: label || 'Inflyatsiya hisobi',
        startPrice: result.boshlangichNarx,
        rate: result.inflyatsiya,
        years: result.yillar,
        futurePrice: result.predictedFuturePrice,
        purchasingPower: result.purchasingPower,
        lossPct: result.purchasingPowerLossPct,
      },
      ...prev,
    ]);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1600);
  };

  const handleUploadCsv = (file: File) => {
    setCsvErr(null);
    if (!file.name.toLowerCase().endsWith('.csv')) {
      return setCsvErr("Faqat .csv fayl yuklash mumkin.");
    }
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseInflationCsv(String(reader.result ?? ''));
      if (parsed.error) return setCsvErr(parsed.error);
      setRaw(parsed.rows);
      setSource(`CSV: ${file.name}`);
      rebuild(parsed.rows, opts, regType);
      setPage(1);
    };
    reader.readAsText(file);
  };

  const missingCount = useMemo(() => countInflationMissing(raw), [raw]);
  const totalPages = Math.max(1, Math.ceil(raw.length / 10));
  const pageRows = raw.slice((page - 1) * 10, page * 10);

  const navItems: { id: InfTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'predict', label: 'Inflyatsiya kalkulyatori', icon: Calculator },
    { id: 'data', label: "Ma'lumotlar", icon: Database },
    { id: 'model', label: 'Regressiya va Baholash', icon: BarChart2 },
    { id: 'reports', label: 'Hisobot (CSV)', icon: FileText },
  ];

  return (
    <div
      className="min-h-screen flex flex-col bg-[#FAF8F5] text-stone-900"
      style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}
    >
      {/* Top Warm Charcoal & Amber Horizontal Header */}
      <header className="sticky top-0 z-30 bg-[#18181B] text-stone-100 border-b-2 border-amber-500">
        <div className="max-w-[1140px] mx-auto px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-stone-950 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-base tracking-tight leading-none">
                Bozor<span className="text-amber-400">Qadr</span>
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">
                Inflyatsiya ta&apos;siri va xarid qobiliyati · Regressiya
              </div>
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.id === 'reports' && reports.length > 0 && (
                    <span className="mono-num text-[10px] px-1.5 rounded-full bg-stone-950/20">
                      {reports.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:block mono-num text-[11px] text-stone-400">
            Test R²: <strong className="text-amber-400">{model.testMetrics.r2.toFixed(3)}</strong>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1140px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {tab === 'predict' && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-stone-900">
                  Inflyatsiya ta&apos;sirini baholash (Regressiya)
                </h1>
                <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                  Boshlang&apos;ich narx, yillik inflyatsiya va yillar soniga ko&apos;ra kelajak narx va pulning xarid qobiliyatini hisoblang.
                </p>
              </div>
              <span className="text-[11px] px-2.5 py-1 rounded-md bg-amber-100/80 text-amber-900 font-medium">
                O&apos;quv/simulyatsiya · Sun&apos;iy o&apos;quv bazasi
              </span>
            </div>

            {formErr && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formErr}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handlePredict}
                className="lg:col-span-4 bg-white border border-stone-200 rounded-lg p-5 space-y-4"
              >
                <h2 className="text-sm font-bold text-stone-900">Kirish parametrlari</h2>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Tovar / Ssenariy nomi</label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5] text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Boshlang&apos;ich narx (ming so&apos;m)
                  </label>
                  <input
                    type="number"
                    step="10"
                    value={startPrice}
                    onChange={(e) => setStartPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5] text-xs mono-num"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Inflyatsiya (%/yil)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5] text-xs mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Yillar (1–30)</label>
                    <input
                      type="number"
                      step="1"
                      value={years}
                      onChange={(e) => setYears(e.target.value)}
                      className="w-full px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5] text-xs mono-num"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                >
                  Hisoblash (Regressiya)
                </button>
              </form>

              <div className="lg:col-span-8 space-y-5">
                <div className="bg-white border border-stone-200 rounded-lg p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-stone-900">Bashorat natijalari</h2>
                    <button
                      onClick={handleSave}
                      className="px-3.5 py-1.5 rounded-md bg-[#18181B] hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {savedToast ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                      <span>{savedToast ? 'Saqlandi' : 'Hisobotga saqlash'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200">
                      <div className="text-[11px] text-stone-600">Kelajak narx (Model)</div>
                      <div className="mono-num text-xl font-bold text-amber-800 mt-1">
                        {result.predictedFuturePrice.toLocaleString('uz-UZ')} ming
                      </div>
                      <div className="mono-num text-[11px] text-amber-700">+{result.totalPriceIncreasePct}% o&apos;sish</div>
                    </div>

                    <div className="p-3.5 rounded-md bg-rose-50 border border-rose-200">
                      <div className="text-[11px] text-stone-600">Pulning xarid qobiliyati</div>
                      <div className="mono-num text-xl font-bold text-rose-700 mt-1">
                        {result.purchasingPower.toLocaleString('uz-UZ')} ming
                      </div>
                      <div className="mono-num text-[11px] text-rose-600">−{result.purchasingPowerLossPct}% qadrsizlanish</div>
                    </div>

                    <div className="p-3.5 rounded-md bg-[#FAF8F5] border border-stone-200">
                      <div className="text-[11px] text-stone-500">Nazariy formula P·(1+r)ⁿ</div>
                      <div className="mono-num text-lg font-bold text-stone-800 mt-1">
                        {result.compoundFormulaPrice.toLocaleString('uz-UZ')} ming
                      </div>
                      <div className="text-[11px] text-stone-400">Taqqoslash uchun</div>
                    </div>
                  </div>

                  <p className="text-xs text-stone-600 bg-[#FAF8F5] border-l-2 border-amber-500 px-3.5 py-2.5 leading-relaxed">
                    {result.explanation}
                  </p>
                </div>

                <div className="bg-white border border-stone-200 rounded-lg p-5">
                  <h3 className="text-xs font-bold text-stone-900 mb-3">
                    Yillar bo&apos;yicha narx o&apos;sishi va xarid qobiliyati pasayishi (ming so&apos;m)
                  </h3>
                  <div className="h-[230px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={result.yearlySeries} margin={{ top: 8, right: 16, left: -4, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#D6D3D1" strokeOpacity={0.5} />
                        <XAxis dataKey="year" tickFormatter={(v) => `${v}-yil`} tick={{ fontSize: 11 }} stroke="#78716C" />
                        <YAxis tick={{ fontSize: 11 }} stroke="#78716C" />
                        <Tooltip formatter={(v: number) => [`${v.toLocaleString('uz-UZ')} ming so'm`, '']} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Area type="monotone" dataKey="predictedPrice" name="Bashorat narxi" stroke="#D97706" fill="#D97706" fillOpacity={0.18} strokeWidth={2.5} />
                        <Area type="monotone" dataKey="purchasingPower" name="Xarid qobiliyati" stroke="#DC2626" fill="#DC2626" fillOpacity={0.12} strokeWidth={2.2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'data' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-stone-900">Inflyatsiya bazasi ({source})</h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Jami: <strong className="mono-num">{raw.length}</strong> · Train:{' '}
                  <strong className="mono-num">{prepared.trainRaw.length}</strong> / Test:{' '}
                  <strong className="mono-num">{prepared.testRaw.length}</strong> · Bo&apos;sh kataklar:{' '}
                  <strong className="mono-num">{missingCount}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => e.target.files?.[0] && handleUploadCsv(e.target.files[0])} />
                <button onClick={() => fileRef.current?.click()} className="px-3 py-2 rounded-md border border-stone-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> CSV yuklash
                </button>
                <button onClick={() => downloadCsvFile(inflationToCsv(raw), 'bozorqadr_inflyatsiya.csv')} className="px-3 py-2 rounded-md border border-stone-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> CSV eksport
                </button>
                <button
                  onClick={() => {
                    setRaw(INIT_RAW);
                    setSource('Sintetik inflyatsiya bazasi (240 ta)');
                    rebuild(INIT_RAW, opts, regType);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-md bg-[#18181B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Namuna baza
                </button>
              </div>
            </div>

            {csvErr && <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-xs">{csvErr}</div>}

            <div className="bg-white border border-stone-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-stone-600 mb-1">Bo&apos;sh qiymatlar</label>
                <select
                  value={opts.impute}
                  onChange={(e) => {
                    const n = { ...opts, impute: e.target.value as ImputeMethod };
                    setOpts(n);
                    rebuild(raw, n, regType);
                  }}
                  className="w-full px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5]"
                >
                  <option value="median">Mediana bilan to&apos;ldirish</option>
                  <option value="mean">O&apos;rtacha bilan to&apos;ldirish</option>
                  <option value="drop">Bo&apos;sh qatorlarni o&apos;chirish</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-stone-600 mb-1">Masshtablash</label>
                <select
                  value={opts.scale}
                  onChange={(e) => {
                    const n = { ...opts, scale: e.target.value as ScaleMethod };
                    setOpts(n);
                    rebuild(raw, n, regType);
                  }}
                  className="w-full px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5]"
                >
                  <option value="zscore">Z-score (μ=0, σ=1)</option>
                  <option value="minmax">Min-Max [0, 1]</option>
                  <option value="none">Masshtablashsiz</option>
                </select>
              </div>
              <div>
                <div className="flex justify-between font-semibold text-stone-600 mb-1.5">
                  <span>Train / Test</span>
                  <span className="mono-num text-amber-700">{Math.round(opts.trainRatio * 100)}% / {Math.round((1 - opts.trainRatio) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={90}
                  step={5}
                  value={Math.round(opts.trainRatio * 100)}
                  onChange={(e) => {
                    const n = { ...opts, trainRatio: Number(e.target.value) / 100 };
                    setOpts(n);
                    rebuild(raw, n, regType);
                  }}
                  className="w-full lab-slider"
                />
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] text-stone-500 border-b border-stone-200">
                    <tr>
                      <th className="px-4 py-2.5">ID (matn)</th>
                      <th className="px-4 py-2.5">Boshlang&apos;ich narx (ming)</th>
                      <th className="px-4 py-2.5">Inflyatsiya (%)</th>
                      <th className="px-4 py-2.5">Yillar (int)</th>
                      <th className="px-4 py-2.5 text-right">Kelajak narx (ming)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 mono-num">
                    {pageRows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 font-semibold">{r.id}</td>
                        <td className="px-4 py-2.5">{r.boshlangichNarx ?? <span className="text-amber-600">NULL</span>}</td>
                        <td className="px-4 py-2.5">{r.inflyatsiya !== null ? `${r.inflyatsiya}%` : <span className="text-amber-600">NULL</span>}</td>
                        <td className="px-4 py-2.5">{r.yillar ?? <span className="text-amber-600">NULL</span>}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-amber-700">{r.kelajakNarx ?? <span className="text-amber-600">NULL</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 border-t border-stone-200 flex items-center justify-between text-xs text-stone-500">
                <span className="mono-num">Sahifa {page} / {totalPages}</span>
                <div className="flex gap-1.5">
                  <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1 rounded border border-stone-300 disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" /></button>
                  <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="p-1 rounded border border-stone-300 disabled:opacity-40"><ChevronRight className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'model' && (
          <div className="space-y-5">
            <div className="bg-white border border-stone-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-stone-900">Regressiya modeli va baholash</h1>
                <p className="text-xs text-stone-500 mt-0.5">Metrikalar alohida Test to&apos;plamida ({model.testPoints.length} ta kuzatuv) hisoblangan</p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={regType}
                  onChange={(e) => {
                    const nt = e.target.value as RegressionType;
                    setRegType(nt);
                    rebuild(raw, opts, nt);
                  }}
                  className="px-3 py-2 rounded-md border border-stone-300 bg-[#FAF8F5] text-xs font-semibold"
                >
                  <option value="polynomial">Polinomial regressiya</option>
                  <option value="linear">Chiziqli regressiya (OLS)</option>
                </select>
                <button onClick={() => rebuild(raw, opts, regType)} className="px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 fill-current" /> Qayta o&apos;qitish
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-stone-200 rounded-lg p-4">
                <div className="text-xs text-stone-500">Test R² (Determinatsiya)</div>
                <div className="mono-num text-2xl font-bold text-amber-700 mt-1">{model.testMetrics.r2.toFixed(4)}</div>
                <div className="text-[11px] text-stone-400">Train R²: {model.trainMetrics.r2.toFixed(4)}</div>
              </div>
              <div className="bg-white border border-stone-200 rounded-lg p-4">
                <div className="text-xs text-stone-500">Test MAE</div>
                <div className="mono-num text-2xl font-bold text-stone-900 mt-1">{model.testMetrics.mae} <span className="text-xs font-normal">ming</span></div>
                <div className="text-[11px] text-stone-400">Train MAE: {model.trainMetrics.mae}</div>
              </div>
              <div className="bg-white border border-stone-200 rounded-lg p-4">
                <div className="text-xs text-stone-500">Test RMSE</div>
                <div className="mono-num text-2xl font-bold text-stone-900 mt-1">{model.testMetrics.rmse} <span className="text-xs font-normal">ming</span></div>
                <div className="text-[11px] text-stone-400">Train RMSE: {model.trainMetrics.rmse}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-stone-200 rounded-lg p-5">
                <h2 className="text-sm font-bold text-stone-900 mb-3">Haqiqiy vs Bashorat qilingan narx (Test)</h2>
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 6, right: 12, left: -4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#D6D3D1" strokeOpacity={0.5} />
                      <XAxis type="number" dataKey="actual" name="Haqiqiy" tick={{ fontSize: 11 }} stroke="#78716C" />
                      <YAxis type="number" dataKey="predicted" name="Bashorat" tick={{ fontSize: 11 }} stroke="#78716C" />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                      <ReferenceLine
                        segment={[
                          { x: 0, y: 0 },
                          {
                            x: Math.max(...model.testPoints.map((p) => p.actual), 1000),
                            y: Math.max(...model.testPoints.map((p) => p.actual), 1000),
                          },
                        ]}
                        stroke="#A8A29E"
                        strokeDasharray="4 4"
                      />
                      <Scatter name="Test nuqtalari" data={model.testPoints} fill="#D97706" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-stone-200 rounded-lg p-5">
                <h2 className="text-sm font-bold text-stone-900 mb-3">Omillar ta&apos;sir ulushi (Izoh)</h2>
                <div className="space-y-2.5 text-xs">
                  {model.featureImportances.map((f) => (
                    <div key={f.feature} className="space-y-1">
                      <div className="flex justify-between">
                        <span className="font-medium text-stone-700">{f.label}</span>
                        <span className="mono-num font-bold text-amber-700">{f.sharePct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                        <div style={{ width: `${Math.min(100, f.sharePct * 1.6)}%` }} className="h-full bg-amber-500 rounded-full" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-stone-900">Saqlangan inflyatsiya hisobotlari</h1>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    const now = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
                    const items: SavedInfReport[] = model.testPoints.slice(0, 6).map((pt, i) => {
                      const pp = Number((pt.boshlangichNarx / Math.pow(1 + pt.inflyatsiya / 100, pt.yillar)).toFixed(1));
                      return {
                        id: `TST-${String(reports.length + i + 1).padStart(3, '0')}`,
                        time: now,
                        label: pt.id,
                        startPrice: pt.boshlangichNarx,
                        rate: pt.inflyatsiya,
                        years: pt.yillar,
                        futurePrice: pt.predicted,
                        purchasingPower: pp,
                        lossPct: Number(((1 - pp / pt.boshlangichNarx) * 100).toFixed(1)),
                      };
                    });
                    setReports((prev) => [...items, ...prev]);
                  }}
                  className="px-3.5 py-2 rounded-md border border-amber-500/50 bg-amber-50 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Testdan 6 ta kuzatuv qo&apos;shish
                </button>
                <button
                  disabled={!reports.length}
                  onClick={() => {
                    const hdr = 'id,vaqt,nomi,boshlangich_narx,inflyatsiya_pct,yillar,kelajak_narx,xarid_qobiliyati,qadrsizlanish_pct';
                    const body = reports.map((r) => [r.id, r.time, `"${r.label}"`, r.startPrice, r.rate, r.years, r.futurePrice, r.purchasingPower, r.lossPct].join(','));
                    downloadCsvFile([hdr, ...body].join('\n'), 'bozorqadr_hisobot.csv');
                  }}
                  className="px-4 py-2 rounded-md bg-[#18181B] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> CSV yuklab olish
                </button>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              {reports.length === 0 ? (
                <div className="p-10 text-center text-xs text-stone-500">
                  Hozircha saqlangan hisobot yo&apos;q. &ldquo;Inflyatsiya kalkulyatori&rdquo; bo&apos;limidan saqlang.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF8F5] text-stone-500 border-b border-stone-200">
                      <tr>
                        <th className="px-4 py-2.5">ID / Vaqt</th>
                        <th className="px-4 py-2.5">Nomi</th>
                        <th className="px-4 py-2.5">Boshlang&apos;ich / Inf / Yil</th>
                        <th className="px-4 py-2.5">Kelajak narx</th>
                        <th className="px-4 py-2.5">Xarid qobiliyati</th>
                        <th className="px-4 py-2.5 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {reports.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 mono-num">{r.id} · {r.time}</td>
                          <td className="px-4 py-2.5 font-semibold">{r.label}</td>
                          <td className="px-4 py-2.5 mono-num text-stone-500">{r.startPrice} ming · {r.rate}% · {r.years} yil</td>
                          <td className="px-4 py-2.5 mono-num font-bold text-amber-700">{r.futurePrice} ming</td>
                          <td className="px-4 py-2.5 mono-num font-bold text-rose-700">{r.purchasingPower} ming (−{r.lossPct}%)</td>
                          <td className="px-4 py-2.5 text-right">
                            <button onClick={() => setReports((p) => p.filter((x) => x.id !== r.id))} className="text-stone-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
