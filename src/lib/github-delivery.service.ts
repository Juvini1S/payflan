import "server-only";

import { getEnv } from "./env";

const REPO_PATTERN = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export function normalizeGitHubRepo(raw: string | null | undefined): string | null {
  const clean = (raw || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
  if (!clean) return null;
  if (!REPO_PATTERN.test(clean)) return null;
  return clean;
}

export function normalizeGitHubUsername(raw: string | null | undefined): string | null {
  const clean = (raw || "").trim().replace(/^@/, "");
  if (!clean || !USERNAME_PATTERN.test(clean)) return null;
  return clean;
}

export async function inviteGitHubCollaborator(input: {
  repo: string;
  username: string;
}): Promise<{ ok: boolean; status: number; message: string }> {
  const token = (await getEnv("GITHUB_ACCESS_TOKEN"))?.trim();
  if (!token) {
    return {
      ok: false,
      status: 503,
      message: "GITHUB_ACCESS_TOKEN no está configurado en el servidor.",
    };
  }

  const repo = normalizeGitHubRepo(input.repo);
  const username = normalizeGitHubUsername(input.username);
  if (!repo) {
    return { ok: false, status: 400, message: "Repositorio GitHub inválido (usa dueño/repo)." };
  }
  if (!username) {
    return { ok: false, status: 400, message: "Usuario de GitHub inválido." };
  }

  const [owner, repoName] = repo.split("/");
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/collaborators/${encodeURIComponent(username)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "PayFlan-GitHub-Delivery",
      },
      body: JSON.stringify({ permission: "pull" }),
      signal: AbortSignal.timeout(12_000),
    },
  );

  if (res.status === 201) {
    return {
      ok: true,
      status: 201,
      message: `Invitación enviada a @${username} para el repositorio ${repo}. Revisa tu correo o tus notificaciones de GitHub para aceptar.`,
    };
  }
  if (res.status === 204) {
    return {
      ok: true,
      status: 204,
      message: `@${username} ya tiene acceso al repositorio ${repo}.`,
    };
  }

  const text = await res.text().catch(() => "");
  return {
    ok: false,
    status: res.status,
    message: `GitHub respondió HTTP ${res.status}: ${text.slice(0, 140) || "verifica permisos del token (repo:administration / invite)."}`,
  };
}
