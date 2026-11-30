import { useEffect, useState } from "react";
import { Alert, Button, Card, DataTable, Heading, PageHeader, Select, TextField, type DataTableColumn } from "@stratagem/design-system";
import { getProjections, deleteProjection, getSimulations, getSimulationTypes } from "../api";
import type { Projection } from "../types";

export default function ProjectionsPage({ readOnly = false }: { readOnly?: boolean }) {
  const [rows, setRows] = useState<Projection[]>([]);
  const [filterSim, setFilterSim] = useState("");
  const [filterTeam, setFilterTeam] = useState("");
  const [filterRound, setFilterRound] = useState("");
  const [error, setError] = useState("");
  const [simulationTypes, setSimulationTypes] = useState<any[]>([]);
  const [selectedSimType, setSelectedSimType] = useState("");
  const [simulations, setSimulations] = useState<any[]>([]);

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
    try {
      const res = await getProjections(
        filterSim || undefined,
        filterTeam || undefined,
        filterRound !== "" ? Number(filterRound) : undefined,
      );
      setRows(res.data?.data ?? res.data);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => { load(); }, [filterSim, filterTeam, filterRound]);

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this projection?")) return;
    try {
      await deleteProjection(id);
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message ?? e.message);
    }
  };

  return (
    <>
      <PageHeader title="Projections" description="Read / Delete only. Projections are written by recalcProjections (not yet implemented)." />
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
          label="Simulation"
          placeholder="-- none --"
          value={filterSim || null}
          onValueChange={(v) => setFilterSim(v ?? "")}
          disabled={!selectedSimType}
          options={simulations.map((s: any) => ({ value: s._id, label: s.simulationName || "(unnamed simulation)" }))}
        />
        <TextField label="Filter Team ID" value={filterTeam} onChange={e => setFilterTeam(e.target.value)} />
        <TextField label="Filter Round#" type="number" value={filterRound} onChange={e => setFilterRound(e.target.value)} />
        <Button variant="outline" onClick={load}>Refresh</Button>
      </div>

      <Card>
        <Heading level={3}>All Projections</Heading>
        <DataTable
          label="All Projections"
          columns={COLUMNS}
          rows={rows}
          rowKey={r => r._id}
          rowActions={readOnly ? undefined : r => <Button variant="text" tone="danger" onClick={() => handleDelete(r._id)}>Delete</Button>}
        />
      </Card>
    </>
  );
}

const hasData = (val: unknown) => val !== null && val !== undefined;

const COLUMNS: DataTableColumn<Projection>[] = [
  { id: "_id", header: "_id", cell: r => r._id },
  { id: "simulationId", header: "SimId", cell: r => r.simulationId },
  { id: "teamId", header: "TeamId", cell: r => r.teamId },
  { id: "roundNumber", header: "Round", cell: r => r.roundNumber },
  { id: "bizperf", header: "bizperf", cell: r => (hasData(r.bizperf) ? "✓" : "null") },
  { id: "pnl", header: "pnl", cell: r => (hasData(r.pnl) ? "✓" : "null") },
  { id: "balanceSheet", header: "balanceSheet", cell: r => (hasData(r.balanceSheet) ? "✓" : "null") },
  { id: "cashflow", header: "cashflow", cell: r => (hasData(r.cashflow) ? "✓" : "null") },
  { id: "projections", header: "projections", cell: r => (hasData(r.projections) ? "✓" : "null") },
];
