import mongoose from 'mongoose';
import { env } from './env.js';

let connecting = null;

export async function connectDb(uri = env.mongoUri) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connecting) return connecting;

  mongoose.set('strictQuery', true);

  connecting = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000,
      maxPoolSize: 20,
    })
    .then((m) => {
      console.log(`[db] Connected to MongoDB (${m.connection.name})`);
      return m.connection;
    })
    .catch((err) => {
      connecting = null;
      const friendly = new Error(
        [
          '',
          '  Could not connect to MongoDB.',
          `  MONGO_URI: ${uri.replace(/(mongodb(?:\+srv)?:\/\/[^:]+:)[^@]+@/, '$1****@')}`,
          `  Reason: ${err.message}`,
          '',
          '  How to fix it:',
          '    - Make sure MongoDB is running (Windows: check the "MongoDB" service,',
          '      Mac: "brew services start mongodb-community", Linux: "sudo systemctl start mongod").',
          '    - Or use a free MongoDB Atlas cluster and paste its connection string into MONGO_URI.',
          '',
        ].join('\n'),
      );
      friendly.isConfigError = true;
      friendly.cause = err;
      throw friendly;
    });

  return connecting;
}

export async function disconnectDb() {
  connecting = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function dbState() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
}
