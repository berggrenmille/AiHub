import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { MAX_ATTACHMENTS, MAX_DOCUMENT_BYTES, MAX_UPLOAD_BYTES, type ChatUpload, type MediaType, type ModelOption } from "@aihub/shared";
import { Icon } from "./Icon.tsx";

const textTypes = ".txt,.md,.csv,.tsv,.json,.log,.xml,.yaml,.yml,.js,.ts,.tsx,.py,.html,.css,.sql,.ics";
const documents = textTypes.split(",");
const images = ["image/jpeg", "image/png", "image/webp"];
const sizeLabel = (n: number) => `${Math.ceil(n / 1024)} KiB`;

function asData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]!);
    reader.readAsDataURL(file);
  });
}
async function encode(file: File, model: ModelOption): Promise<ChatUpload["files"][number]> {
  const name = file.name;
  if (!file.size || name.length > 160) throw new Error("Choose a nonempty file with a name under 160 characters.");
  if ((model.images && images.includes(file.type)) || (model.pdf && file.type === "application/pdf")) {
    return { name, mime: file.type as MediaType, data: await asData(file) };
  }
  if (!documents.some(ext => name.toLowerCase().endsWith(ext))) throw new Error(`${name} is not supported by this model.`);
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Text files must fit within 64 KiB.");
  const data = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  if (data.includes("\0")) throw new Error("Choose a UTF-8 text file.");
  return { name, mime: "text/plain", data };
}

export function useAttachments(model: ModelOption | undefined, chat: string) {
  const key = chat + "/" + model?.id;
  const [picked, setPicked] = useState<{ key: string; files: File[] }>({ key, files: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const files = picked.key === key ? picked.files : [];
  if (picked.key !== key) { setPicked({ key, files: [] }); setError(""); }
  const accept = [textTypes, ...(model?.images ? images : []), ...(model?.pdf ? ["application/pdf"] : [])].join(",");
  const add = (extra: FileList) => {
    if (!model || busy) return;
    const all = [...files, ...Array.from(extra)];
    if (all.length > MAX_ATTACHMENTS || all.reduce((n,f) => n + f.size,0) > MAX_UPLOAD_BYTES) {
      setError("Attach up to four files totaling 4 MiB."); return;
    }
    const invalid = all.find(f => !documents.some(ext => f.name.toLowerCase().endsWith(ext)) &&
      !(model.images && images.includes(f.type)) && !(model.pdf && f.type === "application/pdf"));
    if (invalid) { setError(`${invalid.name} is not supported by this model.`); return; }
    setPicked({ key, files: all }); setError("");
  };
  const handlers = !model ? {} : {
    onPaste(e: ClipboardEvent) { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files); } },
    onDragOver(e: DragEvent) { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); },
    onDrop(e: DragEvent) { if (e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } },
  };
  const send = async (text: string, deliver: (text: string, upload?: ChatUpload) => Promise<void>) => {
    if (!files.length || !model) return deliver(text);
    setBusy(true);
    try {
      const encoded = await Promise.all(files.map(file => encode(file, model)));
      await deliver(text, { model: model.id, files: encoded });
      setPicked({ key, files: [] });
    } finally { setBusy(false); }
  };
  const control = model && <div className="attachments">
    <input hidden ref={input} type="file" multiple accept={accept} onChange={e => {
      if (e.target.files) add(e.target.files);
      e.target.value = "";
    }} />
    <button type="button" className="link-button" disabled={busy} onClick={() => input.current?.click()}><Icon name="file" size={15}/>Attach</button>
    <small className="muted">Text{model.images ? " · Images" : ""}{model.pdf ? " · PDF" : ""} · 4 MiB</small>
    {files.map((file, i) => <button key={i} type="button" className="button small" aria-label={`Remove ${file.name}`}
      disabled={busy} onClick={() => { setPicked({ key, files: files.filter((_, n) => n !== i) }); setError(""); }}>
      {images.includes(file.type) && <Preview file={file} />}<span>{file.name} · {sizeLabel(file.size)}</span><Icon name="close" size={13}/>
    </button>)}
    {files.length > 0 && <small>Shared with {model.provider} · {model.name} on send. Text limit 64 KiB.</small>}
    {error && <small role="alert" className="form-error">{error}</small>}
  </div>;
  return { control, handlers, busy, send };
}

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url ? <img src={url} alt="" width={32} height={32} /> : null;
}
