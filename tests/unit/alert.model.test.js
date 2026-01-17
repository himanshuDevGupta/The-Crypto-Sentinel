const Alert = require('../../src/models/Alert');

describe('Alert Model', () => {
  describe('Schema Validation', () => {
    it('should create a valid alert', async () => {
      const alertData = {
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        userId: 'test-user'
      };

      const alert = new Alert(alertData);
      const savedAlert = await alert.save();

      expect(savedAlert.cryptocurrency).toBe('BTC');
      expect(savedAlert.targetPrice).toBe(50000);
      expect(savedAlert.userId).toBe('test-user');
      expect(savedAlert.status).toBe('ACTIVE');
      expect(savedAlert.isDeleted).toBe(1);
      expect(savedAlert._id).toBeDefined();
      expect(savedAlert.createdAt).toBeDefined();
      expect(savedAlert.updatedAt).toBeDefined();
    });

    it('should fail validation for missing required fields', async () => {
      const alert = new Alert({});

      await expect(alert.save()).rejects.toThrow();
    });

    it('should fail validation for invalid target price', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: -100
      });

      await expect(alert.save()).rejects.toThrow();
    });

    it('should convert cryptocurrency to uppercase', async () => {
      const alert = new Alert({
        cryptocurrency: 'btc',
        targetPrice: 50000
      });

      const savedAlert = await alert.save();
      expect(savedAlert.cryptocurrency).toBe('BTC');
    });

    it('should set default userId', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000
      });

      const savedAlert = await alert.save();
      expect(savedAlert.userId).toBe('default-user');
    });
  });

  describe('shouldTrigger Method', () => {
    it('should return false for TRIGGERED alerts', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'TRIGGERED'
      });

      const shouldTrigger = alert.shouldTrigger(60000);
      expect(shouldTrigger).toBe(false);
    });

    it('should return true when current price >= target price for ACTIVE alerts', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'ACTIVE'
      });

      const shouldTrigger = alert.shouldTrigger(60000);
      expect(shouldTrigger).toBe(true);
    });

    it('should return true when current price equals target price', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'ACTIVE'
      });

      const shouldTrigger = alert.shouldTrigger(50000);
      expect(shouldTrigger).toBe(true);
    });

    it('should return false when current price < target price', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'ACTIVE'
      });

      const shouldTrigger = alert.shouldTrigger(40000);
      expect(shouldTrigger).toBe(false);
    });
  });

  describe('trigger Method', () => {
    it('should trigger alert and update status when shouldTrigger returns true', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'ACTIVE'
      });

      const wasTriggered = alert.trigger(60000);

      expect(wasTriggered).toBe(true);
      expect(alert.status).toBe('TRIGGERED');
      expect(alert.triggeredAt).toBeDefined();
      expect(alert.triggeredAt).toBeInstanceOf(Date);
    });

    it('should not trigger alert when shouldTrigger returns false', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'TRIGGERED'
      });

      const wasTriggered = alert.trigger(60000);

      expect(wasTriggered).toBe(false);
      expect(alert.status).toBe('TRIGGERED');
      expect(alert.triggeredAt).toBeNull();
    });

    it('should not trigger when price is below target', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000,
        status: 'ACTIVE'
      });

      const wasTriggered = alert.trigger(40000);

      expect(wasTriggered).toBe(false);
      expect(alert.status).toBe('ACTIVE');
      expect(alert.triggeredAt).toBeNull();
    });
  });

  describe('Pre-save Middleware', () => {
    it('should update updatedAt field on save', async () => {
      const alert = new Alert({
        cryptocurrency: 'BTC',
        targetPrice: 50000
      });

      const initialUpdatedAt = alert.updatedAt;
      await new Promise(resolve => setTimeout(resolve, 10)); // Small delay

      await alert.save();
      expect(alert.updatedAt.getTime()).toBeGreaterThan(initialUpdatedAt.getTime());
    });
  });

  describe('Indexes', () => {
    it('should have proper indexes defined', async () => {
      const indexes = Alert.schema.indexes();

      // Check for status and cryptocurrency index
      const statusCryptoIndex = indexes.find(index =>
        index[0].hasOwnProperty('status') && index[0].hasOwnProperty('cryptocurrency')
      );
      expect(statusCryptoIndex).toBeDefined();
      expect(statusCryptoIndex[1]).toEqual({ background: true });

      // Check for userId index
      const userIdIndex = indexes.find(index =>
        index[0].hasOwnProperty('userId')
      );
      expect(userIdIndex).toBeDefined();

      // Check for isDeleted index
      const isDeletedIndex = indexes.find(index =>
        index[0].hasOwnProperty('isDeleted')
      );
      expect(isDeletedIndex).toBeDefined();
    });
  });
});