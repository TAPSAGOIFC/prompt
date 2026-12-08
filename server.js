require('dotenv').config();
const express = require('express');
const axios = require('axios');
const path = require('path');
const app = express();
app.use(express.json());
app.use(express.static(__dirname));
const CONSUMER_KEY = process.env.CONSUMER_KEY;
const CONSUMER_SECRET = process.env.CONSUMER_SECRET;
const SHORTCODE = "8823923";
const TILL = "6281852";
const PASSKEY = process.env.PASSKEY;
const CALLBACK_URL = process.env.CALLBACK_URL;

const payments = {};

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

async function getToken() {
  const auth = Buffer.from(`${CONSUMER_KEY}:${CONSUMER_SECRET}`).toString('base64');
  const res = await axios.get('https://api.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials', {
    headers: { Authorization: `Basic ${auth}` }
  });
  return res.data.access_token;
}

app.post('/pay', async (req, res) => {
  try {
    const { phone, amount } = req.body;
    const token = await getToken();
    const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
    const password = Buffer.from(`${SHORTCODE}${PASSKEY}${timestamp}`).toString('base64');
    const resp = await axios.post('https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest', {
      BusinessShortCode: SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: "CustomerBuyGoodsOnline",
      Amount: amount,
      PartyA: phone,
      PartyB: TILL,
      PhoneNumber: phone,
      CallBackURL: CALLBACK_URL,
      AccountReference: TILL,
      TransactionDesc: "Payment to Kiplagat Godwin"
    }, { headers: { Authorization: `Bearer ${token}` } });
    payments[resp.data.CheckoutRequestID] = { status: 'PENDING', amount };
    res.json(resp.data);
  } catch (e) {
    console.log(e.response?.data || e.message);
    res.status(500).json({ error: e.response?.data?.errorMessage || 'Failed' });
  }
});

app.post('/callback', (req, res) => {
  console.log('CALLBACK:', JSON.stringify(req.body, null, 2));
  try {
    const cb = req.body.Body.stkCallback;
    const id = cb.CheckoutRequestID;
    if (cb.ResultCode === 0) {
      payments[id] = { status: 'PAID', amount: cb.CallbackMetadata?.Item?.find(i => i.Name === 'Amount')?.Value };
      console.log('PAID SUCCESS');
    } else {
      payments[id] = { status: 'CANCELLED', amount: 0 };
      console.log('CANCELLED:', cb.ResultDesc);
    }
  } catch (e) { console.log('Callback parse error', e.message); }
  res.json({ ResultCode: 0, ResultDesc: "OK" });
});

app.get('/status/:id', (req, res) => {
  res.json(payments[req.params.id] || { status: 'PENDING' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server running on ' + PORT));