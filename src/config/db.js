const dns = require('dns');
const mongoose = require('mongoose');

let memoryServer = null;

const connectWithAtlasDnsFallback = async (uri, options) => {
  try {
    return await mongoose.connect(uri, options);
  } catch (err) {
    const isSrvDnsError =
      uri.startsWith('mongodb+srv://') &&
      (err?.syscall === 'querySrv' ||
        err?.syscall === 'queryTxt' ||
        err?.code === 'ECONNREFUSED' ||
        err?.code === 'ETIMEOUT');

    if (!isSrvDnsError) {
      throw err;
    }

    console.warn(
      '[DB] SRV DNS lookup failed with system resolver; retrying with public DNS (8.8.8.8, 1.1.1.1)...'
    );
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    return mongoose.connect(uri, options);
  }
};

const connectDB = async () => {
  const useMemory = process.env.USE_MEMORY_DB === 'true';
  let uri = process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '';

  if (useMemory) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri();
    console.log('[DB] Using in-memory MongoDB server for local development/testing');
  } else if (!uri) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('MONGODB_URI is required when NODE_ENV is production and USE_MEMORY_DB is false.');
    }
    uri = 'mongodb://127.0.0.1:27017/learnforge_lms';
  }

  mongoose.set('strictQuery', true);
  const conn = await connectWithAtlasDnsFallback(uri, {
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 45000,
  });
  console.log(`[DB] MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
};

const disconnectDB = async () => {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
};

module.exports = { connectDB, disconnectDB };

