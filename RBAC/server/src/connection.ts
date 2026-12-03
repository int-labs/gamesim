import mongoose, { Connection } from "mongoose";

let connection: Connection | undefined;

// The database holding routeAccessConfig; read lazily so dotenv has loaded first.
export function getAccessConnection(): Connection {
  if (connection) return connection;
  const uri = process.env.ACCESS_MONGO_URI;
  if (!uri || !uri.trim()) {
    throw new Error("ACCESS_MONGO_URI is not set.");
  }
  connection = mongoose.createConnection(uri, { serverSelectionTimeoutMS: 8000 });
  return connection;
}
