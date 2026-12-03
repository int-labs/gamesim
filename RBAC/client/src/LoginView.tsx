import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Heading, PasswordField, TextField } from "@stratagem/design-system";
import { errorText, login, type SessionUser } from "./api";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The admin half of stratagem's Login page: same fields, same rules, same messages.
function validate(email: string, password: string): { email: string; password: string } {
  return {
    email: !email ? "Email must be filled" : !EMAIL_PATTERN.test(email) ? "Email is invalid" : "",
    password: password.length < 8 ? "Password must be at least 8 characters" : "",
  };
}

// Signs in at the platform; the session arrives as httpOnly cookies, never in this page.
export default function LoginView({ onSignedIn }: { onSignedIn: (user: SessionUser) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const errors = validate(email, password);
    setFieldErrors(errors);
    if (errors.email || errors.password) return;

    setBusy(true);
    try {
      onSignedIn(await login(email, password));
    } catch (err: any) {
      setError(errorText(err, "An error occurred"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-page px-4">
      <Card className="w-full max-w-sm">
        <Heading level={1} variant="heading-sm">Route Access</Heading>
        {error && <Alert tone="danger">{error}</Alert>}
        <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
          <TextField label="Email" type="email" autoComplete="username" value={email}
            onChange={(e) => setEmail(e.target.value)} error={fieldErrors.email || undefined} />
          <PasswordField label="Password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} error={fieldErrors.password || undefined} />
          <Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Login"}</Button>
        </form>
      </Card>
    </div>
  );
}
