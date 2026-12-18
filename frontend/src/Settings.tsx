import {
  Button,
  Code,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  cn,
  DescriptionList,
  DescriptionListDetails,
  DescriptionListItem,
  DescriptionListTerm,
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  RadioCard,
  RadioGroup,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@galarap/ui";
import { ChevronRight, Cloud, Globe, Info, Puzzle } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  ClearSync,
  DiagnoseSync,
  OpenInBrowser,
  RetrySync,
  RevealExtension,
  SetChapterBrowser,
  Settings as LoadSettings,
  SetSync,
  SetSyncFields,
  UseStoredSync,
} from "../wailsjs/go/main/App";
import type { browsers, main } from "../wailsjs/go/models";
import { Environment } from "../wailsjs/runtime/runtime";
import {
  ACTION_FAILED,
  fileManagerLabel,
  NOT_CONNECTED,
  outcomeOf,
  STILL_RESTARTING,
  type Saving,
  sinceLabel,
} from "./syncOutcome";
import { BackupSection } from "./Backup";
import { GLASS_SHADOW, PRIMARY_GLOW } from "./look";
import { Actions, Inset, Note, Reason, SettingsCard } from "./SettingsParts";
import { UpdatesSection } from "./Updates";

/**
 * Every sentence the user reads lives here, in one language. The Go side
 * returns codes rather than prose precisely so this file is the only place
 * wording has to be reviewed.
 */
const SYNC_PROBLEMS: Record<string, string> = {
  empty: "Escribí la dirección de tu base de datos.",
  srv: "Las direcciones que empiezan con mongodb+srv:// no funcionan en Windows, porque no se resuelven los registros SRV. Usá la forma directa: mongodb://servidor:puerto/?tls=true",
  notMongo: "Eso no parece una dirección de MongoDB. Tiene que empezar con mongodb://",
  noHost: "Falta el servidor en la dirección.",
  credentialsInAddress:
    "La dirección ya trae un usuario y una contraseña adentro. Dejá los campos de abajo vacíos, o sacáselos a la dirección.",
  noUser: "Pusiste una contraseña pero no un usuario.",
  srvUnresolved:
    "No pude averiguar en qué servidor está ese cluster: el DNS no respondió. Revisá la conexión a internet, o pegá la dirección directa (mongodb://servidor:puerto/…) si la tenés.",
};

/**
 * Por qué no se llega a la base de datos, en las palabras de esta ventana.
 *
 * El backend informa lo que dijo el driver de MongoDB, y "Server selection timed
 * out after 15000 ms" es la misma frase para una lista de direcciones permitidas
 * que quedó vieja, un nombre que ya no existe y una contraseña equivocada. Go
 * prueba la red y manda un código; la explicación —y qué hacer— se escribe acá.
 */
const REACH_REASONS: Record<string, string> = {
  unreachable:
    "No se llega al servidor: los paquetes salen y no vuelve nada. Casi siempre es que la lista de direcciones permitidas de la base de datos ya no incluye la IP de esta computadora, porque las IP domiciliarias cambian solas. Agregá la IP que aparece abajo desde el panel de tu proveedor — o autorizá 0.0.0.0/0 ahí mismo si preferís no repetirlo cada vez que cambie.",
  unresolved:
    "El nombre del servidor ya no existe en el DNS. Puede que el cluster haya cambiado de dirección, o que lo hayan borrado.",
  reachable:
    "Al servidor se llega bien, así que el problema no es la red: revisá el usuario, la contraseña o el nombre de la base de datos.",
  unknown:
    "No pude averiguar si desde esta computadora se llega al servidor. Puede ser que no haya conexión a internet en este momento.",
};

/**
 * Cómo se está cargando la conexión. Dos formas, no una bandera: quien tiene la
 * cadena entera la pega, y quien recibió servidor, usuario y contraseña por
 * separado los escribe — y en ese caso la contraseña se codifica al armar la
 * URL, que es lo que hoy falla en silencio.
 */
type Entry =
  | { kind: "fields"; address: string; user: string; password: string }
  | { kind: "paste"; url: string };

const EMPTY_FIELDS: Entry = {
  kind: "fields",
  address: "",
  user: "",
  password: "",
};

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<main.Settings | null>(null);
  const [wantsSync, setWantsSync] = useState(false);
  // The form is a thing you open, not the default view. With sync already
  // running there is nothing to fill in, and showing the fields anyway is what
  // made someone ask whether both tabs had to be completed.
  const [editing, setEditing] = useState(false);
  const [entry, setEntry] = useState<Entry>(EMPTY_FIELDS);
  const [database, setDatabase] = useState("");
  const [saving, setSaving] = useState<Saving>({ kind: "idle" });
  // Qué acción está corriendo sobre una conexión ya configurada, para que cada
  // botón muestre su propio "…" y no se puedan disparar dos a la vez.
  const [busy, setBusy] = useState<"none" | "retrying">("none");
  const [reach, setReach] = useState("");
  const [address, setAddress] = useState("");
  // Why the settings could not be read, when they could not. Without it a
  // rejected load left "Leyendo la configuración…" on screen for good.
  const [loadError, setLoadError] = useState("");
  // Failures of the one-shot buttons, each shown beside its own section.
  const [extensionNotice, setExtensionNotice] = useState("");
  const [browserNotice, setBrowserNotice] = useState("");
  const [platform, setPlatform] = useState("");

  const load = useCallback(() => {
    setLoadError("");
    void LoadSettings()
      .then((loaded) => {
        setSettings(loaded);
        setWantsSync(loaded.syncConfigured);
      })
      .catch((reason: unknown) => setLoadError(String(reason)));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    // Only a label depends on it, and the neutral one is still true.
    void Environment()
      .then((environment) => setPlatform(environment.platform))
      .catch(() => setPlatform(""));
  }, []);

  // Sólo hay algo que diagnosticar cuando el backend contestó que la conexión
  // está caída: una que anda no necesita explicación, y un backend al que no se
  // le pudo preguntar todavía no dijo que hubiera nada mal.
  const down =
    settings !== null &&
    settings.syncConfigured &&
    settings.syncLive.asked &&
    !settings.syncLive.connected;

  // Después del render y no dentro de Settings(): el diagnóstico marca un
  // socket y puede preguntar la IP afuera, así que metido en la carga dejaría
  // el diálogo cerrado justo en el caso en que alguien lo abre para mirar.
  useEffect(() => {
    if (!down) {
      setReach("");
      setAddress("");
      return;
    }
    void DiagnoseSync()
      .then((diagnosis) => {
        setReach(diagnosis.reach);
        setAddress(diagnosis.address);
      })
      // Not asking is not finding out: "unknown" is the honest answer, and
      // it is one the window already knows how to say.
      .catch(() => {
        setReach("unknown");
        setAddress("");
      });
    // Atado a settings y no sólo a `down`: cada acción que falla vuelve a
    // cargarlos, y un diagnóstico de antes del intento describiría un estado
    // que ya no es el que se está mirando.
  }, [down, settings]);

  const save = useCallback(() => {
    setSaving({ kind: "saving" });
    const stored =
      entry.kind === "paste"
        ? SetSync(entry.url, database)
        : SetSyncFields(entry.address, entry.user, entry.password, database);
    void stored
      .then((outcome) => {
        if (outcome.problem !== "") {
          setSaving({
            kind: "rejected",
            message: SYNC_PROBLEMS[outcome.problem] ?? outcome.problem,
          });
          return;
        }
        setSaving(outcomeOf("save", outcome));
        // Back to the summary: the form did its job, and leaving it open with
        // the credential still in it invites a second save nobody meant.
        setEditing(false);
        setEntry(EMPTY_FIELDS);
        load();
      })
      .catch((reason: unknown) =>
        setSaving({ kind: "error", action: "save", detail: String(reason) }),
      );
  }, [entry, database, load]);

  /**
   * Volver a usar la credencial que ya está en el llavero de esta computadora.
   *
   * Recibe la base de datos en vez de leer la del formulario: se llama también
   * desde una conexión ya configurada —para sacar la contraseña del archivo del
   * servicio y devolverla al llavero— y ahí el formulario está vacío, así que
   * habría cambiado la base a la de por omisión sin que nadie lo pidiera.
   */
  const reuse = useCallback(
    (db: string) => {
      setSaving({ kind: "saving" });
      void UseStoredSync(db)
        .then((outcome) => {
          setSaving(outcomeOf("reuse", outcome));
          load();
        })
        .catch((reason: unknown) =>
          setSaving({ kind: "error", action: "reuse", detail: String(reason) }),
        );
    },
    [load],
  );

  /**
   * Reintentar la conexión a la base, que es distinto de "Buscar de nuevo" en
   * las pantallas de estado: aquel busca el backend en esta computadora, y el
   * backend contesta perfectamente bien mientras su conexión a la base está
   * caída.
   */
  const retry = useCallback(() => {
    setBusy("retrying");
    setSaving({ kind: "saving" });
    void RetrySync()
      .then((outcome) => {
        setSaving(outcomeOf("retry", outcome));
        load();
      })
      .catch((reason: unknown) =>
        setSaving({ kind: "error", action: "retry", detail: String(reason) }),
      )
      .finally(() => setBusy("none"));
  }, [load]);

  const turnOff = useCallback(() => {
    setSaving({ kind: "saving" });
    void ClearSync()
      .then(() => {
        setWantsSync(false);
        setEditing(false);
        setEntry(EMPTY_FIELDS);
        setSaving({ kind: "idle" });
        load();
      })
      .catch((reason: unknown) =>
        setSaving({ kind: "error", action: "turnOff", detail: String(reason) }),
      );
  }, [load]);

  const openStore = useCallback((browser: browsers.Browser) => {
    setExtensionNotice("");
    void OpenInBrowser(browser.id).catch((reason: unknown) =>
      setExtensionNotice(`No pude abrir ${browser.name}. ${String(reason)}`),
    );
  }, []);

  const revealExtension = useCallback(() => {
    setExtensionNotice("");
    void RevealExtension().catch((reason: unknown) =>
      setExtensionNotice(`No pude abrir la carpeta. ${String(reason)}`),
    );
  }, []);

  const chooseBrowser = useCallback(
    (chosen: string) => {
      setBrowserNotice("");
      void SetChapterBrowser(chosen)
        .then(load)
        .catch((reason: unknown) =>
          setBrowserNotice(
            String(reason).includes("unknown-browser")
              ? "Ese navegador ya no está instalado, así que no lo guardé."
              : `No pude guardar tu elección. ${String(reason)}`,
          ),
        );
    },
    [load],
  );

  const connectionLine = !settings?.syncLive.asked
    ? "plain"
    : settings.syncLive.connected
      ? "good"
      : "bad";

  return (
    // Controlled, and never closed by itself: every way out (the X, Escape, a
    // click on the veil) asks onOpenChange, which calls onClose, and the parent
    // unmounts it. Waiting for a close event of its own instead once left it
    // closed but mounted, and the window believed the settings were still open.
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        size="xl"
        // Near the top, centred across: a long sheet that starts
        // mid-window would open with its first section out of sight.
        viewportProps={{ className: "items-start px-6 py-[5vh]" }}
        className={cn(
          GLASS_SHADOW,
          "gap-3.5 rounded-xl border-(color:--glass-line) px-5 pt-4.5 pb-5.5",
        )}
      >
        <DialogCloseButton label="Cerrar" />
        <DialogHeader>
          <DialogTitle className="font-display text-[1.3rem] font-[740] tracking-[-0.015em]">
            Configuración
          </DialogTitle>
        </DialogHeader>

        {settings === null ? (
          loadError === "" ? (
            <Note>Leyendo la configuración…</Note>
          ) : (
            <Inset>
              <Note tone="bad">
                No pude leer la configuración.
                <Reason>{loadError}</Reason>
              </Note>
              <Actions>
                <Button variant="outline" onClick={load}>
                  Reintentar
                </Button>
              </Actions>
            </Inset>
          )
        ) : (
          <>
            <SettingsCard Icon={Cloud} title="Sincronización">
              <Note>
                Por defecto tus lecturas viven sólo en esta computadora. Si
                querés tenerlas en varias, o un respaldo fuera del equipo, podés
                usar una base de datos propia. Es opcional.
              </Note>

              {settings.problem !== "" ? (
                <Note tone="bad">
                  No pude preguntarle al servicio cómo está, así que no sé si
                  hay sincronización configurada.
                  <Reason>{settings.problem}</Reason>
                </Note>
              ) : (
                !settings.installed && (
                  <Note>
                    Primero hay que instalar Manga Tracker en esta computadora.
                  </Note>
                )
              )}

              {/* Already synchronising, and not in the middle of changing it:
                  the answer to "am I connected?" comes before any form. */}
              {settings.syncConfigured && !editing && (
                <Inset>
                  {/* The one-line answer to "is sync working?", led by a dot
                      in its colour. */}
                  <Note
                    tone={connectionLine}
                    className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-semibold before:size-2 before:self-center before:rounded-full before:bg-current before:shadow-[0_0_0_3px_color-mix(in_oklab,currentColor_20%,transparent)] before:content-['']"
                  >
                    {!settings.syncLive.asked
                      ? "Configurada, pero no pude preguntarle al servidor cómo está."
                      : settings.syncLive.connected
                        ? `Conectada${
                            sinceLabel(settings.syncLive.lastSyncAt) === ""
                              ? ""
                              : ` · sincronizado ${sinceLabel(settings.syncLive.lastSyncAt)}`
                          }`
                        : "Configurada, pero no está conectando."}
                    {settings.syncLive.asked &&
                      !settings.syncLive.connected &&
                      settings.syncLive.lastError !== "" && (
                        <Reason className="basis-full">
                          {settings.syncLive.lastError}
                        </Reason>
                      )}
                  </Note>

                  {/* Por qué no conecta, probado en vez de deducido del texto
                      del driver. Esa cadena queda arriba como detalle técnico;
                      esta frase es la que dice qué hay que revisar. */}
                  {settings.syncLive.asked &&
                    !settings.syncLive.connected &&
                    reach !== "" && <Note>{REACH_REASONS[reach] ?? reach}</Note>}

                  <Facts>
                    <Fact term="Servidor">
                      <Code className="break-all">{settings.syncHost}</Code>
                    </Fact>
                    <Fact term="Base de datos">
                      <Code className="break-all">{settings.syncDb}</Code>
                    </Fact>
                    <Fact term="Contraseña">
                      {settings.secretInConfig
                        ? "en la configuración del servicio (archivo protegido)"
                        : "en el llavero del sistema"}
                    </Fact>
                    {reach === "unreachable" && address !== "" && (
                      <Fact term="IP de esta computadora">
                        <Code>{address}</Code>
                      </Fact>
                    )}
                  </Facts>
                  <Actions>
                    {!settings.syncLive.connected && (
                      <Button
                        variant="outline"
                        onClick={retry}
                        disabled={busy !== "none"}
                      >
                        {busy === "retrying"
                          ? "Reintentando…"
                          : "Reintentar ahora"}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => {
                        setEditing(true);
                        setWantsSync(true);
                        setSaving({ kind: "idle" });
                      }}
                    >
                      Cambiar
                    </Button>
                    <Button variant="outline" onClick={turnOff}>
                      Apagar
                    </Button>
                  </Actions>

                  {/* La salida del estado degradado. Antes no había ninguna: la
                      contraseña entraba al archivo del servicio y se quedaba
                      ahí, porque el botón para volver al llavero sólo aparecía
                      con la sincronización apagada. */}
                  {settings.secretInConfig && settings.hasStoredCredential && (
                    <Inset>
                      <Note>
                        La contraseña está en el archivo de configuración del
                        servicio porque alguna vez la conexión no levantó. Si ya
                        funciona, podés devolverla al llavero del sistema sin
                        volver a escribirla.
                      </Note>
                      <Actions>
                        <Button
                          variant="outline"
                          onClick={() => reuse(settings.syncDb)}
                          disabled={saving.kind === "saving"}
                        >
                          Devolver la contraseña al llavero
                        </Button>
                      </Actions>
                    </Inset>
                  )}
                </Inset>
              )}

              {/* Only on an installed machine. The credential survives an
                  uninstall, so the offer appeared before installing too — and
                  taking it wrote a configuration the service control then read
                  as an installation, which the install button refused. */}
              {settings.installed &&
                settings.hasStoredCredential &&
                !settings.syncConfigured && (
                  <Inset>
                    <Note>
                      Esta computadora ya tiene guardada una conexión de una
                      configuración anterior. Podés seguir usándola sin volver a
                      escribirla.
                    </Note>
                    <Actions>
                      <Button
                        className={PRIMARY_GLOW}
                        onClick={() => reuse(database)}
                        disabled={saving.kind === "saving"}
                      >
                        {saving.kind === "saving"
                          ? "Conectando…"
                          : "Usar la que ya tenía"}
                      </Button>
                    </Actions>
                  </Inset>
                )}

              {/* Where the library lives: two cards to pick from, not two bare
                  radios. */}
              {(!settings.syncConfigured || editing) && (
                <RadioGroup
                  aria-label="Dónde viven tus lecturas"
                  value={wantsSync ? "mine" : "local"}
                  onValueChange={(value) => setWantsSync(value === "mine")}
                  className="grid grid-cols-2 gap-2"
                >
                  <RadioCard value="local">Sólo en esta computadora</RadioCard>
                  <RadioCard value="mine" disabled={!settings.installed}>
                    También en una base de datos mía
                  </RadioCard>
                </RadioGroup>
              )}

              {wantsSync && (!settings.syncConfigured || editing) && (
                <Inset>
                  {/* Which way the connection is being typed: two forms of the
                      same thing, so a segmented choice. */}
                  <Tabs
                    value={entry.kind}
                    onValueChange={(kind) =>
                      setEntry(
                        kind === "paste" ? { kind: "paste", url: "" } : EMPTY_FIELDS,
                      )
                    }
                    className="grid gap-2.5"
                  >
                    <TabsList variant="segmented" className="w-fit">
                      <TabsTab value="fields">Escribir los datos</TabsTab>
                      <TabsTab value="paste">Pegar la dirección completa</TabsTab>
                    </TabsList>
                    <TabsPanel value="fields" className="grid gap-2.5">
                      {entry.kind === "fields" && (
                        <>
                          <TextField
                            label="Servidor"
                            value={entry.address}
                            onChange={(address) => setEntry({ ...entry, address })}
                            placeholder="servidor:27017/?tls=true"
                          />
                          <TextField
                            label="Usuario"
                            value={entry.user}
                            onChange={(user) => setEntry({ ...entry, user })}
                            autoComplete="off"
                          />
                          <TextField
                            label="Contraseña"
                            secret
                            value={entry.password}
                            onChange={(password) =>
                              setEntry({ ...entry, password })
                            }
                          />
                          <Note>
                            Escrita acá, una contraseña con <Code>@</Code>,{" "}
                            <Code>:</Code>, <Code>/</Code> o <Code>%</Code>{" "}
                            funciona. Metida a mano dentro de la dirección, no.
                          </Note>
                        </>
                      )}
                    </TabsPanel>
                    <TabsPanel value="paste" className="grid gap-2.5">
                      {entry.kind === "paste" && (
                        <TextField
                          label="Dirección"
                          secret
                          value={entry.url}
                          onChange={(url) => setEntry({ kind: "paste", url })}
                          placeholder="mongodb://usuario:contraseña@servidor:27017/?tls=true"
                        />
                      )}
                    </TabsPanel>
                  </Tabs>

                  <TextField
                    label="Base de datos"
                    value={database}
                    onChange={setDatabase}
                    placeholder="mangatracker"
                  />
                  <Actions>
                    <Button
                      className={PRIMARY_GLOW}
                      onClick={save}
                      disabled={saving.kind === "saving"}
                    >
                      {saving.kind === "saving" ? "Guardando…" : "Guardar y conectar"}
                    </Button>
                    {editing && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setEditing(false);
                          setEntry(EMPTY_FIELDS);
                          setSaving({ kind: "idle" });
                        }}
                      >
                        Cancelar
                      </Button>
                    )}
                  </Actions>
                </Inset>
              )}

              {/* Outside the form on purpose: the same outcomes apply whether
                  the credential was typed or carried over from the keystore. */}
              {saving.kind === "rejected" && (
                <Note tone="bad">{saving.message}</Note>
              )}
              {saving.kind === "connected" && (
                <>
                  <Note tone="good">Conectado. Ya está sincronizando.</Note>
                  {saving.secretInConfig === true && (
                    <Note>
                      En esta computadora el servicio no puede leer el llavero
                      del sistema cuando arranca, así que la contraseña quedó
                      guardada en su archivo de configuración, que sólo tu
                      usuario puede abrir. Es donde estuvo siempre; el llavero
                      era la mejora, y acá no se pudo.
                    </Note>
                  )}
                  {saving.convertedTo !== undefined &&
                    saving.convertedTo !== "" && (
                      <Note>
                        Guardé la dirección directa —{" "}
                        <Code className="break-all">{saving.convertedTo}</Code> —
                        en lugar de la <Code>mongodb+srv://</Code> que pegaste.
                        Es la misma base; así también funciona en Windows, donde
                        las direcciones <Code>srv</Code> nunca conectan.
                      </Note>
                    )}
                  {saving.usesSrv === true && (
                    <Note tone="bad">
                      Ojo: esa dirección empieza con <Code>mongodb+srv://</Code>.
                      Acá funciona, pero en Windows nunca va a conectar. Para
                      usarla en las dos, convertila a la forma directa (
                      <Code>mongodb://servidor:puerto/?tls=true</Code>).
                    </Note>
                  )}
                </>
              )}
              {saving.kind === "unsettled" && (
                <Note>
                  {STILL_RESTARTING[saving.action]} — mirá <strong>Estado</strong>{" "}
                  acá abajo en unos segundos.
                </Note>
              )}
              {saving.kind === "failed" && (
                <Note tone="bad">
                  {NOT_CONNECTED[saving.action]}
                  {saving.detail !== "" && <Reason>{saving.detail}</Reason>}
                </Note>
              )}
              {saving.kind === "error" && (
                <Note tone="bad">
                  {ACTION_FAILED[saving.action]}
                  {saving.detail !== "" && <Reason>{saving.detail}</Reason>}
                </Note>
              )}
            </SettingsCard>

            <SettingsCard Icon={Puzzle} title="Extensión del navegador">
              <Note>
                Es la que detecta qué capítulo estás leyendo. Sin ella, la
                biblioteca no se llena sola.
              </Note>
              {settings.browsers.length === 0 ? (
                <Note>No encontré Chrome, Brave ni Edge en esta computadora.</Note>
              ) : (
                <Actions>
                  {settings.browsers.map((browser) => (
                    <Button
                      key={browser.id}
                      variant="outline"
                      onClick={() => openStore(browser)}
                    >
                      Instalar en {browser.name}
                    </Button>
                  ))}
                </Actions>
              )}
              {extensionNotice !== "" && (
                <Note tone="bad">{extensionNotice}</Note>
              )}

              <Collapsible>
                <CollapsibleTrigger className="group cursor-pointer gap-1 text-[0.86rem] text-(--accent)">
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 transition-transform duration-(--ui-duration-fast) group-data-panel-open:rotate-90"
                  />
                  Cargar una copia local en vez de la publicada
                </CollapsibleTrigger>
                <CollapsiblePanel>
                  <ol className="m-0 mt-2 grid list-decimal gap-2 pl-5 text-[0.88rem] leading-normal text-(--text-2)">
                    <li>
                      Abrí la carpeta de la extensión:{" "}
                      <Button
                        variant="link"
                        className="h-auto px-0 text-[0.86rem]"
                        onClick={revealExtension}
                      >
                        {fileManagerLabel(platform)}
                      </Button>{" "}
                      <Code className="mt-1.5 inline-block break-all">
                        {settings.extensionDir}
                      </Code>
                    </li>
                    <li>
                      En el navegador, entrá a <Code>chrome://extensions</Code>{" "}
                      (en Brave, <Code>brave://extensions</Code>).
                    </li>
                    <li>
                      Activá <strong>Modo de desarrollador</strong> y apretá{" "}
                      <strong>Cargar descomprimida</strong>, eligiendo esa
                      carpeta.
                    </li>
                  </ol>
                </CollapsiblePanel>
              </Collapsible>
            </SettingsCard>

            <SettingsCard Icon={Globe} title="Con qué navegador abrir tus mangas">
              <Note>
                Conviene el mismo donde instalaste la extensión: si un capítulo
                se abre en otro, esa lectura no queda registrada.
              </Note>
              {!settings.chapterBrowserKnown ? (
                <p className="m-0">
                  <Reason>
                    No pude leer tu preferencia guardada, así que no sé cuál
                    elegiste. Volvé a elegir uno acá abajo.
                  </Reason>
                </p>
              ) : null}
              <Select
                value={settings.chapterBrowser}
                items={browserLabels(settings)}
                onValueChange={(chosen) =>
                  chooseBrowser(typeof chosen === "string" ? chosen : "")
                }
              >
                <SelectTrigger
                  aria-label="Navegador para abrir los capítulos"
                  className="w-fit max-w-full justify-self-start"
                />
                <SelectContent>
                  {Object.entries(browserLabels(settings)).map(([id, label]) => (
                    <SelectItem key={id} value={id}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {browserNotice !== "" && <Note tone="bad">{browserNotice}</Note>}
            </SettingsCard>

            <BackupSection />

            <SettingsCard Icon={Info} title="Estado">
              <Facts>
                <Fact term="Servicio">
                  {!settings.hasPayload
                    ? "compilación de desarrollo: no incluye el servidor"
                    : !settings.asked
                      ? "no pude preguntarle"
                      : settings.installed
                        ? `instalado · puerto ${settings.port}`
                        : "no instalado en esta computadora"}
                </Fact>
                <Fact term="Datos">
                  <Code className="break-all">{settings.dataDir}</Code>
                </Fact>
                <Fact term="Versión">{settings.version}</Fact>
              </Facts>
              {settings.problem !== "" && (
                <Note tone="bad">
                  No pude consultar el estado del servicio.
                  <Reason>{settings.problem}</Reason>
                </Note>
              )}
            </SettingsCard>

            <UpdatesSection />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * What the browser box offers, by id: the system's default, every browser
 * found, and the stored choice when it was uninstalled since — listed, or the
 * box would quietly read "por defecto del sistema" while the stored preference
 * still says otherwise.
 */
function browserLabels(settings: main.Settings): Record<string, string> {
  const labels: Record<string, string> = {
    "": "El navegador por defecto del sistema",
  };
  for (const browser of settings.browsers) {
    labels[browser.id] = browser.name;
  }
  if (settings.chapterBrowser !== "" && !(settings.chapterBrowser in labels)) {
    labels[settings.chapterBrowser] =
      `${settings.chapterBrowser} (ya no está instalado)`;
  }
  return labels;
}

/** A labelled text box. `secret` hides what is typed, with a button to show it. */
function TextField({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  secret = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  secret?: boolean;
}) {
  return (
    <Field className="grid gap-1.5">
      <FieldLabel className="text-[0.76rem] font-semibold text-(--text-3)">
        {label}
      </FieldLabel>
      <Input
        type={secret ? "password" : "text"}
        revealable={secret}
        revealLabel="Mostrar la contraseña"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete={secret ? "off" : autoComplete}
      />
    </Field>
  );
}

/** Facts about one thing, as name and value. */
function Facts({ children }: { children: ReactNode }) {
  return <DescriptionList className="text-[0.88rem]">{children}</DescriptionList>;
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <DescriptionListItem>
      <DescriptionListTerm className="text-(--text-3)">{term}</DescriptionListTerm>
      <DescriptionListDetails>{children}</DescriptionListDetails>
    </DescriptionListItem>
  );
}
