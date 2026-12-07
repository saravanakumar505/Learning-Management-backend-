const { Server } = require('socket.io');
const { verifyAccessToken } = require('../utils/jwt');

let ioInstance = null;

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'https://learning-management-lms.netlify.app',
];

const normalizeOrigin = (value = '') =>
  value
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\/+$/, '');

const initSocket = (httpServer) => {
  const configuredOrigins = (process.env.CLIENT_URL || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set([...DEFAULT_ALLOWED_ORIGINS, ...configuredOrigins])
  );

  ioInstance = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace('Bearer ', '');
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const decoded = verifyAccessToken(token);
      socket.user = decoded;
      next();
    } catch (_err) {
      next(new Error('Invalid token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    if (socket.user?.id) {
      socket.join(`user:${socket.user.id}`);
      if (socket.user.role) {
        socket.join(`role:${socket.user.role}`);
      }
    }

    socket.on('disconnect', () => {
      // Room cleanup handled automatically by Socket.IO
    });
  });

  return ioInstance;
};

const getIO = () => ioInstance;

const emitToUser = (userId, event, payload) => {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${userId.toString()}`).emit(event, payload);
};

module.exports = { initSocket, getIO, emitToUser };

