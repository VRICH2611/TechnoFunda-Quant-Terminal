import { useState, useEffect, useRef, useMemo } from 'react';
import { createChart } from 'lightweight-charts';
import { io } from 'socket.io-client';

// Strictly bound to localhost for local development
const socket = io('http://localhost:5000');

// ==========================================
// 1. GLOBAL HELPERS (ISOLATED FOR SAFETY)
// ==========================================
const getCurrency = (t) => t && (t.endsWith('.NS') || t.endsWith('.BO')) ? '₹' : '$';

const formatNumber = (num) => {
    if (!num || isNaN(num)) return "N/A";
    if (num >= 1e12) return (num / 1e12).toFixed(2) + "T";
    if (num >= 1e9) return (num / 1e9).toFixed(2) + "B";
    if (num >= 1e6) return (num / 1e6).toFixed(2) + "M";
    return num.toLocaleString();
};

const getSimpleSignal = (peg) => { 
    if (peg <= 1.0) return "#8eff71"; 
    if (peg <= 2.0) return "#ffff71"; 
    return "#ff7166"; 
};

const getLiveSignal = (peg, price, ma50) => {
    if (price === "N/A" || ma50 === "N/A" || price === 0) return { text: "NO DATA", color: "#888", glow: "none" };
    const safePrice = parseFloat(price);
    const isUptrend = safePrice > parseFloat(ma50);
    if (peg <= 1.0 && isUptrend) return { text: "STRONG BUY", color: "#8eff71", glow: "0 0 15px rgba(142, 255, 113, 0.4)" };
    if (peg <= 1.0 && !isUptrend) return { text: "WAIT 4 TREND", color: "#aaddaa", glow: "none" };
    if (peg <= 2.0 && isUptrend) return { text: "ADD (TREND)", color: "#ffff71", glow: "0 0 15px rgba(255, 255, 113, 0.4)" };
    return { text: "AVOID", color: "#ff7166", glow: "0 0 15px rgba(255, 113, 102, 0.4)" };
};


// ==========================================
// 2. ISOLATED COMPONENTS (PREVENTS HOOK CRASHES)
// ==========================================
const WatchlistTable = ({ data, title, titleColor, searchLiveStock, compareStock, handleDelete }) => {
    return (
        <div className="mb-6 border border-white/5 rounded-lg bg-black/40 overflow-hidden shadow-lg backdrop-blur-sm">
            <div className="px-5 py-4 border-b border-white/5 bg-gradient-to-r from-white/[0.05] to-transparent">
                <h2 className="text-xs font-bold tracking-[0.2em] uppercase" style={{ color: titleColor }}>{title} ({data.length})</h2>
            </div>
            <div className="overflow-x-auto min-h-[100px]">
              {data.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 opacity-40"><span className="material-symbols-outlined text-[24px] mb-2">inbox</span><p className="text-[10px] font-mono tracking-widest text-center px-4">NO SECURE DATA.<br/>ADD STOCKS TO POPULATE.</p></div>
              ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-black/20">
                          <th className="px-5 py-3 text-[10px] font-bold uppercase tracking-widest text-gray-500">Ticker</th>
                          <th className="px-5 py-3 text-[10px] font-bold uppercase tracking-widest text-gray-500 text-right">P/E</th>
                          <th className="px-5 py-3 text-[10px] font-bold uppercase tracking-widest text-gray-500 text-right">PEG</th>
                          <th className="px-5 py-3 text-[10px] font-bold uppercase tracking-widest text-gray-500 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {data.map((s, idx) => {
                          const statusColor = getSimpleSignal(s.peg);
                          return (
                              <tr key={s.ticker} className="table-row-animate hover:bg-white/5 transition-colors group cursor-pointer" style={{animationDelay: `${idx * 0.05}s`, opacity: 0}} onClick={() => searchLiveStock(s.ticker, s.growth, true)}>
                                <td className="px-5 py-3"><span className="text-sm font-bold font-mono text-primary tracking-tight">{s.ticker}</span></td>
                                <td className="px-5 py-3 text-right font-mono text-sm text-white">{s.pe}</td>
                                <td className="px-5 py-3 text-right font-mono text-sm" style={{ color: statusColor }}>{s.peg}</td>
                                <td className="px-5 py-3 flex justify-center gap-4">
                                  <button onClick={(e) => { e.stopPropagation(); compareStock(s.ticker, s.growth); }} className="text-gray-500 hover:text-yellow-400 transition-colors" title="Compare (VS)"><span className="material-symbols-outlined text-[18px]">swords</span></button>
                                  <button onClick={(e) => { e.stopPropagation(); handleDelete(s.ticker); }} className="text-gray-500 hover:text-red-500 transition-colors" title="Delete"><span className="material-symbols-outlined text-[18px]">delete</span></button>
                                </td>
                              </tr>
                          );
                      })}
                    </tbody>
                  </table>
              )}
            </div>
        </div>
    );
};

const IndicatorModal = ({ showIndicatorModal, setShowIndicatorModal, indicatorSearch, setIndicatorSearch, indicatorTab, setIndicatorTab, indicators, toggleIndicator, activeStrategy, setActiveStrategy }) => {
    if (!showIndicatorModal) return null;

    const technicalList = [
        { key: 'ema20', name: '20-Day Exponential Moving Average', type: 'Trend Overlay' }, { key: 'ma50', name: '50-Day Simple Moving Average', type: 'Trend Overlay' }, { key: 'ma200', name: '200-Day Simple Moving Average', type: 'Macro Overlay' }, { key: 'bbands', name: 'Bollinger Bands', type: 'Volatility Overlay' }, { key: 'volume', name: 'Volume Profile', type: 'Volume Histogram' }, { key: 'vwap', name: 'Volume Weighted Average Price', type: 'Volume Overlay' }, { key: 'psar', name: 'Parabolic SAR', type: 'Trend Overlay' }
    ];
    const fundamentalList = [
        { key: 'revenue', name: 'Total Revenue', type: 'Income Statement' }, { key: 'grossProfit', name: 'Gross Profit', type: 'Income Statement' }, { key: 'operatingMargin', name: 'Operating Margin', type: 'Statistics' }, { key: 'debtToEquity', name: 'Debt to Equity Ratio', type: 'Balance Sheet' }, { key: 'freeCashFlow', name: 'Free Cash Flow', type: 'Cash Flow' }
    ];
    const strategyList = [
        { key: 'GOLDEN_CROSS', name: 'Golden Cross / Death Cross', type: 'Algorithmic Signal', desc: 'Plots BUY when 50 SMA crosses above 200 SMA.' }, { key: 'BOLLINGER_REVERSION', name: 'Bollinger Mean Reversion', type: 'Algorithmic Signal', desc: 'Plots BUY when price violently dips below lower band.' }
    ];

    let activeList = technicalList;
    if (indicatorTab === 'FUNDAMENTALS') activeList = fundamentalList;
    if (indicatorTab === 'STRATEGIES') activeList = strategyList;
    
    const filteredList = activeList.filter(item => item.name.toLowerCase().includes(indicatorSearch.toLowerCase()));

    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm transition-all">
            <div className="w-full max-w-4xl bg-[#0a0a0a] border border-white/10 rounded-xl shadow-[0_0_80px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col h-[75vh]">
                <div className="p-6 border-b border-white/10 bg-[#111]">
                    <div className="flex justify-between items-center mb-5">
                        <h2 className="text-xl font-bold text-white flex items-center gap-3"><span className="material-symbols-outlined text-primary text-[24px]">ssid_chart</span> Indicators, metrics, and strategies</h2>
                        <button onClick={() => setShowIndicatorModal(false)} className="text-gray-500 hover:text-red-500 transition-colors bg-white/5 rounded-md p-1"><span className="material-symbols-outlined">close</span></button>
                    </div>
                    <div className="relative">
                        <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 text-[22px]">search</span>
                        <input autoFocus value={indicatorSearch} onChange={(e) => setIndicatorSearch(e.target.value)} className="w-full bg-black/50 border border-white/10 text-sm font-medium py-3.5 pl-12 pr-4 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none text-white placeholder:text-gray-500" placeholder="Search indicators or strategies" type="text" />
                    </div>
                </div>
                <div className="flex flex-1 overflow-hidden">
                    <div className="w-56 bg-[#0a0a0a] border-r border-white/10 flex flex-col py-6">
                        <div className="px-5 text-[10px] font-bold text-gray-600 uppercase tracking-widest mb-3">Chart Overlays</div>
                        <button onClick={() => setIndicatorTab('TECHNICALS')} className={`flex items-center gap-3 px-5 py-3 text-sm font-medium transition-colors ${indicatorTab === 'TECHNICALS' ? 'bg-white/10 text-white border-l-4 border-primary' : 'text-gray-400 hover:text-white hover:bg-white/5 border-l-4 border-transparent'}`}><span className="material-symbols-outlined text-[20px]">show_chart</span> Technicals</button>
                        <button onClick={() => setIndicatorTab('FUNDAMENTALS')} className={`flex items-center gap-3 px-5 py-3 text-sm font-medium transition-colors ${indicatorTab === 'FUNDAMENTALS' ? 'bg-white/10 text-white border-l-4 border-primary' : 'text-gray-400 hover:text-white hover:bg-white/5 border-l-4 border-transparent'}`}><span className="material-symbols-outlined text-[20px]">account_balance</span> Fundamentals</button>
                        <div className="px-5 text-[10px] font-bold text-[#b066ff] uppercase tracking-widest mt-8 mb-3">Algorithmic</div>
                        <button onClick={() => setIndicatorTab('STRATEGIES')} className={`flex items-center gap-3 px-5 py-3 text-sm font-medium transition-colors ${indicatorTab === 'STRATEGIES' ? 'bg-[#b066ff]/20 text-[#b066ff] border-l-4 border-[#b066ff]' : 'text-gray-400 hover:text-white hover:bg-white/5 border-l-4 border-transparent'}`}><span className="material-symbols-outlined text-[20px]">smart_toy</span> Strategies</button>
                    </div>
                    <div className="flex-1 overflow-y-auto bg-[#0a0a0a] p-4 custom-scrollbar">
                        {indicatorTab !== 'STRATEGIES' ? (
                            filteredList.map((item) => (
                                <div key={item.key} onClick={() => toggleIndicator(item.key)} className="flex items-center justify-between px-5 py-4 hover:bg-white/5 rounded-xl cursor-pointer transition-all group border border-transparent hover:border-white/10 mb-2">
                                    <div className="flex flex-col"><span className={`text-sm font-bold ${indicators[item.key] ? 'text-primary' : 'text-gray-300 group-hover:text-white'}`}>{item.name}</span><span className="text-[10px] text-gray-500 uppercase tracking-widest mt-1">{item.type}</span></div>
                                    {indicators[item.key] && (<span className="material-symbols-outlined text-primary text-[22px]">check_circle</span>)}
                                </div>
                            ))
                        ) : (
                            filteredList.map((strat) => (
                                <div key={strat.key} onClick={() => setActiveStrategy(activeStrategy === strat.key ? 'NONE' : strat.key)} className={`flex items-center justify-between px-5 py-5 rounded-xl cursor-pointer transition-all group mb-3 border ${activeStrategy === strat.key ? 'bg-[#b066ff]/10 border-[#b066ff]/50' : 'bg-black/40 border-white/5 hover:border-white/20'}`}>
                                    <div className="flex flex-col"><span className={`text-sm font-bold ${activeStrategy === strat.key ? 'text-[#b066ff]' : 'text-white'}`}>{strat.name}</span><span className="text-[10px] text-gray-400 uppercase tracking-widest mt-1 mb-2">{strat.type}</span><span className="text-xs text-gray-500 italic">{strat.desc}</span></div>
                                    <div className="pl-4"><div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${activeStrategy === strat.key ? 'border-[#b066ff] bg-[#b066ff]' : 'border-gray-600 group-hover:border-gray-400'}`}>{activeStrategy === strat.key && <span className="material-symbols-outlined text-black text-[16px]">done</span>}</div></div>
                                </div>
                            ))
                        )}
                        {filteredList.length === 0 && <div className="text-center py-16 text-gray-500 font-mono text-sm">NO RESULTS FOUND.</div>}
                    </div>
                </div>
            </div>
        </div>
    );
};

const TradeModal = ({ showTradeModal, setShowTradeModal, liveData, portfolio, tradeAction, setTradeAction, tradeShares, setTradeShares, executeTrade, isTrading }) => {
    if (!showTradeModal || !liveData) return null;
    
    const isINR = liveData.ticker.endsWith('.NS') || liveData.ticker.endsWith('.BO');
    const fxRate = portfolio.fxRate || 83.5;
    const safePrice = liveData.price !== "N/A" ? Number(liveData.price) : 0;
    const estCostNative = safePrice * tradeShares;
    const estCostUSD = isINR ? estCostNative / fxRate : estCostNative;
    
    return (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 backdrop-blur-sm transition-all animate-fade-in">
            <div className="w-full max-w-sm bg-[#0a0a0a] border border-white/10 rounded-2xl shadow-[0_0_80px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col transform scale-100">
                <div className="p-6 border-b border-white/10 bg-[#111] flex justify-between items-center">
                    <h2 className="text-xl font-black text-white flex items-center gap-3">
                        <span className="material-symbols-outlined text-primary text-[24px]">swap_vert</span> Execute Trade
                    </h2>
                    <button onClick={() => {setShowTradeModal(false); setTradeShares(1);}} className="text-gray-500 hover:text-red-500 transition-colors bg-white/5 rounded-md p-1"><span className="material-symbols-outlined">close</span></button>
                </div>
                
                <div className="p-8">
                    <div className="flex justify-between items-center mb-6">
                        <div className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Buying Power (USD)</div>
                        <div className="text-sm font-mono font-bold text-primary">${portfolio.cash.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                    </div>
                    
                    <div className="flex bg-[#111] rounded-lg p-1 border border-white/10 mb-8 shadow-inner">
                        <button onClick={() => setTradeAction('BUY')} className={`flex-1 py-2.5 text-xs font-bold rounded-md tracking-widest transition-all ${tradeAction === 'BUY' ? 'bg-[#39FF14] text-black shadow-[0_0_15px_rgba(57,255,20,0.3)]' : 'text-gray-500 hover:text-white'}`}>BUY</button>
                        <button onClick={() => setTradeAction('SELL')} className={`flex-1 py-2.5 text-xs font-bold rounded-md tracking-widest transition-all ${tradeAction === 'SELL' ? 'bg-red-500 text-white shadow-[0_0_15px_rgba(239,68,68,0.3)]' : 'text-gray-500 hover:text-white'}`}>SELL</button>
                    </div>

                    <div className="mb-8">
                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-3 block text-center">Shares of {liveData.ticker}</label>
                        <div className="flex items-center justify-between bg-[#111] border border-white/10 rounded-xl overflow-hidden focus-within:border-primary transition-colors h-16 shadow-inner">
                            <button onClick={() => setTradeShares(Math.max(1, tradeShares - 1))} className="w-16 h-full text-gray-400 hover:text-white hover:bg-white/5 transition-colors border-r border-white/10 flex items-center justify-center"><span className="material-symbols-outlined text-[24px]">remove</span></button>
                            <input type="number" value={tradeShares} onChange={(e) => setTradeShares(Number(e.target.value))} className="w-full h-full bg-transparent text-center text-3xl font-mono font-black text-white focus:outline-none" />
                            <button onClick={() => setTradeShares(tradeShares + 1)} className="w-16 h-full text-gray-400 hover:text-white hover:bg-white/5 transition-colors border-l border-white/10 flex items-center justify-center"><span className="material-symbols-outlined text-[24px]">add</span></button>
                        </div>
                    </div>

                    <div className="flex justify-between items-center mb-8 p-5 bg-black/40 rounded-xl border border-white/5">
                        <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">{tradeAction === 'BUY' ? 'Est. Cost' : 'Est. Proceeds'}</span>
                        <div className="text-right">
                            <div className="text-2xl font-mono font-bold text-white">{getCurrency(liveData.ticker)}{estCostNative.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                            {isINR && <div className="text-[10px] text-gray-500 uppercase tracking-widest mt-1">≈ ${estCostUSD.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} USD</div>}
                        </div>
                    </div>

                    <button onClick={() => executeTrade(tradeAction)} disabled={isTrading || (tradeAction === 'BUY' && portfolio.cash < estCostUSD) || (tradeAction === 'SELL' && (!portfolio.positions.find(p => p.ticker === liveData.ticker) || portfolio.positions.find(p => p.ticker === liveData.ticker).shares < tradeShares))} className={`w-full font-black text-sm tracking-widest py-4 rounded-xl transition-all disabled:opacity-30 disabled:cursor-not-allowed flex justify-center items-center gap-2 ${tradeAction === 'BUY' ? 'bg-[#39FF14] hover:bg-[#2fe010] text-black hover:shadow-[0_0_20px_rgba(57,255,20,0.4)]' : 'bg-red-500 hover:bg-red-400 text-white hover:shadow-[0_0_20px_rgba(239,68,68,0.4)]'}`}>
                        {isTrading ? <span className="material-symbols-outlined animate-spin">sync</span> : null} CONFIRM {tradeAction}
                    </button>
                </div>
            </div>
        </div>
    );
};

const ResetModal = ({ showResetConfirm, setShowResetConfirm, resetPortfolio, searchLoading }) => {
    if (!showResetConfirm) return null;
    return (
        <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/80 backdrop-blur-md animate-fade-in">
            <div className="bg-[#0a0a0a] border border-red-500/30 rounded-2xl p-8 max-w-md w-full shadow-[0_0_50px_rgba(239,68,68,0.2)]">
                <div className="flex items-center gap-4 mb-6">
                    <span className="material-symbols-outlined text-red-500 text-4xl">warning</span>
                    <h2 className="text-2xl font-black text-white tracking-tight">DANGER ZONE</h2>
                </div>
                <p className="text-gray-400 text-sm mb-8 leading-relaxed">Are you sure you want to reset your portfolio? This will liquidate all open positions and reset your balance to <strong>$100,000.00</strong>. This action cannot be undone.</p>
                <div className="flex gap-4">
                    <button onClick={() => setShowResetConfirm(false)} disabled={searchLoading} className="flex-1 px-4 py-3 rounded-xl border border-white/10 text-gray-300 font-bold text-xs tracking-widest hover:bg-white/5 transition-colors disabled:opacity-50">CANCEL</button>
                    <button onClick={resetPortfolio} disabled={searchLoading} className="flex-1 px-4 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold text-xs tracking-widest transition-all shadow-[0_0_15px_rgba(239,68,68,0.4)] disabled:opacity-50 flex justify-center items-center gap-2">
                        {searchLoading ? <span className="material-symbols-outlined animate-spin text-[16px]">sync</span> : null} CONFIRM RESET
                    </button>
                </div>
            </div>
        </div>
    );
};

// --- RESTORED: IN-APP NEWS READER MODAL ---
const NewsReaderModal = ({ selectedArticle, setSelectedArticle }) => {
    if (!selectedArticle) return null;
    return (
        <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/80 backdrop-blur-md animate-fade-in p-6">
            <div className="bg-[#0a0a0a] border border-white/10 rounded-2xl w-full max-w-3xl flex flex-col shadow-[0_0_80px_rgba(0,0,0,0.8)] overflow-hidden transform scale-100">
                <div className="p-5 border-b border-white/10 bg-[#111] flex justify-between items-center z-20 shadow-md">
                    <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-primary text-[24px]">encrypted</span>
                        <h2 className="text-sm font-bold text-white tracking-widest uppercase">Secure Transmission</h2>
                    </div>
                    <button onClick={() => setSelectedArticle(null)} className="text-gray-500 hover:text-red-500 transition-colors bg-white/5 hover:bg-white/10 rounded-lg p-2 flex items-center justify-center">
                        <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                </div>

                <div className="p-8 flex flex-col items-center text-center relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full mix-blend-screen filter blur-[80px]"></div>

                    {selectedArticle.thumbnail ? (
                        <img src={selectedArticle.thumbnail} alt="News" className="w-full h-48 object-cover rounded-xl border border-white/10 mb-6 opacity-80" />
                    ) : (
                        <div className="w-full h-32 bg-white/5 rounded-xl border border-white/10 mb-6 flex items-center justify-center">
                            <span className="material-symbols-outlined text-4xl text-gray-600">article</span>
                        </div>
                    )}

                    <span className="text-primary text-[10px] font-bold tracking-[0.3em] uppercase mb-3 border border-primary/30 bg-primary/10 px-3 py-1 rounded-md">
                        {selectedArticle.publisher}
                    </span>

                    <h3 className="text-2xl font-black text-white mb-4 leading-tight">{selectedArticle.title}</h3>

                    <p className="text-xs text-gray-500 font-mono tracking-widest mb-8">
                        TIMESTAMP: {new Date(selectedArticle.time).toLocaleString()}
                    </p>

                    <div className="w-full bg-[#111] border border-red-500/20 rounded-xl p-4 mb-8 flex items-start gap-4 text-left">
                        <span className="material-symbols-outlined text-red-400">gpp_bad</span>
                        <div>
                            <div className="text-xs font-bold text-red-400 uppercase tracking-widest mb-1">Firewall Detected</div>
                            <div className="text-[10px] text-gray-400 font-mono">Major publishers utilize "X-Frame-Options: DENY" protocols to prevent internal terminal embedding. You must establish an external uplink to decode the full article.</div>
                        </div>
                    </div>

                    <a href={selectedArticle.link} target="_blank" rel="noreferrer" onClick={() => setSelectedArticle(null)} className="w-full bg-primary hover:bg-[#2fe010] text-black font-black text-sm tracking-[0.2em] py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(57,255,20,0.3)] hover:shadow-[0_0_30px_rgba(57,255,20,0.5)] flex items-center justify-center gap-3">
                        ESTABLISH EXTERNAL UPLINK <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                    </a>
                </div>
            </div>
        </div>
    );
};


// ==========================================
// 3. MAIN APPLICATION ENGINE
// ==========================================
export default function App() {
  
  // --- STATE HOOKS ---
  const [token, setToken] = useState(localStorage.getItem('token') || null);
  const [username, setUsername] = useState(localStorage.getItem('username') || '');
  const [authMode, setAuthMode] = useState('LOGIN');
  const [authForm, setAuthForm] = useState({ username: '', password: '' });

  const [activeTab, setActiveTab] = useState('PORTFOLIO'); 
  const [marketDb, setMarketDb] = useState({});
  const [screenerData, setScreenerData] = useState([]);
  const [addingToWatchlist, setAddingToWatchlist] = useState(''); 
  const [isRunningScan, setIsRunningScan] = useState(false);

  const [portfolio, setPortfolio] = useState({ cash: 100000, totalInvested: 0, totalValue: 100000, positions: [], fxRate: 83.5 });
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [tradeAction, setTradeAction] = useState('BUY');
  const [tradeShares, setTradeShares] = useState(1);
  const [isTrading, setIsTrading] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  
  const [selectedArticle, setSelectedArticle] = useState(null);

  const [showFilters, setShowFilters] = useState(false);
  const [screenerFilters, setScreenerFilters] = useState({ sector: 'ALL', rsi: 'ALL', trend: 'ALL', macro: 'ALL' });
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

  const [showIndicatorModal, setShowIndicatorModal] = useState(false);
  const [indicatorSearch, setIndicatorSearch] = useState('');
  const [indicatorTab, setIndicatorTab] = useState('TECHNICALS');
  const [isFundamentalsExpanded, setIsFundamentalsExpanded] = useState(false);

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const [ticker, setTicker] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const searchTimeoutRef = useRef(null);

  const [market, setMarket] = useState('US'); 
  
  const [liveData, setLiveData] = useState(null);
  const [chartHistory, setChartHistory] = useState(null);
  const [fundData, setFundData] = useState(null); 
  const [stockNews, setStockNews] = useState([]); 
  const [globalNews, setGlobalNews] = useState([]);

  const [priceFlash, setPriceFlash] = useState(''); 
  const priceSeriesRef = useRef(null); 

  const [growthEst, setGrowthEst] = useState('');
  const [isAutoGrowth, setIsAutoGrowth] = useState(false); 
  const [compareData, setCompareData] = useState(null);
  const [compareHistory, setCompareHistory] = useState(null);
  const [isComparing, setIsComparing] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [error, setError] = useState(''); 
  const [allStocks, setAllStocks] = useState([]);
  
  const [indicators, setIndicators] = useState({ 
      ma50: true, ma200: false, ema20: false, bbands: false, volume: true,
      vwap: false, psar: false, 
      revenue: false, grossProfit: false, operatingMargin: false, debtToEquity: false, freeCashFlow: false 
  });

  const [activeStrategy, setActiveStrategy] = useState('NONE'); 
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [displayedVerdict, setDisplayedVerdict] = useState("");
  const chartContainerRef = useRef(null);

  // --- MEMOIZED DATA ---
  const showFundamentals = indicators.revenue || indicators.grossProfit || indicators.operatingMargin || indicators.debtToEquity || indicators.freeCashFlow;
  const activeFundamentalsCount = Object.keys(indicators).filter(k => ['revenue', 'grossProfit', 'operatingMargin', 'debtToEquity', 'freeCashFlow'].includes(k) && indicators[k]).length;
  const activeCurrency = market === 'INDIA' ? '₹' : '$';

  const uniqueSectors = useMemo(() => ['ALL', ...new Set(screenerData.map(s => s.sector))], [screenerData]);
  const processedScreenerData = useMemo(() => {
      let filtered = [...screenerData];
      if (screenerFilters.sector !== 'ALL') filtered = filtered.filter(stock => stock.sector === screenerFilters.sector);
      if (screenerFilters.rsi === 'OVERSOLD') filtered = filtered.filter(stock => stock.rsi14 < 30);
      else if (screenerFilters.rsi === 'OVERBOUGHT') filtered = filtered.filter(stock => stock.rsi14 > 70);
      if (screenerFilters.trend === 'BULLISH') filtered = filtered.filter(stock => stock.price > stock.ema9);
      else if (screenerFilters.trend === 'BEARISH') filtered = filtered.filter(stock => stock.price < stock.ema9);
      if (screenerFilters.macro === 'ABOVE 200 SMA') filtered = filtered.filter(stock => stock.price > stock.sma200);
      else if (screenerFilters.macro === 'BELOW 200 SMA') filtered = filtered.filter(stock => stock.price < stock.sma200);
      if (sortConfig.key) {
          filtered.sort((a, b) => {
              if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === 'asc' ? -1 : 1;
              if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === 'asc' ? 1 : -1;
              return 0;
          });
      }
      return filtered;
  }, [screenerData, screenerFilters, sortConfig]);

  const tier1 = allStocks.filter(s => s.peg <= 1.0); 
  const tier2 = allStocks.filter(s => s.peg > 1.0 && s.peg <= 2.0); 
  const tier3 = allStocks.filter(s => s.peg > 2.0);


  // --- USE EFFECTS ---
  useEffect(() => { 
      if (token) { fetchAllStocks(); fetchMarketDatabase(market); fetchPortfolio(); } 
  }, [token]);
  
  useEffect(() => { 
      if (token) {
          fetchMarketDatabase(market); 
          if (activeTab === 'SCREENER') fetchScreenerData();
          if (activeTab === 'NEWS') fetchGlobalNews();
          if (activeTab === 'PORTFOLIO') fetchPortfolio();
      }
  }, [market, activeTab, token]);

  useEffect(() => {
      if (activeTab === 'TERMINAL' && liveData?.ticker) {
          socket.emit('subscribe', liveData.ticker);
          socket.on('priceUpdate', (data) => {
              setLiveData(prev => {
                  if (!prev) return prev;
                  const oldPrice = parseFloat(prev.price);
                  const newPrice = parseFloat(data.price);
                  if (newPrice > oldPrice) { setPriceFlash('text-[#39FF14] drop-shadow-[0_0_15px_rgba(57,255,20,0.8)]'); } 
                  else if (newPrice < oldPrice) { setPriceFlash('text-red-500 drop-shadow-[0_0_15px_rgba(239,68,68,0.8)]'); }
                  setTimeout(() => setPriceFlash(''), 1000); 
                  if (priceSeriesRef.current && chartHistory) {
                      const historyArray = chartHistory.chartData;
                      if (historyArray.length > 0) { priceSeriesRef.current.update({ time: historyArray[historyArray.length - 1].time, value: newPrice }); }
                  }
                  return { ...prev, price: data.price };
              });
          });
          return () => { socket.emit('unsubscribe', liveData.ticker); socket.off('priceUpdate'); };
      }
  }, [liveData?.ticker, activeTab, chartHistory]);

  useEffect(() => {
    if (activeTab !== 'TERMINAL' || !chartContainerRef.current || !chartHistory) return;
    const chart = createChart(chartContainerRef.current, { layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#888' }, grid: { vertLines: { color: '#222' }, horzLines: { color: '#222' } }, width: chartContainerRef.current.clientWidth, height: 450, timeScale: { borderColor: '#333' }, leftPriceScale: { visible: isComparing, borderColor: '#333' }, rightPriceScale: { visible: true, borderColor: '#333' } });
    const priceSeries = chart.addLineSeries({ color: '#ffffff', lineWidth: 2 }); priceSeries.setData(chartHistory.chartData);
    priceSeriesRef.current = priceSeries;
    
    if (isComparing && compareHistory) { const compareSeries = chart.addLineSeries({ color: '#ffeb3b', lineWidth: 2, priceScaleId: 'left' }); compareSeries.setData(compareHistory.chartData); }
    
    const ema20Series = chart.addLineSeries({ color: '#00bcd4', lineWidth: 2, visible: indicators.ema20 && !isComparing }); if(chartHistory.ema20Data) ema20Series.setData(chartHistory.ema20Data);
    const ma50Series = chart.addLineSeries({ color: '#555555', lineWidth: 2, lineStyle: 2, visible: indicators.ma50 && !isComparing }); ma50Series.setData(chartHistory.ma50Data);
    const ma200Series = chart.addLineSeries({ color: '#ff9800', lineWidth: 2, visible: indicators.ma200 && !isComparing }); if(chartHistory.ma200Data) ma200Series.setData(chartHistory.ma200Data);
    const bbUpperSeries = chart.addLineSeries({ color: 'rgba(233, 30, 99, 0.6)', lineWidth: 1, lineStyle: 2, visible: indicators.bbands && !isComparing }); if(chartHistory.bbUpperData) bbUpperSeries.setData(chartHistory.bbUpperData);
    const bbLowerSeries = chart.addLineSeries({ color: 'rgba(233, 30, 99, 0.6)', lineWidth: 1, lineStyle: 2, visible: indicators.bbands && !isComparing }); if(chartHistory.bbLowerData) bbLowerSeries.setData(chartHistory.bbLowerData);
    const volumeSeries = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '', visible: indicators.volume && !isComparing }); volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } }); volumeSeries.setData(chartHistory.volumeData);
    const vwapSeries = chart.addLineSeries({ color: '#b066ff', lineWidth: 2, visible: indicators.vwap && !isComparing }); if(chartHistory.vwapData) vwapSeries.setData(chartHistory.vwapData);
    const psarSeries = chart.addLineSeries({ color: '#39FF14', lineWidth: 2, lineStyle: 4, visible: indicators.psar && !isComparing }); if(chartHistory.psarData) psarSeries.setData(chartHistory.psarData);

    const markers = [];
    const prices = chartHistory.chartData;
    if (!isComparing) {
        if (growthEst && liveData && liveData.pe !== "N/A" && indicators.ma50) {
            const currentPeg = parseFloat((liveData.pe / growthEst).toFixed(2));
            if (currentPeg <= 1.0 && activeStrategy === 'NONE') {
                const mas = chartHistory.ma50Data; 
                for (let i = 1; i < mas.length; i++) {
                    const todayObj = prices.find(p => p.time === mas[i].time); const yestObj = prices.find(p => p.time === mas[i-1].time);
                    if (todayObj && yestObj && yestObj.value <= mas[i-1].value && todayObj.value > mas[i].value) markers.push({ time: mas[i].time, position: 'belowBar', color: '#39FF14', shape: 'arrowUp', text: 'VALUE BUY' });
                }
            }
        }
        if (activeStrategy === 'GOLDEN_CROSS' && chartHistory.ma50Data && chartHistory.ma200Data) {
            ma50Series.applyOptions({ visible: true }); ma200Series.applyOptions({ visible: true });
            const ma50 = chartHistory.ma50Data; const ma200 = chartHistory.ma200Data;
            for (let i = 1; i < prices.length; i++) {
                const time = prices[i].time; const d50 = ma50.find(d => d.time === time); const d200 = ma200.find(d => d.time === time);
                const prevD50 = ma50.find(d => d.time === prices[i-1].time); const prevD200 = ma200.find(d => d.time === prices[i-1].time);
                if (d50 && d200 && prevD50 && prevD200) {
                    if (prevD50.value <= prevD200.value && d50.value > d200.value) markers.push({ time: time, position: 'belowBar', color: '#ffeb3b', shape: 'arrowUp', text: 'GOLDEN CROSS (BUY)' });
                    else if (prevD50.value >= prevD200.value && d50.value < d200.value) markers.push({ time: time, position: 'aboveBar', color: '#ff7166', shape: 'arrowDown', text: 'DEATH CROSS (SELL)' });
                }
            }
        }
        if (activeStrategy === 'BOLLINGER_REVERSION' && chartHistory.bbLowerData && chartHistory.bbUpperData) {
            bbUpperSeries.applyOptions({ visible: true }); bbLowerSeries.applyOptions({ visible: true });
            for (let i = 1; i < prices.length; i++) {
                const time = prices[i].time; const price = prices[i].value;
                const lower = chartHistory.bbLowerData.find(d => d.time === time)?.value; const upper = chartHistory.bbUpperData.find(d => d.time === time)?.value;
                if (lower && price < lower) markers.push({ time: time, position: 'belowBar', color: '#b066ff', shape: 'arrowUp', text: 'OVERSOLD' });
                else if (upper && price > upper) markers.push({ time: time, position: 'aboveBar', color: '#ff7166', shape: 'arrowDown', text: 'OVERBOUGHT' });
            }
        }
    }
    if (markers.length > 0) priceSeries.setMarkers(markers);
    chart.timeScale().fitContent(); const handleResize = () => { if (chartContainerRef.current) chart.applyOptions({ width: chartContainerRef.current.clientWidth }); }; window.addEventListener('resize', handleResize); return () => { window.removeEventListener('resize', handleResize); chart.remove(); };
  }, [chartHistory, compareHistory, indicators, isComparing, activeTab, growthEst, liveData, activeStrategy]); 

  // --- UI INTERACTION FUNCTIONS ---
  const showToast = (message, type = 'success') => { setToast({ message, type }); if (toastTimerRef.current) clearTimeout(toastTimerRef.current); toastTimerRef.current = setTimeout(() => setToast(null), 3000); };
  const handleSort = (key) => { let direction = 'asc'; if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc'; setSortConfig({ key, direction }); };
  const renderSortArrow = (key) => { if (sortConfig.key !== key) return <span className="text-[10px] opacity-30 ml-1">↕</span>; return <span className="text-[12px] text-primary ml-1">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>; };
  const toggleIndicator = (key) => setIndicators(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSearchInput = (e) => {
      const val = e.target.value.toUpperCase();
      setTicker(val);
      if (val.length > 1) {
          if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
          searchTimeoutRef.current = setTimeout(async () => {
              try {
                  const res = await fetch(`http://localhost:5000/api/search/${val}`);
                  const data = await res.json();
                  setSearchSuggestions(data);
              } catch(err) { setSearchSuggestions([]); }
          }, 300);
      } else { setSearchSuggestions([]); }
  };

  const handleAuth = async (e) => {
      e.preventDefault(); setSearchLoading(true); setError('');
      const endpoint = authMode === 'LOGIN' ? `http://localhost:5000/api/auth/login` : `http://localhost:5000/api/auth/register`;
      try {
          const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(authForm) });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);
          if (authMode === 'LOGIN') {
              setToken(data.token); setUsername(data.username); localStorage.setItem('token', data.token); localStorage.setItem('username', data.username); showToast(`Welcome back, Agent ${data.username}`, 'success');
          } else { setAuthMode('LOGIN'); showToast(`Agent profile created. Please initialize login.`, 'success'); }
      } catch (err) { showToast(err.message, 'error'); } finally { setSearchLoading(false); }
  };
  const handleLogout = () => { setToken(null); setUsername(''); localStorage.removeItem('token'); localStorage.removeItem('username'); setAllStocks([]); showToast('System locked. Connection terminated.', 'success'); };

  const fetchPortfolio = async () => {
      try { const res = await fetch(`http://localhost:5000/api/portfolio`, { headers: { 'Authorization': `Bearer ${token}` } }); if (res.ok) setPortfolio(await res.json()); } catch (err) {}
  };

  const resetPortfolio = async () => {
      setSearchLoading(true);
      try {
          const res = await fetch(`http://localhost:5000/api/portfolio/reset`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}` } });
          const data = await res.json(); if (!res.ok) throw new Error(data.error);
          showToast(data.message, 'success'); fetchPortfolio(); setShowResetConfirm(false);
      } catch (err) { showToast(err.message, 'error'); } finally { setSearchLoading(false); }
  };

  const executeTrade = async (action) => {
      if (!liveData || isNaN(tradeShares) || tradeShares <= 0) return;
      const safePrice = liveData.price !== "N/A" ? Number(liveData.price) : 0;
      if (safePrice === 0) return showToast("Cannot execute trade without live price.", "error");

      setIsTrading(true);
      try {
          const res = await fetch(`http://localhost:5000/api/portfolio/trade`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ ticker: liveData.ticker, action, shares: tradeShares, price: safePrice })
          });
          const data = await res.json(); if (!res.ok) throw new Error(data.error);
          showToast(data.message, 'success'); fetchPortfolio(); setShowTradeModal(false); setTradeShares(1); 
      } catch (err) { showToast(err.message, 'error'); } finally { setIsTrading(false); }
  };

  const fetchAllStocks = async () => {
    try { const response = await fetch(`http://localhost:5000/api/stocks`, { headers: { 'Authorization': `Bearer ${token}` } }); if (!response.ok) throw new Error("Unauthorized"); setAllStocks((await response.json()).map(stock => ({ ...stock, peg: parseFloat((stock.pe / stock.growth).toFixed(2)) })).sort((a, b) => a.peg - b.peg)); } catch (err) {}
  };

  // --- FIXED: SAFE DATABASE SAVE FOR STOCKS WITH NO PE ---
  const saveToTopPicks = async () => {
    if (!liveData) return showToast("Cannot save without live fundamental data!", "error"); 
    
    // SAFE FALLBACKS
    let safePE = liveData.pe !== "N/A" && !isNaN(Number(liveData.pe)) ? Number(liveData.pe) : 15;
    let safeGrowth = !isNaN(Number(growthEst)) ? Number(growthEst) : 15;

    if (!growthEst) return showToast("Please enter an Est. Growth % to save this stock!", "error");
    
    try { 
        await fetch(`http://localhost:5000/api/stocks`, { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, 
            body: JSON.stringify({ ticker: liveData.ticker, pe: safePE, growth: safeGrowth }) 
        }); 
        fetchAllStocks(); 
        showToast(`${liveData.ticker} successfully saved!`, "success"); 
    } catch (err) { showToast(err.message, "error"); }
  };

  const quickAddToWatchlist = async (targetTicker) => {
      setAddingToWatchlist(targetTicker);
      try {
          const liveRes = await fetch(`http://localhost:5000/api/live/${targetTicker}`); 
          if (!liveRes.ok) throw new Error("Live data failed");
          const liveJson = await liveRes.json(); 
          
          // SAFE FALLBACKS
          let peVal = liveJson.pe !== "N/A" && !isNaN(Number(liveJson.pe)) ? Number(liveJson.pe) : 15; 
          let autoGrowth = 15; 
          
          try { 
              const growthRes = await fetch(`http://localhost:5000/api/growth/${targetTicker}`); 
              const growthJson = await growthRes.json(); 
              if (growthJson.growth && !isNaN(Number(growthJson.growth))) autoGrowth = Number(growthJson.growth); 
          } catch (e) {}
          
          await fetch(`http://localhost:5000/api/stocks`, { 
              method: 'POST', 
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, 
              body: JSON.stringify({ ticker: targetTicker.toUpperCase(), pe: peVal, growth: autoGrowth }) 
          });
          
          await fetchAllStocks(); 
          showToast(`${targetTicker} added to Watchlist!`, 'success');
      } catch (err) { showToast(`Failed to add ${targetTicker}: ${err.message}`, 'error'); } finally { setAddingToWatchlist(''); }
  };

  const handleDelete = async (t) => {
      if (!window.confirm(`Remove ${t}?`)) return;
      await fetch(`http://localhost:5000/api/stocks/${t}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } }); fetchAllStocks(); showToast(`${t} removed.`, "success");
  };

  const resetToHome = () => { setActiveTab('TERMINAL'); setTicker(''); setLiveData(null); setChartHistory(null); setFundData(null); setStockNews([]); setGrowthEst(''); setError(''); setCompareData(null); setCompareHistory(null); setIsComparing(false); setActiveStrategy('NONE'); setDisplayedVerdict(''); setIsAutoGrowth(false); setIsFundamentalsExpanded(false); };
  
  const fetchMarketDatabase = async (region) => { try { setMarketDb(await (await fetch(`http://localhost:5000/api/market/${region}`)).json()); } catch (err) {} };
  const fetchScreenerData = async () => { try { setScreenerData(await (await fetch(`http://localhost:5000/api/screener/${market}`)).json()); } catch (err) {} };
  const fetchGlobalNews = async () => { try { setGlobalNews(await (await fetch(`http://localhost:5000/api/news/MARKET_${market}`)).json()); } catch (err) {} };

  const forceScreenerUpdate = async () => {
      setIsRunningScan(true); showToast("Backend Robot is processing all stocks. This takes ~30 seconds.", "success");
      try {
          await fetch(`http://localhost:5000/api/screener/force-update`, { method: 'POST' });
          const interval = setInterval(async () => { const data = await (await fetch(`http://localhost:5000/api/screener/${market}`)).json(); if (data.length > 0) { setScreenerData(data); clearInterval(interval); setIsRunningScan(false); showToast("Scan Complete! Technical indicators updated.", "success"); } }, 5000);
      } catch (err) { setIsRunningScan(false); showToast("Error running market scan.", "error"); }
  };

  const searchLiveStock = async (searchTicker = ticker, existingGrowth = '', isWatchlistClick = false) => {
    setActiveTab('TERMINAL'); setSearchSuggestions([]); 
    if (!searchTicker) return;
    
    let fetchTicker = searchTicker.toUpperCase().trim();
    if (!isWatchlistClick && market === 'INDIA' && !fetchTicker.includes('.NS') && !fetchTicker.includes('.BO')) fetchTicker = `${fetchTicker}.NS`;
    let savedGrowth = existingGrowth;
    if (!savedGrowth) { const existingStock = allStocks.find(s => s.ticker === fetchTicker); if (existingStock) savedGrowth = existingStock.growth; }
    
    setTicker(fetchTicker); setSearchLoading(true); setError(''); setLiveData(null); setChartHistory(null); setFundData(null); setStockNews([]); setGrowthEst(savedGrowth); setDisplayedVerdict(""); setIsComparing(false); setCompareData(null); setCompareHistory(null); setIsAutoGrowth(false); setActiveStrategy('NONE'); setIsFundamentalsExpanded(false); 
    
    try {
      const histRes = await fetch(`http://localhost:5000/api/history/${fetchTicker}`);
      const histJson = await histRes.json();
      if (histRes.ok) setChartHistory(histJson); else throw new Error(histJson.error || "Could not fetch historical graph.");
      
      try { const liveRes = await fetch(`http://localhost:5000/api/live/${fetchTicker}`); if (liveRes.ok) setLiveData(await liveRes.json()); } catch (liveErr) {}
      try { const fundRes = await fetch(`http://localhost:5000/api/fundamentals/${fetchTicker}`); if (fundRes.ok) setFundData(await fundRes.json()); } catch (fErr) {}
      try { const newsRes = await fetch(`http://localhost:5000/api/news/${fetchTicker}`); if (newsRes.ok) setStockNews(await newsRes.json()); } catch (nErr) {}

      if (!isWatchlistClick && !savedGrowth) { try { const growthRes = await fetch(`http://localhost:5000/api/growth/${fetchTicker}`); const growthJson = await growthRes.json(); if (growthJson.growth) { setGrowthEst(growthJson.growth); setIsAutoGrowth(true); } } catch (gErr) {} } else if (isWatchlistClick || savedGrowth) { setIsAutoGrowth(true); }
    } catch (err) { setError(err.message); } finally { setSearchLoading(false); }
  };

  const compareStock = async (compareTarget, targetGrowth) => {
      if (!liveData) return showToast("Search a primary stock first to compare against!", "error"); if (liveData.ticker === compareTarget) return;
      setSearchLoading(true); setDisplayedVerdict("");
      try {
          const histRes = await fetch(`http://localhost:5000/api/history/${compareTarget}`); if (histRes.ok) setCompareHistory(await histRes.json());
          const liveRes = await fetch(`http://localhost:5000/api/live/${compareTarget}`); const liveJson = await liveRes.json();
          let finalTargetGrowth = targetGrowth;
          if (!finalTargetGrowth) { try { const growthRes = await fetch(`http://localhost:5000/api/growth/${compareTarget}`); const growthJson = await growthRes.json(); if (growthJson.growth) finalTargetGrowth = growthJson.growth; } catch (e) {} }
          if (liveRes.ok) setCompareData({ ...liveJson, growth: finalTargetGrowth }); setIsComparing(true);
      } catch (err) { showToast("Could not load secondary stock for comparison.", "error"); } finally { setSearchLoading(false); }
  };

  const runAIAnalysis = () => {
    if (!liveData || !chartHistory) return showToast("Search for a primary stock first!", "error");
    if (!growthEst) return showToast("Please type a number in the EST. GROWTH % box!", "error");
    setIsAnalyzing(true); setDisplayedVerdict("");
    setTimeout(() => {
        let report = `> INITIALIZING TECHNOFUNDA QUANT MODEL...\n`;
        const safePrice = liveData.price !== "N/A" ? parseFloat(liveData.price) : 0;
        const safePE = liveData.pe !== "N/A" ? parseFloat(liveData.pe) : 15;
        
        if (!isComparing || !compareData) {
            report += `> ANALYZING TICKER: ${liveData.ticker}\n\n`;
            const peg = parseFloat((safePE / growthEst).toFixed(2));
            const latest50 = chartHistory.ma50Data[chartHistory.ma50Data.length - 1]?.value;
            const latest200 = chartHistory.ma200Data[chartHistory.ma200Data.length - 1]?.value;
            const lowerBB = chartHistory.bbLowerData[chartHistory.bbLowerData.length - 1]?.value;
            const upperBB = chartHistory.bbUpperData[chartHistory.bbUpperData.length - 1]?.value;

            report += `[ FUNDAMENTALS ]\n`;
            if (peg <= 1.0) report += `STATUS: PASSED (✅)\nDETAILS: Stock is significantly undervalued. A PEG ratio of ${peg} suggests exceptional growth available at a discount.\n\n`;
            else report += `STATUS: FAILED (⚠️)\nDETAILS: Overvaluation detected. A PEG of ${peg} exceeds the 1.0 safety threshold.\n\n`;

            report += `[ TECHNICAL MOMENTUM ]\n`;
            report += safePrice > latest50 ? `- Mid-Trend: BULLISH\n` : `- Mid-Trend: BEARISH\n`;
            report += latest50 > latest200 ? `- Macro Trend: BULLISH (Golden Cross)\n` : `- Macro Trend: BEARISH (Death Cross)\n`;

            if (safePrice <= lowerBB * 1.02) report += `- Volatility Alert: Stock is kissing the Lower Bollinger Band. Highly OVERSOLD condition.\n`;
            if (safePrice >= upperBB * 0.98) report += `- Volatility Alert: Stock is piercing the Upper Bollinger Band. OVERBOUGHT condition.\n`;

            report += `\n> FINAL PROTOCOL VERDICT:\n`;
            if (peg <= 1.0 && safePrice > latest50) report += `*** EXECUTABLE STRONG BUY ***`;
            else if (peg <= 1.0) report += `*** HOLD / WATCHLIST ***\nFundamentals cheap, awaiting technical confirmation.`;
            else report += `*** REJECT / AVOID ***\nFails Growth-At-A-Reasonable-Price mandate.`;
        } else {
            report += `> INITIATING VERSUS PROTOCOL: ${liveData.ticker} vs ${compareData.ticker}\n\n`;
            const pegA = parseFloat((safePE / growthEst).toFixed(2));
            const pegB = parseFloat((compareData.pe / compareData.growth).toFixed(2));
            const priceB = compareData.price !== "N/A" ? parseFloat(compareData.price) : 0;
            const maA = chartHistory.ma50Data[chartHistory.ma50Data.length - 1]?.value;
            const maB = compareHistory.ma50Data[compareHistory.ma50Data.length - 1]?.value;
            let scoreA = 0; let scoreB = 0;
            
            report += `[ ROUND 1: VALUE (PEG RATIO) ]\n`;
            report += `${liveData.ticker} PEG: ${pegA} | ${compareData.ticker} PEG: ${pegB}\n`;
            if (pegA < pegB) { report += `WINNER: ${liveData.ticker} is cheaper for its growth.\n\n`; scoreA++; }
            else { report += `WINNER: ${compareData.ticker} is cheaper for its growth.\n\n`; scoreB++; }
            
            report += `[ ROUND 2: TECHNICAL MOMENTUM ]\n`;
            const trendA = safePrice > maA ? "BULLISH" : "BEARISH"; const trendB = priceB > maB ? "BULLISH" : "BEARISH";
            report += `${liveData.ticker}: ${trendA} | ${compareData.ticker}: ${trendB}\n`;
            if (trendA === "BULLISH" && trendB !== "BULLISH") { report += `WINNER: ${liveData.ticker} has superior momentum.\n\n`; scoreA++; }
            else if (trendB === "BULLISH" && trendA !== "BULLISH") { report += `WINNER: ${compareData.ticker} has superior momentum.\n\n`; scoreB++; }
            else { report += `TIE: Both exhibit similar momentum profiles.\n\n`; }
            
            report += `> FINAL VERSUS VERDICT:\n`;
            if (scoreA > scoreB) report += `*** ${liveData.ticker} WINS ***\nSuperior capital allocation target based on current data.`;
            else if (scoreB > scoreA) report += `*** ${compareData.ticker} WINS ***\nSuperior capital allocation target based on current data.`;
            else report += `*** DRAW ***\nBoth assets show equal mathematical weighting. Further manual DD required.`;
        }
        setDisplayedVerdict(report); setIsAnalyzing(false); typewriterEffect(report);
    }, 1500);
  };

  const typewriterEffect = (text) => {
    let i = 0; setDisplayedVerdict("");
    const interval = setInterval(() => { setDisplayedVerdict(prev => prev + text.charAt(i)); i++; if (i >= text.length) clearInterval(interval); }, 15);
  };

  // --- RENDER MAIN APP ---
  return (
    <div className="bg-[#050505] text-white font-body selection:bg-primary selection:text-black min-h-screen pb-20 relative overflow-hidden">
      
      {/* INJECT CUSTOM ANIMATIONS */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes vsClash { 0% { transform: scale(2); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
        @keyframes float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
        @keyframes slideInLeft { 0% { transform: translateX(-50px); opacity: 0; } 100% { transform: translateX(0); opacity: 1; } }
        @keyframes slideInRight { 0% { transform: translateX(50px); opacity: 0; } 100% { transform: translateX(0); opacity: 1; } }
        @keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
        .table-row-animate { animation: slideInRight 0.3s ease-out forwards; }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}} />

      {/* EXTERNAL MODALS */}
      <IndicatorModal showIndicatorModal={showIndicatorModal} setShowIndicatorModal={setShowIndicatorModal} indicatorSearch={indicatorSearch} setIndicatorSearch={setIndicatorSearch} indicatorTab={indicatorTab} setIndicatorTab={setIndicatorTab} indicators={indicators} toggleIndicator={toggleIndicator} activeStrategy={activeStrategy} setActiveStrategy={setActiveStrategy} />
      <TradeModal showTradeModal={showTradeModal} setShowTradeModal={setShowTradeModal} liveData={liveData} portfolio={portfolio} tradeAction={tradeAction} setTradeAction={setTradeAction} tradeShares={tradeShares} setTradeShares={setTradeShares} executeTrade={executeTrade} isTrading={isTrading} />
      <ResetModal showResetConfirm={showResetConfirm} setShowResetConfirm={setShowResetConfirm} resetPortfolio={resetPortfolio} searchLoading={searchLoading} />
      <NewsReaderModal selectedArticle={selectedArticle} setSelectedArticle={setSelectedArticle} />

      {/* AMBIENT BACKGROUND */}
      <div className="fixed inset-0 z-0 pointer-events-none">
          <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-primary/5 rounded-full mix-blend-screen filter blur-[150px] animate-[pulse_10s_ease-in-out_infinite]"></div>
          <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-blue-900/10 rounded-full mix-blend-screen filter blur-[120px] animate-[pulse_15s_ease-in-out_infinite_reverse]"></div>
          <div className="absolute inset-0 terminal-grid opacity-40"></div>
      </div>

      {/* GLOBAL TOAST & ERRORS */}
      {toast && (
          <div className={`fixed bottom-8 right-8 z-[200] px-6 py-4 rounded-lg shadow-2xl flex items-center gap-3 border transition-all duration-300 transform translate-y-0 opacity-100 ${toast.type === 'error' ? 'bg-red-900/90 border-red-500 text-white' : 'bg-black/90 backdrop-blur-md border-[#39FF14] text-[#39FF14] shadow-[0_0_30px_rgba(57,255,20,0.2)]'}`}>
              <span className="material-symbols-outlined text-[24px]">{toast.type === 'error' ? 'error' : 'check_circle'}</span>
              <span className="font-mono text-sm tracking-wide">{toast.message}</span>
          </div>
      )}
      {error && (
          <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[200] bg-red-900/90 text-white border border-red-500 px-6 py-3 rounded-lg shadow-2xl font-mono text-sm tracking-wide flex items-center gap-3 animate-fade-in">
              <span className="material-symbols-outlined">warning</span> {error}
              <button onClick={() => setError('')} className="ml-4 hover:text-gray-300"><span className="material-symbols-outlined text-[16px]">close</span></button>
          </div>
      )}

      {/* LOADING SPINNER */}
      {searchLoading && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-lg transition-all duration-500">
            <div className="flex flex-col items-center gap-6 p-12 border border-primary/30 bg-black/60 rounded-2xl shadow-[0_0_80px_rgba(57,255,20,0.15)]"><div className="relative w-20 h-20"><div className="absolute inset-0 border-4 border-t-primary border-r-transparent border-b-primary/30 border-l-transparent rounded-full animate-spin"></div><div className="absolute inset-3 border-4 border-l-primary border-t-transparent border-r-primary/30 border-b-transparent rounded-full animate-[spin_1.5s_linear_reverse_infinite]"></div></div><div className="text-primary font-mono text-sm tracking-[0.4em] animate-pulse">ESTABLISHING UPLINK...</div></div>
        </div>
      )}
      
      <header className="fixed top-0 left-0 w-full z-50 bg-[#0a0a0a]/90 backdrop-blur-md border-b border-white/10 shadow-lg">
        <nav className="flex justify-between items-center w-full px-8 pt-4 pb-0">
          <div className="flex items-center gap-8 pb-4">
            <span onClick={resetToHome} className="text-2xl font-extrabold tracking-tight text-primary cursor-pointer hover:drop-shadow-[0_0_10px_rgba(57,255,20,0.5)] transition-all duration-200">TechnoFunda</span>
            <div className="flex gap-4 border-l border-white/10 pl-8">
                <button onClick={() => setActiveTab('PORTFOLIO')} className={`text-xs font-bold tracking-widest px-2 pb-4 transition-all border-b-2 ${activeTab === 'PORTFOLIO' ? 'text-primary border-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.5)]' : 'text-gray-400 hover:text-white border-transparent'}`}>PORTFOLIO</button>
                <button onClick={() => setActiveTab('TERMINAL')} className={`text-xs font-bold tracking-widest px-2 pb-4 transition-all border-b-2 ${activeTab === 'TERMINAL' ? 'text-primary border-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.5)]' : 'text-gray-400 hover:text-white border-transparent'}`}>TERMINAL</button>
                <button onClick={() => setActiveTab('DATABASE')} className={`text-xs font-bold tracking-widest px-2 pb-4 transition-all border-b-2 ${activeTab === 'DATABASE' ? 'text-primary border-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.5)]' : 'text-gray-400 hover:text-white border-transparent'}`}>MARKET DB</button>
                <button onClick={() => setActiveTab('SCREENER')} className={`text-xs font-bold tracking-widest px-2 pb-4 transition-all border-b-2 ${activeTab === 'SCREENER' ? 'text-primary border-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.5)]' : 'text-gray-400 hover:text-white border-transparent'}`}>SCREENER</button>
                <button onClick={() => setActiveTab('NEWS')} className={`text-xs font-bold tracking-widest px-2 pb-4 transition-all border-b-2 ${activeTab === 'NEWS' ? 'text-primary border-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.5)]' : 'text-gray-400 hover:text-white border-transparent'}`}>LIVE NEWS</button>
            </div>
          </div>
          <div className="flex items-center gap-6 flex-1 max-w-xl mx-8 pb-4">
            <div className="flex bg-[#111] rounded-lg p-1 border border-white/10 shadow-inner">
                <button onClick={() => setMarket('US')} className={`px-5 py-2 text-xs font-bold rounded-md tracking-widest transition-all ${market === 'US' ? 'bg-primary text-black shadow-md' : 'text-gray-500 hover:text-white'}`}>US</button>
                <button onClick={() => setMarket('INDIA')} className={`px-5 py-2 text-xs font-bold rounded-md tracking-widest transition-all ${market === 'INDIA' ? 'bg-primary text-black shadow-md' : 'text-gray-500 hover:text-white'}`}>INDIA</button>
            </div>
            
            {/* AUTOCOMPLETE SEARCH BAR */}
            <div className="relative w-full group">
              <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 text-[20px] group-focus-within:text-primary transition-colors">search</span>
              <input 
                  value={ticker} 
                  onChange={handleSearchInput} 
                  onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                          setSearchSuggestions([]);
                          searchLiveStock(ticker, '', false);
                      }
                  }} 
                  className="w-full bg-[#111] border border-white/10 text-sm font-medium py-3 pl-12 pr-4 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary transition-all placeholder:text-gray-600 uppercase text-white shadow-inner outline-none" 
                  placeholder={market === 'INDIA' ? "SEARCH NSE TICKER" : "SEARCH US TICKER"} 
                  type="text" 
              />
              
              {/* DROPDOWN MENU */}
              {searchSuggestions.length > 0 && (
                  <div className="absolute top-full mt-2 w-full bg-[#111] border border-white/10 rounded-lg shadow-2xl overflow-hidden z-[1000] animate-fade-in">
                      {searchSuggestions.map((s, i) => (
                          <div 
                              key={i} 
                              onClick={() => { 
                                  setTicker(s.ticker); 
                                  setSearchSuggestions([]); 
                                  searchLiveStock(s.ticker, '', false); 
                              }} 
                              className="px-4 py-3 hover:bg-white/5 cursor-pointer border-b border-white/5 last:border-0 flex justify-between items-center transition-colors"
                          >
                              <span className="font-bold text-primary font-mono">{s.ticker}</span>
                              <span className="text-xs text-gray-400 line-clamp-1 text-right ml-4">{s.name}</span>
                          </div>
                      ))}
                  </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-6 border-l border-white/10 pl-8 pb-4">
              <div className="flex flex-col items-end"><span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-0.5">Active Agent</span><span className="text-sm text-white font-mono font-bold tracking-wider">{username.toUpperCase()}</span></div>
              <button onClick={handleLogout} className="text-xs text-red-500 hover:text-red-400 hover:bg-red-900/20 font-bold tracking-widest border border-red-500/30 hover:border-red-500 px-4 py-2 rounded-lg transition-all flex items-center gap-2"><span className="material-symbols-outlined text-[18px]">logout</span> EXIT</button>
          </div>
        </nav>
      </header>

      <main className="pt-32 p-8 relative z-10 max-w-[1400px] mx-auto">
        
        {/* --- PORTFOLIO TAB --- */}
        {activeTab === 'PORTFOLIO' && (
            <div className="animate-fade-in">
                <div className="mb-8 flex justify-between items-end">
                    <div>
                        <h1 className="text-4xl font-black text-white tracking-tight mb-2 flex items-center gap-3"><span className="material-symbols-outlined text-primary text-[36px]">account_balance_wallet</span> Trading Portfolio</h1>
                        <p className="text-gray-400 text-sm tracking-wide">Simulated Paper Trading Environment.</p>
                    </div>
                    <div className="flex gap-4">
                        <button onClick={() => setShowResetConfirm(true)} className="bg-red-500/10 border border-red-500/30 text-red-400 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-red-500 hover:text-white transition-colors"><span className="material-symbols-outlined text-[18px]">restart_alt</span> RESET</button>
                        <button onClick={fetchPortfolio} className="bg-white/5 border border-white/10 text-gray-300 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-white/10 transition-colors"><span className="material-symbols-outlined text-[18px]">refresh</span> SYNC DATA</button>
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-6 mb-8">
                    <div className="glass-panel p-8 rounded-xl border border-white/10 bg-black/60 backdrop-blur-xl shadow-lg hover:-translate-y-1 hover:shadow-[0_15px_30px_rgba(57,255,20,0.15)] transition-all duration-300">
                        <div className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2">Total Account Value</div>
                        <div className="text-5xl font-mono font-black text-white">${portfolio.totalValue.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                        <div className="text-[10px] text-gray-500 font-mono tracking-widest mt-1">≈ ₹{(portfolio.totalValue * (portfolio.fxRate || 83.5)).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                        <div className={`text-sm font-bold mt-4 flex items-center gap-1 ${portfolio.totalValue >= 100000 ? 'text-[#39FF14]' : 'text-red-500'}`}>
                            <span className="material-symbols-outlined text-[16px]">{portfolio.totalValue >= 100000 ? 'trending_up' : 'trending_down'}</span>
                            {portfolio.totalValue >= 100000 ? '+' : ''}{((portfolio.totalValue - 100000) / 100000 * 100).toFixed(2)}% All-Time
                        </div>
                    </div>
                    <div className="glass-panel p-8 rounded-xl border border-white/10 bg-black/60 backdrop-blur-xl shadow-lg hover:-translate-y-1 hover:shadow-[0_15px_30px_rgba(255,255,255,0.05)] transition-all duration-300">
                        <div className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 flex items-center gap-2"><span className="material-symbols-outlined text-[16px]">payments</span> Available Capital (USD)</div>
                        <div className="text-4xl font-mono font-bold text-gray-300 mt-3">${portfolio.cash.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                    </div>
                    <div className="glass-panel p-8 rounded-xl border border-white/10 bg-black/60 backdrop-blur-xl shadow-lg hover:-translate-y-1 hover:shadow-[0_15px_30px_rgba(255,255,255,0.05)] transition-all duration-300">
                        <div className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2 flex items-center gap-2"><span className="material-symbols-outlined text-[16px]">pie_chart</span> Total Invested (USD)</div>
                        <div className="text-4xl font-mono font-bold text-gray-300 mt-3">${portfolio.totalInvested.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
                    </div>
                </div>

                <div className="glass-panel border border-white/10 rounded-xl overflow-hidden bg-black/60 backdrop-blur-xl shadow-2xl">
                    <div className="px-6 py-5 border-b border-white/10 bg-[#111]">
                        <h2 className="text-sm font-bold text-white uppercase tracking-widest">Open Positions</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse whitespace-nowrap">
                            <thead>
                                <tr className="bg-white/[0.03] border-b border-white/10">
                                    <th className="px-6 py-5 text-xs font-bold uppercase tracking-widest text-gray-400">Asset</th>
                                    <th className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right">Shares</th>
                                    <th className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right">Avg Cost</th>
                                    <th className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right">Live Price</th>
                                    <th className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right">Total Value</th>
                                    <th className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right">Unrealized PnL</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {portfolio.positions.length === 0 ? (
                                    <tr><td colSpan="6" className="text-center py-16 text-gray-500 font-mono text-sm tracking-widest">NO ACTIVE POSITIONS. EXECUTE TRADES IN THE TERMINAL.</td></tr>
                                ) : portfolio.positions.map((pos, idx) => (
                                    <tr key={idx} className="table-row-animate hover:bg-white/5 transition-colors cursor-pointer group" style={{animationDelay: `${idx * 0.05}s`, opacity: 0}} onClick={() => searchLiveStock(pos.ticker)}>
                                        <td className="px-6 py-4">
                                            <div className="text-sm font-bold text-white tracking-tight group-hover:text-primary transition-colors">{pos.ticker}</div>
                                        </td>
                                        <td className="px-5 py-4 text-right font-mono text-sm text-white font-medium">{pos.shares}</td>
                                        <td className="px-5 py-4 text-right font-mono text-sm text-gray-400">{getCurrency(pos.ticker)}{pos.avgPrice.toFixed(2)}</td>
                                        <td className="px-5 py-4 text-right font-mono text-sm text-white">{getCurrency(pos.ticker)}{pos.currentPrice.toFixed(2)}</td>
                                        <td className="px-5 py-4 text-right font-mono text-sm font-bold text-white">{getCurrency(pos.ticker)}{pos.currentValue.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                                        <td className={`px-5 py-4 text-right font-mono text-sm font-bold ${pos.pnl >= 0 ? 'text-[#39FF14]' : 'text-red-500'}`}>
                                            {pos.pnl >= 0 ? '+' : ''}{getCurrency(pos.ticker)}{pos.pnl.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} ({pos.pnlPercent.toFixed(2)}%)
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        )}

        {/* --- NEWS TAB --- */}
        {activeTab === 'NEWS' && (
            <div className="animate-fade-in">
                <div className="mb-8 flex justify-between items-end">
                  <div><h1 className="text-4xl font-black text-white tracking-tight mb-2 flex items-center gap-3"><span className="material-symbols-outlined text-primary text-[36px]">public</span> Global Market Feed</h1><p className="text-gray-400 text-sm tracking-wide">Live macroeconomic headlines for the {market} sector.</p></div>
                  <button onClick={fetchGlobalNews} className="bg-white/5 border border-white/10 text-gray-300 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-white/10 transition-colors"><span className="material-symbols-outlined text-[18px]">refresh</span> REFRESH FEED</button>
                </div>
                {globalNews.length === 0 ? (
                    <div className="flex flex-col items-center justify-center min-h-[50vh] opacity-50"><span className="material-symbols-outlined text-[60px] mb-4 animate-pulse">newspaper</span><p className="text-sm font-mono tracking-widest">FETCHING LIVE TRANSMISSIONS...</p></div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                        {globalNews.map((article, idx) => (
                            <div key={idx} onClick={() => setSelectedArticle(article)} className="glass-panel p-6 rounded-xl border border-white/10 bg-black/60 backdrop-blur-xl hover:border-primary/50 hover:-translate-y-1 transition-all group flex flex-col h-full shadow-lg hover:shadow-[0_10px_30px_rgba(57,255,20,0.15)] cursor-pointer" style={{animationDelay: `${idx * 0.1}s`, animation: 'slideInRight 0.5s ease-out forwards', opacity: 0}}>
                                {article.thumbnail && (<div className="w-full h-40 mb-4 rounded-lg overflow-hidden opacity-80 group-hover:opacity-100 transition-opacity"><img src={article.thumbnail} alt="News thumbnail" className="w-full h-full object-cover" /></div>)}
                                <div className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-2 flex justify-between"><span className="text-primary">{article.publisher}</span><span>{new Date(article.time).toLocaleDateString()}</span></div>
                                <h3 className="text-lg font-bold text-white group-hover:text-primary transition-colors line-clamp-3 mb-4">{article.title}</h3>
                                <div className="mt-auto pt-4 border-t border-white/10 flex items-center gap-2 text-xs font-bold text-gray-400 group-hover:text-white transition-colors">READ IN TERMINAL <span className="material-symbols-outlined text-[14px]">arrow_forward</span></div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        )}

        {/* --- SCREENER TAB --- */}
        {activeTab === 'SCREENER' && (
            <div className="animate-fade-in">
                <div className="mb-8 flex justify-between items-end">
                  <div><h1 className="text-4xl font-black text-white tracking-tight mb-2">Advanced Screener</h1><p className="text-gray-400 text-sm tracking-wide">Technical indicator breakdown across the {market} universe.</p></div>
                  <div className="flex gap-4">
                      <button onClick={forceScreenerUpdate} disabled={isRunningScan} className="bg-primary/20 text-primary border border-primary/50 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-primary hover:text-black transition-all disabled:opacity-50 shadow-[0_0_15px_rgba(57,255,20,0.1)] hover:shadow-[0_0_20px_rgba(57,255,20,0.3)]"><span className={`material-symbols-outlined text-[18px] ${isRunningScan ? 'animate-spin' : ''}`}>sync</span> {isRunningScan ? 'PROCESSING BATCH...' : 'RUN MARKET SCAN'}</button>
                      <button onClick={() => setShowFilters(!showFilters)} className={`bg-white/5 border border-white/10 text-gray-300 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-white/10 transition-colors ${showFilters ? 'bg-white/10 border-white/30' : ''}`}><span className="material-symbols-outlined text-[18px]">filter_alt</span> FILTER</button>
                  </div>
              </div>
              
              {showFilters && (
                  <div className="flex flex-wrap items-end gap-6 mb-6 p-6 border border-primary/20 bg-black/60 rounded-xl shadow-[0_0_20px_rgba(57,255,20,0.05)] animate-fade-in backdrop-blur-md">
                      <div className="flex flex-col gap-2"><label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Sector</label><select value={screenerFilters.sector} onChange={(e) => setScreenerFilters({...screenerFilters, sector: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none">{uniqueSectors.map(sec => <option key={sec} value={sec}>{sec}</option>)}</select></div>
                      <div className="flex flex-col gap-2"><label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">RSI (14)</label><select value={screenerFilters.rsi} onChange={(e) => setScreenerFilters({...screenerFilters, rsi: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none"><option value="ALL">ALL STOCKS</option><option value="OVERSOLD">OVERSOLD (&lt;30)</option><option value="OVERBOUGHT">OVERBOUGHT (&gt;70)</option></select></div>
                      <div className="flex flex-col gap-2"><label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Short-Term Trend</label><select value={screenerFilters.trend} onChange={(e) => setScreenerFilters({...screenerFilters, trend: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none"><option value="ALL">ALL STOCKS</option><option value="BULLISH">BULLISH (Price &gt; EMA9)</option><option value="BEARISH">BEARISH (Price &lt; EMA9)</option></select></div>
                      <div className="flex flex-col gap-2"><label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Macro Trend</label><select value={screenerFilters.macro} onChange={(e) => setScreenerFilters({...screenerFilters, macro: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none"><option value="ALL">ALL STOCKS</option><option value="ABOVE 200 SMA">ABOVE 200-DAY SMA</option><option value="BELOW 200 SMA">BELOW 200-DAY SMA</option></select></div>
                      <button onClick={() => { setScreenerFilters({ sector: 'ALL', rsi: 'ALL', trend: 'ALL', macro: 'ALL' }); setSortConfig({ key: null, direction: 'asc' }); }} className="text-xs font-bold tracking-widest text-gray-500 hover:text-white border border-transparent hover:border-white/20 px-4 py-2.5 rounded-lg transition-all ml-auto">CLEAR FILTERS</button>
                  </div>
              )}
              
              <div className="glass-panel border border-white/10 rounded-xl overflow-hidden bg-black/60 backdrop-blur-xl shadow-2xl">
                  <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse whitespace-nowrap">
                          <thead>
                              <tr className="bg-white/[0.03] border-b border-white/10">
                                  <th onClick={() => handleSort('name')} className="px-6 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 cursor-pointer hover:text-white select-none">Company Name {renderSortArrow('name')}</th>
                                  <th onClick={() => handleSort('price')} className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right cursor-pointer hover:text-white select-none">Price {renderSortArrow('price')}</th>
                                  <th onClick={() => handleSort('sma200')} className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right cursor-pointer hover:text-white select-none">200 SMA {renderSortArrow('sma200')}</th>
                                  <th onClick={() => handleSort('rsi14')} className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right cursor-pointer hover:text-white select-none">RSI 14 {renderSortArrow('rsi14')}</th>
                                  <th onClick={() => handleSort('stochRsiK')} className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right cursor-pointer hover:text-white select-none">Stoch RSI {renderSortArrow('stochRsiK')}</th>
                                  <th onClick={() => handleSort('macdHist')} className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right cursor-pointer hover:text-white select-none">MACD Hist {renderSortArrow('macdHist')}</th>
                                  <th onClick={() => handleSort('adx14')} className="px-5 py-5 text-xs font-bold uppercase tracking-widest text-gray-400 text-right cursor-pointer hover:text-white select-none">ADX Trend {renderSortArrow('adx14')}</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                              {processedScreenerData.length === 0 ? (
                                  <tr><td colSpan="7" className="text-center py-16 text-gray-500 font-mono text-sm tracking-widest">NO DATA FOUND MATCHING CRITERIA.</td></tr>
                              ) : processedScreenerData.map((stock, idx) => (
                                  <tr key={idx} className="table-row-animate hover:bg-white/5 transition-colors group cursor-pointer" style={{animationDelay: `${idx * 0.05}s`, opacity: 0}} onClick={() => searchLiveStock(stock.ticker)}>
                                      <td className="px-6 py-4"><div className="text-sm font-bold text-white tracking-tight">{stock.name}</div><div className="text-xs text-gray-500 font-mono mt-1">{stock.ticker} &bull; {stock.sector}</div></td>
                                      <td className="px-5 py-4 text-right font-mono text-sm text-white font-medium">{stock.market === 'INDIA' ? '₹' : '$'}{stock.price}</td>
                                      <td className={`px-5 py-4 text-right font-mono text-sm ${stock.price > stock.sma200 ? 'text-[#8eff71]' : 'text-red-400'}`}>{stock.sma200 || '--'}</td>
                                      <td className={`px-5 py-4 text-right font-mono text-sm ${stock.rsi14 > 70 ? 'text-[#ff7166]' : stock.rsi14 < 30 ? 'text-[#8eff71]' : 'text-gray-400'}`}>{stock.rsi14}</td>
                                      <td className={`px-5 py-4 text-right font-mono text-sm ${stock.stochRsiK > 80 ? 'text-[#ff7166]' : stock.stochRsiK < 20 ? 'text-[#8eff71]' : 'text-gray-400'}`}>{stock.stochRsiK ? stock.stochRsiK.toFixed(2) : '--'}</td>
                                      <td className={`px-5 py-4 text-right font-mono text-sm font-bold ${stock.macdHist > 0 ? 'text-primary' : 'text-red-500'}`}>{stock.macdHist > 0 ? '+' : ''}{stock.macdHist || '--'}</td>
                                      <td className={`px-5 py-4 text-right font-mono text-sm ${stock.adx14 > 25 ? 'text-white font-bold' : 'text-gray-500'}`}>{stock.adx14 || '--'}</td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          </div>
        )}

        {/* --- MARKET DB TAB --- */}
        {activeTab === 'DATABASE' && (
            <div className="animate-fade-in">
                <div className="mb-8"><h1 className="text-4xl font-black text-white tracking-tight mb-2">Market Universe</h1><p className="text-gray-400 text-sm tracking-wide">Browse the curated {market} sector database.</p></div>
                
                {Object.values(marketDb).flat().length === 0 ? (
                    <div className="flex flex-col items-center justify-center min-h-[40vh] opacity-50"><span className="material-symbols-outlined text-[60px] mb-4">database</span><p className="text-sm font-mono tracking-widest">NO DATA FOUND. VERIFY BACKEND CONNECTION.</p></div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                        {Object.keys(marketDb).map(sector => (
                            <div key={sector} className="glass-panel rounded-xl bg-black/60 backdrop-blur-md overflow-hidden border border-white/10 shadow-2xl">
                                <div className="px-6 py-4 bg-gradient-to-r from-white/[0.05] to-transparent border-b border-white/10 flex justify-between items-center"><h3 className="text-sm font-bold text-primary tracking-[0.2em] uppercase">{sector}</h3><span className="text-xs text-gray-500 font-mono bg-black/50 px-3 py-1 rounded-md border border-white/5">{marketDb[sector].length}</span></div>
                                <div className="p-2">
                                    {marketDb[sector].map(stock => {
                                        const isAdded = allStocks.some(s => s.ticker === stock.ticker); const isAddingThis = addingToWatchlist === stock.ticker;
                                        return (
                                            <div key={stock.ticker} onClick={() => searchLiveStock(stock.ticker)} className="flex justify-between items-center px-4 py-3 hover:bg-white/5 rounded-lg transition-colors group cursor-pointer">
                                                <div><div className="font-mono text-sm font-bold text-white group-hover:text-primary transition-colors">{stock.ticker}</div><div className="text-xs text-gray-500 line-clamp-1 mt-0.5">{stock.name}</div></div>
                                                {isAdded ? (<span className="text-[10px] font-bold text-gray-500 tracking-widest bg-white/5 px-3 py-1.5 rounded-md flex items-center gap-1"><span className="material-symbols-outlined text-[14px]">check</span> ADDED</span>) : (<button onClick={(e) => { e.stopPropagation(); quickAddToWatchlist(stock.ticker); }} className="text-[10px] font-bold tracking-widest border border-white/20 text-gray-400 hover:text-primary hover:border-primary px-3 py-1.5 rounded-md transition-all flex items-center gap-1">{isAddingThis ? <span className="material-symbols-outlined text-[14px] animate-spin">sync</span> : 'TRACK'}</button>)}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        )}

        {/* --- TERMINAL TAB --- */}
        {activeTab === 'TERMINAL' && (
            <div className="animate-fade-in">
                {(!liveData && !chartHistory) ? (
                    <div className="flex flex-col items-center justify-center min-h-[70vh] animate-fade-in relative z-10">
                        <div className="relative flex items-center justify-center w-32 h-32 mb-8">
                            <div className="absolute inset-0 bg-primary/10 rounded-full blur-xl animate-pulse"></div>
                            <span className="material-symbols-outlined text-[100px] text-primary/30 absolute animate-[ping_2s_cubic-bezier(0,0,0.2,1)_infinite]">radar</span>
                            <span className="material-symbols-outlined text-[80px] text-primary relative z-10 drop-shadow-[0_0_15px_rgba(57,255,20,0.8)]">radar</span>
                        </div>
                        <h2 className="text-4xl font-black text-white tracking-tight mb-3">TERMINAL STANDBY</h2>
                        <p className="text-gray-400 font-mono tracking-[0.2em] text-xs mb-12">INITIALIZE A TICKER SCAN TO BEGIN</p>
                        <div className="w-full max-w-4xl bg-black/60 border border-white/10 rounded-2xl p-10 backdrop-blur-xl shadow-[0_0_40px_rgba(0,0,0,0.8)]">
                            <div className="flex items-center justify-between border-b border-white/10 pb-5 mb-8"><h3 className="text-xs font-bold text-gray-400 uppercase tracking-[0.2em] flex items-center gap-3"><span className="material-symbols-outlined text-primary text-[18px] animate-pulse">bolt</span> Quick Launch Sequence</h3></div>
                            
                            {Object.values(marketDb).flat().length === 0 ? (
                                <div className="text-gray-500 text-xs font-mono tracking-widest text-center w-full py-8">NO SECURE DATA FOUND. VERIFY BACKEND CONNECTION.</div>
                            ) : (
                                <div className="flex flex-wrap gap-4 justify-center">
                                    {Object.values(marketDb).flat().slice(0, 12).map(stock => (
                                        <button key={stock.ticker} onClick={() => searchLiveStock(stock.ticker)} className="px-6 py-3 bg-white/5 hover:bg-primary/20 border border-white/10 hover:border-primary/50 text-gray-300 hover:text-primary rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-3 group hover:-translate-y-1 hover:shadow-[0_10px_20px_rgba(57,255,20,0.15)]">
                                            <span className="material-symbols-outlined text-[18px] group-hover:animate-spin">query_stats</span>{stock.ticker}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    <>
                        {/* CHART AND TERMINAL MAIN VIEW */}
                        <section className="glass-panel p-10 relative overflow-hidden group rounded-2xl mb-8 shadow-2xl bg-black/60 backdrop-blur-xl border border-white/10">
                            <div className="absolute top-0 right-0 w-96 h-96 bg-primary/5 -mr-40 -mt-40 blur-[120px] pointer-events-none transition-all group-hover:bg-primary/10"></div>
                            <div className="relative z-10">
                                {liveData && !isComparing && (
                                    <>
                                        <div className="flex justify-between items-start mb-8 border-b border-white/10 pb-8">
                                            <div className="animate-[slideInLeft_0.5s_ease-out]">
                                                <div className="flex items-center gap-5 mb-3">
                                                    <h1 className="text-7xl font-black tracking-tighter text-white leading-none drop-shadow-md">{liveData.ticker}</h1>
                                                    <span className="bg-primary/20 text-primary px-3 py-1 text-xs font-bold tracking-widest border border-primary/40 rounded-md shadow-[0_0_10px_rgba(57,255,20,0.2)]">LIVE</span>
                                                </div>
                                                <p className="text-gray-400 text-sm uppercase tracking-[0.2em] font-semibold">{liveData.name}</p>
                                            </div>

                                            <div className="flex flex-col items-end gap-4 min-w-[320px] animate-[slideInRight_0.5s_ease-out]">
                                                {growthEst && liveData.pe !== "N/A" && liveData.ma50 !== "N/A" ? (
                                                    <>
                                                        <div className="px-10 py-6 rounded-xl text-center w-full transition-all" style={{ backgroundColor: getLiveSignal(parseFloat((liveData.pe / growthEst).toFixed(2)), liveData?.price !== "N/A" ? parseFloat(liveData.price) : 0, liveData.ma50).color, boxShadow: getLiveSignal(parseFloat((liveData.pe / growthEst).toFixed(2)), liveData?.price !== "N/A" ? parseFloat(liveData.price) : 0, liveData.ma50).glow }}>
                                                            <div className="text-xs text-black font-black tracking-[0.2em] uppercase mb-2 opacity-80">SIGNAL PROTOCOL</div>
                                                            <div className="text-4xl font-black text-black leading-none tracking-tight">{getLiveSignal(parseFloat((liveData.pe / growthEst).toFixed(2)), liveData?.price !== "N/A" ? parseFloat(liveData.price) : 0, liveData.ma50).text}</div>
                                                        </div>
                                                        <div className="flex gap-3 w-full">
                                                            <button onClick={saveToTopPicks} className={`text-[10px] font-bold tracking-widest uppercase border px-3 py-3 transition-all rounded-xl w-full flex items-center justify-center gap-2 ${allStocks.some(s => s.ticker === liveData.ticker) ? 'border-gray-500 text-gray-400 hover:bg-gray-800' : 'border-primary text-primary hover:bg-primary hover:text-black hover:shadow-[0_0_15px_rgba(57,255,20,0.3)]'}`}>
                                                                <span className="material-symbols-outlined text-[16px]">{allStocks.some(s => s.ticker === liveData.ticker) ? 'update' : 'add_circle'}</span>
                                                                WATCHLIST
                                                            </button>
                                                            
                                                            <button onClick={() => setShowTradeModal(true)} className="text-[10px] font-bold tracking-widest uppercase border border-[#b066ff] text-[#b066ff] hover:bg-[#b066ff] hover:text-black px-3 py-3 transition-all rounded-xl flex items-center justify-center gap-2 hover:shadow-[0_0_15px_rgba(176,102,255,0.3)] w-full">
                                                                <span className="material-symbols-outlined text-[16px]">swap_vert</span>
                                                                TRADE
                                                            </button>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <div className="px-10 py-6 rounded-xl bg-[#111] border border-white/10 text-center w-full">
                                                        <div className="text-xs text-gray-500 font-black tracking-[0.2em] uppercase mb-2">SIGNAL PROTOCOL</div>
                                                        <div className="text-xl font-black text-gray-600 leading-none tracking-tight">AWAITING GROWTH EST</div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-4 gap-8 items-stretch mb-8">
                                            <div className="col-span-3 grid grid-cols-3 gap-8">
                                                <div className="border border-white/10 p-8 rounded-xl bg-black/40 shadow-inner hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(57,255,20,0.15)] transition-all duration-300">
                                                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">Live Price</div>
                                                    <div className={`text-5xl font-mono font-bold tracking-tight transition-colors duration-300 ${priceFlash ? priceFlash : 'text-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.2)]'}`}>
                                                        {getCurrency(liveData.ticker)}{liveData.price}
                                                    </div>
                                                </div>
                                                <div className="border border-white/10 p-8 rounded-xl bg-black/40 shadow-inner hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(255,255,255,0.05)] transition-all duration-300">
                                                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">50D Moving Avg</div>
                                                    <div className={`text-4xl font-mono font-semibold tracking-tight mt-4 ${liveData?.price !== "N/A" && parseFloat(liveData.price) > parseFloat(liveData.ma50) ? 'text-white' : 'text-red-400'}`}>{getCurrency(liveData.ticker)}{liveData.ma50}</div>
                                                </div>
                                                <div className="border border-white/10 p-8 rounded-xl bg-black/40 shadow-inner hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(255,255,255,0.05)] transition-all duration-300">
                                                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">P/E Ratio</div>
                                                    <div className="text-4xl font-mono text-white font-semibold tracking-tight mt-2">{liveData.pe}</div>
                                                </div>
                                            </div>

                                            <div className="bg-white/5 p-8 border-l-4 border-primary rounded-xl flex flex-col justify-between relative shadow-[inset_0_0_20px_rgba(57,255,20,0.05)] hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(57,255,20,0.1)] transition-all duration-300">
                                                <label className="block text-xs text-gray-400 font-bold uppercase tracking-widest">
                                                    EST. GROWTH %
                                                    {isAutoGrowth && <span className="ml-3 bg-primary/20 text-primary px-2 py-1 rounded text-[9px] tracking-widest border border-primary/30">AUTO</span>}
                                                </label>
                                                <div className="flex items-baseline gap-2 mt-auto">
                                                    <input value={growthEst} onChange={(e) => {setGrowthEst(e.target.value); setIsAutoGrowth(false);}} className={`w-full bg-transparent border-none text-6xl font-mono font-black focus:ring-0 p-0 outline-none ${isAutoGrowth ? 'text-primary drop-shadow-[0_0_10px_rgba(57,255,20,0.3)]' : 'text-white'}`} type="number" placeholder="0.0" />
                                                    <span className="text-primary font-mono font-bold text-2xl">%</span>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}

                                {/* --- REFINED: VS HEADER ANIMATION (WITH pr-2 FIX) --- */}
                                {liveData && isComparing && compareData && (
                                    <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-8 bg-black/40 p-8 rounded-2xl shadow-[inset_0_0_50px_rgba(0,0,0,0.5)] relative overflow-hidden">
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-[shimmer_3s_infinite]"></div>

                                        <div className="flex flex-col z-10 animate-[slideInLeft_0.5s_ease-out]">
                                            <div className="flex items-center gap-4 mb-2">
                                                <h1 className="text-7xl font-black tracking-tighter text-white leading-none drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]">{liveData.ticker}</h1>
                                                <span className="bg-primary/20 text-primary px-3 py-1 text-xs font-bold tracking-widest border border-primary/40 rounded shadow-[0_0_10px_rgba(57,255,20,0.2)]">PRIMARY</span>
                                            </div>
                                            <p className="text-gray-400 text-sm uppercase tracking-[0.2em] font-semibold">{liveData.name}</p>
                                        </div>
                                        
                                        <div className="relative flex items-center justify-center px-10 z-10">
                                            <div className="absolute w-32 h-32 bg-gradient-to-br from-primary/30 to-[#ffeb3b]/30 blur-2xl rounded-full animate-[pulse_2s_infinite]"></div>
                                            <div className="text-transparent bg-clip-text bg-gradient-to-br from-primary to-[#ffeb3b] font-black text-6xl italic drop-shadow-[0_0_20px_rgba(255,235,59,0.6)] animate-[vsClash_0.6s_cubic-bezier(0.175,0.885,0.32,1.275)_forwards,float_3s_ease-in-out_infinite_0.6s] pr-2">
                                                VS
                                            </div>
                                        </div>
                                        
                                        <div className="flex flex-col items-end z-10 animate-[slideInRight_0.5s_ease-out]">
                                            <div className="flex items-center gap-4 mb-2">
                                                <span className="bg-[#ffeb3b]/20 text-[#ffeb3b] px-3 py-1 text-xs font-bold tracking-widest border border-[#ffeb3b]/40 rounded shadow-[0_0_10px_rgba(255,235,59,0.2)]">SECONDARY</span>
                                                <h1 className="text-7xl font-black tracking-tighter text-[#ffeb3b] leading-none drop-shadow-[0_0_15px_rgba(255,235,59,0.3)]">{compareData.ticker}</h1>
                                            </div>
                                            <p className="text-gray-400 text-sm uppercase tracking-[0.2em] font-semibold">{compareData.name}</p>
                                        </div>
                                    </div>
                                )}

                                <div className="flex items-center justify-between mb-5 bg-black/30 p-3 rounded-xl border border-white/5">
                                    <div className="flex items-center gap-4 pl-3">
                                        <button onClick={() => setShowIndicatorModal(true)} className="flex items-center gap-2 px-4 py-2 bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary rounded-lg text-xs font-bold tracking-widest transition-all shadow-[0_0_10px_rgba(57,255,20,0.1)]">
                                            <span className="material-symbols-outlined text-[18px]">add_chart</span> <span className="material-symbols-outlined text-[14px]">function</span> Indicators
                                        </button>
                                        <div className="flex gap-2 border-l border-white/10 pl-4 h-full overflow-x-auto max-w-[500px] hide-scrollbar">
                                            {activeStrategy !== 'NONE' && (
                                                <span className="px-2.5 py-1.5 bg-[#b066ff]/20 text-[#b066ff] rounded text-[10px] font-bold uppercase tracking-widest flex items-center gap-1 border border-[#b066ff]/30 whitespace-nowrap animate-fade-in">
                                                    {activeStrategy.replace('_', ' ')} <span onClick={() => setActiveStrategy('NONE')} className="material-symbols-outlined text-[12px] cursor-pointer hover:text-white ml-1">close</span>
                                                </span>
                                            )}
                                            {Object.keys(indicators).filter(k => indicators[k]).map(key => (
                                                <span key={key} className="px-2.5 py-1.5 bg-white/10 text-gray-300 rounded text-[10px] font-bold uppercase tracking-widest flex items-center gap-1 border border-white/5 whitespace-nowrap animate-fade-in">
                                                    {key} <span onClick={() => toggleIndicator(key)} className="material-symbols-outlined text-[12px] cursor-pointer hover:text-red-400 ml-1">close</span>
                                                </span>
                                            ))}
                                        </div>
                                    </div>

                                    <button onClick={runAIAnalysis} className="flex items-center gap-3 bg-primary/10 hover:bg-primary border border-primary/50 text-primary hover:text-black px-6 py-3 rounded-lg text-xs font-bold tracking-widest transition-all group shadow-[0_0_10px_rgba(57,255,20,0.1)] hover:shadow-[0_0_20px_rgba(57,255,20,0.4)]">
                                        <span className={`material-symbols-outlined text-[18px] ${isAnalyzing ? 'animate-spin' : 'group-hover:scale-110 transition-transform'}`}>psychology</span>
                                        {isAnalyzing ? 'ANALYZING MARKET DATA...' : 'RUN AI QUANT ANALYSIS'}
                                    </button>
                                </div>

                                <div className="w-full border border-white/10 rounded-xl bg-[#0a0a0a] relative h-[500px] shadow-inner overflow-hidden">
                                    <div ref={chartContainerRef} className="w-full h-full absolute inset-0" />
                                </div>

                                {(displayedVerdict || isAnalyzing) && (
                                    <div className="mt-8 border border-primary/40 bg-black/80 backdrop-blur-md rounded-xl p-8 shadow-[0_0_30px_rgba(57,255,20,0.1)] relative overflow-hidden animate-fade-in">
                                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary to-transparent opacity-70"></div>
                                        <div className="flex items-center gap-3 mb-5 border-b border-white/10 pb-4">
                                            <span className="material-symbols-outlined text-primary text-[22px] animate-pulse drop-shadow-[0_0_5px_rgba(57,255,20,0.8)]">terminal</span>
                                            <span className="text-xs text-primary font-bold tracking-[0.3em]">QUANT_AI_SUBROUTINE_V2</span>
                                        </div>
                                        <pre className="font-mono text-sm text-gray-300 whitespace-pre-wrap leading-loose">
                                            {displayedVerdict}
                                            {!isAnalyzing && <span className="animate-pulse text-primary ml-1 font-black text-lg">_</span>}
                                        </pre>
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* --- COLLAPSIBLE FUNDAMENTALS MENU --- */}
                        {showFundamentals && fundData && !isComparing && (
                            <div className="mb-10 border border-blue-500/30 bg-blue-900/10 rounded-2xl shadow-[inset_0_0_30px_rgba(0,0,255,0.05)] animate-fade-in backdrop-blur-md overflow-hidden transition-all duration-300">
                                <button 
                                    onClick={() => setIsFundamentalsExpanded(!isFundamentalsExpanded)}
                                    className="w-full flex items-center justify-between p-6 hover:bg-blue-500/10 transition-colors focus:outline-none"
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="material-symbols-outlined text-blue-400 text-[24px]">account_balance</span>
                                        <h3 className="text-sm font-bold text-blue-400 uppercase tracking-[0.2em]">Business Fundamentals</h3>
                                        <span className="ml-3 bg-blue-500/20 text-blue-400 px-2 py-0.5 rounded text-[10px] font-bold tracking-widest border border-blue-500/30">{activeFundamentalsCount} ACTIVE</span>
                                    </div>
                                    <span className="material-symbols-outlined text-blue-400 transition-transform duration-300" style={{ transform: isFundamentalsExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                                        expand_more
                                    </span>
                                </button>
                                
                                {isFundamentalsExpanded && (
                                    <div className="p-8 pt-0 border-t border-blue-500/20 mt-2">
                                        <div className="grid grid-cols-2 md:grid-cols-5 gap-6 pt-6">
                                            {indicators.revenue && (<div className="bg-black/60 border border-white/5 p-5 rounded-xl hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(59,130,246,0.15)] transition-all duration-300"><div className="text-[11px] text-gray-500 font-bold uppercase tracking-widest mb-2">Total Revenue</div><div className="text-2xl font-mono text-white">{formatNumber(fundData.revenue)}</div></div>)}
                                            {indicators.grossProfit && (<div className="bg-black/60 border border-white/5 p-5 rounded-xl hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(59,130,246,0.15)] transition-all duration-300"><div className="text-[11px] text-gray-500 font-bold uppercase tracking-widest mb-2">Gross Profit</div><div className="text-2xl font-mono text-white">{formatNumber(fundData.grossProfit)}</div></div>)}
                                            {indicators.operatingMargin && (<div className="bg-black/60 border border-white/5 p-5 rounded-xl hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(59,130,246,0.15)] transition-all duration-300"><div className="text-[11px] text-gray-500 font-bold uppercase tracking-widest mb-2">Operating Margin</div><div className="text-2xl font-mono text-white">{fundData.operatingMargin}</div></div>)}
                                            {indicators.debtToEquity && (<div className="bg-black/60 border border-white/5 p-5 rounded-xl hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(59,130,246,0.15)] transition-all duration-300"><div className="text-[11px] text-gray-500 font-bold uppercase tracking-widest mb-2">Debt to Equity</div><div className="text-2xl font-mono text-white">{fundData.debtToEquity}</div></div>)}
                                            {indicators.freeCashFlow && (<div className="bg-black/60 border border-white/5 p-5 rounded-xl hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(59,130,246,0.15)] transition-all duration-300"><div className="text-[11px] text-gray-500 font-bold uppercase tracking-widest mb-2">Free Cash Flow</div><div className="text-2xl font-mono text-white">{formatNumber(fundData.freeCashFlow)}</div></div>)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* LIVE NEWS - REDESIGNED IN APP READER MODAL TARGET */}
                        {stockNews.length > 0 && !isComparing && (
                            <div className="mb-10 border-t border-white/10 pt-8 animate-fade-in">
                                <div className="flex items-center gap-3 mb-6">
                                    <span className="material-symbols-outlined text-primary text-[24px]">feed</span>
                                    <h3 className="text-lg font-bold text-white uppercase tracking-widest">{liveData?.ticker || ticker} Corporate Intelligence</h3>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                                    {stockNews.slice(0, 4).map((article, idx) => (
                                        <div key={idx} onClick={() => setSelectedArticle(article)} className="block p-6 bg-black/40 border border-white/5 hover:border-primary/30 rounded-xl transition-all group shadow-inner cursor-pointer" style={{animationDelay: `${idx * 0.1}s`, animation: 'slideInRight 0.5s ease-out forwards', opacity: 0}}>
                                            <div className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-3 flex justify-between"><span className="text-primary">{article.publisher}</span><span>{new Date(article.time).toLocaleDateString()}</span></div>
                                            <h4 className="text-sm font-medium text-gray-300 group-hover:text-white transition-colors line-clamp-3 leading-relaxed">{article.title}</h4>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* WATCHLIST SECTORS */}
                        <section className="glass-panel p-8 rounded-2xl overflow-hidden bg-black/40 backdrop-blur-xl border border-white/10 shadow-2xl">
                            <h2 className="text-2xl font-black tracking-tight text-white mb-8 border-b border-white/10 pb-4 flex items-center gap-3">
                                <span className="material-symbols-outlined text-primary">monitoring</span>
                                Personal Strategy Sectors
                            </h2>
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                <div>
                                    <WatchlistTable data={tier1} title="Tier 1: Executable Buys" titleColor="#8eff71" searchLiveStock={searchLiveStock} compareStock={compareStock} handleDelete={handleDelete} />
                                </div>
                                <div>
                                    <WatchlistTable data={tier2} title="Tier 2: Watch / Hold" titleColor="#ffff71" searchLiveStock={searchLiveStock} compareStock={compareStock} handleDelete={handleDelete} />
                                </div>
                                <div>
                                    <WatchlistTable data={tier3} title="Tier 3: Avoid / Toxic" titleColor="#ff7166" searchLiveStock={searchLiveStock} compareStock={compareStock} handleDelete={handleDelete} />
                                </div>
                            </div>
                        </section>

                    </>
                )}
            </div>
        )}
      </main>
    </div>
  );
}