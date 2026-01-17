const Alert = require('../models/Alert');
const ALERT_MESSAGES = require('../config/message'); // Centralized message configuration

class AlertController {
  // Create a new alert
  async createAlert(req, res) {
    try {
    const { cryptocurrency, targetPrice, userId } = req.body;

    // Validate required fields
    if (!cryptocurrency || !targetPrice) {
      return res.status(400).json({
        success: false,
        message: ALERT_MESSAGES.VALIDATION.MISSING_REQUIRED_FIELDS
      });
    }

      // Validate target price
      if (targetPrice <= 0) {
        return res.status(400).json({
          success: false,
          message: ALERT_MESSAGES.VALIDATION.INVALID_PRICE
        });
      }

      // Create the alert
      const alert = new Alert({
        cryptocurrency: cryptocurrency.toUpperCase(),
        targetPrice: parseFloat(targetPrice),
        userId: userId || 'default-user'
      });

      await alert.save();

      res.status(201).json({
        success: true,
        message: ALERT_MESSAGES.SUCCESS.ALERT_CREATED,
        data: alert
      });
    } catch (error) {
      console.error('Error creating alert:', error);
      res.status(500).json({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    }
  }

  // Get all alerts with pagination
  async getAlerts(req, res) {
    try {
      const { userId, status, limit = 10, page = 1 } = req.query;

      // Validate and sanitize pagination parameters
      const limitNum = Math.min(parseInt(limit) || 10, 100); // Max 100 items per page
      const pageNum = Math.max(parseInt(page) || 1, 1); // Min page 1
      const skip = (pageNum - 1) * limitNum;

      // Build query
      const query = { isDeleted: 1 }; // Only get active (not soft deleted) records
      if (userId) query.userId = userId;
      if (status) query.status = status.toUpperCase();

      // Get total count for pagination metadata
      const totalCount = await Alert.countDocuments(query);

      // Get paginated results
      const alerts = await Alert.find(query)
        .sort({ createdAt: -1 })
        .limit(limitNum)
        .skip(skip);

      // Calculate pagination metadata
      const totalPages = Math.ceil(totalCount / limitNum);
      const hasNextPage = pageNum < totalPages;
      const hasPrevPage = pageNum > 1;

      res.status(200).json({
        success: true,
        data: alerts,
        pagination: {
          currentPage: pageNum,
          totalPages: totalPages,
          totalItems: totalCount,
          itemsPerPage: limitNum,
          hasNextPage: hasNextPage,
          hasPrevPage: hasPrevPage,
          nextPage: hasNextPage ? pageNum + 1 : null,
          prevPage: hasPrevPage ? pageNum - 1 : null
        }
      });
    } catch (error) {
      console.error('Error fetching alerts:', error);
      res.status(500).json({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    }
  }


  // Soft delete alert (set isDeleted = 0)
  async deleteAlert(req, res) {
    try {
      const { id } = req.params;

      const alert = await Alert.findById(id);

      if (!alert) {
        return res.status(404).json({
          success: false,
          message: ALERT_MESSAGES.ERROR.ALERT_NOT_FOUND
        });
      }

      // Soft delete by setting isDeleted to 0
      alert.isDeleted = 0;
      await alert.save();

      res.status(200).json({
        success: true,
        message: ALERT_MESSAGES.SUCCESS.ALERT_DELETED
      });
    } catch (error) {
      console.error('Error deleting alert:', error);
      res.status(500).json({
        success: false,
        message: ALERT_MESSAGES.ERROR.INTERNAL_SERVER_ERROR
      });
    }
  }


}

module.exports = new AlertController();