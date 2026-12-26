import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { ToastProvider } from "./components/Toast";
import { prepararModoApp } from "./lib/modoApp";
import { instalarSitioNaGravacao } from "./sitioNaGravacao";
import "./styles/theme.css";
import "./styles/base.css";
import "./styles/dashboard.css";
import "./styles/dashboard-v2.css";
import "./styles/cockpit.css";
import "./styles/forms.css";
import "./styles/acessos.css";
import "./styles/auth.css";
import "./styles/terrano-intro.css";
import "./financeiro/celular.css";
import "./styles/typescale.css"; // override de escala tipográfica — carregado por último (legibilidade 60+)

// Antes do App ler a URL: a entrada /app do celular vira /financeiro em modo app.
prepararModoApp();
// Gravação sem sítio em "Todos os sítios": pergunta o sítio e reenvia o mesmo pedido.
instalarSitioNaGravacao();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>,
);
