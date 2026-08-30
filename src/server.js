const express = require('express');

const app = express();
const port = process.env.PORT || 4000;

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({
    service: 'teamomf-orders-service',
    status: 'healthy',
    timestamp: new Date().toISOString()
  });
});

app.get('/orders', (req, res) => {
  res.json({
    service: 'orders',
    message: 'Orders API is running'
  });
});

app.listen(port, () => {
  console.log(`Orders service running on port ${port}`);
});
