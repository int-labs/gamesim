import { Request, Response } from "express";
import Product from "../models/products";
import { ROLES } from "../constants/roles";
import type { AuthenticatedRequest } from "../middleware/authentication";

// GET /products?simulationTypeId=&segmentId=
export const getProductsBySimulationType = async (req: Request, res: Response): Promise<void> => {
  try {
    const { simulationTypeId, segmentId } = req.query;

    if (!simulationTypeId) {
      res.status(400).json({ message: "simulationTypeId is required." });
      return;
    }

    const filter: Record<string, any> = { simulationTypeId };
    if (segmentId) filter.segmentId = segmentId;

    const products = await Product.find(filter).sort({ order: 1 });
    res.status(200).json(products);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch products." });
  }
};

// GET /products/:id
export const getProductById = async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      res.status(404).json({ message: "Product not found." });
      return;
    }
    res.status(200).json(product);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch product." });
  }
};

// POST /products
export const createProduct = async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.create(req.body);
    res.status(201).json(product);
  } catch (err: any) {
    if (err.code === 11000) {
      res.status(409).json({ message: "A product with this name already exists in this simulation type and segment." });
      return;
    }
    res.status(500).json({ message: err?.message ?? "Failed to create product." });
  }
};

// PATCH /products/:id
export const updateProduct = async (req: Request, res: Response): Promise<void> => {
  try {
    let updates = req.body;
    if ((req as AuthenticatedRequest).user?.role === ROLES.OPERATOR) {
      // Operators can rename products. Their definitions remain admin-only.
      if (!updates || Object.keys(updates).some((key) => key !== "productName")) {
        res.status(403).json({ message: "Operators can only change the product name." });
        return;
      }
      if (typeof updates.productName !== "string" || !updates.productName.trim()) {
        res.status(400).json({ message: "A product name is required." });
        return;
      }
      updates = { productName: updates.productName.trim() };
    }
    const product = await Product.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    );
    if (!product) {
      res.status(404).json({ message: "Product not found." });
      return;
    }
    res.status(200).json(product);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to update product." });
  }
};

// DELETE /products/:id
export const deleteProduct = async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      res.status(404).json({ message: "Product not found." });
      return;
    }
    res.status(200).json({ message: "Product deleted." });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to delete product." });
  }
};


// POST /products/:id/fields
export const createProductField = async (req: Request, res: Response): Promise<void> => {
  try {
    const { key, label, type, order, required, minValue, maxValue, direction, tightening, coefficients, options, unitCost } = req.body;

    if (!key || !label || !type) {
      res.status(400).json({ message: "key, label, and type are required." });
      return;
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      {
        $push: {
          fields: { key, label, type, order, required, minValue, maxValue, direction, tightening, coefficients, options, unitCost: unitCost ?? null }
        }
      },
      { new: true, runValidators: true }
    );

    if (!product) {
      res.status(404).json({ message: "Product not found." });
      return;
    }

    res.status(201).json(product);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to create product field." });
  }
};

// GET /products/:id/fields
export const getProductFields = async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.findById(req.params.id);

    if (!product) {
      res.status(404).json({ message: "Product not found." });
      return;
    }

    res.status(200).json(product.fields);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch product fields." });
  }
};

// PATCH /products/:id/fields/:fieldId
export const updateProductField = async (req: Request, res: Response): Promise<void> => {
  try {
    /**
     * PATCH means PARTIAL — build `$set` from what was actually sent.
     *
     * This used to `$set` all eleven properties unconditionally. Mongoose
     * strips `undefined` from an update, so most absent fields survived by
     * luck — but `unitCost` was written as `unitCost ?? null`, which turns
     * "not sent" into an explicit null and defeats that stripping.
     *
     * The result: any edit that didn't restate the unit cost SILENTLY ERASED
     * it. The console's own field editor omits empty values, so renaming a
     * money field was enough to strip the per-unit cost the financial model
     * prices COGS from — and nothing surfaced it, because the next round close
     * simply computed a cost of zero.
     */
    const patch: Record<string, unknown> = {};
    const allowed = [
      "label",
      "type",
      "order",
      "required",
      "minValue",
      "maxValue",
      "direction",
      "tightening",
      "coefficients",
      "options",
      "unitCost",
    ] as const;

    for (const key of allowed) {
      // `null` is a meaningful value here (it clears a unit cost), so only
      // genuinely absent keys are skipped.
      if (key in req.body) patch[`fields.$.${key}`] = req.body[key];
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ message: "Nothing to update." });
      return;
    }

    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, "fields._id": req.params.fieldId },
      { $set: patch },
      { new: true, runValidators: true }
    );

    if (!product) {
      res.status(404).json({ message: "Product or field not found." });
      return;
    }

    res.status(200).json(product);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to update product field." });
  }
};

// DELETE /products/:id/fields/:fieldId
export const deleteProductField = async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { $pull: { fields: { _id: req.params.fieldId } } },
      { new: true }
    );

    if (!product) {
      res.status(404).json({ message: "Product not found." });
      return;
    }

    res.status(200).json(product);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to delete product field." });
  }
};
