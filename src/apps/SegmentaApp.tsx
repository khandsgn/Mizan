import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  Play,
  PlusCircle,
  RefreshCw,
  Target,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CustomerClusterPrediction,
  CustomerRaw,
  ImputeMethod,
  PrepOptions,
  ScaleMethod,
} from '../types';
import {
  countCustomerMissing,
  customersToCsv,
  generateSyntheticCustomers,
  parseCustomersCsv,
  predictCustomerCluster,
  prepareCustomerDataset,
  trainKMeansModel,
} from '../lib/kmeansEngine';
import { downloadCsvFile } from '../lib/regressionEngine';

type SegTab = 'predict' | 'data' | 'model' | 'reports';

interface SavedSegReport {
  id: string;
  time: string;
  name: string;
  daromad: number;
  xarajat: number;
  omonat: number;
  tranzaksiyalar: number;
  segment: string;
  distance: string;
}

const DEFAULT_PREP: PrepOptions = { impute: 'median', scale: 'zscore', trainRatio: 0.8 };
const INIT_RAW = generateSyntheticCustomers(300);
const INIT_PREP = prepareCustomerDataset(INIT_RAW, DEFAULT_PREP);
const INIT_MODEL = trainKMeansModel(INIT_PREP, 4, 50);

export const SegmentaApp: React.FC = () => {
  const [tab, setTab] = useState<SegTab>('predict');
  const [raw, setRaw] = useState<CustomerRaw[]>(INIT_RAW);
  const [source, setSource] = useState('Sintetik bank bazasi (300 ta)');
  const [opts, setOpts] = useState<PrepOptions>(DEFAULT_PREP);
  const [prepared, setPrepared] = useState(INIT_PREP);
  const [kValue, setKValue] = useState(4);
  const [model, setModel] = useState(INIT_MODEL);

  // Predict form state
  const [name, setName] = useState('Mijoz #A-01');
  const [daromad, setDaromad] = useState('16.5');
  const [xarajat, setXarajat] = useState('7.2');
  const [omonat, setOmonat] = useState('58.0');
  const [tranz, setTranz] = useState('42');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [result, setResult] = useState<CustomerClusterPrediction>(() =>
    predictCustomerCluster({ daromad: 16.5, xarajat: 7.2, omonat: 58.0, tranzaksiyalar: 42 }, INIT_MODEL)
  );
  const [savedToast, setSavedToast] = useState(false);

  // Data table pagination & upload
  const [page, setPage] = useState(1);
  const [csvErr, setCsvErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Reports
  const [reports, setReports] = useState<SavedSegReport[]>([]);

  const rebuild = (nextRaw: CustomerRaw[], nextOpts: PrepOptions, nextK: number) => {
    const p = prepareCustomerDataset(nextRaw, nextOpts);
    const m = trainKMeansModel(p, nextK, 50);
    setPrepared(p);
    setModel(m);
    const d = Number(daromad);
    const x = Number(xarajat);
    const o = Number(omonat);
    const t = Number(tranz);
    if (Number.isFinite(d) && d > 0 && Number.isFinite(x) && Number.isFinite(o) && Number.isFinite(t)) {
      setResult(predictCustomerCluster({ daromad: d, xarajat: x, omonat: o, tranzaksiyalar: Math.round(t) }, m));
    }
  };

  const handlePredict = (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const d = Number(daromad);
    const x = Number(xarajat);
    const o = Number(omonat);
    const t = Number(tranz);

    if (!daromad.trim() || !xarajat.trim() || !omonat.trim() || !tranz.trim()) {
      return setFormErr("Barcha maydonlarni to'ldiring.");
    }
    if (!Number.isFinite(d) || d <= 0 || d > 500) {
      return setFormErr("Oylik daromad 0 dan 500 mln so'mgacha bo'lishi kerak.");
    }
    if (!Number.isFinite(x) || x < 0 || x > d * 2) {
      return setFormErr("Oylik xarajat manfiy yoki mantiqsiz katta bo'lishi mumkin emas.");
    }
    if (!Number.isFinite(o) || o < 0 || o > 5000) {
      return setFormErr("Omonat miqdori 0 dan 5000 mln so'mgacha bo'lishi kerak.");
    }
    if (!Number.isFinite(t) || t < 0 || t > 1000) {
      return setFormErr("Tranzaksiyalar soni 0 dan 1000 gacha bo'lishi kerak.");
    }

    setResult(predictCustomerCluster({ daromad: d, xarajat: x, omonat: o, tranzaksiyalar: Math.round(t) }, model));
  };

  const handleSave = () => {
    setReports((prev) => [
      {
        id: `SEG-${String(prev.length + 1).padStart(3, '0')}`,
        time: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
        name: name || 'Yangi mijoz',
        daromad: result.rawValues.daromad,
        xarajat: result.rawValues.xarajat,
        omonat: result.rawValues.omonat,
        tranzaksiyalar: result.rawValues.tranzaksiyalar,
        segment: result.profile.label,
        distance: result.distances[0]?.distance.toFixed(3) ?? '0.000',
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
      const parsed = parseCustomersCsv(String(reader.result ?? ''));
      if (parsed.error) return setCsvErr(parsed.error);
      setRaw(parsed.rows);
      setSource(`CSV: ${file.name}`);
      rebuild(parsed.rows, opts, kValue);
      setPage(1);
    };
    reader.readAsText(file);
  };

  const trainScatter = useMemo(
    () =>
      model.profiles.map((p) => ({
        profile: p,
        points: prepared.trainRaw
          .map((r, i) => ({ x: r.daromad, y: r.omonat, id: r.id, c: model.trainAssignments[i] }))
          .filter((pt) => pt.c === p.clusterId),
      })),
    [prepared, model]
  );

  const testScatter = useMemo(
    () =>
      model.profiles.map((p) => ({
        profile: p,
        points: prepared.testRaw
          .map((r, i) => ({ x: r.daromad, y: r.omonat, id: r.id, c: model.testAssignments[i] }))
          .filter((pt) => pt.c === p.clusterId),
      })),
    [prepared, model]
  );

  const missingCount = useMemo(() => countCustomerMissing(raw), [raw]);
  const totalPages = Math.max(1, Math.ceil(raw.length / 10));
  const pageRows = raw.slice((page - 1) * 10, page * 10);

  const navItems: { id: SegTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'predict', label: 'Mijozni guruhlash', icon: Target },
    { id: 'data', label: "Ma'lumotlar bazasi", icon: Database },
    { id: 'model', label: 'Model va Baholash', icon: BarChart3 },
    { id: 'reports', label: 'Hisobot (CSV)', icon: FileSpreadsheet },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-slate-900">
      {/* Left Banking Navy Sidebar */}
      <aside className="lg:w-[250px] bg-[#0B1F3A] text-white shrink-0 flex flex-col justify-between">
        <div>
          <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 text-[#0B1F3A] flex items-center justify-center font-extrabold">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-extrabold text-lg tracking-tight leading-none">
                Segmenta
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Bank Mijozlari · K-means</div>
            </div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-emerald-500 text-[#0B1F3A]'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'reports' && reports.length > 0 && (
                    <span className="mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-white/20">
                      {reports.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-4 m-3 rounded-xl bg-white/5 border border-white/10 text-[11px] space-y-1.5 text-slate-300">
          <div className="flex justify-between">
            <span>Algoritm:</span>
            <strong className="text-emerald-400">K-means++ (K={kValue})</strong>
          </div>
          <div className="flex justify-between">
            <span>Test Silhouette:</span>
            <strong className="mono-num text-white">{model.testSilhouette.toFixed(3)}</strong>
          </div>
          <div className="flex justify-between">
            <span>Mijozlar soni:</span>
            <strong className="mono-num text-white">{raw.length} ta</strong>
          </div>
          <div className="pt-2 border-t border-white/10 text-[10px] text-slate-400 leading-snug">
            O&apos;quv loyihasi · Namunaviy ma&apos;lumotlar sun&apos;iy yaratilgan.
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 p-5 sm:p-8 max-w-[1120px] w-full mx-auto space-y-6">
        {tab === 'predict' && (
          <>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#0B1F3A]">
                Bank mijozlarini guruhlash (K-means)
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Oylik daromad, xarajat, omonat va tranzaksiyalar soni asosida mijoz segmentini aniqlang.
              </p>
            </div>

            {formErr && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formErr}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handlePredict}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4"
              >
                <h2 className="text-sm font-bold text-[#0B1F3A]">Mijoz ko&apos;rsatkichlari</h2>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Mijoz nomi / ID</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Daromad (mln so&apos;m)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={daromad}
                      onChange={(e) => setDaromad(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Xarajat (mln so&apos;m)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={xarajat}
                      onChange={(e) => setXarajat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Omonat (mln so&apos;m)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={omonat}
                      onChange={(e) => setOmonat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Tranzaksiyalar soni</label>
                    <input
                      type="number"
                      step="1"
                      value={tranz}
                      onChange={(e) => setTranz(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs mono-num"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132F55] text-white text-xs font-bold transition-colors"
                >
                  Guruhni aniqlash
                </button>
              </form>

              <div className="lg:col-span-7 space-y-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500">Aniqlangan klaster</div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: result.profile.color }} />
                        <span className="font-display text-xl font-extrabold text-[#0B1F3A]">
                          {result.profile.label}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={handleSave}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {savedToast ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                      <span>{savedToast ? 'Saqlandi' : 'Hisobotga saqlash'}</span>
                    </button>
                  </div>

                  <p className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl leading-relaxed">
                    {result.explanation}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {result.distances.map((d, i) => (
                      <div
                        key={d.clusterId}
                        className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between ${
                          i === 0 ? 'border-emerald-500 bg-emerald-50/70 font-bold' : 'border-slate-200'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                          <span className="truncate">{d.label}</span>
                        </span>
                        <span className="mono-num ml-2">{d.distance.toFixed(3)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                  <h3 className="text-xs font-bold text-[#0B1F3A] mb-3">
                    Klasterlar diagrammasi (Daromad vs Omonat · qizil yulduz — yangi mijoz)
                  </h3>
                  <div className="h-[230px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#CBD5E1" strokeOpacity={0.5} />
                        <XAxis type="number" dataKey="x" name="Daromad" unit=" mln" tick={{ fontSize: 11 }} stroke="#64748B" />
                        <YAxis type="number" dataKey="y" name="Omonat" unit=" mln" tick={{ fontSize: 11 }} stroke="#64748B" />
                        <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                        {trainScatter.map((g) => (
                          <Scatter key={g.profile.clusterId} name={g.profile.label} data={g.points} fill={g.profile.color} fillOpacity={0.55} />
                        ))}
                        <Scatter
                          name="Yangi mijoz"
                          data={[{ x: result.rawValues.daromad, y: result.rawValues.omonat }]}
                          fill="#DC2626"
                          shape="star"
                        />
                      </ScatterChart>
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
                <h1 className="font-display text-xl font-extrabold text-[#0B1F3A]">
                  Mijozlar bazasi ({source})
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jami: <strong className="mono-num">{raw.length}</strong> · Train:{' '}
                  <strong className="mono-num">{prepared.trainRaw.length}</strong> / Test:{' '}
                  <strong className="mono-num">{prepared.testRaw.length}</strong> · Bo&apos;sh kataklar:{' '}
                  <strong className="mono-num">{missingCount}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => e.target.files?.[0] && handleUploadCsv(e.target.files[0])} />
                <button onClick={() => fileRef.current?.click()} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> CSV yuklash
                </button>
                <button onClick={() => downloadCsvFile(customersToCsv(raw), 'segmenta_mijozlar.csv')} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> CSV eksport
                </button>
                <button
                  onClick={() => {
                    setRaw(INIT_RAW);
                    setSource('Sintetik bank bazasi (300 ta)');
                    rebuild(INIT_RAW, opts, kValue);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Namuna baza
                </button>
              </div>
            </div>

            {csvErr && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">{csvErr}</div>}

            <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Bo&apos;sh qiymatlar</label>
                <select
                  value={opts.impute}
                  onChange={(e) => {
                    const n = { ...opts, impute: e.target.value as ImputeMethod };
                    setOpts(n);
                    rebuild(raw, n, kValue);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                >
                  <option value="median">Mediana bilan to&apos;ldirish</option>
                  <option value="mean">O&apos;rtacha bilan to&apos;ldirish</option>
                  <option value="drop">Bo&apos;sh qatorlarni o&apos;chirish</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Masshtablash</label>
                <select
                  value={opts.scale}
                  onChange={(e) => {
                    const n = { ...opts, scale: e.target.value as ScaleMethod };
                    setOpts(n);
                    rebuild(raw, n, kValue);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                >
                  <option value="zscore">Z-score (μ=0, σ=1)</option>
                  <option value="minmax">Min-Max [0, 1]</option>
                  <option value="none">Masshtablashsiz</option>
                </select>
              </div>
              <div>
                <div className="flex justify-between font-semibold text-slate-600 mb-1.5">
                  <span>Train / Test</span>
                  <span className="mono-num text-emerald-700">{Math.round(opts.trainRatio * 100)}% / {Math.round((1 - opts.trainRatio) * 100)}%</span>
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
                    rebuild(raw, n, kValue);
                  }}
                  className="w-full lab-slider"
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">Mijoz ID (matn)</th>
                      <th className="px-4 py-2.5">Oylik daromad (mln)</th>
                      <th className="px-4 py-2.5">Xarajat (mln)</th>
                      <th className="px-4 py-2.5">Omonat (mln)</th>
                      <th className="px-4 py-2.5 text-right">Tranzaksiyalar (int)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 mono-num">
                    {pageRows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 font-semibold">{r.id}</td>
                        <td className="px-4 py-2.5">{r.daromad ?? <span className="text-amber-600">NULL</span>}</td>
                        <td className="px-4 py-2.5">{r.xarajat ?? <span className="text-amber-600">NULL</span>}</td>
                        <td className="px-4 py-2.5">{r.omonat ?? <span className="text-amber-600">NULL</span>}</td>
                        <td className="px-4 py-2.5 text-right">{r.tranzaksiyalar ?? <span className="text-amber-600">NULL</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                <span className="mono-num">Sahifa {page} / {totalPages}</span>
                <div className="flex gap-1.5">
                  <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1 rounded border border-slate-300 disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" /></button>
                  <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="p-1 rounded border border-slate-300 disabled:opacity-40"><ChevronRight className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'model' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-xl font-extrabold text-[#0B1F3A]">K-means++ Modeli va Baholash</h1>
                <p className="text-xs text-slate-500 mt-0.5">Metrikalar alohida Test to&apos;plamida ({prepared.testRaw.length} ta mijoz) hisoblangan</p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={kValue}
                  onChange={(e) => {
                    const nk = Number(e.target.value);
                    setKValue(nk);
                    rebuild(raw, opts, nk);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs mono-num font-bold"
                >
                  {[2, 3, 4, 5, 6].map((k) => (
                    <option key={k} value={k}>K = {k} klaster</option>
                  ))}
                </select>
                <button onClick={() => rebuild(raw, opts, kValue)} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 fill-current" /> Qayta o&apos;qitish
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Test Silhouette Score</div>
                <div className="mono-num text-2xl font-extrabold text-emerald-600 mt-1">{model.testSilhouette.toFixed(3)}</div>
                <div className="text-[11px] text-slate-400">Train: {model.trainSilhouette.toFixed(3)}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Test WCSS (Inertia)</div>
                <div className="mono-num text-2xl font-extrabold text-[#0B1F3A] mt-1">{model.testWcss}</div>
                <div className="text-[11px] text-slate-400">Iteratsiyalar: {model.iterationsRun}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500">Davies-Bouldin Index</div>
                <div className="mono-num text-2xl font-extrabold text-[#0B1F3A] mt-1">{model.daviesBouldin.toFixed(3)}</div>
                <div className="text-[11px] text-slate-400">0 ga yaqin bo&apos;lsa yaxshiroq</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Test to&apos;plami klasterlari (Daromad vs Omonat)</h2>
                <div className="h-[235px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 6, right: 12, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#CBD5E1" strokeOpacity={0.5} />
                      <XAxis type="number" dataKey="x" name="Daromad" unit=" mln" tick={{ fontSize: 11 }} stroke="#64748B" />
                      <YAxis type="number" dataKey="y" name="Omonat" unit=" mln" tick={{ fontSize: 11 }} stroke="#64748B" />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      {testScatter.map((g) => (
                        <Scatter key={g.profile.clusterId} name={g.profile.label} data={g.points} fill={g.profile.color} />
                      ))}
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Tirsak usuli (Elbow — WCSS va Silhouette)</h2>
                <div className="h-[235px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={model.elbowCurve} margin={{ top: 6, right: 12, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#CBD5E1" strokeOpacity={0.5} />
                      <XAxis dataKey="k" tickFormatter={(v) => `K=${v}`} tick={{ fontSize: 11 }} stroke="#64748B" />
                      <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#0B1F3A" />
                      <YAxis yAxisId="right" orientation="right" domain={[0, 1]} tick={{ fontSize: 11 }} stroke="#10B981" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Line yAxisId="left" type="monotone" dataKey="wcss" name="WCSS" stroke="#0B1F3A" strokeWidth={2.5} />
                      <Line yAxisId="right" type="monotone" dataKey="silhouette" name="Silhouette" stroke="#10B981" strokeWidth={2.2} strokeDasharray="4 3" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-[#0B1F3A]">
                Klaster markazlari (Sentroidlar izohi)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">Segment</th>
                      <th className="px-4 py-2.5">Daromad</th>
                      <th className="px-4 py-2.5">Xarajat</th>
                      <th className="px-4 py-2.5">Omonat</th>
                      <th className="px-4 py-2.5">Tranzaksiya</th>
                      <th className="px-4 py-2.5">Tavsiya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {model.profiles.map((p) => (
                      <tr key={p.clusterId}>
                        <td className="px-4 py-2.5 font-bold flex items-center gap-2 whitespace-nowrap">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                          {p.label}
                        </td>
                        <td className="px-4 py-2.5 mono-num">{p.centroidRaw.daromad} mln</td>
                        <td className="px-4 py-2.5 mono-num">{p.centroidRaw.xarajat} mln</td>
                        <td className="px-4 py-2.5 mono-num">{p.centroidRaw.omonat} mln</td>
                        <td className="px-4 py-2.5 mono-num">{p.centroidRaw.tranzaksiyalar} ta</td>
                        <td className="px-4 py-2.5 text-slate-500">{p.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-xl font-extrabold text-[#0B1F3A]">Saqlangan guruhlash hisobotlari</h1>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    const now = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
                    const items: SavedSegReport[] = prepared.testRaw.slice(0, 6).map((r, i) => {
                      const prof = model.profiles.find((p) => p.clusterId === model.testAssignments[i]) ?? model.profiles[0];
                      return {
                        id: `TST-${String(reports.length + i + 1).padStart(3, '0')}`,
                        time: now,
                        name: r.id,
                        daromad: r.daromad,
                        xarajat: r.xarajat,
                        omonat: r.omonat,
                        tranzaksiyalar: r.tranzaksiyalar,
                        segment: prof.label,
                        distance: `Sil ${model.testSilhouette}`,
                      };
                    });
                    setReports((prev) => [...items, ...prev]);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-emerald-600/40 bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Testdan 6 ta mijoz qo&apos;shish
                </button>
                <button
                  disabled={!reports.length}
                  onClick={() => {
                    const hdr = 'id,vaqt,mijoz,daromad,xarajat,omonat,tranzaksiyalar,segment,masofa';
                    const body = reports.map((r) => [r.id, r.time, `"${r.name}"`, r.daromad, r.xarajat, r.omonat, r.tranzaksiyalar, `"${r.segment}"`, r.distance].join(','));
                    downloadCsvFile([hdr, ...body].join('\n'), 'segmenta_hisobot.csv');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> CSV yuklab olish
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              {reports.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Hozircha saqlangan natijalar yo&apos;q. &ldquo;Mijozni guruhlash&rdquo; bo&apos;limidan saqlang.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">ID / Vaqt</th>
                        <th className="px-4 py-2.5">Mijoz</th>
                        <th className="px-4 py-2.5">Daromad / Xarajat / Omonat / Tranz</th>
                        <th className="px-4 py-2.5">Segment</th>
                        <th className="px-4 py-2.5 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {reports.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 mono-num">{r.id} · {r.time}</td>
                          <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                          <td className="px-4 py-2.5 mono-num text-slate-500">{r.daromad} / {r.xarajat} / {r.omonat} / {r.tranzaksiyalar}</td>
                          <td className="px-4 py-2.5 font-bold text-emerald-700">{r.segment}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button onClick={() => setReports((p) => p.filter((x) => x.id !== r.id))} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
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
