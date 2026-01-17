const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema({
  cryptocurrency: {
    type: String,
    required: true,
    uppercase: true,
    trim: true,
    minlength: 2,
    maxlength: 10
  },
  targetPrice: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['ACTIVE', 'TRIGGERED'],
    default: 'ACTIVE'
  },
  userId: {
    type: String,
    required: true,
    default: 'default-user' // For future multi-user support
  },
  isDeleted: {
    type: Number,
    enum: [0, 1],
    default: 1 // 1 = active, 0 = soft deleted
  },
  triggeredAt: {
    type: Date,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Index for efficient queries
alertSchema.index({ status: 1, cryptocurrency: 1 });
alertSchema.index({ userId: 1 });
alertSchema.index({ isDeleted: 1 }); // For efficient soft delete queries

// Pre-save middleware to update the updatedAt field
alertSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Virtual for checking if alert should trigger
alertSchema.methods.shouldTrigger = function(currentPrice) {
  if (this.status !== 'ACTIVE') {
    return false;
  }

  // Default behavior: trigger when price goes above target (ABOVE condition)
  return currentPrice >= this.targetPrice;
};

// Method to trigger the alert
alertSchema.methods.trigger = function(currentPrice) {
  if (this.shouldTrigger(currentPrice)) {
    this.status = 'TRIGGERED';
    this.triggeredAt = new Date();
    return true;
  }
  return false;
};

module.exports = mongoose.model('Alert', alertSchema);