import { useEffect, useState } from "react";
import { Download, Info } from "lucide-react";
import { Modal, ErrorBox } from "../components/ui";
import { android, apkDownloadPath } from "../lib/api";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export function DemoTools() {
  const [open, setOpen] = useState(false),
    [prompt, setPrompt] = useState<InstallEvent | null>(null),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const install = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const done = () => setPrompt(null);
    const offline = () => setReady(true);
    const failed = () =>
      setError(
        "La copia sin conexión no se pudo preparar. Puedes seguir usando la demo con internet.",
      );
    window.addEventListener("beforeinstallprompt", install);
    window.addEventListener("appinstalled", done);
    window.addEventListener("paso-offline-ready", offline);
    window.addEventListener("paso-offline-error", failed);
    return () => {
      window.removeEventListener("beforeinstallprompt", install);
      window.removeEventListener("appinstalled", done);
      window.removeEventListener("paso-offline-ready", offline);
      window.removeEventListener("paso-offline-error", failed);
    };
  }, []);
  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    setPrompt(null);
  }
  return (
    <>
      <button className="demo-launch" onClick={() => setOpen(true)}>
        <Info size={17} /> Demo · Ayuda e instalación
      </button>
      {open && (
        <Modal title="Tu demo de Paso Clínico" onClose={() => setOpen(false)}>
          <div className="demo-help">
            <div className="demo-intro">
              <strong>Tu perfil funciona en la web y en la app Android.</strong>
              <p>Inicia sesión con conexión la primera vez en cada dispositivo. En <strong>Mi perfil</strong>, el médico especialista canjea el código que le comparte un centro y puede cambiar entre sus centros autorizados.</p>
            </div>
            <h3>Uso sin conexión</h3>
            <p>
              Enfermería puede registrar pacientes y valoraciones con fotos. Los cambios quedan guardados en este dispositivo y se envían al recuperar internet con la app abierta. El médico especialista consulta los registros con conexión.
            </p>
            <p className="demo-status">
              {android ? "La interfaz ya está instalada en este teléfono."
                : ready ? "La interfaz está disponible sin conexión en este navegador."
                : "La copia para usar en este navegador se prepara durante la primera visita."}
            </p>
            {!android && (
              <>
                <a className="button" href={apkDownloadPath} download>
                  <Download size={17} aria-hidden="true" /> Descargar APK para Android
                </a>
                <p>En un computador, abre Paso Clínico con Chrome o Edge. Puedes instalar la página como aplicación desde el navegador.</p>
              </>
            )}
            {!android && prompt && (
              <button className="button primary" onClick={() => void install()}>
                <Download size={17} /> Instalar desde el navegador
              </button>
            )}
            <p>Usa datos e imágenes ficticios para las pruebas.</p>
            <ErrorBox message={error} />
          </div>
        </Modal>
      )}
    </>
  );
}
