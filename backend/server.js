const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const YahooFinance = require('yahoo-finance2').default;
const yahooFinance = new YahooFinance();
const cron = require('node-cron');
const { RSI, EMA, ADX, MACD, StochasticRSI, SMA, PSAR } = require('technicalindicators');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const http = require('http');
const { Server } = require('socket.io');

const JWT_SECRET = 'technofunda_super_secret_quant_key_2026';
const PORT = 5000;
const MONGO_URI = 'mongodb://127.0.0.1:27017/garp_screener';

const app = express();
app.use(cors({ origin: '*' })); 
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ["GET", "POST"] } });

mongoose.connect(MONGO_URI)
  .then(() => console.log(`🟢 Connected to MongoDB`))
  .catch(err => console.error("🔴 Could not connect to MongoDB.", err));

const userSchema = new mongoose.Schema({ username: { type: String, required: true, unique: true }, password: { type: String, required: true }, cashBalance: { type: Number, default: 100000 } });
const User = mongoose.model('User', userSchema);
const positionSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, ticker: String, shares: Number, avgPrice: Number });
const Position = mongoose.model('Position', positionSchema);
const stockSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, ticker: String, pe: Number, growth: Number });
const Stock = mongoose.model('Stock', stockSchema);
const screenerSchema = new mongoose.Schema({ ticker: { type: String, unique: true }, name: String, sector: String, market: String, price: Number, ema9: Number, ema21: Number, rsi14: Number, adx14: Number, macdHist: Number, stochRsiK: Number, sma200: Number, lastUpdated: Date });
const ScreenerData = mongoose.model('ScreenerData', screenerSchema);

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: "Access Denied." });
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: "Invalid Token." });
        req.user = user; next();
    });
};

const getFxRate = async () => {
    try { const quote = await yahooFinance.quote('INR=X'); return quote?.regularMarketPrice || 83.5; } catch(e) { return 83.5; }
};

app.post('/api/auth/register', async (req, res) => { try { const { username, password } = req.body; const existingUser = await User.findOne({ username }); if (existingUser) return res.status(400).json({ error: "Agent name exists." }); const hashedPassword = await bcrypt.hash(password, 10); await new User({ username, password: hashedPassword }).save(); res.status(201).json({ message: "Registered." }); } catch (err) { res.status(500).json({ error: err.message }); } });
app.post('/api/auth/login', async (req, res) => { try { const { username, password } = req.body; const user = await User.findOne({ username }); if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: "Invalid credentials." }); res.json({ token: jwt.sign({ id: user._id, username: user.username }, JWT_SECRET, { expiresIn: '7d' }), username: user.username }); } catch (err) { res.status(500).json({ error: err.message }); } });

app.get('/api/portfolio', authenticateToken, async (req, res) => {
    try {
        const user = await User.findById(req.user.id); const positions = await Position.find({ userId: req.user.id }); const fxRate = await getFxRate();
        let enrichedPositions = []; let totalInvestedUSD = 0; let currentPortfolioValueUSD = user.cashBalance; 
        for (let pos of positions) {
            try { 
                const quote = await yahooFinance.quote(pos.ticker); const currentPrice = quote?.regularMarketPrice || pos.avgPrice; const currentValueNative = currentPrice * pos.shares; const pnlNative = currentValueNative - (pos.avgPrice * pos.shares); const pnlPercent = ((currentPrice - pos.avgPrice) / pos.avgPrice) * 100; 
                const isINR = pos.ticker.endsWith('.NS') || pos.ticker.endsWith('.BO'); const currentValueUSD = isINR ? currentValueNative / fxRate : currentValueNative; const investedUSD = isINR ? (pos.avgPrice * pos.shares) / fxRate : (pos.avgPrice * pos.shares);
                totalInvestedUSD += investedUSD; currentPortfolioValueUSD += currentValueUSD; 
                enrichedPositions.push({ ticker: pos.ticker, shares: pos.shares, avgPrice: pos.avgPrice, currentPrice, currentValue: currentValueNative, pnl: pnlNative, pnlPercent }); 
            } 
            catch(e) { enrichedPositions.push({ ...pos.toObject(), currentPrice: pos.avgPrice, currentValue: pos.avgPrice * pos.shares, pnl: 0, pnlPercent: 0 }); }
        }
        res.json({ cash: user.cashBalance, totalInvested: totalInvestedUSD, totalValue: currentPortfolioValueUSD, positions: enrichedPositions, fxRate });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/portfolio/trade', authenticateToken, async (req, res) => {
    try {
        const { ticker, action, shares, price } = req.body; const qty = Number(shares); const costNative = Number(price); 
        if (qty <= 0 || costNative <= 0) return res.status(400).json({ error: "Invalid trade parameters." });
        const fxRate = await getFxRate(); const isINR = ticker.endsWith('.NS') || ticker.endsWith('.BO'); const totalTradeValueNative = qty * costNative; const totalTradeValueUSD = isINR ? totalTradeValueNative / fxRate : totalTradeValueNative; 
        const user = await User.findById(req.user.id); let position = await Position.findOne({ userId: req.user.id, ticker: ticker.toUpperCase() });
        
        if (action === 'BUY') {
            if (user.cashBalance < totalTradeValueUSD) return res.status(400).json({ error: "Insufficient USD Capital for this trade." });
            user.cashBalance -= totalTradeValueUSD; await user.save();
            if (position) { position.avgPrice = ((position.shares * position.avgPrice) + totalTradeValueNative) / (position.shares + qty); position.shares += qty; await position.save(); } 
            else { await new Position({ userId: req.user.id, ticker: ticker.toUpperCase(), shares: qty, avgPrice: costNative }).save(); }
            res.json({ message: `Successfully BOUGHT ${qty} shares of ${ticker.toUpperCase()}.` });
        } else if (action === 'SELL') {
            if (!position || position.shares < qty) return res.status(400).json({ error: "Insufficient shares." });
            user.cashBalance += totalTradeValueUSD; await user.save(); position.shares -= qty;
            if (position.shares === 0) await Position.findByIdAndDelete(position._id); else await position.save();
            res.json({ message: `Successfully SOLD ${qty} shares of ${ticker.toUpperCase()}.` });
        }
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/portfolio/reset', authenticateToken, async (req, res) => {
    try {
        const user = await User.findById(req.user.id); user.cashBalance = 100000; await user.save();
        await Position.deleteMany({ userId: req.user.id });
        res.json({ message: "Portfolio successfully reset to $100,000." });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/stocks', authenticateToken, async (req, res) => { try { res.json(await Stock.find({ userId: req.user.id })); } catch (err) { res.status(500).json({ error: err.message }); } });
app.post('/api/stocks', authenticateToken, async (req, res) => { try { res.status(200).json(await Stock.findOneAndUpdate( { ticker: req.body.ticker.toUpperCase().trim(), userId: req.user.id }, { pe: req.body.pe, growth: req.body.growth, userId: req.user.id }, { new: true, upsert: true } )); } catch (err) { res.status(400).json({ error: "Could not save." }); } });
app.delete('/api/stocks/:ticker', authenticateToken, async (req, res) => { try { const d = await Stock.findOneAndDelete({ ticker: req.params.ticker.toUpperCase(), userId: req.user.id }); d ? res.json({ message: "Deleted" }) : res.status(404).json({ message: "Not found" }); } catch (err) { res.status(500).json({ error: err.message }); } });

app.get('/api/search/:query', async (req, res) => {
    try {
        const result = await yahooFinance.search(req.params.query, { quotesCount: 6, newsCount: 0 });
        const quotes = result.quotes.filter(q => q.isYahooFinance).map(q => ({ ticker: q.symbol, name: q.shortname || q.longname || q.symbol, exchange: q.exchDisp }));
        res.json(quotes);
    } catch (err) { res.json([]); }
});

const MARKET_UNIVERSE = [
    { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Technology', market: 'US' }, { ticker: 'MSFT', name: 'Microsoft Corp.', sector: 'Technology', market: 'US' }, { ticker: 'NVDA', name: 'NVIDIA Corp.', sector: 'Technology', market: 'US' }, { ticker: 'GOOGL', name: 'Alphabet Inc.', sector: 'Technology', market: 'US' }, { ticker: 'AMZN', name: 'Amazon.com', sector: 'Technology', market: 'US' }, { ticker: 'META', name: 'Meta Platforms', sector: 'Technology', market: 'US' }, { ticker: 'TSLA', name: 'Tesla Inc.', sector: 'Consumer', market: 'US' }, { ticker: 'JPM', name: 'JPMorgan Chase', sector: 'Finance', market: 'US' }, { ticker: 'V', name: 'Visa Inc.', sector: 'Finance', market: 'US' }, { ticker: 'UNH', name: 'UnitedHealth Group', sector: 'Healthcare', market: 'US' }, { ticker: 'JNJ', name: 'Johnson & Johnson', sector: 'Healthcare', market: 'US' }, { ticker: 'TCS.NS', name: 'Tata Consultancy Services', sector: 'Technology', market: 'INDIA' }, { ticker: 'INFY.NS', name: 'Infosys', sector: 'Technology', market: 'INDIA' }, { ticker: 'HCLTECH.NS', name: 'HCL Technologies', sector: 'Technology', market: 'INDIA' }, { ticker: 'ZOMATO.NS', name: 'Zomato Ltd.', sector: 'Technology', market: 'INDIA' }, { ticker: 'HDFCBANK.NS', name: 'HDFC Bank', sector: 'Finance', market: 'INDIA' }, { ticker: 'ICICIBANK.NS', name: 'ICICI Bank', sector: 'Finance', market: 'INDIA' }, { ticker: 'SBIN.NS', name: 'State Bank of India', sector: 'Finance', market: 'INDIA' }, { ticker: 'RELIANCE.NS', name: 'Reliance Industries', sector: 'Energy', market: 'INDIA' }, { ticker: 'LT.NS', name: 'Larsen & Toubro', sector: 'Infrastructure', market: 'INDIA' }, { ticker: 'ITC.NS', name: 'ITC Limited', sector: 'Consumer', market: 'INDIA' }, { ticker: 'HUL.NS', name: 'Hindustan Unilever', sector: 'Consumer', market: 'INDIA' }, { ticker: 'TATAMOTORS.NS', name: 'Tata Motors', sector: 'Automotive', market: 'INDIA' }
];

const updateScreenerData = async () => {
    for (const stock of MARKET_UNIVERSE) {
        try {
            const today = new Date(); const past = new Date(); past.setDate(today.getDate() - 300); 
            const history = await yahooFinance.historical(stock.ticker, { period1: past.toISOString().split('T')[0], period2: today.toISOString().split('T')[0], interval: '1d' });
            if (!history || history.length < 200) continue;
            history.sort((a, b) => a.date - b.date);
            const closes = history.map(d => d.close); const highs = history.map(d => d.high); const lows = history.map(d => d.low);
            const adxResult = ADX.calculate({ period: 14, high: highs, low: lows, close: closes });
            const macdResult = MACD.calculate({ values: closes, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, SimpleMAOscillator: false, SimpleMASignal: false }).pop();
            const stochRsiResult = StochasticRSI.calculate({ values: closes, rsiPeriod: 14, stochasticPeriod: 14, kPeriod: 3, dPeriod: 3 }).pop();
            await ScreenerData.findOneAndUpdate({ ticker: stock.ticker }, { name: stock.name, sector: stock.sector, market: stock.market, price: parseFloat(closes[closes.length - 1].toFixed(2)), ema9: parseFloat(EMA.calculate({ period: 9, values: closes }).pop().toFixed(2)), ema21: parseFloat(EMA.calculate({ period: 21, values: closes }).pop().toFixed(2)), rsi14: parseFloat(RSI.calculate({ period: 14, values: closes }).pop().toFixed(2)), adx14: adxResult.length > 0 ? parseFloat(adxResult[adxResult.length - 1].adx.toFixed(2)) : null, macdHist: macdResult ? parseFloat(macdResult.histogram.toFixed(2)) : null, stochRsiK: stochRsiResult ? parseFloat(stochRsiResult.k.toFixed(2)) : null, sma200: SMA.calculate({ period: 200, values: closes }).pop() ? parseFloat(SMA.calculate({ period: 200, values: closes }).pop().toFixed(2)) : null, lastUpdated: new Date() }, { upsert: true });
            await new Promise(r => setTimeout(r, 2000));
        } catch (err) {}
    }
};

cron.schedule('0 0 * * *', () => { updateScreenerData(); });
app.post('/api/screener/force-update', async (req, res) => { res.json({ message: "Started." }); updateScreenerData(); });
app.get('/api/screener/:market', async (req, res) => { try { res.json(await ScreenerData.find({ market: req.params.market.toUpperCase() })); } catch (err) { res.status(500).json({ error: "Error" }); } });
app.get('/api/market/:region', (req, res) => { res.json(MARKET_UNIVERSE.filter(s => s.market === req.params.region.toUpperCase()).reduce((acc, stock) => { if (!acc[stock.sector]) acc[stock.sector] = []; acc[stock.sector].push(stock); return acc; }, {})); });
app.get('/api/news/:ticker', async (req, res) => { try { let q = req.params.ticker.toUpperCase(); if (q === 'MARKET_US') q = 'SPY'; if (q === 'MARKET_INDIA') q = '^NSEI'; const result = await yahooFinance.search(q); res.json((result.news || []).map(a => ({ title: a.title, publisher: a.publisher, link: a.link, time: a.providerPublishTime, thumbnail: a.thumbnail?.resolutions?.[0]?.url || null }))); } catch (err) { res.status(404).json({ error: "Not found." }); } });
app.get('/api/fundamentals/:ticker', async (req, res) => { try { const summary = await yahooFinance.quoteSummary(req.params.ticker.toUpperCase(), { modules: ['financialData', 'defaultKeyStatistics'] }); const fd = summary.financialData || {}; res.json({ revenue: fd.totalRevenue || null, grossProfit: fd.grossProfits || null, operatingMargin: fd.operatingMargins ? (fd.operatingMargins * 100).toFixed(2) + '%' : null, debtToEquity: fd.debtToEquity || null, freeCashFlow: fd.freeCashflow || null }); } catch (err) { res.status(404).json({ error: "Not found." }); } });
app.get('/api/live/:ticker', async (req, res) => { try { const quote = await yahooFinance.quote(req.params.ticker.toUpperCase()); res.json({ ticker: quote?.symbol, price: quote?.regularMarketPrice || "N/A", pe: quote?.trailingPE || quote?.forwardPE ? (quote?.trailingPE || quote?.forwardPE).toFixed(2) : "N/A", ma50: quote?.fiftyDayAverage ? quote.fiftyDayAverage.toFixed(2) : "N/A", name: quote?.shortName || quote?.longName || req.params.ticker }); } catch (err) { res.status(404).json({ error: `Not found.` }); } });
app.get('/api/growth/:ticker', async (req, res) => { try { const summary = await yahooFinance.quoteSummary(req.params.ticker.toUpperCase(), { modules: ['earningsTrend'] }); const fiveYearTrend = summary.earningsTrend?.trend?.find(t => t.period === '+5y'); res.json({ growth: fiveYearTrend?.growth ? parseFloat((fiveYearTrend.growth * 100).toFixed(2)) : null }); } catch (err) { res.json({ growth: null }); } });

app.get('/api/history/:ticker', async (req, res) => {
    try {
        const ticker = req.params.ticker.toUpperCase(); const today = new Date(); const twoYearsAgo = new Date(); twoYearsAgo.setFullYear(today.getFullYear() - 2); 
        const history = await yahooFinance.historical(ticker, { period1: twoYearsAgo.toISOString().split('T')[0], period2: today.toISOString().split('T')[0], interval: '1d' });
        history.sort((a, b) => a.date - b.date);
        const cleanHistory = []; let lastSeenDate = "";
        for (const day of history) { if (!day.close) continue; const dateStr = day.date.toISOString().split('T')[0]; if (dateStr !== lastSeenDate) { cleanHistory.push({ open: day.open, high: day.high, low: day.low, close: day.close, volume: day.volume, dateStr: dateStr }); lastSeenDate = dateStr; } }
        const chartData = []; const volumeData = []; const ma50Data = []; const ma200Data = []; const ema20Data = []; const bbUpperData = []; const bbLowerData = []; const vwapData = []; let lastEma20 = null;
        const highs = cleanHistory.map(d => d.high); const lows = cleanHistory.map(d => d.low);
        const psarOutput = PSAR.calculate({ high: highs, low: lows, step: 0.02, max: 0.2 }); const psarData = []; const psarOffset = cleanHistory.length - psarOutput.length;
        for(let i=0; i<psarOutput.length; i++) psarData.push({ time: cleanHistory[i+psarOffset].dateStr, value: parseFloat(psarOutput[i].toFixed(2)) });

        for (let i = 0; i < cleanHistory.length; i++) {
            const day = cleanHistory[i]; const price = parseFloat(day.close.toFixed(2)); chartData.push({ time: day.dateStr, value: price });
            const prevClose = i > 0 ? cleanHistory[i - 1].close : day.open; volumeData.push({ time: day.dateStr, value: day.volume, color: day.close >= prevClose ? 'rgba(38, 166, 154, 0.5)' : 'rgba(239, 83, 80, 0.5)' });
            if (i >= 19) { let sum20 = 0; for (let j = 0; j < 20; j++) sum20 += cleanHistory[i - j].close; let sma20 = sum20 / 20; let varSum = 0; for (let j = 0; j < 20; j++) varSum += Math.pow(cleanHistory[i - j].close - sma20, 2); let stdDev = Math.sqrt(varSum / 20); bbUpperData.push({ time: day.dateStr, value: parseFloat((sma20 + 2 * stdDev).toFixed(2)) }); bbLowerData.push({ time: day.dateStr, value: parseFloat((sma20 - 2 * stdDev).toFixed(2)) }); if (lastEma20 === null) lastEma20 = sma20; else lastEma20 = (day.close - lastEma20) * (2 / 21) + lastEma20; ema20Data.push({ time: day.dateStr, value: parseFloat(lastEma20.toFixed(2)) }); let cumVol = 0; let cumVolPrice = 0; for(let j=0; j<20; j++){ const d = cleanHistory[i-j]; cumVol += d.volume; cumVolPrice += ((d.high + d.low + d.close) / 3) * d.volume; } vwapData.push({ time: day.dateStr, value: parseFloat((cumVolPrice / cumVol).toFixed(2)) }); }
            if (i >= 49) { let sum = 0; for (let j = 0; j < 50; j++) sum += cleanHistory[i - j].close; ma50Data.push({ time: day.dateStr, value: parseFloat((sum / 50).toFixed(2)) }); }
            if (i >= 199) { let sum = 0; for (let j = 0; j < 200; j++) sum += cleanHistory[i - j].close; ma200Data.push({ time: day.dateStr, value: parseFloat((sum / 200).toFixed(2)) }); }
        }
        res.json({ chartData, volumeData, ma50Data, ma200Data, ema20Data, bbUpperData, bbLowerData, psarData, vwapData });
    } catch (err) { res.status(500).json({ error: "Data error." }); }
});

const activeSubscriptions = new Set();
io.on('connection', (socket) => {
    socket.on('subscribe', (ticker) => { socket.join(ticker); activeSubscriptions.add(ticker); });
    socket.on('unsubscribe', (ticker) => { socket.leave(ticker); });
});

setInterval(async () => {
    if (activeSubscriptions.size === 0) return;
    for (const ticker of activeSubscriptions) {
        if ((io.sockets.adapter.rooms.get(ticker)?.size || 0) === 0) { activeSubscriptions.delete(ticker); continue; }
        try {
            const quote = await yahooFinance.quote(ticker);
            if (quote && quote.regularMarketPrice) io.to(ticker).emit('priceUpdate', { ticker: ticker, price: quote.regularMarketPrice.toFixed(2), time: new Date().toISOString() });
        } catch (err) {}
    }
}, 4000);

server.listen(PORT, () => console.log(`🚀 Backend API & Sockets running on port ${PORT}`));