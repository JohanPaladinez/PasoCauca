import type { User, Role } from "@paso/contracts";
import { clinicalApi, fail, find, version, audit } from "../../shared/clinical";
import { transact, type State } from "./store";
function auth(s: State): User {
  return (
    s.users.find((u) => u.id === sessionStorage.getItem("paso:demo-user")) ??
    fail("Selecciona un perfil de demostración.", 401)
  );
}
function roles(user: User, ...allowed: Role[]) {
  if (!allowed.includes(user.role))
    fail("Esta función no corresponde a este perfil.", 403);
}
export async function demoApi<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  return transact((s, files) => {
      const url = new URL(path, "https://demo.local"),
        [section, id, extra] = url.pathname.split("/").filter(Boolean),
        method = options.method ?? "GET";
      const body =
        typeof options.body === "string" ? JSON.parse(options.body) : {};
      if (section === "auth") {
        if (id === "login" && method === "POST") {
          const u = s.users.find(
            (u) => u.email === String(body.email).trim().toLowerCase(),
          );
          if (!u || body.password !== "Cauca2026!")
            fail("Correo o contraseña de demostración incorrectos.", 401);
          sessionStorage.setItem("paso:demo-user", u.id);
          return u as T;
        }
        if (id === "logout") {
          sessionStorage.removeItem("paso:demo-user");
          return { ok: true } as T;
        }
        if (id === "me") return auth(s) as T;
      }

      return clinicalApi<T>(s, auth(s), { path, method, body }, {
        deleteVideo: (id) => files.delete(id),
      });
  });
}
export async function uploadVideo(
  id: string,
  file: File,
  resourceVersion: number,
) {
  if (
    !["video/mp4", "video/webm"].includes(file.type) ||
    file.size > 40 * 1024 * 1024 ||
    !file.size
  )
    fail("Usa un video MP4 o WebM de hasta 40 MB.");
  return transact((s, files) => {
    const user = auth(s);
    roles(user, "admin");
    const video = find(s.videos, id);
    version(video, { version: resourceVersion });
    files.put(file, id);
    video.available = true;
    video.version++;
    video.updatedAt = new Date().toISOString();
    audit(s, user, "video.uploaded", id, new Date().toISOString());
    return video;
  });
}
