// Lets the component tests import modules that import CSS, as the app does through Vite. A CSS
// module gives back each class's own name; a plain stylesheet gives nothing.
import { register } from "node:module";

register("./css-hooks.mjs", import.meta.url);
