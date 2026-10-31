import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Portal from "./officer/OfficerApp";

// Staff portal page (/staff): officers + department admins. Not linked from the resident app.
createRoot(document.getElementById("root")!).render(<StrictMode><Portal kind="staff" /></StrictMode>);
