const mongoose = require("mongoose");
const id = mongoose.Schema.Types.ObjectId;
const stages = require("./Deal").schema.path("stage").enumValues;
const history = new mongoose.Schema(
  {
    company: { type: id, ref: "Company", required: true },
    deal: { type: id, ref: "Deal", required: true },
    sequence: { type: Number, required: true, min: 0 },
    kind: { type: String, enum: ["baseline", "created", "transition"], required: true },
    previousStage: {
      type: String,
      enum: stages,
      default: null,
      required() {
        return this.kind === "transition";
      },
    },
    stage: { type: String, enum: stages, required: true },
    actor: {
      type: id,
      ref: "User",
      default: null,
      required() {
        return this.kind !== "baseline";
      },
    },
    occurredAt: {
      type: Date,
      default: null,
      required() {
        return this.kind !== "baseline";
      },
    },
  },
  { versionKey: false },
);
history.index({ company: 1, deal: 1, sequence: 1 }, { unique: true });
module.exports = mongoose.model("DealStageHistory", history);
