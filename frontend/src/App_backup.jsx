import { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import './App.css';

function App() {
  const [ticker, setTicker] = useState('');
  const [liveData, setLiveData] = useState(null);
  const [growthEst, setGrowthEst] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [error, setError] = useState('');
  const [allStocks, setAllStocks] = useState([]);

  useEffect(() => { fetchAllStocks(); }, []);

  const fetchAllStocks = async () => {
    try {
      const response = await fetch('http://localhost:5000/api/stocks');
      const data = await response.json();
      const sortedData = data.map(stock => ({
        ...stock,
        peg: parseFloat((stock.pe / stock.growth).toFixed(2))
      })).sort((a, b) => a.peg - b.peg);
      setAllStocks(sortedData);
    } catch (err) { console.error(err); }
  };

  const searchLiveStock = async () => {
    if (!ticker) return;
    setSearchLoading(true);
    setError(''); setLiveData(null); setGrowthEst(''); 
    
    try {
      const response = await fetch(`http://localhost:5000/api/live/${ticker}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setLiveData(data);
    } catch (err) { setError(err.message); } 
    finally { setSearchLoading(false); }
  };

  const saveToTopPicks = async () => {
    if (!liveData || !growthEst) return alert("Enter growth rate!");
    try {
        const response = await fetch('http://localhost:5000/api/stocks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticker: liveData.ticker, pe: Number(liveData.pe), growth: Number(growthEst) })
        });
        if (!response.ok) throw new Error("Ticker already saved!");
        fetchAllStocks(); 
    } catch (err) { alert(err.message); }
  };

  const handleDelete = async (t) => {
      if (!window.confirm(`Remove ${t}?`)) return;
      await fetch(`http://localhost:5000/api/stocks/${t}`, { method: 'DELETE' });
      fetchAllStocks();
  };

  // --- NEW: The TechnoFunda Algorithm ---
  const getLiveSignal = (peg, price, ma50) => {
    const isUptrend = parseFloat(price) > parseFloat(ma50);
    
    if (peg <= 1.0 && isUptrend) return { text: "STRONG BUY 🚀", color: "#00ff00", glow: "drop-shadow(0 0 15px #00ff00)" };
    if (peg <= 1.0 && !isUptrend) return { text: "BUY (Wait for Trend)", color: "#88cc88", glow: "none" };
    
    if (peg <= 2.0 && isUptrend) return { text: "ADD (Trending)", color: "#ffff00", glow: "drop-shadow(0 0 10px #ffff00)" };
    if (peg <= 2.0 && !isUptrend) return { text: "HOLD (Weak Trend)", color: "#aaaa55", glow: "none" };
    
    return { text: "SELL / AVOID", color: "#ff0000", glow: "drop-shadow(0 0 10px #ff0000)" };
  };

  // Keep the simple signal for the database table
  const getSimpleSignal = (peg) => {
    if (peg <= 1.0) return { color: "#00ff00" };
    if (peg <= 2.0) return { color: "#ffff00" };
    return { color: "#ff0000" };
  };

  return (
    <div style={{ fontFamily: 'monospace', backgroundColor: '#0a0a0a', color: '#00ff00', minHeight: '100vh', padding: '40px', boxSizing: 'border-box' }}>
      <div style={{ maxWidth: '900px', margin: '0 auto' }}>
        
        <header style={{ borderBottom: '1px solid #333', paddingBottom: '20px', marginBottom: '30px' }}>
            <h1 style={{ margin: 0, fontSize: '28px', textTransform: 'uppercase', letterSpacing: '2px' }}>
                <span style={{ color: '#fff' }}>TECHNOFUNDA</span> // GARP TERMINAL_
            </h1>
        </header>
        
        <div style={{ backgroundColor: '#111', border: '1px solid #333', padding: '20px', borderRadius: '4px', marginBottom: '30px' }}>
            <div style={{ display: 'flex', gap: '10px' }}>
                <input 
                    value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} 
                    placeholder="ENTER TICKER (e.g., AAPL)" onKeyDown={(e) => e.key === 'Enter' && searchLiveStock()}
                    style={{ flex: 1, padding: '12px', backgroundColor: '#000', border: '1px solid #444', color: '#00ff00', fontSize: '16px', fontFamily: 'monospace', outline: 'none' }}
                />
                <button onClick={searchLiveStock} style={{ padding: '0 25px', backgroundColor: '#00ff00', color: '#000', border: 'none', fontWeight: 'bold', cursor: 'pointer', fontFamily: 'monospace', fontSize: '16px' }}>
                    {searchLoading ? "SCANNING..." : "FETCH LIVE DATA"}
                </button>
            </div>
            {error && <p style={{ color: '#ff0000', marginTop: '15px' }}>[ERROR]: {error}</p>}
        </div>

        {liveData && (
            <div style={{ backgroundColor: '#111', border: '1px solid #00ff00', padding: '20px', borderRadius: '4px', marginBottom: '40px', boxShadow: 'inset 0 0 20px rgba(0, 255, 0, 0.05)' }}>
                <h2 style={{ margin: '0 0 20px 0', color: '#fff' }}>{liveData.name} ({liveData.ticker})</h2>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '20px' }}>
                    <div style={{ border: '1px solid #333', padding: '15px', textAlign: 'center', backgroundColor: '#000' }}>
                        <div style={{ color: '#888', fontSize: '12px', marginBottom: '5px' }}>LIVE PRICE</div>
                        <div style={{ fontSize: '20px', color: '#fff' }}>${liveData.price}</div>
                    </div>
                    {/* NEW: 50-Day Moving Average Display */}
                    <div style={{ border: '1px solid #333', padding: '15px', textAlign: 'center', backgroundColor: '#000' }}>
                        <div style={{ color: '#888', fontSize: '12px', marginBottom: '5px' }}>50-DAY MA</div>
                        <div style={{ fontSize: '20px', color: parseFloat(liveData.price) > parseFloat(liveData.ma50) ? '#00ff00' : '#ff0000' }}>
                            ${liveData.ma50}
                        </div>
                    </div>
                    <div style={{ border: '1px solid #333', padding: '15px', textAlign: 'center', backgroundColor: '#000' }}>
                        <div style={{ color: '#888', fontSize: '12px', marginBottom: '5px' }}>TRAILING P/E</div>
                        <div style={{ fontSize: '20px', color: '#fff' }}>{liveData.pe}</div>
                    </div>
                    <div style={{ border: '1px solid #00ff00', padding: '15px', textAlign: 'center', backgroundColor: '#000' }}>
                        <div style={{ color: '#00ff00', fontSize: '12px', marginBottom: '5px' }}>EST. GROWTH %</div>
                        <input type="number" value={growthEst} onChange={(e) => setGrowthEst(e.target.value)} placeholder="e.g. 15"
                            style={{ width: '100%', textAlign: 'center', backgroundColor: 'transparent', border: 'none', borderBottom: '1px dashed #00ff00', color: '#00ff00', fontSize: '20px', outline: 'none', fontFamily: 'monospace' }} />
                    </div>
                    <div style={{ border: '1px solid #333', padding: '15px', textAlign: 'center', backgroundColor: '#000' }}>
                        <div style={{ color: '#888', fontSize: '12px', marginBottom: '5px' }}>PEG RATIO</div>
                        <div style={{ fontSize: '20px', color: '#fff' }}>{growthEst && liveData.pe !== "N/A" ? (liveData.pe / growthEst).toFixed(2) : "--"}</div>
                    </div>
                </div>

                {growthEst && liveData.pe !== "N/A" && liveData.ma50 !== "N/A" && (() => {
                    const peg = (liveData.pe / growthEst).toFixed(2);
                    const signal = getLiveSignal(peg, liveData.price, liveData.ma50);
                    return (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #333', paddingTop: '20px' }}>
                            <div style={{ fontSize: '24px', fontWeight: 'bold', color: signal.color, filter: signal.glow }}>
                                ALGO_SIGNAL: {signal.text}
                            </div>
                            <button onClick={saveToTopPicks} style={{ padding: '10px 20px', backgroundColor: 'transparent', color: '#00ff00', border: '1px solid #00ff00', cursor: 'pointer', fontFamily: 'monospace', fontSize: '16px' }}>
                                + SAVE TO DATABASE
                            </button>
                        </div>
                    );
                })()}
            </div>
        )}

        {/* --- CHART & TABLE SECTION --- */}
        {allStocks.length > 0 && (
            <div style={{ marginBottom: '40px', backgroundColor: '#111', padding: '20px', border: '1px solid #333', borderRadius: '4px' }}>
                <h2 style={{ fontSize: '18px', color: '#fff', borderBottom: '1px solid #333', paddingBottom: '10px', marginTop: 0 }}>PORTFOLIO // PEG_ANALYSIS</h2>
                <div style={{ height: '300px', width: '100%', marginTop: '20px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={allStocks}>
                            <XAxis dataKey="ticker" stroke="#888" tick={{ fill: '#888', fontFamily: 'monospace' }} />
                            <YAxis stroke="#888" tick={{ fill: '#888', fontFamily: 'monospace' }} />
                            <Tooltip cursor={{ fill: '#222' }} contentStyle={{ backgroundColor: '#000', border: '1px solid #00ff00', fontFamily: 'monospace', color: '#fff' }} />
                            <Bar dataKey="peg" radius={[4, 4, 0, 0]}>
                                {allStocks.map((entry, index) => <Cell key={`cell-${index}`} fill={getSimpleSignal(entry.peg).color} /> )}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>
        )}

        <div>
            <h2 style={{ fontSize: '18px', color: '#fff', borderBottom: '1px solid #333', paddingBottom: '10px' }}>DATABASE // SAVED_PICKS</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '15px', textAlign: 'left' }}>
                <thead>
                    <tr style={{ color: '#888', borderBottom: '1px solid #333' }}>
                        <th style={{ padding: '10px' }}>TICKER</th><th style={{ padding: '10px' }}>P/E</th>
                        <th style={{ padding: '10px' }}>GROWTH</th><th style={{ padding: '10px' }}>PEG</th>
                        <th style={{ padding: '10px' }}>ACTION</th>
                    </tr>
                </thead>
                <tbody>
                    {allStocks.map(s => {
                        const signal = getSimpleSignal(s.peg);
                        return (
                            <tr key={s.ticker} style={{ borderBottom: '1px solid #222' }}>
                                <td style={{ padding: '15px 10px', color: '#fff', fontWeight: 'bold' }}>{s.ticker}</td>
                                <td style={{ padding: '15px 10px' }}>{s.pe}</td>
                                <td style={{ padding: '15px 10px' }}>{s.growth}%</td>
                                <td style={{ padding: '15px 10px', color: signal.color }}>{s.peg}</td>
                                <td style={{ padding: '15px 10px' }}>
                                    <button onClick={() => handleDelete(s.ticker)} style={{ backgroundColor: 'transparent', color: '#ff0000', border: '1px solid #ff0000', cursor: 'pointer', padding: '2px 8px', fontFamily: 'monospace' }}>DEL</button>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
      </div>
    </div>
  );
}

export default App;