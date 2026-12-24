import "@fontsource-variable/figtree";
import "./lib/install";
import "./styles.css";
import { loadLanguage } from "./lib/i18n";
import { applyTheme } from "./lib/theme";
import { keepUpdated } from "./lib/update";

applyTheme();
keepUpdated();

// Las pantallas se cargan con el idioma ya listo. Si el idioma no baja, se muestran en español.
await loadLanguage().catch((error) => console.error(error));
await import("./start");
