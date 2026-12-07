const jwt = require('jsonwebtoken');

const getAccessSecret = () =>
  process.env.JWT_ACCESS_SECRET || 'dev_learnforge_access_secret_change_in_prod';

const getRefreshSecret = () =>
  process.env.JWT_REFRESH_SECRET || 'dev_learnforge_refresh_secret_change_in_prod';

const generateAccessToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, email: user.email },
    getAccessSecret(),
    { expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m' }
  );
};

const generateRefreshToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    getRefreshSecret(),
    { expiresIn: process.env.JWT_REFRESH_EXPIRES || '7d' }
  );
};

const verifyAccessToken = (token) => jwt.verify(token, getAccessSecret());
const verifyRefreshToken = (token) => jwt.verify(token, getRefreshSecret());

const getRefreshCookieOptions = (req) => {
  const isHttps =
    Boolean(req?.secure) || req?.headers?.['x-forwarded-proto'] === 'https';
  const useSecureCrossSite =
    process.env.NODE_ENV === 'production' && (req ? isHttps : true);
  return {
    httpOnly: true,
    secure: useSecureCrossSite,
    sameSite: useSecureCrossSite ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  getRefreshCookieOptions,
};

