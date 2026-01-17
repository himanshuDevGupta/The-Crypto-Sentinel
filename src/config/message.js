// Centralized message configuration for consistent API responses

const ALERT_MESSAGES = {
  // Validation Messages
  VALIDATION: {
    MISSING_REQUIRED_FIELDS: 'Missing required fields: cryptocurrency, targetPrice',
    INVALID_PRICE: 'Target price must be greater than 0'
  },

  // Success Messages
  SUCCESS: {
    ALERT_CREATED: 'Alert created successfully',
    ALERT_DELETED: 'Alert deleted successfully'
  },

  // Error Messages
  ERROR: {
    ALERT_NOT_FOUND: 'Alert not found',
    INTERNAL_SERVER_ERROR: 'Internal server error',
    TOO_MANY_REQUESTS: 'Too many requests from this IP, please try again later.'
  }
};

module.exports = ALERT_MESSAGES;