import { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../models/products";
import Projection from "../models/projections";
import Decision from "../models/decisions";
import { ROLES } from "../constants/roles";
import type { AuthenticatedRequest } from "../middleware/authentication";
import BaseData from "../models/baseData";
import Round from "../models/rounds";
import { calcFinancials, readCostTreatment, teamGlobalInputCosts, toProjectionMetrics, ProductField, BaseVariables, DecisionGlobalInputEntry } from "../sim/calcFinancials";

// GET /projections?simulationId=&teamId=&roundNumber=
export const getProjectionsByTeam = async (req: Request, res: Response): Promise<void> => {
  try {
    const { simulationId, roundNumber } = req.query;
    const caller = (req as any).user ?? {};

    if (!simulationId) {
      res.status(400).json({ message: "simulationId is required." });
      return;
    }

    /**
     * ── A TEAM MAY ONLY EVER READ ITSELF ────────────────────────────────
     * This route took `teamId` straight from the query with no role check,
     * so any team token could read any other team's P&L, cash and cost
     * breakdown — mid-round, while they were still competing. Scoping to the
     * token closes that; a team asking for someone else now silently gets its
     * own row rather than an error, because the request is not one a correct
     * client can make.
     */
    const isTeam = caller.role === ROLES.TEAM;
    const teamId = isTeam ? caller.teamId : req.query.teamId;

    // Staff may omit teamId entirely to read the whole cohort — that is what
    // the debrief's charts are built from. A team may not.
    if (!teamId && isTeam) {
      res.status(403).json({ message: "This token can only read its own projections." });
      return;
    }

    const filter: Record<string, any> = { simulationId };
    if (teamId) filter.teamId = teamId;
    if (roundNumber !== undefined) filter.roundNumber = Number(roundNumber);

    const projections = await Projection.find(filter).sort({ roundNumber: 1 });
    res.status(200).json(projections);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch projections." });
  }
};

// GET /projections/:id
export const getProjectionById = async (req: Request, res: Response): Promise<void> => {
  try {
    const projection = await Projection.findById(req.params.id);
    const caller = (req as AuthenticatedRequest).user;
    if (!projection || (caller?.role === ROLES.TEAM && String(projection.teamId) !== caller.teamId)) {
      res.status(404).json({ message: "Projection not found." });
      return;
    }
    res.status(200).json(projection);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch projection." });
  }
};

// DELETE /projections/:id
export const deleteProjection = async (req: Request, res: Response): Promise<void> => {
  try {
    const projection = await Projection.findByIdAndDelete(req.params.id);
    if (!projection) {
      res.status(404).json({ message: "Projection not found." });
      return;
    }
    res.status(200).json({ message: "Projection deleted." });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to delete projection." });
  }
};

// DELETE /projections?simulationId=&roundNumber= — part of a round RESET.
export const deleteProjectionsByRound = async (req: Request, res: Response): Promise<void> => {
  try {
    const { simulationId, roundNumber } = req.query;
    if (!simulationId || roundNumber === undefined) {
      res.status(400).json({ message: "simulationId and roundNumber are required." });
      return;
    }
    const result = await Projection.deleteMany({
      simulationId,
      roundNumber: Number(roundNumber),
    });
    res.status(200).json({
      message: "Projections deleted.",
      deletedCount: result.deletedCount ?? 0,
    });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to delete projections." });
  }
};

export const recalcProjections = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      simulationId,
      simulationTypeId,
      teamId,
      roundNumber,
      productId,
      focusedProductId,
      fields,
      globalInputs = [],
    } = req.body;

    if (!simulationId || !simulationTypeId || !teamId || roundNumber === undefined) {
      res.status(400).json({ message: "simulationId, simulationTypeId, teamId, and roundNumber are required." });
      return;
    }

    // A Completed round is READ-ONLY. This route WRITES (it upserts
    // Projections), so it must not run against a scored round.
    const round = await Round.findOne({ simulationId, roundNumber });
    if (round?.status === "Completed") {
      res.status(409).json({
        message:
          "Round " +
          roundNumber +
          " has already been scored. Recalculating would overwrite its official " +
          "results with a what-if projection.",
      });
      return;
    }

    const baseData = await BaseData.findOne({ simulationTypeId });
    if (!baseData) {
      res.status(404).json({ message: "Base data not found for this simulation type." });
      return;
    }

    const yearKey = String(roundNumber);

    // helper to get availableMarket for a specific product/segment from baseData
    const getAvailableMarket = (segmentId: string, productId: string): number => {
      const segment = baseData.marketData.segments.find((s: any) =>
        String(s.segmentId) === segmentId
      );
      const product = segment?.products.find((p: any) =>
        String(p.productId) === productId
      );
      return product?.yearlyData?.[yearKey]?.marketSize ?? 0;
    };

    // ── Resolve which products to recompute ───────────────────────────────
    let productsToCalc: any[] = [];

    if (productId) {
      // Single-product mode
      const product = await Product.findById(productId);
      if (!product) {
        res.status(404).json({ message: "Product not found." });
        return;
      }
      productsToCalc = [{ product, fields }];
    } else {
      const allProducts = await Product.find({ simulationTypeId });
      productsToCalc = allProducts.map(product => ({
        product,
        // use submitted fields if this product matches the focused one,
        // empty array for all others (their contribution comes from a separate recalc)
        fields: String(product._id) === String(focusedProductId ?? "")
          ? fields
          : [],
      }));
    }

    // ── Build the in-memory draft decision ────────────────────────────────
    // Single-product mode: use the submitted fields for that product.
    // All-products mode: no product fields submitted — each product
    // contributes an empty fields array (global input change only).
    const teamObjectId = new mongoose.Types.ObjectId(teamId);

    // Normalised once; every product below and the team charge read the same entries.
    const draftGlobalInputs: DecisionGlobalInputEntry[] = (globalInputs as any[]).map((gi: any) => ({
      globalInputItemId: new mongoose.Types.ObjectId(gi.globalInputItemId),
      category:          gi.category,
      key:               gi.key,
      label:             gi.label,
      selectedStepKey:   gi.selectedStepKey ?? null,
      options:           gi.options,
      impacts:           gi.impacts,
      impactLevel:       gi.impactLevel,
      cost:              gi.cost,
      costTreatment:     readCostTreatment(gi),
      energy:            gi.energy,
      productsImpacted:  (gi.productsImpacted ?? []).map((id: any) => new mongoose.Types.ObjectId(id)),
    }));

    // Global input costs, charged once per team for this call, not per product.
    const team = teamGlobalInputCosts(
      { teamId: teamObjectId, inputs: [], globalInputs: draftGlobalInputs },
      draftGlobalInputs,
    );

    // ── Compute projections for each product ──────────────────────────────
    const projectionUpdates: Record<string, any> = {};

    for (const { product, fields: productFields } of productsToCalc) {
      const productFieldConfigs: ProductField[] = product.fields as unknown as ProductField[];

      // pms comes from the input entry, not from productFields
      const pmsFieldConfig = productFieldConfigs.find((f: any) => f.key === "projected_market_share");
      const availableMarket = getAvailableMarket(String(product.segmentId), String(product._id));
      const pmsEntry = (productFields ?? []).find((f: any) =>
        String(f.fieldId) === String(pmsFieldConfig?._id)
      );

      const pmsRaw          = Number(pmsEntry?.value ?? 20); // default 20%
      // The team's OWN claim standing in for a competed market FIT: a what-if
      // has no competitors to normalise against. Never a market share — that is
      // the share of notebooks sold, an outcome no projection can know.
      const claimedFitFraction = Math.min(Math.max(pmsRaw, 0), 1);

      const draftDecision = {
        teamId:       teamObjectId,
        inputs:       [{
          productId: product._id,
          // The client sends this alongside `fields`. Without it the live
          // projection falls back to half capacity while the scored round uses
          // the team's actual target — a divergence of exactly the kind this
          // shared-reader pattern exists to prevent.
          produced:  typeof req.body?.produced === "number" ? req.body.produced : null,
          fields:    (productFields ?? []).map((f: any) => ({
            fieldId: new mongoose.Types.ObjectId(f.fieldId),
            value:   f.value,
          })),
        }],
        globalInputs: draftGlobalInputs,
      };

      const baseVariables: BaseVariables = {
        ...(product.baseVariables as BaseVariables ?? {}),
        availableMarket, // override with year-specific value from baseData
      };
      // Filter globalInputs to those that impact this specific product
      // (productsImpacted is empty = impacts all products)
      const relevantGlobalInputs = draftDecision.globalInputs.filter((gi: any) =>
        gi.productsImpacted.length === 0 ||
        gi.productsImpacted.some((pid: mongoose.Types.ObjectId) => pid.equals(product._id))
      );

      // Opening stock from `Decision.scored` — the same immutable source
      // `roundCalculation` reads, so live and official agree. NOT Projections:
      // this handler overwrites that, so it would read its own what-if.
      // `roundNumber` is 0-BASED: only round 0 opens at zero.
      const prior = Number(roundNumber) > 0
        ? await Decision.findOne(
            {
              simulationId,
              teamId,
              roundNumber: Number(roundNumber) - 1,
            },
            { scored: 1 },
          ).lean()
        : null;
      const openingStock = {
        [String(teamObjectId)]: Number(
          (prior as any)?.scored?.[String(product._id)]?.closingStock ?? 0,
        ),
      };

      const { results } = calcFinancials({
        productId:     product._id,
        marketFits:    [{ teamId: teamObjectId, value: claimedFitFraction }],
        productFields: productFieldConfigs,
        decisions:     [draftDecision],
        globalInputs:  relevantGlobalInputs,
        baseVariables,
        openingStock,
      });

      const productKey = String(product._id);

      // Shared shape — see toProjectionMetrics. Do not inline a literal here;
      // the round-close writer must stay in step with this one.
      projectionUpdates[`projections.${productKey}`] = toProjectionMetrics(results[0]);
    }

    // ── Upsert all product projections in one operation ───────────────────
    const projection = await Projection.findOneAndUpdate(
      { simulationId, teamId, roundNumber },
      { $set: { ...projectionUpdates, team } },
      { upsert: true, new: true, runValidators: true }
    );

    res.status(200).json(projection);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to recalculate projections." });
  }
};
