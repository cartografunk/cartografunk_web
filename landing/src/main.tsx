import { hydrateRoot, createRoot } from "react-dom/client";
import App from "./site";
import "./landing_v1a.css";

const root = document.getElementById("root")!;
if (root.hasChildNodes()) hydrateRoot(root, <App />);
else createRoot(root).render(<App />);
