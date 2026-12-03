import "dotenv/config";
import jwt from "jsonwebtoken";
import { isObjectIdOrHexString } from "mongoose";

const JWT_SECRET = process.env.JWT_SECRET as string;
const userId = process.env.ADMIN_USER_ID;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not set in your environment.");
}

if (!isObjectIdOrHexString(userId)) {
  throw new Error("Set ADMIN_USER_ID to the ID of an existing Gamesim admin.");
}

const token = jwt.sign(
  { role: "admin", userId },
  JWT_SECRET,
  { expiresIn: "30d" }
);

console.log(token);
