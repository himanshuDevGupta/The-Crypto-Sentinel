const PriceMonitor = require('../../src/services/priceMonitor');
const Alert = require('../../src/models/Alert');

// Mock axios
jest.mock('axios');
const axios = require('axios');

// Mock Alert model
jest.mock('../../src/models/Alert');

// Mock console methods to avoid cluttering test output
global.console = {
  ...console,
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};

describe('PriceMonitor Service', () => {
  let priceMonitor;

  beforeEach(() => {
    // Clear all mocks
    jest.clearAllMocks();

    // Create a fresh instance for each test
    priceMonitor = new (require('../../src/services/priceMonitor').constructor)();
  });

  afterEach(() => {
    // Stop monitoring if running
    priceMonitor.stopMonitoring();
  });

  describe('getCurrentPrice', () => {
    it('should return cached price if available and not expired', async () => {
      const cachedPrice = { price: 50000, timestamp: Date.now() };
      priceMonitor.priceCache.set('BTC', cachedPrice);

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBe(50000);
      expect(axios.get).not.toHaveBeenCalled();
    });

    it('should fetch new price if cache is expired', async () => {
      const expiredTimestamp = Date.now() - 20000; // 20 seconds ago (cache expiry is 15s)
      priceMonitor.priceCache.set('BTC', { price: 50000, timestamp: expiredTimestamp });

      axios.get.mockResolvedValue({
        data: { bitcoin: { usd: 51000 } }
      });

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBe(51000);
      expect(axios.get).toHaveBeenCalledWith(
        'https://api.coingecko.com/api/v3/simple/price',
        expect.objectContaining({
          params: { ids: 'bitcoin', vs_currencies: 'usd' },
          timeout: 10000
        })
      );
    });

    it('should use API key in headers when available', async () => {
      priceMonitor.apiKey = 'test-api-key';

      axios.get.mockResolvedValue({
        data: { bitcoin: { usd: 50000 } }
      });

      await priceMonitor.getCurrentPrice('BTC');

      expect(axios.get).toHaveBeenCalledWith(
        'https://api.coingecko.com/api/v3/simple/price',
        expect.objectContaining({
          headers: { 'x-cg-demo-api-key': 'test-api-key' }
        })
      );
    });

    it('should handle rate limiting by using cached price', async () => {
      // Fill up the requests array to trigger rate limiting
      const now = Date.now();
      priceMonitor.requests = Array(priceMonitor.maxRequestsPerMinute).fill(now);

      const cachedPrice = { price: 50000, timestamp: now };
      priceMonitor.priceCache.set('BTC', cachedPrice);

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBe(50000);
      expect(axios.get).not.toHaveBeenCalled();
    });

    it('should return null when rate limited and no cache available', async () => {
      const now = Date.now();
      priceMonitor.requests = Array(priceMonitor.maxRequestsPerMinute).fill(now);

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBeNull();
    });

    it('should return null for unsupported cryptocurrency', async () => {
      const result = await priceMonitor.getCurrentPrice('UNSUPPORTED');

      expect(result).toBeNull();
    });

    it('should handle API timeout and use cached price', async () => {
      const cachedPrice = { price: 50000, timestamp: Date.now() - 10000 };
      priceMonitor.priceCache.set('BTC', cachedPrice);

      const timeoutError = new Error('timeout');
      timeoutError.code = 'ECONNABORTED';
      axios.get.mockRejectedValue(timeoutError);

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBe(50000);
    });

    it('should handle rate limit response (429) and use cached price', async () => {
      const cachedPrice = { price: 50000, timestamp: Date.now() - 10000 };
      priceMonitor.priceCache.set('BTC', cachedPrice);

      const rateLimitError = { response: { status: 429 } };
      axios.get.mockRejectedValue(rateLimitError);

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBe(50000);
    });

    it('should return null when no cached price available and API fails', async () => {
      axios.get.mockRejectedValue(new Error('Network error'));

      const result = await priceMonitor.getCurrentPrice('BTC');

      expect(result).toBeNull();
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining('No cached price available for BTC')
      );
    });
  });

  describe('mapSymbolToCoinId', () => {
    it('should map supported symbols correctly', () => {
      expect(priceMonitor.mapSymbolToCoinId('BTC')).toBe('bitcoin');
      expect(priceMonitor.mapSymbolToCoinId('btc')).toBe('bitcoin');
      expect(priceMonitor.mapSymbolToCoinId('ETH')).toBe('ethereum');
      expect(priceMonitor.mapSymbolToCoinId('ADA')).toBe('cardano');
    });

    it('should return null for unsupported symbols', () => {
      expect(priceMonitor.mapSymbolToCoinId('UNSUPPORTED')).toBeNull();
      expect(priceMonitor.mapSymbolToCoinId('')).toBeNull();
    });
  });

  describe('Rate Limiting', () => {
    it('should not be rate limited initially', () => {
      expect(priceMonitor.isRateLimited()).toBe(false);
    });

    it('should be rate limited when max requests reached', () => {
      const now = Date.now();
      priceMonitor.requests = Array(priceMonitor.maxRequestsPerMinute).fill(now);

      expect(priceMonitor.isRateLimited()).toBe(true);
    });

    it('should clean old requests', () => {
      const now = Date.now();
      const oldTime = now - priceMonitor.requestWindow - 1000; // Older than window
      const newTime = now - 10000; // Within window

      priceMonitor.requests = [oldTime, oldTime, newTime];

      priceMonitor.isRateLimited();

      // Should only keep the new request
      expect(priceMonitor.requests).toHaveLength(1);
      expect(priceMonitor.requests[0]).toBe(newTime);
    });

    it('should track requests correctly', () => {
      expect(priceMonitor.requests).toHaveLength(0);

      priceMonitor.trackRequest();

      expect(priceMonitor.requests).toHaveLength(1);
    });
  });

  describe('checkAndTriggerAlerts', () => {
    beforeEach(() => {
      // Mock successful price fetch
      axios.get.mockResolvedValue({
        data: { bitcoin: { usd: 55000 } }
      });
    });

    it('should trigger alerts when price meets target conditions', async () => {
      const mockAlerts = [
        {
          _id: '1',
          cryptocurrency: 'BTC',
          targetPrice: 50000,
          status: 'ACTIVE',
          isDeleted: 1,
          userId: 'user1',
          createdAt: new Date(),
          save: jest.fn().mockResolvedValue()
        },
        {
          _id: '2',
          cryptocurrency: 'BTC',
          targetPrice: 60000, // Higher than current price
          status: 'ACTIVE',
          isDeleted: 1,
          userId: 'user2',
          createdAt: new Date(),
          save: jest.fn().mockResolvedValue()
        }
      ];

      Alert.find.mockResolvedValue(mockAlerts);

      await priceMonitor.checkAndTriggerAlerts();

      // First alert should be triggered (price 55000 >= target 50000)
      expect(mockAlerts[0].status).toBe('TRIGGERED');
      expect(mockAlerts[0].triggeredAt).toBeInstanceOf(Date);
      expect(mockAlerts[0].save).toHaveBeenCalled();

      // Second alert should not be triggered (price 55000 < target 60000)
      expect(mockAlerts[1].status).toBe('ACTIVE');
      expect(mockAlerts[1].triggeredAt).toBeUndefined();
      expect(mockAlerts[1].save).not.toHaveBeenCalled();

      // Should log the triggered alert
      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('🚨 ALERT TRIGGERED: BTC reached $50000')
      );
    });

    it('should not trigger alerts that are already triggered', async () => {
      const mockAlerts = [
        {
          _id: '1',
          cryptocurrency: 'BTC',
          targetPrice: 50000,
          status: 'TRIGGERED', // Already triggered
          isDeleted: 1,
          userId: 'user1',
          createdAt: new Date(),
          save: jest.fn().mockResolvedValue()
        }
      ];

      Alert.find.mockResolvedValue(mockAlerts);

      await priceMonitor.checkAndTriggerAlerts();

      expect(mockAlerts[0].save).not.toHaveBeenCalled();
      expect(console.log).not.toHaveBeenCalledWith(
        expect.stringContaining('🚨 ALERT TRIGGERED')
      );
    });

    it('should not trigger alerts that are soft deleted', async () => {
      const mockAlerts = [
        {
          _id: '1',
          cryptocurrency: 'BTC',
          targetPrice: 50000,
          status: 'ACTIVE',
          isDeleted: 0, // Soft deleted
          userId: 'user1',
          createdAt: new Date(),
          save: jest.fn().mockResolvedValue()
        }
      ];

      Alert.find.mockResolvedValue(mockAlerts);

      await priceMonitor.checkAndTriggerAlerts();

      expect(mockAlerts[0].save).not.toHaveBeenCalled();
      expect(console.log).not.toHaveBeenCalledWith(
        expect.stringContaining('🚨 ALERT TRIGGERED')
      );
    });

    it('should skip cryptocurrencies when price fetch fails', async () => {
      const mockAlerts = [
        {
          _id: '1',
          cryptocurrency: 'BTC',
          targetPrice: 50000,
          status: 'ACTIVE',
          isDeleted: 1,
          userId: 'user1',
          createdAt: new Date(),
          save: jest.fn().mockResolvedValue()
        }
      ];

      Alert.find.mockResolvedValue(mockAlerts);

      // Mock price fetch failure
      axios.get.mockRejectedValue(new Error('API Error'));

      await priceMonitor.checkAndTriggerAlerts();

      expect(mockAlerts[0].save).not.toHaveBeenCalled();
      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('⏭️ Skipping BTC alerts due to API error')
      );
    });

    it('should handle empty alerts array', async () => {
      Alert.find.mockResolvedValue([]);

      await priceMonitor.checkAndTriggerAlerts();

      expect(axios.get).not.toHaveBeenCalled();
    });

    it('should group alerts by cryptocurrency correctly', async () => {
      const mockAlerts = [
        {
          _id: '1',
          cryptocurrency: 'BTC',
          targetPrice: 50000,
          status: 'ACTIVE',
          isDeleted: 1,
          save: jest.fn().mockResolvedValue()
        },
        {
          _id: '2',
          cryptocurrency: 'ETH',
          targetPrice: 3000,
          status: 'ACTIVE',
          isDeleted: 1,
          save: jest.fn().mockResolvedValue()
        },
        {
          _id: '3',
          cryptocurrency: 'BTC',
          targetPrice: 52000,
          status: 'ACTIVE',
          isDeleted: 1,
          save: jest.fn().mockResolvedValue()
        }
      ];

      Alert.find.mockResolvedValue(mockAlerts);

      // Mock different prices for different cryptos
      axios.get
        .mockResolvedValueOnce({ data: { bitcoin: { usd: 55000 } } })
        .mockResolvedValueOnce({ data: { ethereum: { usd: 3200 } } });

      await priceMonitor.checkAndTriggerAlerts();

      // Both BTC alerts should trigger (55000 >= 50000 and 55000 >= 52000)
      expect(mockAlerts[0].save).toHaveBeenCalled();
      expect(mockAlerts[2].save).toHaveBeenCalled();

      // ETH alert should trigger (3200 >= 3000)
      expect(mockAlerts[1].save).toHaveBeenCalled();

      // Should make 2 API calls (one for BTC, one for ETH)
      expect(axios.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('Monitoring Control', () => {
    it('should start monitoring successfully', () => {
      jest.useFakeTimers();

      priceMonitor.startMonitoring(5000);

      expect(priceMonitor.isRunning).toBe(true);
      expect(priceMonitor.intervalId).toBeDefined();
      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('🚀 Starting price monitoring every 5 seconds')
      );

      jest.useRealTimers();
    });

    it('should not start if already running', () => {
      priceMonitor.isRunning = true;

      priceMonitor.startMonitoring();

      expect(console.log).toHaveBeenCalledWith('Price monitoring is already running');
    });

    it('should use default interval when none provided', () => {
      jest.useFakeTimers();

      priceMonitor.startMonitoring();

      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('🚀 Starting price monitoring every 60 seconds')
      );

      jest.useRealTimers();
    });

    it('should stop monitoring successfully', () => {
      priceMonitor.isRunning = true;
      priceMonitor.intervalId = setInterval(() => {}, 1000);

      priceMonitor.stopMonitoring();

      expect(priceMonitor.isRunning).toBe(false);
      expect(priceMonitor.intervalId).toBeNull();
      expect(console.log).toHaveBeenCalledWith('Price monitoring stopped');
    });
  });

  describe('getStatus', () => {
    it('should return correct status information', () => {
      priceMonitor.isRunning = true;
      priceMonitor.apiKey = 'test-key';
      priceMonitor.requests = [Date.now(), Date.now()];

      const status = priceMonitor.getStatus();

      expect(status).toEqual({
        isRunning: true,
        cacheSize: 0,
        cacheExpiryMs: 15000,
        hasApiKey: true,
        monitoringInterval: 30000,
        rateLimit: {
          currentRequests: 2,
          maxRequestsPerMinute: expect.any(Number)
        }
      });
    });
  });
});