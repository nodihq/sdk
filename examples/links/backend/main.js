import nodi from "nodi";

import { addLink, removeLink } from "./links.js";

nodi.on("add", (input, call) => addLink(input, call, nodi));
nodi.on("remove", (input, call) => removeLink(input, call, nodi));
