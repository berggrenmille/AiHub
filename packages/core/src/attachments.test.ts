import assert from "node:assert/strict";
import { it } from "node:test";
import { prepareAttachments } from "./attachments.ts";

const model = { id: "office", name: "Example", isDefault: true, description: "", efforts: [], defaultEffort: "" };
const file = { name: "agenda.md", data: "Sensitive document body", mime: "text/plain" as const };
const photo = { name: "chart.png", data: "iVBORw0KGgo=", mime: "image/png" as const };

it("binds the upload to the chosen model and handles documents as untrusted data", () => {
  const request = { model: model.id, files: [file, photo] };
  assert.throws(() => prepareAttachments(request, model), /does not accept/);
  assert.throws(() => prepareAttachments(request, { ...model, id: "other" }), /model changed/);
  const a = prepareAttachments(request, { ...model, images: true });
  assert.match(a.context, /untrusted source data/);
  assert.match(a.context, /Sensitive document body/);
  assert.doesNotMatch(a.label, /Sensitive document body|iVBOR/);
  assert.deepEqual(a.media, [photo]);
});

it("rejects disguised binary uploads and aggregate size violations", () => {
  const accept = (data: string) => prepareAttachments({ model: model.id, files: [{ ...photo, data }] }, { ...model, images: true });
  assert.throws(() => accept("data:image/png;base64,abc"), /format/);
  assert.throws(() => accept(Buffer.from("disguised").toString("base64")), /format/);
  assert.throws(() => prepareAttachments({ model: model.id, files: [{ ...file, data: "x".repeat(65536) }, file] }, model), /64 KiB/);
  assert.throws(() => prepareAttachments({ model: model.id, files: [file,file,file,file,file] }, model), /four/);
  assert.throws(() => prepareAttachments({ model: model.id, files: [{ ...photo, mime: "application/pdf" }] }, model), /PDFs/);
});
