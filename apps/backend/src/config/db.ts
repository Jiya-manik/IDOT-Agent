import dns from 'node:dns';
import mongoose, { type ConnectOptions } from 'mongoose';

let isConnecting = false;

export async function connectDatabase(uri: string): Promise<boolean> {
  if (!uri || uri.includes('<username>')) {
    console.warn('[DB] MONGODB_URI is not configured. Running in degraded mode until configured.');
    return false;
  }
  if (mongoose.connection.readyState === 1) {
    return true;
  }
  if (isConnecting) {
    return false;
  }

  isConnecting = true;
  try {
    mongoose.set('strictQuery', true);
    const baseOptions: ConnectOptions = {
      serverSelectionTimeoutMS: 8000,
      autoIndex: true,
    };
    try {
      await mongoose.connect(uri, baseOptions);
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      // On Windows, Node's c-ares resolver can default to 127.0.0.1 and refuse SRV lookups
      // for mongodb+srv:// Atlas URIs. Retry once with public DNS resolvers when that happens.
      if (uri.startsWith('mongodb+srv://') && /querySrv\s+(ECONNREFUSED|ENOTFOUND|ETIMEOUT)/i.test(msg)) {
        console.warn('[DB] Local DNS refused mongodb+srv SRV lookup; retrying via fallback public DNS (8.8.8.8, 1.1.1.1).');
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        const retryOptions: ConnectOptions = {
          serverSelectionTimeoutMS: 10000,
          autoIndex: true,
        };
        await mongoose.connect(uri, retryOptions);
      } else {
        throw firstErr;
      }
    }
    console.log(`[DB] Connected to MongoDB: ${mongoose.connection.name}`);
    return true;
  } catch (err) {
    console.error('[DB] Failed to connect to MongoDB:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    isConnecting = false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
