const express = require('express');
const router = express.Router();
const alertController = require('../controllers/alertController');
const priceMonitor = require('../services/priceMonitor');

// Create alert
router.post('/', alertController.createAlert);

// Get all alerts
router.get('/', alertController.getAlerts);

// Delete alert
router.delete('/:id', alertController.deleteAlert);







// Get supported cryptocurrencies (must come before :symbol route)(Done)
router.get('/prices/supported', (req, res) => {
  const supportedCryptos = [
    'BTC', 'ETH', 'BNB', 'ADA', 'SOL', 'DOT', 'DOGE', 'AVAX',
    'LTC', 'MATIC', 'UNI', 'LINK', 'ALGO', 'VET', 'ICP', 'FIL',
    'TRX', 'ETC', 'XLM', 'THETA', 'FTT', 'HBAR', 'NEAR', 'FLOW',
    'MANA', 'SAND', 'AXS', 'CHZ', 'ENJ', 'BAT', 'GRT'
  ];

  res.status(200).json({
    success: true,
    data: {
      supported: supportedCryptos,
      count: supportedCryptos.length,
      note: 'Full list of supported cryptocurrencies'
    }
  });
});

// Get current price for a cryptocurrency(done)
router.get('/prices/:symbol', async (req, res) => {
  try {
    const { symbol } = req.params;
    const { useCache } = req.query; // Optional: force fresh price with useCache=false

    if (!symbol) {
      return res.status(400).json({
        success: false,
        message: 'Cryptocurrency symbol is required'
      });
    }

    // Get current price
    const price = await priceMonitor.getCurrentPrice(symbol.toUpperCase());

    res.status(200).json({
      success: true,
      data: {
        symbol: symbol.toUpperCase(),
        price: price,
        currency: 'USD',
        timestamp: new Date().toISOString(),
        cached: useCache === 'false' ? false : true
      }
    });
  } catch (error) {
    console.error('Error fetching price:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch cryptocurrency price'
    });
  }
});

// Get current prices for multiple cryptocurrencies(done)
router.post('/prices/batch', async (req, res) => {
  try {
    const { symbols } = req.body;

    if (!symbols || !Array.isArray(symbols) || symbols.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Symbols array is required and must not be empty'
      });
    }

    if (symbols.length > 10) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 10 symbols allowed per request'
      });
    }

    const prices = {};
    const errors = {};

    // Get prices for each symbol
    for (const symbol of symbols) {
      try {
        const price = await priceMonitor.getCurrentPrice(symbol.toUpperCase());
        prices[symbol.toUpperCase()] = {
          price: price,
          currency: 'USD',
          timestamp: new Date().toISOString()
        };
      } catch (error) {
        errors[symbol.toUpperCase()] = error.message;
      }
    }

    res.status(200).json({
      success: true,
      data: {
        prices: prices,
        errors: Object.keys(errors).length > 0 ? errors : undefined,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Error fetching batch prices:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch cryptocurrency prices'
    });
  }
});

module.exports = router;