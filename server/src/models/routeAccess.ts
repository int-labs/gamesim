import mongoose, { Document, Model, Schema, Types } from "mongoose";

export interface RouteAccessDocument extends Document {
  app_id: "journal";
  user_id: Types.ObjectId;
  access_routes: { role_name: "admin" | "operator"; routes: string[] };
}

const RouteAccessSchema = new Schema<RouteAccessDocument>(
  {
    app_id: { type: String, enum: ["journal"], required: true, default: "journal" },
    user_id: { type: Schema.Types.ObjectId, required: true },
    access_routes: {
      role_name: { type: String, enum: ["admin", "operator"], required: true },
      routes: { type: [String], required: true, default: [] },
    },
  },
  { timestamps: true }
);

RouteAccessSchema.index({ app_id: 1, user_id: 1 }, { unique: true });

export default (mongoose.models.RouteAccessConfig as Model<RouteAccessDocument> | undefined) ||
  mongoose.model<RouteAccessDocument>("RouteAccessConfig", RouteAccessSchema);
