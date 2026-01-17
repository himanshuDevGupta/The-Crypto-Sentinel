const AlertController = require('../../src/controllers/alertController');
const Alert = require('../../src/models/Alert');
const ALERT_MESSAGES = require('../../src/config/message');

// Mock the Alert model
jest.mock('../../src/models/Alert');

describe('AlertController', () => {
  let mockReq;
  let mockRes;
  let mockNext;

  beforeEach(() => {
    mockReq = {
      body: {},
      params: {},
      query: {}
    };

    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };

    mockNext = jest.fn();

    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('createAlert', () => {
    it('should create alert successfully with valid data', async () => {
      const alertData = {
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user'
      };

      mockReq.body = alertData;

      const mockAlert = {
        ...alertData,
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user',
        save: jest.fn().mockImplementation(function() {
          // After save, add the properties that would be added by Mongoose
          this._id = '123';
          this.status = 'ACTIVE';
          this.isDeleted = 1;
          this.createdAt = new Date();
          this.updatedAt = new Date();
          return Promise.resolve(this);
        })
      };

      Alert.mockImplementation(() => mockAlert);

      await AlertController.createAlert(mockReq, mockRes);

      expect(Alert).toHaveBeenCalledWith({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user'
      });
      expect(mockAlert.save).toHaveBeenCalled();
      expect(mockRes.status).toHaveBeenCalledWith(201);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: ALERT_MESSAGES.SUCCESS.ALERT_CREATED,
        data: expect.objectContaining({
          _id: '123',
          cryptocurrency: 'BTC',
          targetPrice: 50000,
          userId: 'test-user'
        })
      });
    });

    it('should create alert with default userId when not provided', async () => {
      const alertData = {
        cryptocurrency: 'btc',
        targetPrice: 45000
      };

      mockReq.body = alertData;

      const mockAlert = {
        ...alertData,
        cryptocurrency: 'BTC',
        targetPrice: 45000,
        userId: 'default-user',
        save: jest.fn().mockResolvedValue({
          _id: '456',
          ...alertData,
          cryptocurrency: 'BTC',
          userId: 'default-user'
        })
      };

      Alert.mockImplementation(() => mockAlert);

      await AlertController.createAlert(mockReq, mockRes);

      expect(Alert).toHaveBeenCalledWith({
        cryptocurrency: 'BTC',
        targetPrice: 45000,
        userId: 'default-user'
      });
      expect(mockRes.status).toHaveBeenCalledWith(201);
    });

    it('should return 400 for missing required fields', async () => {
      mockReq.body = { targetPrice: 50000 };

      await AlertController.createAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.VALIDATION.MISSING_REQUIRED_FIELDS
      });
    });

    it('should return 400 for invalid price (<= 0)', async () => {
      mockReq.body = {
        cryptocurrency: 'BTC',
        targetPrice: -100
      };

      await AlertController.createAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.VALIDATION.INVALID_PRICE
      });
    });

    it('should return 400 for zero price', async () => {
      mockReq.body = {
        cryptocurrency: 'BTC',
        targetPrice: 0
      };

      await AlertController.createAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      // Note: The controller checks missing fields first, so it returns missing fields error
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.VALIDATION.MISSING_REQUIRED_FIELDS
      });
    });

    it('should handle database errors', async () => {
      const alertData = {
        cryptocurrency: 'BTC',
        targetPrice: 50000
      };

      mockReq.body = alertData;

      const mockAlert = {
        ...alertData,
        save: jest.fn().mockRejectedValue(new Error('Database error'))
      };

      Alert.mockImplementation(() => mockAlert);

      await AlertController.createAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    });
  });

  describe('getAlerts', () => {
    it('should return alerts with pagination', async () => {
      const mockAlerts = [
        { _id: '1', cryptocurrency: 'BTC', targetPrice: 50000 },
        { _id: '2', cryptocurrency: 'ETH', targetPrice: 3000 }
      ];

      Alert.countDocuments.mockResolvedValue(2);
      Alert.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        skip: jest.fn().mockResolvedValue(mockAlerts)
      });

      await AlertController.getAlerts(mockReq, mockRes);

      expect(Alert.countDocuments).toHaveBeenCalledWith({ isDeleted: 1 });
      expect(Alert.find).toHaveBeenCalledWith({ isDeleted: 1 });
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: mockAlerts,
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 2,
          itemsPerPage: 10,
          hasNextPage: false,
          hasPrevPage: false,
          nextPage: null,
          prevPage: null
        }
      });
    });

    it('should filter alerts by userId and status', async () => {
      mockReq.query = { userId: 'user123', status: 'active' };

      Alert.countDocuments.mockResolvedValue(1);
      Alert.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        skip: jest.fn().mockResolvedValue([])
      });

      await AlertController.getAlerts(mockReq, mockRes);

      expect(Alert.countDocuments).toHaveBeenCalledWith({
        isDeleted: 1,
        userId: 'user123',
        status: 'ACTIVE'
      });
      expect(Alert.find).toHaveBeenCalledWith({
        isDeleted: 1,
        userId: 'user123',
        status: 'ACTIVE'
      });
    });

    it('should handle pagination parameters', async () => {
      mockReq.query = { limit: '5', page: '2' };

      Alert.countDocuments.mockResolvedValue(15);
      Alert.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        skip: jest.fn().mockResolvedValue([])
      });

      await AlertController.getAlerts(mockReq, mockRes);

      expect(Alert.find().skip).toHaveBeenCalledWith(5);
      expect(Alert.find().limit).toHaveBeenCalledWith(5);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        pagination: expect.objectContaining({
          currentPage: 2,
          totalPages: 3,
          totalItems: 15,
          itemsPerPage: 5,
          hasNextPage: true,
          hasPrevPage: true,
          nextPage: 3,
          prevPage: 1
        })
      });
    });

    it('should enforce maximum limit', async () => {
      mockReq.query = { limit: '200' };

      Alert.countDocuments.mockResolvedValue(1);
      Alert.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        skip: jest.fn().mockResolvedValue([])
      });

      await AlertController.getAlerts(mockReq, mockRes);

      expect(Alert.find().limit).toHaveBeenCalledWith(100);
    });

    it('should handle database errors', async () => {
      Alert.countDocuments.mockRejectedValue(new Error('Database error'));

      await AlertController.getAlerts(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    });
  });

  describe('deleteAlert', () => {
    it('should soft delete alert successfully', async () => {
      mockReq.params.id = '123';

      const mockAlert = {
        _id: '123',
        isDeleted: 1,
        save: jest.fn().mockResolvedValue({ _id: '123', isDeleted: 0 })
      };

      Alert.findById.mockResolvedValue(mockAlert);

      await AlertController.deleteAlert(mockReq, mockRes);

      expect(Alert.findById).toHaveBeenCalledWith('123');
      expect(mockAlert.isDeleted).toBe(0);
      expect(mockAlert.save).toHaveBeenCalled();
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: ALERT_MESSAGES.SUCCESS.ALERT_DELETED
      });
    });

    it('should return 404 for non-existent alert', async () => {
      mockReq.params.id = 'nonexistent';

      Alert.findById.mockResolvedValue(null);

      await AlertController.deleteAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(404);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.ERROR.ALERT_NOT_FOUND
      });
    });

    it('should handle database errors during find', async () => {
      mockReq.params.id = '123';

      Alert.findById.mockRejectedValue(new Error('Database error'));

      await AlertController.deleteAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    });

    it('should handle database errors during save', async () => {
      mockReq.params.id = '123';

      const mockAlert = {
        _id: '123',
        isDeleted: 1,
        save: jest.fn().mockRejectedValue(new Error('Save error'))
      };

      Alert.findById.mockResolvedValue(mockAlert);

      await AlertController.deleteAlert(mockReq, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    });
  });
});