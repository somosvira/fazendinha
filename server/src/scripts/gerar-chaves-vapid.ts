// Gera o par VAPID das notificações no celular. Não grava nada: copie a pública
// e a privada para o .env (ou `wrangler secret put` no ambiente publicado).
// Trocar o par desfaz as inscrições existentes: cada aparelho precisa ativar de novo.
import { gerarChavesVapid } from "../services/notificacoes/webpush.js";

const { publica, privada } = await gerarChavesVapid();
console.log(`VAPID_PUBLIC_KEY=${publica}`);
console.log(`VAPID_PRIVATE_KEY=${privada}`);
