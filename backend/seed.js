// backend/seed.js
const mongoose = require('mongoose');

// Connect to your local MongoDB instance
mongoose.connect('mongodb://127.0.0.1:27017/garp_screener')
  .then(() => console.log("Connected to MongoDB for seeding..."))
  .catch(err => console.error("Could not connect to MongoDB", err));

// Define the exact same schema we used in server.js
const stockSchema = new mongoose.Schema({
    ticker: String,
    pe: Number,
    growth: Number
});

const Stock = mongoose.model('Stock', stockSchema);

// Our starter data array
const seedStocks = [
    { ticker: 'AAPL', pe: 28.5, growth: 10.5 },
    { ticker: 'NVDA', pe: 75.0, growth: 45.0 },
    { ticker: 'META', pe: 25.0, growth: 20.0 },
    { ticker: 'TSLA', pe: 45.0, growth: 15.0 },
    { ticker: 'RELIANCE', pe: 28.0, growth: 12.0 },
    { ticker: 'ITC', pe: 25.0, growth: 8.0 },
    { ticker: 'TCS', pe: 30.0, growth: 12.0 }
];

// The function that does the heavy lifting
const seedDB = async () => {
    try {
        await Stock.deleteMany({}); // Clears out the database first
        console.log("Old data cleared.");
        
        await Stock.insertMany(seedStocks); // Inserts our array
        console.log("Database seeded successfully with new stocks!");
        
    } catch (error) {
        console.error("Error seeding data:", error);
    } finally {
        mongoose.connection.close(); // Closes the connection so the script finishes
    }
};

// Run the function
seedDB();