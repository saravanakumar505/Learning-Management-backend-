const Razorpay = require('razorpay');
const crypto = require('crypto');

const isRazorpayConfigured = Boolean(
  process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET &&
    !process.env.RAZORPAY_KEY_ID.includes('demo')
);

let razorpayInstance = null;

const getRazorpay = () => {
  if (!isRazorpayConfigured) return null;
  if (!razorpayInstance) {
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return razorpayInstance;
};

const getRazorpaySecret = () =>
  process.env.RAZORPAY_KEY_SECRET || 'rzp_test_demo_secret_key';

const getRazorpayKeyId = () =>
  process.env.RAZORPAY_KEY_ID || 'rzp_test_demo_key';

const verifyRazorpaySignature = ({ orderId, paymentId, signature }) => {
  const expected = crypto
    .createHmac('sha256', getRazorpaySecret())
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return expected === signature;
};

module.exports = {
  getRazorpay,
  isRazorpayConfigured,
  getRazorpaySecret,
  getRazorpayKeyId,
  verifyRazorpaySignature,
};

