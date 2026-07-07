import { useState, useEffect, useRef, useMemo } from 'react';
import { createChart } from 'lightweight-charts';

function App() {
  // ==========================================
  // 1. ALL REACT HOOKS (LOCKED AT THE TOP)
  // ==========================================
  
  // Auth State
  const [token, setToken] = useState(localStorage.getItem('token') || null);
  const [username, setUsername] = useState(localStorage.getItem('username') || '');
  const [authMode, setAuthMode] = useState('LOGIN');
  const [authForm, setAuthForm] = useState({ username: '', password: '' });

  // App Navigation & DB State
  const [activeTab, setActiveTab] = useState('SCREENER'); 
  const [marketDb, setMarketDb] = useState({});
  const [screenerData, setScreenerData] = useState([]);
  const [isRunningScan, setIsRunningScan] = useState(false);
  const [addingToWatchlist, setAddingToWatchlist] = useState(''); 

  // Screener Filters
  const [showFilters, setShowFilters] = useState(false);
  const [screenerFilters, setScreenerFilters] = useState({ sector: 'ALL', rsi: 'ALL', trend: 'ALL', macro: 'ALL' });
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

  // Toast UI
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  // Search & Market State
  const [ticker, setTicker] = useState('');
  const [market, setMarket] = useState('INDIA');
  
  // Terminal State
  const [liveData, setLiveData] = useState(null);
  const [chartHistory, setChartHistory] = useState(null);
  const [growthEst, setGrowthEst] = useState('');
  const [isAutoGrowth, setIsAutoGrowth] = useState(false); 
  const [compareData, setCompareData] = useState(null);
  const [compareHistory, setCompareHistory] = useState(null);
  const [isComparing, setIsComparing] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [error, setError] = useState('');
  const [allStocks, setAllStocks] = useState([]);
  const [indicators, setIndicators] = useState({ ma50: true, ma200: false, ema20: false, bbands: false, volume: true });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiVerdict, setAiVerdict] = useState("");
  const [displayedVerdict, setDisplayedVerdict] = useState("");

  const chartContainerRef = useRef(null);

  const uniqueSectors = useMemo(() => {
      return ['ALL', ...new Set(screenerData.map(s => s.sector))];
  }, [screenerData]);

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

  // Initialization Effects
  useEffect(() => { 
      if (token) {
          fetchAllStocks(); 
          fetchMarketDatabase(market);
      }
  }, [token]);

  useEffect(() => { 
      if (token) {
          fetchMarketDatabase(market); 
          if (activeTab === 'SCREENER') fetchScreenerData();
      }
  }, [market, activeTab, token]);


  // Charting Effect
  useEffect(() => {
    if (activeTab !== 'TERMINAL' || !chartContainerRef.current || !chartHistory) return;
    
    const chart = createChart(chartContainerRef.current, { 
        layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#888' }, 
        grid: { vertLines: { color: '#222' }, horzLines: { color: '#222' } }, 
        width: chartContainerRef.current.clientWidth, 
        height: 450, 
        timeScale: { borderColor: '#333' }, 
        leftPriceScale: { visible: isComparing, borderColor: '#333' }, 
        rightPriceScale: { visible: true, borderColor: '#333' } 
    });

    const priceSeries = chart.addLineSeries({ color: '#ffffff', lineWidth: 2 }); 
    priceSeries.setData(chartHistory.chartData);
    
    if (isComparing && compareHistory) { 
        const compareSeries = chart.addLineSeries({ color: '#ffeb3b', lineWidth: 2, priceScaleId: 'left' }); 
        compareSeries.setData(compareHistory.chartData); 
    }
    
    const ema20Series = chart.addLineSeries({ color: '#00bcd4', lineWidth: 2, visible: indicators.ema20 && !isComparing }); 
    if(chartHistory.ema20Data) ema20Series.setData(chartHistory.ema20Data);
    
    const bbUpperSeries = chart.addLineSeries({ color: 'rgba(233, 30, 99, 0.6)', lineWidth: 1, lineStyle: 2, visible: indicators.bbands && !isComparing }); 
    if(chartHistory.bbUpperData) bbUpperSeries.setData(chartHistory.bbUpperData);
    
    const bbLowerSeries = chart.addLineSeries({ color: 'rgba(233, 30, 99, 0.6)', lineWidth: 1, lineStyle: 2, visible: indicators.bbands && !isComparing }); 
    if(chartHistory.bbLowerData) bbLowerSeries.setData(chartHistory.bbLowerData);
    
    const ma50Series = chart.addLineSeries({ color: '#555555', lineWidth: 2, lineStyle: 2, visible: indicators.ma50 && !isComparing }); 
    ma50Series.setData(chartHistory.ma50Data);
    
    const ma200Series = chart.addLineSeries({ color: '#ff9800', lineWidth: 2, visible: indicators.ma200 && !isComparing }); 
    if(chartHistory.ma200Data) ma200Series.setData(chartHistory.ma200Data);
    
    const volumeSeries = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '', visible: indicators.volume && !isComparing }); 
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } }); 
    volumeSeries.setData(chartHistory.volumeData);
    
    chart.timeScale().fitContent(); 
    const handleResize = () => { if (chartContainerRef.current) chart.applyOptions({ width: chartContainerRef.current.clientWidth }); }; 
    window.addEventListener('resize', handleResize); 
    
    return () => { window.removeEventListener('resize', handleResize); chart.remove(); };
  }, [chartHistory, compareHistory, indicators, isComparing, activeTab, growthEst, liveData]); 


  // ==========================================
  // 2. HELPER FUNCTIONS & LOGIC
  // ==========================================

  const showToast = (message, type = 'success') => {
      setToast({ message, type });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  };

  const handleSort = (key) => {
      let direction = 'asc';
      if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc';
      setSortConfig({ key, direction });
  };

  const renderSortArrow = (key) => {
      if (sortConfig.key !== key) return <span className="text-[10px] opacity-30 ml-1">↕</span>;
      return <span className="text-[12px] text-primary ml-1">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>;
  };

  const handleAuth = async (e) => {
      e.preventDefault();
      setSearchLoading(true);
      const endpoint = authMode === 'LOGIN' ? '/api/auth/login' : '/api/auth/register';
      try {
          const res = await fetch(`http://localhost:5000${endpoint}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(authForm)
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);

          if (authMode === 'LOGIN') {
              setToken(data.token); setUsername(data.username);
              localStorage.setItem('token', data.token); localStorage.setItem('username', data.username);
              showToast(`Welcome back, Agent ${data.username}`, 'success');
          } else {
              setAuthMode('LOGIN'); showToast(`Agent profile created. Please initialize login.`, 'success');
          }
      } catch (err) { showToast(err.message, 'error'); } 
      finally { setSearchLoading(false); }
  };

  const handleLogout = () => {
      setToken(null); setUsername('');
      localStorage.removeItem('token'); localStorage.removeItem('username');
      setAllStocks([]); showToast('System locked. Connection terminated.', 'success');
  };

  const fetchAllStocks = async () => {
    try {
      const response = await fetch('http://localhost:5000/api/stocks', { headers: { 'Authorization': `Bearer ${token}` } });
      if (!response.ok) throw new Error("Unauthorized");
      const data = await response.json();
      setAllStocks(data.map(stock => ({ ...stock, peg: parseFloat((stock.pe / stock.growth).toFixed(2)) })).sort((a, b) => a.peg - b.peg));
    } catch (err) { console.error(err); }
  };

  const saveToTopPicks = async () => {
    if (!liveData) return showToast("Cannot save without live fundamental data!", "error");
    if (!growthEst) return showToast("Please enter an Est. Growth % to save this stock!", "error");
    try {
        await fetch('http://localhost:5000/api/stocks', { 
            method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ ticker: liveData.ticker, pe: Number(liveData.pe), growth: Number(growthEst) }) 
        });
        fetchAllStocks(); showToast(`${liveData.ticker} successfully saved to personal database!`, "success");
    } catch (err) { showToast(err.message, "error"); }
  };

  const quickAddToWatchlist = async (targetTicker) => {
      setAddingToWatchlist(targetTicker);
      try {
          const liveRes = await fetch(`http://localhost:5000/api/live/${targetTicker}`);
          if (!liveRes.ok) throw new Error("Live data failed");
          const liveJson = await liveRes.json();
          if (liveJson.pe === "N/A") throw new Error("No P/E ratio available for this stock");

          let autoGrowth = 15; 
          try {
              const growthRes = await fetch(`http://localhost:5000/api/growth/${targetTicker}`);
              const growthJson = await growthRes.json();
              if (growthJson.growth) autoGrowth = growthJson.growth;
          } catch (e) {}

          await fetch('http://localhost:5000/api/stocks', { 
              method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ ticker: liveJson.ticker, pe: Number(liveJson.pe), growth: Number(autoGrowth) }) 
          });
          fetchAllStocks(); showToast(`${targetTicker} added to Watchlist!`, 'success');
      } catch (err) { showToast(`Failed to add ${targetTicker}: ${err.message}`, 'error'); } 
      finally { setAddingToWatchlist(''); }
  };

  const handleDelete = async (t, e) => {
      e.stopPropagation(); if (!window.confirm(`Remove ${t}?`)) return;
      await fetch(`http://localhost:5000/api/stocks/${t}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } });
      fetchAllStocks(); showToast(`${t} removed from Watchlist.`, "success");
  };

  const resetToHome = () => {
    setActiveTab('TERMINAL'); setTicker(''); setLiveData(null); setChartHistory(null); setGrowthEst(''); setError('');
    setCompareData(null); setCompareHistory(null); setIsComparing(false); setAiVerdict(''); setDisplayedVerdict(''); setIsAutoGrowth(false);
  };

  const fetchMarketDatabase = async (region) => {
      try {
          const res = await fetch(`http://localhost:5000/api/market/${region}`);
          setMarketDb(await res.json());
      } catch (err) {}
  };

  const fetchScreenerData = async () => {
      try {
          const res = await fetch(`http://localhost:5000/api/screener/${market}`);
          setScreenerData(await res.json());
      } catch (err) {}
  };

  const forceScreenerUpdate = async () => {
      setIsRunningScan(true); showToast("Backend Robot is processing all stocks. This takes ~30 seconds.", "success");
      try {
          await fetch('http://localhost:5000/api/screener/force-update', { method: 'POST' });
          const interval = setInterval(async () => {
              const res = await fetch(`http://localhost:5000/api/screener/${market}`);
              const data = await res.json();
              if (data.length > 0) {
                  setScreenerData(data); clearInterval(interval); setIsRunningScan(false);
                  showToast("Scan Complete! Technical indicators updated.", "success");
              }
          }, 5000);
      } catch (err) { setIsRunningScan(false); showToast("Error running market scan.", "error"); }
  };

  const searchLiveStock = async (searchTicker = ticker, existingGrowth = '', isWatchlistClick = false) => {
    setActiveTab('TERMINAL'); if (!searchTicker) return;
    let fetchTicker = searchTicker.toUpperCase().trim();
    if (!isWatchlistClick && market === 'INDIA' && !fetchTicker.includes('.NS') && !fetchTicker.includes('.BO')) fetchTicker = `${fetchTicker}.NS`;

    let savedGrowth = existingGrowth;
    if (!savedGrowth) {
        const existingStock = allStocks.find(s => s.ticker === fetchTicker);
        if (existingStock) savedGrowth = existingStock.growth;
    }

    setTicker(fetchTicker); setSearchLoading(true); setError(''); setLiveData(null); setChartHistory(null); 
    setGrowthEst(savedGrowth); setDisplayedVerdict(""); setIsComparing(false); setCompareData(null); setCompareHistory(null); setIsAutoGrowth(false); 
    
    try {
      const histRes = await fetch(`http://localhost:5000/api/history/${fetchTicker}`);
      const histJson = await histRes.json();
      if (histRes.ok) setChartHistory(histJson); else throw new Error(histJson.error || "Could not fetch historical graph.");

      try {
          const liveRes = await fetch(`http://localhost:5000/api/live/${fetchTicker}`);
          if (liveRes.ok) setLiveData(await liveRes.json());
      } catch (liveErr) {}

      if (!isWatchlistClick && !savedGrowth) { 
          try {
              const growthRes = await fetch(`http://localhost:5000/api/growth/${fetchTicker}`);
              const growthJson = await growthRes.json();
              if (growthJson.growth) { setGrowthEst(growthJson.growth); setIsAutoGrowth(true); }
          } catch (gErr) {}
      } else if (isWatchlistClick || savedGrowth) { setIsAutoGrowth(true); }
    } catch (err) { setError(err.message); } finally { setSearchLoading(false); }
  };

  const compareStock = async (compareTarget, targetGrowth) => {
      if (!liveData) return showToast("Search a primary stock first to compare against!", "error");
      if (liveData.ticker === compareTarget) return;
      setSearchLoading(true); setDisplayedVerdict("");
      try {
          const histRes = await fetch(`http://localhost:5000/api/history/${compareTarget}`);
          if (histRes.ok) setCompareHistory(await histRes.json());
          const liveRes = await fetch(`http://localhost:5000/api/live/${compareTarget}`);
          const liveJson = await liveRes.json();
          let finalTargetGrowth = targetGrowth;
          if (!finalTargetGrowth) {
              try {
                  const growthRes = await fetch(`http://localhost:5000/api/growth/${compareTarget}`);
                  const growthJson = await growthRes.json();
                  if (growthJson.growth) finalTargetGrowth = growthJson.growth;
              } catch (e) {}
          }
          if (liveRes.ok) setCompareData({ ...liveJson, growth: finalTargetGrowth });
          setIsComparing(true);
      } catch (err) { showToast("Could not load secondary stock for comparison.", "error"); } finally { setSearchLoading(false); }
  };

  const runAIAnalysis = () => {
    if (!liveData || !chartHistory) return showToast("Search for a primary stock first!", "error");
    if (!growthEst) return showToast("Please type a number in the EST. GROWTH % box!", "error");
    setIsAnalyzing(true); setDisplayedVerdict("");

    setTimeout(() => {
        let report = `> INITIALIZING TECHNOFUNDA QUANT MODEL...\n`;
        if (!isComparing || !compareData) {
            report += `> ANALYZING TICKER: ${liveData.ticker}\n\n`;
            const price = parseFloat(liveData.price); const peg = parseFloat((liveData.pe / growthEst).toFixed(2));
            const latest50 = chartHistory.ma50Data[chartHistory.ma50Data.length - 1]?.value;
            const latest200 = chartHistory.ma200Data[chartHistory.ma200Data.length - 1]?.value;
            const lowerBB = chartHistory.bbLowerData[chartHistory.bbLowerData.length - 1]?.value;
            const upperBB = chartHistory.bbUpperData[chartHistory.bbUpperData.length - 1]?.value;

            report += `[ FUNDAMENTALS ]\n`;
            if (peg <= 1.0) report += `STATUS: PASSED (✅)\nDETAILS: Stock is significantly undervalued. A PEG ratio of ${peg} suggests exceptional growth available at a discount.\n\n`;
            else report += `STATUS: FAILED (⚠️)\nDETAILS: Overvaluation detected. A PEG of ${peg} exceeds the 1.0 safety threshold.\n\n`;

            report += `[ TECHNICAL MOMENTUM ]\n`;
            report += price > latest50 ? `- Mid-Trend: BULLISH\n` : `- Mid-Trend: BEARISH\n`;
            report += latest50 > latest200 ? `- Macro Trend: BULLISH (Golden Cross)\n` : `- Macro Trend: BEARISH (Death Cross)\n`;

            if (price <= lowerBB * 1.02) report += `- Volatility Alert: Stock is kissing the Lower Bollinger Band. Highly OVERSOLD condition.\n`;
            if (price >= upperBB * 0.98) report += `- Volatility Alert: Stock is piercing the Upper Bollinger Band. OVERBOUGHT condition.\n`;

            report += `\n> FINAL PROTOCOL VERDICT:\n`;
            if (peg <= 1.0 && price > latest50) report += `*** EXECUTABLE STRONG BUY ***`;
            else if (peg <= 1.0) report += `*** HOLD / WATCHLIST ***\nFundamentals cheap, awaiting technical confirmation.`;
            else report += `*** REJECT / AVOID ***\nFails Growth-At-A-Reasonable-Price mandate.`;
        } else {
            report += `> INITIATING VERSUS PROTOCOL: ${liveData.ticker} vs ${compareData.ticker}\n\n`;
            
            const pegA = parseFloat((liveData.pe / growthEst).toFixed(2));
            const pegB = parseFloat((compareData.pe / compareData.growth).toFixed(2));
            
            const priceA = parseFloat(liveData.price);
            const priceB = parseFloat(compareData.price);
            const maA = chartHistory.ma50Data[chartHistory.ma50Data.length - 1]?.value;
            const maB = compareHistory.ma50Data[compareHistory.ma50Data.length - 1]?.value;

            let scoreA = 0; let scoreB = 0;

            report += `[ ROUND 1: VALUE (PEG RATIO) ]\n`;
            report += `${liveData.ticker} PEG: ${pegA} | ${compareData.ticker} PEG: ${pegB}\n`;
            if (pegA < pegB) { report += `WINNER: ${liveData.ticker} is cheaper for its growth.\n\n`; scoreA++; }
            else { report += `WINNER: ${compareData.ticker} is cheaper for its growth.\n\n`; scoreB++; }

            report += `[ ROUND 2: TECHNICAL MOMENTUM ]\n`;
            const trendA = priceA > maA ? "BULLISH" : "BEARISH";
            const trendB = priceB > maB ? "BULLISH" : "BEARISH";
            report += `${liveData.ticker}: ${trendA} | ${compareData.ticker}: ${trendB}\n`;
            
            if (trendA === "BULLISH" && trendB !== "BULLISH") { report += `WINNER: ${liveData.ticker} has superior momentum.\n\n`; scoreA++; }
            else if (trendB === "BULLISH" && trendA !== "BULLISH") { report += `WINNER: ${compareData.ticker} has superior momentum.\n\n`; scoreB++; }
            else { report += `TIE: Both exhibit similar momentum profiles.\n\n`; }

            report += `> FINAL VERSUS VERDICT:\n`;
            if (scoreA > scoreB) report += `*** ${liveData.ticker} WINS ***\nSuperior capital allocation target based on current data.`;
            else if (scoreB > scoreA) report += `*** ${compareData.ticker} WINS ***\nSuperior capital allocation target based on current data.`;
            else report += `*** DRAW ***\nBoth assets show equal mathematical weighting. Further manual DD required.`;
        }
        setAiVerdict(report); setIsAnalyzing(false); typewriterEffect(report);
    }, 1500);
  };

  const typewriterEffect = (text) => {
    let i = 0; setDisplayedVerdict("");
    const interval = setInterval(() => { setDisplayedVerdict(prev => prev + text.charAt(i)); i++; if (i >= text.length) clearInterval(interval); }, 15);
  };

  const getLiveSignal = (peg, price, ma50) => {
    if (price === "N/A" || ma50 === "N/A") return { text: "NO DATA", color: "#888", glow: "none" };
    const isUptrend = parseFloat(price) > parseFloat(ma50);
    if (peg <= 1.0 && isUptrend) return { text: "STRONG BUY", color: "#8eff71", glow: "0 0 15px rgba(142, 255, 113, 0.4)" };
    if (peg <= 1.0 && !isUptrend) return { text: "WAIT 4 TREND", color: "#aaddaa", glow: "none" };
    if (peg <= 2.0 && isUptrend) return { text: "ADD (TREND)", color: "#ffff71", glow: "0 0 15px rgba(255, 255, 113, 0.4)" };
    return { text: "AVOID", color: "#ff7166", glow: "0 0 15px rgba(255, 113, 102, 0.4)" };
  };

  const getSimpleSignal = (peg) => { if (peg <= 1.0) return "#8eff71"; if (peg <= 2.0) return "#ffff71"; return "#ff7166"; };
  const toggleIndicator = (key) => setIndicators(prev => ({ ...prev, [key]: !prev[key] }));


  // ==========================================
  // 3. RENDER SUB-COMPONENTS
  // ==========================================

  const tier1 = allStocks.filter(s => s.peg <= 1.0); 
  const tier2 = allStocks.filter(s => s.peg > 1.0 && s.peg <= 2.0); 
  const tier3 = allStocks.filter(s => s.peg > 2.0); 

  // THE FIX: It is correctly named <WatchlistTable> now without the period!
  const WatchlistTable = ({ data, title, titleColor }) => {
      return (
          <div className="mb-6 border border-white/5 rounded-lg bg-black/40 overflow-hidden shadow-lg backdrop-blur-sm">
              <div className="px-5 py-4 border-b border-white/5 bg-gradient-to-r from-white/[0.05] to-transparent">
                <h2 className="text-xs font-bold tracking-[0.2em] uppercase" style={{ color: titleColor }}>{title} ({data.length})</h2>
              </div>
              <div className="overflow-x-auto min-h-[100px]">
                {data.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 opacity-40">
                        <span className="material-symbols-outlined text-[24px] mb-2">inbox</span>
                        <p className="text-[10px] font-mono tracking-widest text-center px-4">NO SECURE DATA.<br/>ADD STOCKS TO POPULATE THIS TIER.</p>
                    </div>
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
                        {data.map(s => {
                            const statusColor = getSimpleSignal(s.peg);
                            return (
                                <tr key={s.ticker} className="hover:bg-white/5 transition-colors group cursor-pointer" onClick={() => searchLiveStock(s.ticker, s.growth, true)}>
                                  <td className="px-5 py-3">
                                      <span className="text-sm font-bold font-mono text-primary tracking-tight">{s.ticker}</span>
                                  </td>
                                  <td className="px-5 py-3 text-right font-mono text-sm text-white">{s.pe}</td>
                                  <td className="px-5 py-3 text-right font-mono text-sm" style={{ color: statusColor }}>{s.peg}</td>
                                  <td className="px-5 py-3 flex justify-center gap-4">
                                    <button onClick={(e) => { e.stopPropagation(); compareStock(s.ticker, s.growth); }} className="text-gray-500 hover:text-yellow-400 transition-colors" title="Compare (VS)"><span className="material-symbols-outlined text-[18px]">swords</span></button>
                                    <button onClick={(e) => handleDelete(s.ticker, e)} className="text-gray-500 hover:text-red-500 transition-colors" title="Delete"><span className="material-symbols-outlined text-[18px]">delete</span></button>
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


  // ==========================================
  // 4. EARLY RETURN: THE AUTHENTICATION SCREEN 
  // ==========================================
  if (!token) {
      return (
          <div className="bg-[#050505] text-white font-body min-h-screen flex items-center justify-center relative overflow-hidden">
              <div className="fixed inset-0 z-0 pointer-events-none">
                  <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-[#39FF14]/10 rounded-full mix-blend-screen filter blur-[120px] animate-[pulse_6s_ease-in-out_infinite]"></div>
                  <div className="absolute bottom-1/4 right-1/4 w-[600px] h-[600px] bg-blue-900/20 rounded-full mix-blend-screen filter blur-[150px] animate-[pulse_8s_ease-in-out_infinite_reverse]"></div>
                  <div className="absolute inset-0 terminal-grid opacity-30"></div>
              </div>
              
              <div className="w-full max-w-md p-10 bg-black/60 border border-primary/30 rounded-xl shadow-[0_0_50px_rgba(57,255,20,0.15)] relative z-10 backdrop-blur-xl">
                  <div className="flex justify-center mb-6">
                      <span className="material-symbols-outlined text-6xl text-primary drop-shadow-[0_0_20px_rgba(57,255,20,0.5)]">security</span>
                  </div>
                  <h1 className="text-center text-3xl font-black tracking-widest text-white mb-2">SYSTEM LOGIN</h1>
                  <p className="text-center text-gray-400 font-mono text-xs tracking-[0.2em] mb-8">REQUIRES AGENT CLEARANCE</p>

                  <form onSubmit={handleAuth} className="flex flex-col gap-6">
                      <div>
                          <label className="text-xs font-bold text-primary uppercase tracking-widest mb-2 block">Agent Designation</label>
                          <input type="text" required placeholder="Username" value={authForm.username} onChange={(e) => setAuthForm({...authForm, username: e.target.value})} className="w-full bg-black/50 border border-white/10 p-3 rounded-lg text-white text-sm font-mono focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all" />
                      </div>
                      <div>
                          <label className="text-xs font-bold text-primary uppercase tracking-widest mb-2 block">Security Protocol</label>
                          <input type="password" required placeholder="Password" value={authForm.password} onChange={(e) => setAuthForm({...authForm, password: e.target.value})} className="w-full bg-black/50 border border-white/10 p-3 rounded-lg text-white text-sm font-mono tracking-widest focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all" />
                      </div>

                      <button disabled={searchLoading} type="submit" className="mt-4 w-full bg-primary hover:bg-[#2fe010] text-black font-bold text-sm tracking-widest py-4 rounded-lg transition-all hover:shadow-[0_0_20px_rgba(57,255,20,0.4)] disabled:opacity-50 flex justify-center items-center gap-3">
                          {searchLoading ? <span className="material-symbols-outlined text-[20px] animate-spin">sync</span> : <span className="material-symbols-outlined text-[20px]">login</span>}
                          {searchLoading ? 'AUTHENTICATING...' : (authMode === 'LOGIN' ? 'ESTABLISH CONNECTION' : 'CREATE AGENT PROFILE')}
                      </button>
                  </form>

                  <div className="mt-8 text-center">
                      <button onClick={() => setAuthMode(authMode === 'LOGIN' ? 'REGISTER' : 'LOGIN')} className="text-gray-500 hover:text-primary text-xs font-mono tracking-widest transition-colors pb-1 border-b border-transparent hover:border-primary">
                          {authMode === 'LOGIN' ? 'REQUEST NEW CLEARANCE (SIGN UP)' : 'RETURN TO LOGIN'}
                      </button>
                  </div>
              </div>

              {toast && (
                  <div className={`fixed bottom-8 right-8 z-[200] px-6 py-4 rounded-lg shadow-2xl flex items-center gap-3 border transition-all duration-300 ${toast.type === 'error' ? 'bg-red-900/90 border-red-500 text-white' : 'bg-black border-[#39FF14] text-[#39FF14]'}`}>
                      <span className="font-mono text-sm tracking-wide">{toast.message}</span>
                  </div>
              )}
          </div>
      );
  }

  // ==========================================
  // 5. MAIN APP RETURN (SECURE AREA)
  // ==========================================
  return (
    <div className="bg-[#050505] text-white font-body selection:bg-primary selection:text-black min-h-screen pb-20 relative overflow-hidden">
      
      <div className="fixed inset-0 z-0 pointer-events-none">
          <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-primary/5 rounded-full mix-blend-screen filter blur-[150px] animate-[pulse_10s_ease-in-out_infinite]"></div>
          <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-blue-900/10 rounded-full mix-blend-screen filter blur-[120px] animate-[pulse_15s_ease-in-out_infinite_reverse]"></div>
          <div className="absolute inset-0 terminal-grid opacity-40"></div>
      </div>

      {toast && (
          <div className={`fixed bottom-8 right-8 z-[200] px-6 py-4 rounded-lg shadow-2xl flex items-center gap-3 border transition-all duration-300 transform translate-y-0 opacity-100 ${toast.type === 'error' ? 'bg-red-900/90 border-red-500 text-white' : 'bg-black/90 backdrop-blur-md border-[#39FF14] text-[#39FF14] shadow-[0_0_30px_rgba(57,255,20,0.2)]'}`}>
              <span className="material-symbols-outlined text-[24px]">{toast.type === 'error' ? 'error' : 'check_circle'}</span>
              <span className="font-mono text-sm tracking-wide">{toast.message}</span>
          </div>
      )}

      {searchLoading && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-lg transition-all duration-500">
            <div className="flex flex-col items-center gap-6 p-12 border border-primary/30 bg-black/60 rounded-2xl shadow-[0_0_80px_rgba(57,255,20,0.15)]">
                <div className="relative w-20 h-20">
                    <div className="absolute inset-0 border-4 border-t-primary border-r-transparent border-b-primary/30 border-l-transparent rounded-full animate-spin"></div>
                    <div className="absolute inset-3 border-4 border-l-primary border-t-transparent border-r-primary/30 border-b-transparent rounded-full animate-[spin_1.5s_linear_reverse_infinite]"></div>
                </div>
                <div className="text-primary font-mono text-sm tracking-[0.4em] animate-pulse">ESTABLISHING UPLINK...</div>
            </div>
        </div>
      )}
      
      <header className="fixed top-0 left-0 w-full z-50 bg-[#0a0a0a]/90 backdrop-blur-md border-b border-white/10 shadow-lg">
        <nav className="flex justify-between items-center w-full px-8 py-4">
          <div className="flex items-center gap-8">
            <span onClick={resetToHome} className="text-2xl font-extrabold tracking-tight text-primary cursor-pointer hover:drop-shadow-[0_0_10px_rgba(57,255,20,0.5)] transition-all duration-200">
              TechnoFunda
            </span>
            <div className="flex gap-3 border-l border-white/10 pl-8">
                <button onClick={() => setActiveTab('TERMINAL')} className={`text-xs font-bold tracking-widest px-4 py-2 rounded-lg transition-all ${activeTab === 'TERMINAL' ? 'bg-primary/20 text-primary border border-primary/30 shadow-[0_0_15px_rgba(57,255,20,0.1)]' : 'text-gray-400 hover:text-white hover:bg-white/5 border border-transparent'}`}>TERMINAL</button>
                <button onClick={() => setActiveTab('DATABASE')} className={`text-xs font-bold tracking-widest px-4 py-2 rounded-lg transition-all ${activeTab === 'DATABASE' ? 'bg-primary/20 text-primary border border-primary/30 shadow-[0_0_15px_rgba(57,255,20,0.1)]' : 'text-gray-400 hover:text-white hover:bg-white/5 border border-transparent'}`}>MARKET DB</button>
                <button onClick={() => setActiveTab('SCREENER')} className={`text-xs font-bold tracking-widest px-4 py-2 rounded-lg transition-all ${activeTab === 'SCREENER' ? 'bg-primary/20 text-primary border border-primary/30 shadow-[0_0_15px_rgba(57,255,20,0.1)]' : 'text-gray-400 hover:text-white hover:bg-white/5 border border-transparent'}`}>SCREENER</button>
            </div>
          </div>

          <div className="flex items-center gap-6 flex-1 max-w-2xl mx-12">
            <div className="flex bg-[#111] rounded-lg p-1 border border-white/10 shadow-inner">
                <button onClick={() => setMarket('US')} className={`px-5 py-2 text-xs font-bold rounded-md tracking-widest transition-all ${market === 'US' ? 'bg-primary text-black shadow-md' : 'text-gray-500 hover:text-white'}`}>US</button>
                <button onClick={() => setMarket('INDIA')} className={`px-5 py-2 text-xs font-bold rounded-md tracking-widest transition-all ${market === 'INDIA' ? 'bg-primary text-black shadow-md' : 'text-gray-500 hover:text-white'}`}>INDIA</button>
            </div>
            <div className="relative w-full group">
              <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 text-[20px] group-focus-within:text-primary transition-colors">search</span>
              <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && searchLiveStock(ticker, '', false)} className="w-full bg-[#111] border border-white/10 text-sm font-medium py-3 pl-12 pr-4 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary transition-all placeholder:text-gray-600 uppercase text-white shadow-inner outline-none" placeholder={market === 'INDIA' ? "SEARCH NSE TICKER" : "SEARCH US TICKER"} type="text" />
            </div>
          </div>

          <div className="flex items-center gap-6 border-l border-white/10 pl-8">
              <div className="flex flex-col items-end">
                  <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-0.5">Active Agent</span>
                  <span className="text-sm text-white font-mono font-bold tracking-wider">{username.toUpperCase()}</span>
              </div>
              <button onClick={handleLogout} className="text-xs text-red-500 hover:text-red-400 hover:bg-red-900/20 font-bold tracking-widest border border-red-500/30 hover:border-red-500 px-4 py-2 rounded-lg transition-all flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">logout</span> EXIT
              </button>
          </div>
        </nav>
      </header>

      <main className="pt-32 p-8 relative z-10 max-w-[1400px] mx-auto">
        
        {/* ========================================== */}
        {/* TAB 1: ADVANCED SCREENER                   */}
        {/* ========================================== */}
        {activeTab === 'SCREENER' && (
            <div className="animate-fade-in">
                <div className="mb-8 flex justify-between items-end">
                  <div>
                      <h1 className="text-4xl font-black text-white tracking-tight mb-2">Advanced Screener</h1>
                      <p className="text-gray-400 text-sm tracking-wide">Technical indicator breakdown across the {market} universe.</p>
                  </div>
                  <div className="flex gap-4">
                      <button onClick={forceScreenerUpdate} disabled={isRunningScan} className="bg-primary/20 text-primary border border-primary/50 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-primary hover:text-black transition-all disabled:opacity-50 shadow-[0_0_15px_rgba(57,255,20,0.1)] hover:shadow-[0_0_20px_rgba(57,255,20,0.3)]">
                          <span className={`material-symbols-outlined text-[18px] ${isRunningScan ? 'animate-spin' : ''}`}>sync</span> 
                          {isRunningScan ? 'PROCESSING BATCH...' : 'RUN MARKET SCAN'}
                      </button>
                      <button onClick={() => setShowFilters(!showFilters)} className={`bg-white/5 border border-white/10 text-gray-300 px-5 py-2.5 rounded-lg text-xs font-bold tracking-widest flex items-center gap-2 hover:bg-white/10 transition-colors ${showFilters ? 'bg-white/10 border-white/30' : ''}`}>
                          <span className="material-symbols-outlined text-[18px]">filter_alt</span> FILTER
                      </button>
                  </div>
              </div>
              
              {showFilters && (
                  <div className="flex flex-wrap items-end gap-6 mb-6 p-6 border border-primary/20 bg-black/60 rounded-xl shadow-[0_0_20px_rgba(57,255,20,0.05)] animate-fade-in backdrop-blur-md">
                      <div className="flex flex-col gap-2">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Sector</label>
                          <select value={screenerFilters.sector} onChange={(e) => setScreenerFilters({...screenerFilters, sector: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none">
                              {uniqueSectors.map(sec => <option key={sec} value={sec}>{sec}</option>)}
                          </select>
                      </div>
                      <div className="flex flex-col gap-2">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">RSI (14)</label>
                          <select value={screenerFilters.rsi} onChange={(e) => setScreenerFilters({...screenerFilters, rsi: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none">
                              <option value="ALL">ALL STOCKS</option><option value="OVERSOLD">OVERSOLD (&lt;30)</option><option value="OVERBOUGHT">OVERBOUGHT (&gt;70)</option>
                          </select>
                      </div>
                      <div className="flex flex-col gap-2">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Short-Term Trend</label>
                          <select value={screenerFilters.trend} onChange={(e) => setScreenerFilters({...screenerFilters, trend: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none">
                              <option value="ALL">ALL STOCKS</option><option value="BULLISH">BULLISH (Price &gt; EMA9)</option><option value="BEARISH">BEARISH (Price &lt; EMA9)</option>
                          </select>
                      </div>
                      <div className="flex flex-col gap-2">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Macro Trend</label>
                          <select value={screenerFilters.macro} onChange={(e) => setScreenerFilters({...screenerFilters, macro: e.target.value})} className="bg-[#111] border border-white/10 text-white text-xs font-mono p-2.5 rounded-lg focus:border-primary outline-none">
                              <option value="ALL">ALL STOCKS</option><option value="ABOVE 200 SMA">ABOVE 200-DAY SMA</option><option value="BELOW 200 SMA">BELOW 200-DAY SMA</option>
                          </select>
                      </div>
                      <button onClick={() => { setScreenerFilters({ sector: 'ALL', rsi: 'ALL', trend: 'ALL', macro: 'ALL' }); setSortConfig({ key: null, direction: 'asc' }); }} className="text-xs font-bold tracking-widest text-gray-500 hover:text-white border border-transparent hover:border-white/20 px-4 py-2.5 rounded-lg transition-all ml-auto">
                          CLEAR FILTERS
                      </button>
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
                                  <tr key={idx} className="hover:bg-white/5 transition-colors group cursor-pointer" onClick={() => searchLiveStock(stock.ticker)}>
                                      <td className="px-6 py-4">
                                          <div className="text-sm font-bold text-white tracking-tight">{stock.name}</div>
                                          <div className="text-xs text-gray-500 font-mono mt-1">{stock.ticker} &bull; {stock.sector}</div>
                                      </td>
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

        {/* ========================================== */}
        {/* TAB 2: MARKET DATABASE                     */}
        {/* ========================================== */}
        {activeTab === 'DATABASE' && (
            <div className="animate-fade-in">
                <div className="mb-8">
                    <h1 className="text-4xl font-black text-white tracking-tight mb-2">Market Universe</h1>
                    <p className="text-gray-400 text-sm tracking-wide">Browse the curated {market} sector database.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {Object.keys(marketDb).map(sector => (
                        <div key={sector} className="glass-panel rounded-xl bg-black/60 backdrop-blur-md overflow-hidden border border-white/10 shadow-2xl">
                            <div className="px-6 py-4 bg-gradient-to-r from-white/[0.05] to-transparent border-b border-white/10 flex justify-between items-center">
                                <h3 className="text-sm font-bold text-primary tracking-[0.2em] uppercase">{sector}</h3>
                                <span className="text-xs text-gray-500 font-mono bg-black/50 px-3 py-1 rounded-md border border-white/5">{marketDb[sector].length}</span>
                            </div>
                            <div className="p-2">
                                {marketDb[sector].map(stock => {
                                    const isAdded = allStocks.some(s => s.ticker === stock.ticker);
                                    const isAddingThis = addingToWatchlist === stock.ticker;
                                    return (
                                        <div key={stock.ticker} onClick={() => searchLiveStock(stock.ticker)} className="flex justify-between items-center px-4 py-3 hover:bg-white/5 rounded-lg transition-colors group cursor-pointer">
                                            <div>
                                                <div className="font-mono text-sm font-bold text-white group-hover:text-primary transition-colors">{stock.ticker}</div>
                                                <div className="text-xs text-gray-500 line-clamp-1 mt-0.5">{stock.name}</div>
                                            </div>
                                            {isAdded ? (
                                                <span className="text-[10px] font-bold text-gray-500 tracking-widest bg-white/5 px-3 py-1.5 rounded-md flex items-center gap-1"><span className="material-symbols-outlined text-[14px]">check</span> ADDED</span>
                                            ) : (
                                                <button onClick={(e) => { e.stopPropagation(); quickAddToWatchlist(stock.ticker); }} className="text-[10px] font-bold tracking-widest border border-white/20 text-gray-400 hover:text-primary hover:border-primary px-3 py-1.5 rounded-md transition-all flex items-center gap-1">
                                                    {isAddingThis ? <span className="material-symbols-outlined text-[14px] animate-spin">sync</span> : 'TRACK'}
                                                </button>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}

        {/* ========================================== */}
        {/* TAB 3: TERMINAL & CHARTING                 */}
        {/* ========================================== */}
        {activeTab === 'TERMINAL' && (
            <div className="animate-fade-in">
                {/* 3A: TERMINAL EMPTY STATE */}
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
                            <div className="flex items-center justify-between border-b border-white/10 pb-5 mb-8">
                                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-[0.2em] flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary text-[18px] animate-pulse">bolt</span> Quick Launch Sequence
                                </h3>
                            </div>
                            <div className="flex flex-wrap gap-4 justify-center">
                                {Object.values(marketDb).flat().slice(0, 12).map(stock => (
                                    <button key={stock.ticker} onClick={() => searchLiveStock(stock.ticker)} className="px-6 py-3 bg-white/5 hover:bg-primary/20 border border-white/10 hover:border-primary/50 text-gray-300 hover:text-primary rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-3 group hover:-translate-y-1 hover:shadow-[0_10px_20px_rgba(57,255,20,0.15)]">
                                        <span className="material-symbols-outlined text-[18px] group-hover:animate-spin">query_stats</span>{stock.ticker}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* 3B: TERMINAL ACTIVE STATE */}
                        <section className="glass-panel p-10 relative overflow-hidden group rounded-2xl mb-10 shadow-2xl bg-black/60 backdrop-blur-xl border border-white/10">
                            <div className="absolute top-0 right-0 w-96 h-96 bg-primary/5 -mr-40 -mt-40 blur-[120px] pointer-events-none transition-all group-hover:bg-primary/10"></div>
                            <div className="relative z-10">
                                
                                {liveData && !isComparing && (
                                    <>
                                        <div className="flex justify-between items-start mb-8 border-b border-white/10 pb-8">
                                            <div>
                                                <div className="flex items-center gap-5 mb-3">
                                                    <h1 className="text-7xl font-black tracking-tighter text-white leading-none drop-shadow-md">{liveData.ticker}</h1>
                                                    <span className="bg-primary/20 text-primary px-3 py-1 text-xs font-bold tracking-widest border border-primary/40 rounded-md shadow-[0_0_10px_rgba(57,255,20,0.2)]">LIVE</span>
                                                </div>
                                                <p className="text-gray-400 text-sm uppercase tracking-[0.2em] font-semibold">{liveData.name}</p>
                                            </div>

                                            <div className="flex flex-col items-end gap-4 min-w-[320px]">
                                                {growthEst && liveData.pe !== "N/A" && liveData.ma50 !== "N/A" ? (
                                                    <>
                                                        <div className="px-10 py-6 rounded-xl text-center w-full transition-all" style={{ backgroundColor: getLiveSignal(parseFloat((liveData.pe / growthEst).toFixed(2)), liveData.price, liveData.ma50).color, boxShadow: getLiveSignal(parseFloat((liveData.pe / growthEst).toFixed(2)), liveData.price, liveData.ma50).glow }}>
                                                            <div className="text-xs text-black font-black tracking-[0.2em] uppercase mb-2 opacity-80">SIGNAL PROTOCOL</div>
                                                            <div className="text-4xl font-black text-black leading-none tracking-tight">{getLiveSignal(parseFloat((liveData.pe / growthEst).toFixed(2)), liveData.price, liveData.ma50).text}</div>
                                                        </div>
                                                        <button onClick={saveToTopPicks} className={`text-xs font-bold tracking-widest uppercase border px-5 py-3 transition-all rounded-xl w-full flex items-center justify-center gap-3 ${allStocks.some(s => s.ticker === liveData.ticker) ? 'border-gray-500 text-gray-400 hover:bg-gray-800' : 'border-primary text-primary hover:bg-primary hover:text-black hover:shadow-[0_0_15px_rgba(57,255,20,0.3)]'}`}>
                                                            <span className="material-symbols-outlined text-[18px]">
                                                                {allStocks.some(s => s.ticker === liveData.ticker) ? 'update' : 'add_circle'}
                                                            </span>
                                                            {allStocks.some(s => s.ticker === liveData.ticker) ? 'UPDATE SECURE DATA' : 'ADD TO WATCHLIST'}
                                                        </button>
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
                                                <div className="border border-white/10 p-8 rounded-xl bg-black/40 shadow-inner">
                                                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">Live Price</div>
                                                    <div className="text-5xl font-mono text-primary font-bold tracking-tight drop-shadow-[0_0_10px_rgba(57,255,20,0.2)]">{liveData.price}</div>
                                                </div>
                                                <div className="border border-white/10 p-8 rounded-xl bg-black/40 shadow-inner">
                                                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">50D Moving Avg</div>
                                                    <div className={`text-4xl font-mono font-semibold tracking-tight mt-4 ${parseFloat(liveData.price) > parseFloat(liveData.ma50) ? 'text-white' : 'text-red-400'}`}>{liveData.ma50}</div>
                                                </div>
                                                <div className="border border-white/10 p-8 rounded-xl bg-black/40 shadow-inner">
                                                    <div className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-3">P/E Ratio</div>
                                                    <div className="text-4xl font-mono text-white font-semibold tracking-tight mt-2">{liveData.pe}</div>
                                                </div>
                                            </div>

                                            <div className="bg-white/5 p-8 border-l-4 border-primary rounded-xl flex flex-col justify-between relative shadow-[inset_0_0_20px_rgba(57,255,20,0.05)]">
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

                                {/* VERSUS HEADER */}
                                {liveData && isComparing && compareData && (
                                    <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-8 bg-black/20 p-8 rounded-xl shadow-inner">
                                        <div className="flex flex-col">
                                            <div className="flex items-center gap-4 mb-2">
                                                <h1 className="text-6xl font-black tracking-tighter text-white leading-none drop-shadow-md">{liveData.ticker}</h1>
                                                <span className="bg-primary/20 text-primary px-3 py-1 text-xs font-bold tracking-widest border border-primary/40 rounded shadow-[0_0_10px_rgba(57,255,20,0.2)]">PRIMARY</span>
                                            </div>
                                            <p className="text-gray-400 text-sm uppercase tracking-[0.2em] font-semibold">{liveData.name}</p>
                                        </div>
                                        <div className="text-[#ffeb3b] font-black text-5xl italic px-10 drop-shadow-[0_0_20px_rgba(255,235,59,0.3)]">VS</div>
                                        <div className="flex flex-col items-end">
                                            <div className="flex items-center gap-4 mb-2">
                                                <span className="bg-[#ffeb3b]/20 text-[#ffeb3b] px-3 py-1 text-xs font-bold tracking-widest border border-[#ffeb3b]/40 rounded shadow-[0_0_10px_rgba(255,235,59,0.2)]">SECONDARY</span>
                                                <h1 className="text-6xl font-black tracking-tighter text-[#ffeb3b] leading-none drop-shadow-md">{compareData.ticker}</h1>
                                            </div>
                                            <p className="text-gray-400 text-sm uppercase tracking-[0.2em] font-semibold">{compareData.name}</p>
                                        </div>
                                    </div>
                                )}

                                <div className="flex items-center justify-between mb-5 bg-black/30 p-3 rounded-xl border border-white/5">
                                    <div className="flex items-center gap-4 pl-3">
                                        <span className="text-xs font-bold tracking-widest uppercase text-gray-500">INDICATORS:</span>
                                        <button onClick={() => toggleIndicator('ema20')} className={`px-4 py-2 text-xs font-bold rounded-lg tracking-widest border transition-all ${indicators.ema20 && !isComparing ? 'bg-[#00bcd4]/20 text-[#00bcd4] border-[#00bcd4]' : 'border-white/10 text-gray-400 hover:bg-white/5'}`}>20 EMA</button>
                                        <button onClick={() => toggleIndicator('ma50')} className={`px-4 py-2 text-xs font-bold rounded-lg tracking-widest border transition-all ${indicators.ma50 && !isComparing ? 'bg-white/20 text-white border-white/50' : 'border-white/10 text-gray-400 hover:bg-white/5'}`}>50 SMA</button>
                                        <button onClick={() => toggleIndicator('ma200')} className={`px-4 py-2 text-xs font-bold rounded-lg tracking-widest border transition-all ${indicators.ma200 && !isComparing ? 'bg-[#ff9800]/20 text-[#ff9800] border-[#ff9800]' : 'border-white/10 text-gray-400 hover:bg-white/5'}`}>200 SMA</button>
                                        <button onClick={() => toggleIndicator('bbands')} className={`px-4 py-2 text-xs font-bold rounded-lg tracking-widest border transition-all ${indicators.bbands && !isComparing ? 'bg-[#e91e63]/20 text-[#e91e63] border-[#e91e63]' : 'border-white/10 text-gray-400 hover:bg-white/5'}`}>BOLLINGER</button>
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
                                    <div className="mt-8 border border-primary/40 bg-black/80 backdrop-blur-md rounded-xl p-8 shadow-[0_0_30px_rgba(57,255,20,0.1)] relative overflow-hidden">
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

                        {/* PERSONAL TIER LISTS */}
                        <section className="glass-panel p-8 rounded-2xl overflow-hidden bg-black/40 backdrop-blur-xl border border-white/10 shadow-2xl">
                            <h2 className="text-2xl font-black tracking-tight text-white mb-8 border-b border-white/10 pb-4 flex items-center gap-3">
                                <span className="material-symbols-outlined text-primary">monitoring</span>
                                Personal Strategy Sectors
                            </h2>
                            
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                <div>
                                    {tier1.length === 0 ? (
                                        <div className="border border-white/5 rounded-xl bg-black/40 h-[200px] flex flex-col items-center justify-center opacity-50">
                                            <span className="material-symbols-outlined text-[30px] mb-3 text-[#8eff71]">rocket_launch</span>
                                            <p className="text-xs font-mono tracking-widest text-center px-6">TIER 1 EMPTY.<br/>SEARCH AND SAVE STOCKS WITH PEG &lt; 1.0.</p>
                                        </div>
                                    ) : (
                                        <WatchlistTable data={tier1} title="Tier 1: Executable Buys" titleColor="#8eff71" />
                                    )}
                                </div>
                                <div>
                                    {tier2.length === 0 ? (
                                        <div className="border border-white/5 rounded-xl bg-black/40 h-[200px] flex flex-col items-center justify-center opacity-50">
                                            <span className="material-symbols-outlined text-[30px] mb-3 text-[#ffff71]">visibility</span>
                                            <p className="text-xs font-mono tracking-widest text-center px-6">TIER 2 EMPTY.<br/>STOCKS WITH PEG 1.0 - 2.0 WILL APPEAR HERE.</p>
                                        </div>
                                    ) : (
                                        <WatchlistTable data={tier2} title="Tier 2: Watch / Hold" titleColor="#ffff71" />
                                    )}
                                </div>
                                <div>
                                    {tier3.length === 0 ? (
                                        <div className="border border-white/5 rounded-xl bg-black/40 h-[200px] flex flex-col items-center justify-center opacity-50">
                                            <span className="material-symbols-outlined text-[30px] mb-3 text-[#ff7166]">warning</span>
                                            <p className="text-xs font-mono tracking-widest text-center px-6">TIER 3 EMPTY.<br/>STOCKS WITH PEG &gt; 2.0 ARE QUARANTINED HERE.</p>
                                        </div>
                                    ) : (
                                        <WatchlistTable data={tier3} title="Tier 3: Avoid / Toxic" titleColor="#ff7166" />
                                    )}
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

export default App;