const request = require('supertest');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const alertRoutes = require('../../src/routes/alerts');
const priceMonitor = require('../../src/services/priceMonitor');
const Alert = require('../../src/models/Alert');
const ALERT_MESSAGES = require('../../src/config/message');

// Mock axios for external API calls
jest.mock('axios');
const axios = require('axios');

// Create test app without starting server
const app = express();

// Middleware (same as main app)
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: ALERT_MESSAGES.ERROR.TOO_MANY_REQUESTS
});
app.use(limiter);

// Routes
app.use('/api/alerts', alertRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Crypto Sentinel is running',
    timestamp: new Date().toISOString(),
    monitorStatus: priceMonitor.getStatus()
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

// Mock console methods to avoid cluttering test output
global.console = {
  ...console,
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};

describe('API Integration Tests', () => {
  beforeEach(async () => {
    // Clear all collections before each test
    const collections = require('mongoose').connection.collections;
    for (const key in collections) {
      const collection = collections[key];
      await collection.deleteMany({});
    }

    // Clear axios mocks
    axios.get.mockClear();

    // Setup default axios mock for successful responses
    axios.get.mockResolvedValue({
      data: { bitcoin: { usd: 50000 } }
    });
  });

  describe('POST /api/alerts - Create Alert', () => {
    it('should create alert successfully', async () => {
      const alertData = {
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user'
      };

      const response = await request(app)
        .post('/api/alerts')
        .send(alertData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Alert created successfully');
      expect(response.body.data).toMatchObject({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user',
        status: 'ACTIVE',
        isDeleted: 1
      });
      expect(response.body.data._id).toBeDefined();
    });

    it('should create alert with default userId', async () => {
      const alertData = {
        cryptocurrency: 'ETH',
        targetPrice: 3000
      };

      const response = await request(app)
        .post('/api/alerts')
        .send(alertData)
        .expect(201);

      expect(response.body.data.userId).toBe('default-user');
    });

    it('should return 400 for missing required fields', async () => {
      const response = await request(app)
        .post('/api/alerts')
        .send({ targetPrice: 50000 })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Missing required fields: cryptocurrency, targetPrice');
    });

    it('should return 400 for invalid price', async () => {
      const alertData = {
        cryptocurrency: 'BTC',
        targetPrice: -100
      };

      const response = await request(app)
        .post('/api/alerts')
        .send(alertData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Target price must be greater than 0');
    });
  });

  describe('GET /api/alerts - Get Alerts', () => {
    beforeEach(async () => {
      // Create test alerts
      await Alert.create([
        { cryptocurrency: 'BTC', targetPrice: 50000, userId: 'user1' },
        { cryptocurrency: 'ETH', targetPrice: 3000, userId: 'user1' },
        { cryptocurrency: 'BTC', targetPrice: 45000, userId: 'user2' }
      ]);
    });

    it('should get all alerts with pagination', async () => {
      const response = await request(app)
        .get('/api/alerts')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(3);
      expect(response.body.pagination).toMatchObject({
        currentPage: 1,
        totalPages: 1,
        totalItems: 3,
        itemsPerPage: 10,
        hasNextPage: false,
        hasPrevPage: false
      });
    });

    it('should filter alerts by userId', async () => {
      const response = await request(app)
        .get('/api/alerts?userId=user1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.data.every(alert => alert.userId === 'user1')).toBe(true);
    });

    it('should filter alerts by status', async () => {
      const response = await request(app)
        .get('/api/alerts?status=ACTIVE')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.every(alert => alert.status === 'ACTIVE')).toBe(true);
    });

    it('should handle pagination', async () => {
      const response = await request(app)
        .get('/api/alerts?limit=2&page=1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.pagination).toMatchObject({
        currentPage: 1,
        totalPages: 2,
        totalItems: 3,
        itemsPerPage: 2,
        hasNextPage: true,
        hasPrevPage: false
      });
    });

    it('should return only non-deleted alerts', async () => {
      // Soft delete one alert
      const alert = await Alert.findOne();
      alert.isDeleted = 0;
      await alert.save();

      const response = await request(app)
        .get('/api/alerts')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.data.every(alert => alert.isDeleted === 1)).toBe(true);
    });
  });

  describe('DELETE /api/alerts/:id - Delete Alert', () => {
    let alertId;

    beforeEach(async () => {
      const alert = await Alert.create({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user'
      });
      alertId = alert._id.toString();
    });

    it('should soft delete alert successfully', async () => {
      const response = await request(app)
        .delete(`/api/alerts/${alertId}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Alert deleted successfully');

      // Verify alert is soft deleted
      const deletedAlert = await Alert.findById(alertId);
      expect(deletedAlert.isDeleted).toBe(0);
    });

    it('should return 404 for non-existent alert', async () => {
      const fakeId = '507f1f77bcf86cd799439011';

      const response = await request(app)
        .delete(`/api/alerts/${fakeId}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Alert not found');
    });
  });

  describe('GET /api/alerts/prices/supported - Get Supported Cryptocurrencies', () => {
    it('should return list of supported cryptocurrencies', async () => {
      const response = await request(app)
        .get('/api/alerts/prices/supported')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data.supported)).toBe(true);
      expect(response.body.data.supported).toContain('BTC');
      expect(response.body.data.supported).toContain('ETH');
      expect(response.body.data.count).toBeGreaterThan(0);
    });
  });

  describe('GET /api/alerts/prices/:symbol - Get Current Price', () => {
    it('should return current price for valid symbol', async () => {
      axios.get.mockResolvedValue({
        data: { bitcoin: { usd: 50000 } }
      });

      const response = await request(app)
        .get('/api/alerts/prices/BTC')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.symbol).toBe('BTC');
      expect(response.body.data.price).toBe(50000);
      expect(response.body.data.currency).toBe('USD');
      expect(response.body.data.timestamp).toBeDefined();
    });

    it('should handle lowercase symbols', async () => {
      axios.get.mockResolvedValue({
        data: { bitcoin: { usd: 50000 } }
      });

      const response = await request(app)
        .get('/api/alerts/prices/btc')
        .expect(200);

      expect(response.body.data.symbol).toBe('BTC');
    });

    it('should return 404 for missing symbol', async () => {
      const response = await request(app)
        .get('/api/alerts/prices/')
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Route not found');
    });

    it('should handle API errors gracefully', async () => {
      // Clear any cached prices
      priceMonitor.priceCache.clear();

      axios.get.mockRejectedValueOnce(new Error('API Error'));

      const response = await request(app)
        .get('/api/alerts/prices/BTC')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.price).toBeNull();
    });
  });

  describe('POST /api/alerts/prices/batch - Get Batch Prices', () => {
    it('should return prices for multiple symbols', async () => {
      // Mock the price monitor to return different prices
      const originalGetCurrentPrice = priceMonitor.getCurrentPrice;
      priceMonitor.getCurrentPrice = jest.fn()
        .mockResolvedValueOnce(50000) // BTC
        .mockResolvedValueOnce(3000); // ETH

      const symbols = ['BTC', 'ETH'];

      const response = await request(app)
        .post('/api/alerts/prices/batch')
        .send({ symbols })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.prices.BTC.price).toBe(50000);
      expect(response.body.data.prices.ETH.price).toBe(3000);
      expect(response.body.data.timestamp).toBeDefined();

      // Restore original function
      priceMonitor.getCurrentPrice = originalGetCurrentPrice;
    });

    it('should return 400 for empty symbols array', async () => {
      const response = await request(app)
        .post('/api/alerts/prices/batch')
        .send({ symbols: [] })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Symbols array is required and must not be empty');
    });

    it('should return 400 for too many symbols', async () => {
      const symbols = Array(15).fill('BTC');

      const response = await request(app)
        .post('/api/alerts/prices/batch')
        .send({ symbols })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Maximum 10 symbols allowed per request');
    });

    it('should handle partial failures', async () => {
      // Mock the price monitor to return success for BTC and null for ETH
      const originalGetCurrentPrice = priceMonitor.getCurrentPrice;
      priceMonitor.getCurrentPrice = jest.fn()
        .mockResolvedValueOnce(50000) // BTC succeeds
        .mockResolvedValueOnce(null); // ETH fails

      const symbols = ['BTC', 'ETH'];

      const response = await request(app)
        .post('/api/alerts/prices/batch')
        .send({ symbols })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.prices.BTC.price).toBe(50000);
      expect(response.body.data.prices.ETH.price).toBeNull();

      // Restore original function
      priceMonitor.getCurrentPrice = originalGetCurrentPrice;
    });
  });

  describe('GET /health - Health Check', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Crypto Sentinel is running');
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.monitorStatus).toBeDefined();
      expect(typeof response.body.monitorStatus.isRunning).toBe('boolean');
    });
  });

  describe('404 Handler', () => {
    it('should return 404 for unknown routes', async () => {
      const response = await request(app)
        .get('/unknown-route')
        .expect(404);

      // The 404 handler returns the expected structure
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Route not found');
    });
  });

  describe('Rate Limiting', () => {
    it('should handle rate limiting', async () => {
      // Test that rate limiting headers are present
      const response = await request(app)
        .get('/health')
        .expect(200);

      // Rate limiting headers should be present
      expect(response.headers['x-ratelimit-limit']).toBeDefined();
      expect(response.headers['x-ratelimit-remaining']).toBeDefined();
    });
  });
});