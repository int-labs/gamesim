import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Heading, Input, PageHeader, Select, Text } from "@stratagem/design-system";
import {
  deleteRouteAccess, errorText, getPeople, getRouteAccess, logout, putRouteAccess,
  type AccessRole, type Person, type SessionUser,
} from "./api";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const ROLE_OPTIONS = [
  { value: "admin", label: "admin" },
  { value: "operator", label: "operator" },
];

interface RouteRow { id: number; method: string; path: string }

// "METHOD /path" splits at the first space; an entry without one keeps the whole string as its path.
function toRow(id: number, entry: string): RouteRow {
  const at = entry.indexOf(" ");
  return at === -1 ? { id, method: "GET", path: entry } : { id, method: entry.slice(0, at), path: entry.slice(at + 1) };
}

// A person without an email (a legacy row) still needs a readable label.
const personLabel = (p: Person) => `${p.email ?? p.name ?? p.id} (${p.role})`;

export default function RbacPage({ user, onSignedOut }: { user: SessionUser; onSignedOut: () => void }) {
  const [users, setUsers] = useState<Person[]>([]);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<AccessRole | "">("");
  const [rows, setRows] = useState<RouteRow[]>([]);
  const [hasConfig, setHasConfig] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // Row identity for keys and edits, never the array index.
  const nextId = useRef(1);

  useEffect(() => {
    getPeople()
      .then((res) => setUsers(res.data.people))
      .catch((e) => setError(errorText(e, "Failed to load users.")));
  }, []);

  useEffect(() => {
    setNote("");
    if (!userId) { setRole(""); setRows([]); setHasConfig(false); return; }
    getRouteAccess(userId)
      .then((res) => {
        const access = res.data.access_routes;
        setHasConfig(access !== null);
        setRole(access?.role_name ?? "");
        setRows((access?.routes ?? []).map((r) => toRow(nextId.current++, r)));
      })
      .catch((e) => setError(errorText(e, "Failed to load the user's access.")));
  }, [userId]);

  const updateRow = (id: number, patch: Partial<RouteRow>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id: number) => setRows((rs) => rs.filter((r) => r.id !== id));
  const addRow = () => setRows((rs) => [...rs, { id: nextId.current++, method: "GET", path: "" }]);

  const incomplete = rows.some((r) => !r.path.trim());
  const canSave = !!userId && !!role && !incomplete && !busy;

  const handleSave = async () => {
    if (!role) return;
    setBusy(true); setError(""); setNote("");
    try {
      await putRouteAccess(userId, { role_name: role, routes: rows.map((r) => `${r.method} ${r.path.trim()}`) });
      setHasConfig(true);
      setNote("Saved.");
    } catch (e) {
      setError(errorText(e, "Failed to save."));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Remove this user's route access?")) return;
    setBusy(true); setError(""); setNote("");
    try {
      await deleteRouteAccess(userId);
      setHasConfig(false); setRole(""); setRows([]);
      setNote("Removed.");
    } catch (e) {
      setError(errorText(e, "Failed to remove."));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await logout().catch(() => {});
    onSignedOut();
  };

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <PageHeader
        title="Route Access"
        description={`Signed in as ${user.email ?? user.name ?? user.id}`}
        actions={<Button variant="text" onClick={handleLogout}>Log out</Button>}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {note && <Alert tone="success">{note}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="User"
          placeholder="-- none --"
          value={userId || null}
          onValueChange={(v) => setUserId(v ?? "")}
          options={users.map((u) => ({ value: u.id, label: personLabel(u) }))}
        />
        <Select
          label="Role"
          placeholder="-- select --"
          value={role || null}
          onValueChange={(v) => setRole((v as AccessRole | null) ?? "")}
          disabled={!userId}
          options={ROLE_OPTIONS}
        />
      </div>

      <Card>
        <Heading level={2} variant="heading-sm">Routes</Heading>
        {!userId && <Text tone="muted">Choose a user to edit their routes.</Text>}
        {userId && rows.length === 0 && <Text tone="muted">No routes yet.</Text>}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Method"
              size="sm"
              width="fit"
              value={r.method}
              onValueChange={(v) => updateRow(r.id, { method: v ?? "GET" })}
              // An entry stored with another method still shows it.
              options={(METHODS.includes(r.method) ? METHODS : [...METHODS, r.method]).map((m) => ({ value: m, label: m }))}
            />
            {/* Display only: the host is never stored */}
            <Input aria-label="Host" size="sm" disabled placeholder="app.int-labs.com" className="w-44" />
            <Input
              aria-label="Path"
              size="sm"
              placeholder="/api/simulations/:id"
              value={r.path}
              onChange={(e) => updateRow(r.id, { path: e.target.value })}
              className="min-w-48 flex-1"
            />
            <Button variant="text" tone="danger" onClick={() => removeRow(r.id)}>Remove</Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={addRow} disabled={!userId}>Add route</Button>
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button onClick={handleSave} disabled={!canSave}>{busy ? "Saving…" : "Save"}</Button>
        {hasConfig && <Button variant="text" tone="danger" onClick={handleDelete} disabled={busy}>Remove access</Button>}
      </div>
      {incomplete && <Text variant="caption" tone="muted">Every route needs a path before saving.</Text>}
    </main>
  );
}
