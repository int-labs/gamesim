import { useEffect, useState } from "react";
import { Alert, Button, Card, DataTable, Heading, PageHeader, Select, TextField, type DataTableColumn } from "@stratagem/design-system";
import { getTeams, createTeam, deleteTeam, getSimulations, getSimulationTypes } from "../api";
import type { Team } from "../types";

const BLANK = { teamName: "", teamLeader: "", score: 0, marketShare: 0 };

export default function TeamsPage({ readOnly = false, cohortScoped = false }: { readOnly?: boolean; cohortScoped?: boolean }) {
  const [rows, setRows] = useState<Team[]>([]);
  const [form, setForm] = useState({ ...BLANK });
  const [filterSim, setFilterSim] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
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
    if (cohortScoped && !filterSim) { setRows([]); return; }
    try {
      const res = await getTeams(filterSim || undefined);
      setRows(res.data?.data ?? res.data);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => { load(); }, [filterSim]);

  const handleCreate = async () => {
    if (!filterSim) return;
    setLoading(true);
    setError("");
    try {
      await createTeam({ ...form, simulationId: filterSim, score: Number(form.score), marketShare: Number(form.marketShare) });
      setForm({ ...BLANK });
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message ?? e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this team?")) return;
    try {
      await deleteTeam(id);
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message ?? e.message);
    }
  };

  return (
    <>
      <PageHeader title="Teams" />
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
      </div>

      {!readOnly && (
        <Card>
          <Heading level={3}>Create</Heading>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Team Name" value={form.teamName} onChange={e => setForm(f => ({ ...f, teamName: e.target.value }))} />
            <TextField label="Team Leader" value={form.teamLeader} onChange={e => setForm(f => ({ ...f, teamLeader: e.target.value }))} />
            <TextField label="Score" type="number" value={form.score} onChange={e => setForm(f => ({ ...f, score: Number(e.target.value) }))} />
            <TextField label="Market Share" type="number" value={form.marketShare} onChange={e => setForm(f => ({ ...f, marketShare: Number(e.target.value) }))} />
          </div>
          {/* A new team joins the simulation chosen above */}
          <Button className="self-start" onClick={handleCreate} disabled={loading || !filterSim}>Create</Button>
        </Card>
      )}

      <Card>
        <Heading level={3}>All Teams</Heading>
        <DataTable
          label="All Teams"
          columns={COLUMNS}
          rows={rows}
          rowKey={r => r._id}
          rowActions={readOnly || cohortScoped ? undefined : r => <Button variant="text" tone="danger" onClick={() => handleDelete(r._id)}>Delete</Button>}
        />
      </Card>
    </>
  );
}

const COLUMNS: DataTableColumn<Team>[] = [
  { id: "_id", header: "_id", cell: r => r._id },
  { id: "simulationId", header: "SimId", cell: r => r.simulationId },
  { id: "teamName", header: "Name", cell: r => r.teamName, primary: true },
  { id: "teamLeader", header: "Leader", cell: r => r.teamLeader },
  { id: "score", header: "Score", cell: r => r.score },
  { id: "marketShare", header: "Market Share", cell: r => r.marketShare },
];
