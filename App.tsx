
import React, { useState, useMemo, useEffect } from 'react';
import { 
  FileUp, 
  FileSpreadsheet, 
  Loader2, 
  Trash2, 
  Download, 
  AlertCircle,
  Table as TableIcon,
  Activity,
  UserCheck,
  Zap,
  FastForward,
  RotateCcw,
  ShieldAlert,
  WifiOff,
  Settings
} from 'lucide-react';
import { extractTimecardData } from './services/geminiService';
import { TimeEntry } from './types';

// @ts-ignore
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

interface DetailedError {
  title: string;
  message: string;
  type: 'quota' | 'network' | 'format' | 'empty' | 'config' | 'generic';
}

const App: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [renderScale, setRenderScale] = useState(2.5); 
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [results, setResults] = useState<TimeEntry[]>([]);
  const [summary, setSummary] = useState<{employeeName?: string, period?: string}>({});
  const [error, setError] = useState<DetailedError | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);

  useEffect(() => {
    if (!process.env.API_KEY) {
      setError({
        title: "Chave de API Ausente",
        message: "O site não detectou a variável API_KEY. Se você é o proprietário, configure-a no painel de controle da sua hospedagem (Vercel env vars).",
        type: 'config'
      });
    }
  }, []);

  const stats = useMemo(() => {
    const total = results.length;
    const withEntries = results.filter(r => r.e1 || r.s1).length;
    return { total, withEntries };
  }, [results]);

  const categorizeError = (err: any): DetailedError => {
    const msg = err?.message?.toLowerCase() || "";
    
    if (msg.includes("429") || msg.includes("quota")) {
      return {
        title: "Limite de Requisições",
        message: "O motor Gemini atingiu o limite temporário de uso gratuito. Aguarde 60 segundos.",
        type: 'quota'
      };
    }
    
    if (msg.includes("fetch") || msg.includes("network")) {
      return {
        title: "Erro de Conexão",
        message: "Não foi possível conectar aos servidores de IA. Verifique sua internet.",
        type: 'network'
      };
    }

    if (msg.includes("api_key")) {
      return {
        title: "Erro de Configuração",
        message: "A API_KEY não foi encontrada ou é inválida.",
        type: 'config'
      };
    }

    return {
      title: "Falha no Processamento",
      message: err.message || "Ocorreu um erro inesperado. Tente novamente em instantes.",
      type: 'generic'
    };
  };

  const processFile = async (file: File) => {
    if (!process.env.API_KEY) {
      setError({
        title: "Ação Bloqueada",
        message: "Configure a API_KEY nas variáveis de ambiente antes de processar.",
        type: 'config'
      });
      return;
    }
    
    setLoading(true);
    setError(null);
    setResults([]);
    
    try {
      const arrayBuffer = await file.arrayBuffer();
      let pdf;
      try {
        // @ts-ignore
        pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      } catch (e) {
        throw new Error("O arquivo PDF não é válido ou está protegido.");
      }
      
      const numPages = Math.min(pdf.numPages, 2000);
      const imageBase64List: string[] = [];
      
      setProgress({ current: 0, total: numPages });

      for (let i = 1; i <= numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: renderScale });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        if (context) {
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'medium';
        }
        await page.render({ canvasContext: context!, viewport }).promise;
        imageBase64List.push(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]);
        canvas.width = 0; canvas.height = 0;
      }

      const allEntries: TimeEntry[] = [];
      let lastSummary = {};
      const CONCURRENCY = 2;

      for (let i = 0; i < imageBase64List.length; i += CONCURRENCY) {
        const chunk = imageBase64List.slice(i, i + CONCURRENCY);
        const chunkPromises = chunk.map(async (img, idx) => {
          await new Promise(r => setTimeout(r, idx * 500));
          const data = await extractTimecardData(img);
          setProgress(prev => ({ ...prev, current: Math.min(prev.current + 1, numPages) }));
          return data;
        });

        const chunkResults = await Promise.all(chunkPromises);
        chunkResults.forEach(data => {
          if (data) {
            allEntries.push(...data.entries.filter(e => e.date));
            if (data.summary?.employeeName) lastSummary = data.summary;
          }
        });
        
        if (i + CONCURRENCY < imageBase64List.length) {
          await new Promise(r => setTimeout(r, 1500));
        }
      }

      setResults(allEntries.sort((a,b) => a.date.localeCompare(b.date)));
      setSummary(lastSummary);
      
      if (allEntries.length === 0) throw new Error("Nenhum dado legível encontrado.");
    } catch (err: any) {
      setError(categorizeError(err));
    } finally {
      setLoading(false);
      setProgress({ current: 0, total: 0 });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLastFile(file);
    processFile(file);
  };

  const exportToCsv = () => {
    const header = "Data;Entrada 1;Saída 1;Entrada 2;Saída 2;Observações";
    const rows = results.map(r => `${r.date};${r.e1||""};${r.s1||""};${r.e2||""};${r.s2||""};${r.obs||""}`);
    const blob = new Blob(["\uFEFF" + [header, ...rows].join("\n")], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `ponto_pje_calc_${Date.now()}.csv`;
    link.click();
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-4 md:p-8 text-slate-900 font-sans selection:bg-indigo-100">
      <div className="max-w-7xl mx-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 bg-white p-8 rounded-[2.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.02)] border border-slate-100">
          <div className="flex items-center gap-6">
            <div className="p-5 bg-indigo-600 rounded-3xl text-white shadow-xl shadow-indigo-100">
              <FastForward size={32} />
            </div>
            <div>
              <h1 className="text-3xl font-black text-slate-800 tracking-tighter uppercase italic">Ponto<span className="text-indigo-600">AI</span></h1>
              <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] mt-1">Ready for Vercel • High Performance OCR</p>
            </div>
          </div>
          
          {results.length > 0 && (
            <div className="flex gap-8 bg-slate-50 px-8 py-4 rounded-2xl border border-slate-100">
              <div className="text-center">
                <p className="text-[10px] font-black text-slate-400 uppercase">Registros</p>
                <p className="text-xl font-black text-slate-800">{stats.total}</p>
              </div>
              <div className="text-center border-l border-slate-200 pl-8">
                <p className="text-[10px] font-black text-slate-400 uppercase">Batidas</p>
                <p className="text-xl font-black text-indigo-600">{stats.withEntries}</p>
              </div>
            </div>
          )}
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
              <h2 className="text-xs font-black text-slate-800 uppercase tracking-widest mb-8 flex items-center gap-2">
                <Settings size={16} className="text-indigo-600" />
                Configurações do Motor
              </h2>

              <div className="space-y-8">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase mb-4 block tracking-widest">Resolução (Scale)</label>
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-1.5 rounded-2xl">
                    {[2.0, 2.5, 3.5].map(v => (
                      <button 
                        key={v}
                        onClick={() => setRenderScale(v)}
                        className={`py-3 rounded-xl text-[10px] font-black transition-all ${renderScale === v ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-600'}`}
                      >
                        {v === 2.0 ? 'STD' : v === 2.5 ? 'HD' : 'MAX'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative group">
                  <input type="file" className="hidden" id="file-upload" accept=".pdf" onChange={handleFileUpload} disabled={loading} />
                  <label htmlFor="file-upload" className={`flex flex-col items-center justify-center p-12 rounded-[2.5rem] border-2 border-dashed transition-all cursor-pointer ${loading ? 'bg-slate-50 border-slate-200 pointer-events-none opacity-50' : 'bg-indigo-50/20 border-indigo-100 hover:border-indigo-600 hover:bg-white hover:shadow-2xl hover:shadow-indigo-100/40'}`}>
                    <FileUp size={48} className={`mb-4 transition-transform ${loading ? 'text-slate-200 animate-pulse' : 'text-indigo-600 group-hover:-translate-y-2'}`} />
                    <span className="text-sm font-black text-slate-700">Subir Cartão Ponto</span>
                    <span className="text-[9px] text-slate-400 mt-2 font-bold uppercase tracking-widest">PDF até 2.000 páginas</span>
                  </label>
                </div>

                {loading && (
                  <div className="bg-slate-900 p-6 rounded-[2rem] text-white space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Loader2 className="animate-spin text-emerald-400" size={18} />
                        <span className="text-[10px] font-black uppercase tracking-widest">Processando...</span>
                      </div>
                      <span className="text-[10px] font-black opacity-40">{Math.round((progress.current/progress.total)*100)}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${(progress.current/progress.total)*100}%` }}></div>
                    </div>
                    <p className="text-[9px] text-white/50 leading-relaxed italic">
                      Lendo página {progress.current} de {progress.total}...
                    </p>
                  </div>
                )}

                {error && (
                  <div className={`p-6 rounded-[2rem] space-y-3 border shadow-sm ${error.type === 'config' ? 'bg-amber-50 border-amber-100' : 'bg-red-50 border-red-100'}`}>
                    <div className={`flex items-center gap-3 ${error.type === 'config' ? 'text-amber-700' : 'text-red-700'}`}>
                      {error.type === 'network' ? <WifiOff size={20} /> : <ShieldAlert size={20} />}
                      <span className="text-xs font-black uppercase tracking-widest">{error.title}</span>
                    </div>
                    <p className={`text-[11px] font-semibold leading-relaxed ${error.type === 'config' ? 'text-amber-600/90' : 'text-red-600/90'}`}>{error.message}</p>
                    {error.type !== 'config' && (
                      <button onClick={() => lastFile && processFile(lastFile)} className="text-[9px] font-black uppercase tracking-widest text-white bg-slate-800 px-4 py-2 rounded-xl hover:bg-slate-700 transition-colors">Tentar De Novo</button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </aside>

          <main className="lg:col-span-8">
            <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-100 overflow-hidden flex flex-col min-h-[750px]">
              <div className="p-8 border-b border-slate-50 flex items-center justify-between bg-white/50 backdrop-blur-sm sticky top-0 z-20">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-slate-50 rounded-2xl text-slate-400">
                    <TableIcon size={20} />
                  </div>
                  <div>
                    <h2 className="font-black text-slate-800 text-xs uppercase tracking-widest">Base de Dados Extraída</h2>
                    {summary.employeeName && <p className="text-[10px] text-indigo-600 font-black uppercase mt-0.5 tracking-tight">{summary.employeeName}</p>}
                  </div>
                </div>
                {results.length > 0 && (
                  <div className="flex gap-3">
                    <button onClick={() => setResults([])} className="p-4 text-slate-300 hover:text-red-500 transition-colors" title="Limpar">
                      <RotateCcw size={20} />
                    </button>
                    <button onClick={exportToCsv} className="flex items-center gap-3 bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-100">
                      <Download size={18} /> Exportar CSV
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto flex-grow custom-scrollbar">
                {results.length > 0 ? (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/50 text-slate-400 text-[9px] font-black uppercase tracking-[0.2em] border-b border-slate-100">
                        <th className="px-10 py-6">Data</th>
                        <th className="px-6 py-6">E1</th>
                        <th className="px-6 py-6">S1</th>
                        <th className="px-6 py-6">E2</th>
                        <th className="px-6 py-6">S2</th>
                        <th className="px-10 py-6">Status</th>
                      </tr>
                    </thead>
                    <tbody className="text-xs">
                      {results.map((entry, idx) => (
                        <tr key={idx} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors group">
                          <td className="px-10 py-5 font-black text-slate-700 group-hover:text-indigo-600">{entry.date}</td>
                          <td className="px-6 py-5 font-mono text-slate-500">{entry.e1 || '—'}</td>
                          <td className="px-6 py-5 font-mono text-slate-500">{entry.s1 || '—'}</td>
                          <td className="px-6 py-5 font-mono text-slate-500">{entry.e2 || '—'}</td>
                          <td className="px-6 py-5 font-mono text-slate-500">{entry.s2 || '—'}</td>
                          <td className="px-10 py-5">
                            {entry.obs && (
                              <span className="inline-block text-[9px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 font-black uppercase tracking-tight">
                                {entry.obs}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full min-h-[600px] opacity-20 group">
                    <div className="w-32 h-32 bg-slate-50 rounded-[3rem] flex items-center justify-center mb-6 shadow-inner border border-slate-100 transition-transform group-hover:scale-105">
                      <FileSpreadsheet size={48} />
                    </div>
                    <p className="font-black text-[10px] uppercase tracking-[0.4em] text-slate-400">Aguardando Importação</p>
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default App;
