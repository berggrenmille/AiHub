const CLASS_NAMES = "export default new Proxy({}, { get: (_, key) => (typeof key === 'string' ? key : undefined) });";

export async function load(url, context, nextLoad) {
  if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: url.endsWith(".module.css") ? CLASS_NAMES : "" };
  return nextLoad(url, context);
}
