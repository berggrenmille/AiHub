import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type RefObject } from "react";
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
  const remove = (index: number) => {
    setPicked({ key, files: files.filter((_, n) => n !== index) });
    setError("");
  };
  return { model, files, accept, add, remove, error, handlers, busy, send };
}

interface MessageBoxProps {
  attachments: ReturnType<typeof useAttachments>;
  id: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
  draft: string;
  setDraft(text: string): void;
  sendLabel: string;
  disabled?: boolean;
  hint?: string;
}

export function MessageBox({ attachments, id, inputRef, placeholder, draft, setDraft, sendLabel, disabled, hint }: MessageBoxProps) {
  const { model, files, accept, add, remove, error, busy } = attachments;
  const picker = useRef<HTMLInputElement>(null);

  // Older browsers ignore field-sizing and would scroll after just one line.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field || CSS.supports("field-sizing", "content")) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [draft, inputRef]);


  const formats = ["Text", model?.images && "images", model?.pdf && "PDF"].filter(Boolean).join(" · ");
  const canSend = !!draft.trim() && !disabled && !busy;
  return (
    <div className="message-box">
      {files.length > 0 && model && (
        <div className="attachment-tray">
          {files.map((file, i) => (
            <div className="attachment-chip" key={i} title={`${file.name} · ${sizeLabel(file.size)}`}>
              {images.includes(file.type) ? <Preview file={file} /> : <Icon name="file" size={16} />}
              <span>{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} disabled={busy}
                onClick={() => { remove(i); inputRef.current?.focus(); }}>
                <Icon name="close" size={15} />
              </button>
            </div>
          ))}
          <small className="muted">Shared with {model.provider} · {model.name} on send</small>
        </div>
      )}
      {error && <small role="alert" className="form-error">{error}</small>}
      <div className="message-row">
        {model && (
          <>
            <input hidden ref={picker} type="file" multiple accept={accept} onChange={event => {
              if (event.target.files) add(event.target.files);
              event.target.value = "";
              inputRef.current?.focus();
            }} />
            <button type="button" className="attach" aria-label="Attach files" disabled={busy}
              title={`Attach files — ${formats} · 4 MiB total · 64 KiB text`} onClick={() => picker.current?.click()}>
              <Icon name="paperclip" size={20} />
            </button>
          </>
        )}
        <textarea
          id={id}
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={20_000}
          placeholder={placeholder}
          aria-describedby={`${id}-hint`}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (canSend) event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" className="send" disabled={!canSend} aria-label={sendLabel} title={`${sendLabel} (Enter)`}>
          <Icon name="arrow-up" size={20} />
        </button>
      </div>
      <span id={`${id}-hint`} className={hint ? "hint" : "visually-hidden"}>
        {hint ?? "Enter sends. Shift+Enter adds a line."}
      </span>
    </div>
  );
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
