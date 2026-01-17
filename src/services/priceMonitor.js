const axios = require('axios');
const Alert = require('../models/Alert');

class PriceMonitor {
  constructor() {
    this.baseURL = 'https://api.coingecko.com/api/v3';
    this.apiKey = process.env.COINGECKO_API_KEY; // Optional public demo API key for higher rate limits
    this.priceCache = new Map();
    this.cacheExpiry = 15000; // 15 seconds cache to ensure fresh data
    this.isRunning = false;
    this.requests = []; // Array to track request timestamps for rate limiting
    this.requestWindow = 60000; // 1 minute window for rate limiting
    this.maxRequestsPerMinute = this.apiKey ? 25 : 8; // Conservative limits
  }

  // Get current price for a cryptocurrency
  async getCurrentPrice(cryptocurrency) {
    try {
      // Check cache first
      const cached = this.priceCache.get(cryptocurrency);
      if (cached && (Date.now() - cached.timestamp) < this.cacheExpiry) {
        return cached.price;
      }

      // Rate limiting check
      if (this.isRateLimited()) {
        console.warn('Rate limit reached, using cached price if available');
        if (cached) {
          return cached.price;
        }
        throw new Error('Rate limit exceeded and no cached price available');
      }

      // Map common symbols to CoinGecko IDs
      const coinId = this.mapSymbolToCoinId(cryptocurrency);
      if (!coinId) {
        throw new Error(`Unsupported cryptocurrency: ${cryptocurrency}`);
      }

      // Prepare request config
      const requestConfig = {
        params: {
          ids: coinId,
          vs_currencies: 'usd'
        },
        timeout: 10000
      };

      // Add public demo API key header if available (not private production key)
      if (this.apiKey) {
        requestConfig.headers = {
          'x-cg-demo-api-key': this.apiKey
        };
      }

      const response = await axios.get(`${this.baseURL}/simple/price`, requestConfig);

      // Track request for rate limiting
      this.trackRequest();

      const price = response.data[coinId]?.usd;
      if (!price) {
        throw new Error(`Price not found for ${cryptocurrency}`);
      }

      // Cache the price
      this.priceCache.set(cryptocurrency, {
        price,
        timestamp: Date.now()
      });

      return price;
    } catch (error) {
      if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
        console.warn(`⚠️ Timeout fetching price for ${cryptocurrency}, skipping this cycle`);
      } else if (error.response?.status === 429) {
        console.warn(`⚠️ Rate limit exceeded for ${cryptocurrency}, using cached price if available`);
      } else {
        console.error(`❌ Error fetching price for ${cryptocurrency}:`, error.message);
      }

      // For network/API errors, try to use cached price if available and recent
      const cached = this.priceCache.get(cryptocurrency);
      if (cached && (Date.now() - cached.timestamp) < (this.cacheExpiry * 2)) {
        console.log(`📦 Using cached price for ${cryptocurrency}: $${cached.price}`);
        return cached.price;
      }

      // No cached price available, skip this cryptocurrency
      console.warn(`⏭️ No cached price available for ${cryptocurrency}, skipping alerts`);
      return null;
    }
  }

  // Rate limiting methods
  isRateLimited() {
    const now = Date.now();
    const windowStart = now - this.requestWindow;

    // Clean old requests
    this.requests = this.requests.filter(timestamp => timestamp > windowStart);

    return this.requests.length >= this.maxRequestsPerMinute;
  }

  trackRequest() {
    const now = Date.now();
    this.requests.push(now);

    // Clean old requests to maintain sliding window
    const windowStart = now - this.requestWindow;
    this.requests = this.requests.filter(timestamp => timestamp > windowStart);
  }

  // Map cryptStarting price monitoring everyocurrency symbols to CoinGecko coin IDs
  mapSymbolToCoinId(symbol) {
    const symbolMap = {
      'BTC': 'bitcoin',
      'ETH': 'ethereum',
      'BNB': 'binancecoin',
      'ADA': 'cardano',
      'SOL': 'solana',
      'DOT': 'polkadot',
      'DOGE': 'dogecoin',
      'AVAX': 'avalanche-2',
      'LTC': 'litecoin',
      'MATIC': 'matic-network',
      'UNI': 'uniswap',
      'LINK': 'chainlink',
      'ALGO': 'algorand',
      'VET': 'vechain',
      'ICP': 'internet-computer',
      'FIL': 'filecoin',
      'TRX': 'tron',
      'ETC': 'ethereum-classic',
      'XLM': 'stellar',
      'THETA': 'theta-token',
      'FTT': 'ftx-token',
      'HBAR': 'hedera-hashgraph',
      'NEAR': 'near',
      'FLOW': 'flow',
      'MANA': 'decentraland',
      'SAND': 'the-sandbox',
      'AXS': 'axie-infinity',
      'CHZ': 'chiliz',
      'ENJ': 'enjincoin',
      'BAT': 'basic-attention-token',
      'GRT': 'the-graph'
    };

    return symbolMap[symbol.toUpperCase()] || null;
  }

  // Check and trigger alerts
  async checkAndTriggerAlerts() {
    try {
      // Get all active alerts
      const activeAlerts = await Alert.find({ status: 'ACTIVE', isDeleted: 1 });
      if (activeAlerts.length === 0) {
        return;
      }
      // Group alerts by cryptocurrency to minimize API calls
      const alertsByCrypto = {};
      activeAlerts.forEach(alert => {
        if (!alertsByCrypto[alert.cryptocurrency]) {
          alertsByCrypto[alert.cryptocurrency] = [];
        }
        alertsByCrypto[alert.cryptocurrency].push(alert);
      });

      // Check each cryptocurrency
      for (const [crypto, alerts] of Object.entries(alertsByCrypto)) {
        try {
          const currentPrice = await this.getCurrentPrice(crypto);
          // Skip if price fetch failed (returns null)
          if (currentPrice === null) {
            console.log(`⏭️ Skipping ${crypto} alerts due to API error`);
            continue;
          }

          for (const alert of alerts) {
            // Check if alert should trigger (active status and price condition)
            if (alert.status === 'ACTIVE' && alert.isDeleted === 1 && currentPrice >= alert.targetPrice) {
              // Update alert status to TRIGGERED
              alert.status = 'TRIGGERED';
              alert.triggeredAt = new Date();
              await alert.save();

              // Log the alert trigger
              console.log(`🚨 ALERT TRIGGERED: ${crypto} reached $${alert.targetPrice} (Current: $${currentPrice})`);
              console.log(`   Alert ID: ${alert._id}`);
              console.log(`   Created: ${alert.createdAt}`);
              console.log(`   User: ${alert.userId}`);
              console.log('---');
            }
          }
        } catch (error) {
          console.error(`Error checking alerts for ${crypto}:`, error.message);
        }
      }
    } catch (error) {
      console.error('Error in checkAndTriggerAlerts:', error.message);
    }
  }

  // Start the monitoring service
  startMonitoring(intervalMs) {
    if (this.isRunning) {
      console.log('Price monitoring is already running');
      return;
    }

    // Default to 30 seconds as per requirements, but allow override
    const defaultInterval = 60000; // 60 seconds
    const actualInterval = intervalMs || defaultInterval;

    this.isRunning = true;
    const apiStatus = this.apiKey ? 'with demo API key' : 'free tier';
    console.log(`🚀 Starting price monitoring every ${actualInterval / 1000} seconds (${apiStatus})`);
    console.log(`📊 Rate limit: ${this.maxRequestsPerMinute} requests/minute`);

    // Initial check
    this.checkAndTriggerAlerts();

    // Set up interval
    this.intervalId = setInterval(() => {
      this.checkAndTriggerAlerts();
    }, actualInterval);
  }

  // Stop the monitoring service
  stopMonitoring() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log('Price monitoring stopped');
  }

  // Get monitoring status
  getStatus() {
    return {
      isRunning: this.isRunning,
      cacheSize: this.priceCache.size,
      cacheExpiryMs: this.cacheExpiry,
      hasApiKey: !!this.apiKey,
      monitoringInterval: 30000, // 30 seconds as per requirements
      rateLimit: {
        currentRequests: this.requests ? this.requests.length : 0,
        maxRequestsPerMinute: this.maxRequestsPerMinute
      }
    };
  }
}

module.exports = new PriceMonitor();