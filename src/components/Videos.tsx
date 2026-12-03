import type { VideoRecord } from "@paso/contracts";
import { useEffect, useState } from "react";
import { ExternalLink, PlayCircle } from "lucide-react";
import { useResource } from "../lib/hooks";
import { android, api, readVideo, send, uploadVideo } from "../lib/api";
import { educationalVideos, type EducationalVideo } from "../lib/educational-videos";
import { ErrorBox, Modal, Loading } from "./ui";
import "./educational-videos.css";
export type { VideoRecord } from "@paso/contracts";
export const stageNames = [
  "Paciente y antecedentes",
  "Señales de alarma",
  "Dermatología",
  "Sensibilidad",
  "Circulación",
  "Movimiento y calzado",
  "Resultado y registro",
];

function VideoSourceLink({ video }: { video: EducationalVideo }) {
  return (
    <a
      className="educational-video-source"
      href={video.url}
      target={android ? undefined : "_blank"}
      rel="noreferrer"
      aria-label={`Abrir video en su fuente: ${video.title}`}
    >
      Abrir video en su fuente <ExternalLink size={15} aria-hidden="true" />
    </a>
  );
}

function EducationalVideoModal({
  video,
  onClose,
}: {
  video: EducationalVideo;
  onClose: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <Modal title={video.title} onClose={onClose}>
      {video.player?.type === "youtube" && (
        <iframe
          className="educational-video-player"
          src={`https://www.youtube-nocookie.com/embed/${video.player.id}`}
          title={video.title}
          allow="encrypted-media; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin"
        />
      )}
      {video.player?.type === "mp4" && (
        <video
          className="educational-video-player"
          aria-label={video.title}
          src={video.player.url}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
        />
      )}
      <ErrorBox message={failed ? "No se pudo reproducir el video. Puedes consultarlo en el sitio de la fuente." : ""} />
      <div className="educational-video-credit">
        <span>{video.publisher}</span>
        <VideoSourceLink video={video} />
      </div>
    </Modal>
  );
}

export function StageVideos({ step }: { step: number }) {
  const { data, error, loading, reload } =
    useResource<VideoRecord[]>("/manage/videos");
  const [selected, setSelected] = useState<VideoRecord | null>(null),
    [playError, setPlayError] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [reference, setReference] = useState<EducationalVideo | null>(null);
  const stageReferences = educationalVideos.filter((video) => video.steps.includes(step));
  const clinicVideos = data?.filter((video) => video.step === step) ?? [];
  useEffect(() => {
    let cancelled = false,
      objectUrl = "";
    setVideoUrl("");
    if (selected)
      readVideo(selected.id)
        .then((blob) => {
          if (!cancelled) {
            objectUrl = URL.createObjectURL(blob);
            setVideoUrl(objectUrl);
          }
        })
        .catch((e) => {
          if (!cancelled) setPlayError(e.message);
        });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected]);
  return (
    <section className="stage-videos">
      <h3>
        <PlayCircle size={19} aria-hidden="true" />
        Videos de esta etapa
      </h3>
      {stageReferences.length > 0 && (
        <div className="educational-video-grid">
          {stageReferences.map((video) => (
            <article className="educational-video-card" key={video.id}>
              <div className="educational-video-card-heading">
                <PlayCircle size={23} aria-hidden="true" />
                <div>
                  <h4>{video.title}</h4>
                  <p className="educational-video-publisher">{video.publisher}</p>
                </div>
              </div>
              <p className="educational-video-description">{video.description}</p>
              <div className="educational-video-actions">
                {video.player && (!android || video.player.type === "mp4") && (
                  <button
                    type="button"
                    className="button small"
                    aria-label={`Ver video: ${video.title}`}
                    onClick={() => setReference(video)}
                  >
                    Ver video
                  </button>
                )}
                <VideoSourceLink video={video} />
              </div>
            </article>
          ))}
        </div>
      )}
      {(clinicVideos.length > 0 || error) && (
        <h4 className="clinic-video-heading">Videos de la clínica</h4>
      )}
      <ErrorBox message={error} />
      {error && (
        <button type="button" className="button small" onClick={() => void reload()}>
          Reintentar
        </button>
      )}
      {loading && <p className="stage-video-status" role="status">Cargando videos de la clínica…</p>}
      {clinicVideos.length > 0 && (
        <div className="video-grid">
          {clinicVideos.map((v) => (
            <button
              key={v.id}
              type="button"
              className="video-tile"
              disabled={!v.available}
              onClick={() => {
                setPlayError("");
                setSelected(v);
              }}
            >
              <PlayCircle size={25} aria-hidden="true" />
              <strong>{v.title}</strong>
              <small>
                {v.available ? "Reproducir video" : "Pendiente de publicación"}
              </small>
            </button>
          ))}
        </div>
      )}
      {!loading && !error && clinicVideos.length === 0 && stageReferences.length === 0 && (
        <p className="stage-video-status">Por ahora no hay videos en esta etapa.</p>
      )}
      {reference && <EducationalVideoModal video={reference} onClose={() => setReference(null)} />}
      {selected && (
        <Modal title={selected.title} onClose={() => setSelected(null)}>
          <video
            className="clinical-video"
            controls
            autoPlay
            playsInline
            preload="metadata"
            src={videoUrl || undefined}
            onError={() =>
              setPlayError(
                "No se pudo reproducir el video. Comprueba la conexión o solicita revisar el formato del archivo.",
              )
            }
          />
          <ErrorBox message={playError} />
        </Modal>
      )}
    </section>
  );
}
export function VideoManager() {
  const { data, loading, error, reload } =
    useResource<VideoRecord[]>("/manage/videos");
  const [edit, setEdit] = useState<Partial<VideoRecord> | null>(null),
    [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function save() {
    if (!edit || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (
        file &&
        (!["video/mp4", "video/webm"].includes(file.type) ||
          file.size > 40 * 1024 * 1024)
      )
        throw Error("Usa MP4 o WebM de hasta 40 MB.");
      const result = await api<VideoRecord>(
        `/manage/videos${edit.id ? "/" + edit.id : ""}`,
        send(edit.id ? "PATCH" : "POST", {
          title: edit.title,
          step: edit.step,
          ...(edit.id ? { version: edit.version } : {}),
        }),
      );
      setEdit(result);
      if (file) {
        await uploadVideo(result.id, file, result.version);
      }
      setEdit(null);
      setFile(null);
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
      await reload();
    } finally {
      setBusy(false);
    }
  }
  async function remove(v: VideoRecord) {
    if (!window.confirm(`¿Eliminar «${v.title}» y su archivo de video?`))
      return;
    setBusy(true);
    try {
      await api(
        `/manage/videos/${v.id}`,
        send("DELETE", { version: v.version }),
      );
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded">
      <div className="section-heading">
        <div>
          <h2>Videos de apoyo</h2>
          <p>
            Publica videos para las etapas de valoración de enfermería. Formatos
            MP4 y WebM, hasta 40 MB.
          </p>
        </div>
        <button
          className="button primary"
          disabled={busy}
          onClick={() => {
            setMessage("");
            setFile(null);
            setEdit({ title: "", step: 0 });
          }}
        >
          Nuevo video
        </button>
      </div>
      <ErrorBox message={error || (!edit ? message : "")} />
      {loading ? (
        <Loading />
      ) : (
        <div>
          {data?.map((v) => (
            <div className="admin-article" key={v.id}>
              <div>
                <h3>{v.title}</h3>
                <small>
                  {stageNames[v.step]} ·{" "}
                  {v.available ? "Publicado" : "Sin archivo"}
                </small>
              </div>
              <div className="media-actions">
                <button
                  className="button small"
                  disabled={busy}
                  onClick={() => {
                    setMessage("");
                    setFile(null);
                    setEdit(v);
                  }}
                >
                  Editar / subir
                </button>
                <button
                  className="button small"
                  disabled={busy}
                  onClick={() => void remove(v)}
                >
                  Eliminar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <details className="educational-video-references">
        <summary>Referencias educativas públicas</summary>
        <ul>
          {educationalVideos.map((video) => (
            <li key={video.id}>
              <a href={video.publisherUrl ?? video.url} target={android ? undefined : "_blank"} rel="noreferrer">
                {video.title} <ExternalLink size={14} aria-hidden="true" />
              </a>
              <small>{video.publisher} · {video.steps.map((step) => stageNames[step]).join(" / ")}</small>
            </li>
          ))}
        </ul>
      </details>
      {edit && (
        <Modal
          title={edit.id ? "Editar video" : "Nuevo video"}
          onClose={() => {
            if (!busy) setEdit(null);
          }}
        >
          <form
            className="policy-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              Título
              <input
                required
                minLength={3}
                maxLength={180}
                disabled={busy}
                value={edit.title}
                onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              />
            </label>
            <label>
              Etapa
              <select
                disabled={busy}
                value={edit.step}
                onChange={(e) =>
                  setEdit({ ...edit, step: Number(e.target.value) })
                }
              >
                {stageNames.map((s, i) => (
                  <option key={s} value={i}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {edit.available
                ? "Reemplazar archivo (opcional)"
                : "Subir archivo (opcional)"}
              <input
                type="file"
                accept="video/mp4,video/webm"
                disabled={busy}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <p>
              Si guardas solamente el título, quedará un espacio pendiente hasta
              subir el video.
            </p>
            <ErrorBox message={message} />
            <button className="button primary" disabled={busy}>
              {busy ? "Guardando video…" : "Guardar"}
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
