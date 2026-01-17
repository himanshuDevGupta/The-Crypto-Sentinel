# The Crypto Sentinel

A scalable Node.js service that monitors cryptocurrency prices and triggers alerts for users. Built with Express.js, MongoDB, and real-time price monitoring using the CoinGecko API.

## Features

- **RESTful API** for managing cryptocurrency price alerts
- **Real-time price monitoring** with CoinGecko API integration
- **Alert triggering system** with status management (ACTIVE/TRIGGERED)
- **Rate limiting** and security best practices
- **Comprehensive test coverage** with unit and integration tests
- **Docker containerization** for easy deployment
- **MongoDB** for data persistence

## Tech Stack

- **Backend**: Node.js, Express.js
- **Database**: MongoDB with Mongoose ODM
- **Price API**: CoinGecko API
- **Testing**: Jest, Supertest
- **Containerization**: Docker, Docker Compose
- **Security**: Helmet, CORS, Rate Limiting

## API Endpoints

### Create Alert
```http
POST /api/alerts
```

**Request Body:**
```json
{
  "cryptocurrency": "BTC",
  "targetPrice": 50000,
  "userId": "optional-user-id"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Alert created successfully",
  "data": {
    "_id": "...",
    "cryptocurrency": "BTC",
    "targetPrice": 50000,
    "status": "ACTIVE",
    "userId": "optional-user-id",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

### Get All Alerts
```http
GET /api/alerts
```

**Query Parameters:**
- `userId` (optional): Filter by user ID
- `status` (optional): Filter by status (ACTIVE/TRIGGERED)
 

### Delete Alert
```http
DELETE /api/alerts/:id
```
 

Resets a TRIGGERED alert back to ACTIVE status.

### Get Current Price
```http
GET /api/alerts/prices/:symbol
```

**Parameters:**
- `symbol`: Cryptocurrency symbol (e.g., BTC, ETH)
- `useCache` (optional): Set to `false` to force fresh API call

**Response:**
```json
{
  "success": true,
  "data": {
    "symbol": "BTC",
    "price": 45123.45,
    "currency": "USD",
    "timestamp": "2026-01-17T12:00:00.000Z",
    "cached": true
  }
}
```

### Get Multiple Prices (Batch)
```http
POST /api/alerts/prices/batch
```

**Request Body:**
```json
{
  "symbols": ["BTC", "ETH", "ADA"]
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "prices": {
      "BTC": {
        "price": 45123.45,
        "currency": "USD",
        "timestamp": "2026-01-17T12:00:00.000Z"
      },
      "ETH": {
        "price": 2456.78,
        "currency": "USD",
        "timestamp": "2026-01-17T12:00:00.000Z"
      }
    },
    "timestamp": "2026-01-17T12:00:00.000Z"
  }
}
```

### Get Supported Cryptocurrencies
```http
GET /api/alerts/prices/supported
```

Returns a list of all supported cryptocurrency symbols.

### Health Check
```http
GET /health
```

## Supported Cryptocurrencies

The service supports major cryptocurrencies including:
- BTC (Bitcoin)
- ETH (Ethereum)
- BNB (Binance Coin)
- ADA (Cardano)
- SOL (Solana)
- And many more...

## Alert Status Management

- **ACTIVE**: Alert is monitoring and will trigger when conditions are met
- **TRIGGERED**: Alert has been triggered and won't fire again until reset

## Installation & Setup

### Prerequisites

- Node.js 18+
- MongoDB (local or cloud instance)
- npm or yarn

### Local Development

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd the-crypto-sentinel
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Set up environment variables:**
   Create a `.env` file in the root directory:
   ```env
   MONGODB_URI=mongodb://localhost:27017/crypto-sentinel
   PORT=3000
   NODE_ENV=development
   ```

   **Getting a CoinGecko Public Demo API Key:**
   1. Visit [CoinGecko API](https://www.coingecko.com/en/api)
   2. Sign up for a free account
   3. Generate a **Demo API Key** from your dashboard (not production key)
   4. Add the key to your `.env` file as `COINGECKO_API_KEY`

   **Note:** Use the **public demo API key** (not private production key). This provides higher rate limits (25 calls/minute) while remaining free. Production keys require paid plans.

4. **Start MongoDB:**
   Make sure MongoDB is running locally, or use a cloud instance like MongoDB Atlas.

5. **Run the application:**
   ```bash
   # For development (with auto-restart)
   npm start
   # or
   npm run dev

   # For production
   npm run prod
   ```

6. **Run tests:**
   ```bash
   npm test
   ```

### Docker Setup

1. **Build and run with Docker Compose:**
   ```bash
   docker-compose up --build
   ```

2. **Access the application:**
   - API: http://localhost:3000
   - Health check: http://localhost:3000/health

## Testing

The project includes comprehensive test coverage:

### Unit Tests
- Alert model validation and business logic
- Price monitor service functionality
- API response handling

### Integration Tests
- Complete API endpoint testing
- Database operations
- Error handling scenarios

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

```

## Price Monitoring

The service automatically monitors cryptocurrency prices **every 30 seconds** using the CoinGecko API, as specified in the requirements.

**Rate Limiting & API Constraints:**
- **Monitoring Interval:** 30 seconds (fixed as per requirements)
- **Rate Limits Respected:**
  - With API Key: Up to 25 requests/minute (conservative)
  - Without API Key: 8 requests/minute (free tier limit)
- **Cache Expiry:** 15 seconds (ensures fresh data)
- **Smart Grouping:** Alerts grouped by cryptocurrency to minimize API calls

**Features:**
- ✅ **Automatic rate limiting** to prevent API violations
- ✅ **Intelligent caching** to reduce redundant API calls
- ✅ **Fallback protection** when rate limits are reached
- ✅ **Real-time logging** of triggered alerts
- ✅ **Health monitoring** with detailed status information
