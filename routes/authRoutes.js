const express = require('express');
const router = express.Router();
const User = require('../models/User');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');

const PHONE_EMAIL_API_KEY = process.env.PHONE_EMAIL_API_KEY;
const JWT_SECRET = process.env.JWT_SECRET;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const client = new OAuth2Client(GOOGLE_CLIENT_ID);

// Helper function to generate JWT token
const generateToken = (id) => {
  return jwt.sign({ id }, JWT_SECRET, { expiresIn: '1h' });
};

// --- OTP-BASED AUTHENTICATION ---
router.post('/send-otp', async (req, res) => {
  const { mobileNumber } = req.body;
  try {
    let user = await User.findOne({ mobileNumber });
    if (!user) {
      user = new User({ mobileNumber });
      await user.save();
    }
    
    const response = await axios.post('https://api.phone.email/v1/otp/send', {
      phone: mobileNumber
    }, {
      headers: { 'x-api-key': PHONE_EMAIL_API_KEY }
    });
    res.json({ status: 'OTP sent', session: response.data.session });
  } catch (error) {
    res.status(500).json({ msg: 'Server Error' });
  }
});

router.post('/verify-otp', async (req, res) => {
  const { session, code, mobileNumber } = req.body;
  try {
    const response = await axios.post('https://api.phone.email/v1/otp/verify', {
      session, code
    }, {
      headers: { 'x-api-key': PHONE_EMAIL_API_KEY }
    });
    
    if (response.data.verified) {
      const user = await User.findOne({ mobileNumber });
      const token = generateToken(user._id);
      res.json({ status: 'OTP verified', token });
    } else {
      res.status(400).json({ msg: 'Invalid OTP' });
    }
  } catch (error) {
    res.status(500).json({ msg: 'Server Error' });
  }
});

// --- EMAIL/PASSWORD AUTHENTICATION ---
router.post('/register-email', async (req, res) => {
  const { name, email, password } = req.body;
  try {
    let user = await User.findOne({ email });
    if (user) {
      return res.status(400).json({ msg: 'User already exists' });
    }
    user = new User({ name, email, password });
    await user.save();
    const token = generateToken(user._id);
    res.status(201).json({ token });
  } catch (err) {
    res.status(500).json({ msg: 'Server Error' });
  }
});

router.post('/login-email', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ email });
    if (user && (await user.matchPassword(password))) {
      const token = generateToken(user._id);
      res.json({ token });
    } else {
      res.status(401).json({ msg: 'Invalid credentials' });
    }
  } catch (err) {
    res.status(500).json({ msg: 'Server Error' });
  }
});

// --- GOOGLE AUTHENTICATION ---
router.post('/login-google', async (req, res) => {
  const { token } = req.body;
  try {
    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: GOOGLE_CLIENT_ID,
    });
    const { sub, email, name } = ticket.getPayload();
    let user = await User.findOne({ googleId: sub });
    if (!user) {
      user = await User.findOne({ email });
      if (user) {
        // Link Google ID to existing email account
        user.googleId = sub;
        await user.save();
      } else {
        // Create new user
        user = new User({ googleId: sub, email, name });
        await user.save();
      }
    }
    const authToken = generateToken(user._id);
    res.json({ token: authToken });
  } catch (err) {
    res.status(500).json({ msg: 'Server Error' });
  }
});

module.exports = router;