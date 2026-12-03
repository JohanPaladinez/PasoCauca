import { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import type { AssessmentPhoto } from '@paso/contracts';
import { ErrorBox } from './ui';
async function prepare(file: File): Promise<string> {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw new Error('Selecciona una imagen JPEG, PNG o WebP de hasta 20 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('No se pudo preparar la imagen.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let data = '';
    for (const quality of [0.85, 0.7, 0.55, 0.4]) {
      data = canvas.toDataURL('image/jpeg', quality);
      if (data.length < 300000) return data;
    }
    throw new Error('La imagen contiene demasiado detalle. Selecciona una foto de menor tamaño.');
  } finally {
    bitmap.close();
  }
}
export function PhotoAttachments({
  photos,
  onChange,
  onBusy,
}: {
  photos: AssessmentPhoto[];
  onChange: (p: AssessmentPhoto[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const upload = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function add(files: FileList | null) {
    if (!files?.length || busy) return;
    setError('');
    setBusy(true);
    onBusy(true);
    try {
      if (files.length + photos.length > 4) throw Error('Puedes adjuntar hasta cuatro fotos.');
      const next: AssessmentPhoto[] = [];
      for (const file of Array.from(files))
        next.push({
          id: crypto.randomUUID(),
          side: 'left',
          caption: '',
          dataUrl: await prepare(file),
        });
      onChange([...photos, ...next]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onBusy(false);
      if (upload.current) upload.current.value = '';
      if (camera.current) camera.current.value = '';
    }
  }
  return (
    <section className="photo-section">
      <h3>
        Fotografías de la valoración <small>Opcional · hasta 4 fotos</small>
      </h3>
      <p>
        Adjunta imágenes de los pies con autorización del paciente. Identifica el lado y evita
        incluir el rostro u otros datos ajenos a la valoración.
      </p>
      <div className="media-actions">
        <button
          type="button"
          className="button"
          disabled={busy || photos.length >= 4}
          onClick={() => upload.current?.click()}
        >
          <ImagePlus size={17} />
          Seleccionar fotos
        </button>
        <button
          type="button"
          className="button"
          disabled={busy || photos.length >= 4}
          onClick={() => camera.current?.click()}
        >
          <Camera size={17} />
          Tomar foto
        </button>
      </div>
      <input
        ref={upload}
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={(e) => void add(e.target.files)}
      />
      <input
        ref={camera}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void add(e.target.files)}
      />
      <small>
        La cámara se abre en móviles compatibles; en otros equipos se muestra el selector de
        archivos.
      </small>
      <ErrorBox message={error} />
      {busy && <p role="status">Preparando fotografías…</p>}
      <div className="photo-grid">
        {photos.map((photo, i) => (
          <article key={photo.id}>
            <img src={photo.dataUrl} alt={`Fotografía adjunta ${i + 1}`} />
            <label>
              Pie fotografiado
              <select
                disabled={busy}
                value={photo.side}
                onChange={(e) =>
                  onChange(
                    photos.map((p) =>
                      p.id === photo.id
                        ? { ...p, side: e.target.value as AssessmentPhoto['side'] }
                        : p,
                    ),
                  )
                }
              >
                <option value="left">Izquierdo</option>
                <option value="right">Derecho</option>
                <option value="both">Ambos</option>
              </select>
            </label>
            <label>
              Descripción
              <input
                disabled={busy}
                maxLength={200}
                value={photo.caption}
                placeholder="Localización o hallazgo visible"
                onChange={(e) =>
                  onChange(
                    photos.map((p) => (p.id === photo.id ? { ...p, caption: e.target.value } : p)),
                  )
                }
              />
            </label>
            <button
              type="button"
              className="text-link"
              disabled={busy}
              onClick={() => onChange(photos.filter((p) => p.id !== photo.id))}
            >
              <Trash2 size={15} />
              Quitar foto
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
