import { useState, useEffect } from "react";
import { Alert, Button, Card, DataTable, PageHeader, Select, TextField, type DataTableColumn } from "@stratagem/design-system";
import { getDecisions, deleteDecision, getSimulations, getSimulationTypes } from "../api";

export default function DecisionsPage({ readOnly = false }: { readOnly?: boolean }) {
  const [filterSim, setFilterSim]     = useState("");
  const [filterTeam, setFilterTeam]   = useState("");
  const [filterRound, setFilterRound] = useState("");
  const [rows, setRows]               = useState<any[]>([]);
  const [error, setError]             = useState("");
  const [simulationTypes, setSimulationTypes] = useState<any[]>([]);
  const [selectedSimType, setSelectedSimType] = useState("");
  const [simulations, setSimulations]         = useState<any[]>([]);

  useEffect(() => {
    getSimulationTypes()
      .then((res) => setSimulationTypes(res.data?.data ?? res.data))
      .catch((e: any) => setError(e.message));
  }, []);

  // Narrowed in the browser: `GET /simulations` takes no simulationTypeId filter.
  useEffect(() => {
    if (!selectedSimType) { setSimulations([]); return; }
    getSimulations()
      .then((res) => {
        const all = res.data?.data ?? res.data ?? [];
        setSimulations((all as any[]).filter((s) => String(s.simulationTypeId) === selectedSimType));
      })
      .catch((e: any) => setError(e.message));
  }, [selectedSimType]);

  const load = async () => {
    if (!filterSim) {
      setRows([]);
      return;
    }
    try {
      const res = await getDecisions(
        filterSim,
        filterTeam || undefined,
        filterRound !== "" ? Number(filterRound) : undefined
      );
      setRows(res.data?.data ?? res.data);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => { load(); }, [filterSim, filterTeam, filterRound]);

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this decision?")) return;
    try {
      await deleteDecision(id);
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message ?? e.message);
    }
  };

  return (
    <>
      <PageHeader title="Decisions" />
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Simulation Type"
          placeholder="-- select --"
          value={selectedSimType || null}
          // Clearing the chosen simulation is load-bearing: one from the previous type stays selectable otherwise.
          onValueChange={(v) => { setSelectedSimType(v ?? ""); setFilterSim(""); }}
          options={simulationTypes.map((st: any) => ({ value: st._id, label: st.name || "(unnamed type)" }))}
        />
        <Select
          label="Simulation (required)"
          placeholder="-- select --"
          value={filterSim || null}
          onValueChange={(v) => setFilterSim(v ?? "")}
          disabled={!selectedSimType}
          options={simulations.map((s: any) => ({ value: s._id, label: s.simulationName || "(unnamed simulation)" }))}
        />
        <TextField label="Filter Team ID" value={filterTeam} onChange={e => setFilterTeam(e.target.value)} />
        <TextField label="Filter Round#" type="number" value={filterRound} onChange={e => setFilterRound(e.target.value)} />
      </div>

      <Card>
        <DataTable
          label="Decisions"
          columns={COLUMNS}
          rows={rows}
          rowKey={r => r._id}
          rowActions={readOnly ? undefined : r => <Button variant="text" tone="danger" onClick={() => handleDelete(r._id)}>Delete</Button>}
        />
      </Card>
    </>
  );
}

const COLUMNS: DataTableColumn<any>[] = [
  { id: "_id", header: "_id", cell: r => r._id },
  { id: "simulationId", header: "SimId", cell: r => r.simulationId },
  { id: "teamId", header: "TeamId", cell: r => r.teamId },
  { id: "roundNumber", header: "Round", cell: r => r.roundNumber },
  {
    id: "segment",
    header: "Segment",
    // segmentId from first input entry — all entries share the same segment
    cell: r => r.inputs?.[0]?.segmentId ?? "—",
  },
  {
    id: "products",
    header: "Products",
    cell: r =>
      (r.inputs ?? []).map((inp: any) => (
        <div key={inp.productId} className="mb-1 type-caption">
          <strong>{inp.productName}</strong>
          <div className="ps-2">
            {(inp.fields ?? []).map((f: any) => (
              <div key={f[0]?.fieldId}>
                {f[0]?.fieldId}: {f[0]?.value}
              </div>
            ))}
          </div>
        </div>
      )),
  },
  {
    id: "globalInputs",
    header: "Global Inputs",
    cell: r =>
      (r.globalInputs ?? []).length === 0
        ? "—"
        : (r.globalInputs ?? []).map((gi: any) => (
            <div key={gi.globalInputItemId} className="type-caption">
              [{gi.category}] {gi.label}
              {gi.selectedStepKey ? ` → ${gi.selectedStepKey}` : ""}
            </div>
          )),
  },
];