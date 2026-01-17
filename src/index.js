const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/database');
const alertRoutes = require('./routes/alerts');
const priceMonitor = require('./services/priceMonitor');
const ALERT_MESSAGES = require('./config/message'); // Centralized message configuration

const app = express();
const PORT = process.env.PORT || 3000;

// Connect to database
connectDB();

// Middleware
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

// Serve static files from public directory
app.use(express.static('public')); // Restart test 2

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

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    message: 'Something went wrong!'
  });
});

// Start the server
const server = app.listen(PORT, () => {
  console.log(`Crypto Sentinel server is running on port ${PORT}`);

  // Start price monitoring
  priceMonitor.startMonitoring(); // Check every 30 seconds as per requirements

  console.log('Price monitoring started');
});

// Handle server startup errors
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(` Port ${PORT} is already in use. Please:`);
    console.error(`1. Stop other applications using port ${PORT}`);
    console.error(`2. Or set a different PORT in environment variables`);
    console.error(`3. Or run: PORT=3001 npm start`);
    process.exit(1);
  } else {
    console.error('Server error:', error.message);
    process.exit(1);
  }
});

// Graceful shutdown
const gracefulShutdown = (signal) => {
  console.log(`Shutting down Crypto Sentinel (${signal})...`);

  // Immediately stop monitoring
  priceMonitor.stopMonitoring();

  // For nodemon restarts, exit immediately without waiting for server close
  if (signal === 'SIGUSR2') {
    console.log('Nodemon restart - exiting immediately');
    process.exit(0);
  }

  // For other signals, wait for server to close gracefully
  server.close((err) => {
    if (err) {
      console.error('Error during server shutdown:', err);
      process.exit(1);
    }
    console.log('Server closed successfully');
    process.exit(0);
  });

  // Force close server after 5 seconds for non-nodemon signals
  setTimeout(() => {
    console.error('Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 5000);
};

// Handle different shutdown signals
process.on('SIGINT', () => gracefulShutdown('SIGINT'));  // Ctrl+C
process.on('SIGTERM', () => gracefulShutdown('SIGTERM')); // Docker stop, etc.
process.on('SIGUSR2', () => gracefulShutdown('SIGUSR2')); // Nodemon restart

module.exports = app;